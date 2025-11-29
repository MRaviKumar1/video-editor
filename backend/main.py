import os
import json
import uuid
import shutil
import subprocess
from pathlib import Path
from typing import Dict, Any, List

from fastapi import FastAPI, UploadFile, HTTPException, Request
from fastapi.responses import FileResponse
from fastapi.middleware.cors import CORSMiddleware

# ------------ Paths & setup ------------

BASE_DIR = Path(__file__).resolve().parent
UPLOAD_DIR = BASE_DIR / "uploads"
INPUT_DIR = UPLOAD_DIR / "inputs"
WORK_DIR = UPLOAD_DIR / "work"
OUTPUT_DIR = UPLOAD_DIR / "renders"

for d in [UPLOAD_DIR, INPUT_DIR, WORK_DIR, OUTPUT_DIR]:
    d.mkdir(parents=True, exist_ok=True)

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# In-memory job store
JOBS: Dict[str, Dict[str, Any]] = {}


def generate_job_id() -> str:
    return uuid.uuid4().hex[:12]


# ------------ Helpers ------------

def save_upload_file(upload: UploadFile, dst: Path) -> Path:
    with dst.open("wb") as buffer:
        shutil.copyfileobj(upload.file, buffer)
    return dst


def run_ffmpeg(cmd: List[str]):
    try:
        completed = subprocess.run(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            check=True,
        )
        return completed
    except subprocess.CalledProcessError as e:
        msg = e.stderr.decode("utf-8", errors="ignore")
        raise RuntimeError(f"ffmpeg failed: {msg[:800]}")


def process_video_with_overlays(
    job_id: str,
    input_video_path: Path,
    overlays: List[Dict[str, Any]],
    overlay_files: Dict[str, UploadFile],
) -> Path:
    """
    Apply overlays step by step using ffmpeg.
    Text -> drawtext
    Image/clip -> overlay filter
    """

    current_path = input_video_path
    step_index = 0

    for ov in overlays:
        ov_type = ov.get("type")
        x = float(ov.get("x", 0))
        y = float(ov.get("y", 0))
        start = float(ov.get("start_time", 0))
        end = float(ov.get("end_time", start + 3))

        step_index += 1
        next_path = WORK_DIR / f"{job_id}_step{step_index}.mp4"

        if ov_type == "text":
            text = str(ov.get("content", ""))

            text_escaped = text.replace(":", "\\:").replace("'", "\\'")

            vf = (
                f"drawtext=text='{text_escaped}':"
                f"x={x}:y={y}:"
                f"enable='between(t,{start},{end})':"
                f"fontcolor=white:fontsize=24:borderw=1:bordercolor=black"
            )

            cmd = [
                "ffmpeg",
                "-y",
                "-i",
                str(current_path),
                "-vf",
                vf,
                "-c:a",
                "copy",
                str(next_path),
            ]
            run_ffmpeg(cmd)
            current_path = next_path
            continue

        if ov_type in ("image", "clip"):
            file_field = ov.get("file_field")
            if not file_field or file_field not in overlay_files:
                # No file for this overlay -> skip
                continue

            upload = overlay_files[file_field]
            original_name = upload.filename or ""
            ext = os.path.splitext(original_name)[1] or (
                ".jpg" if ov_type == "image" else ".mp4"
            )
            overlay_path = WORK_DIR / f"{job_id}_{file_field}{ext}"
            save_upload_file(upload, overlay_path)

            filter_complex = (
                f"[0:v][1:v]overlay=x={x}:y={y}:enable='between(t,{start},{end})'"
            )

            cmd = [
                "ffmpeg",
                "-y",
                "-i",
                str(current_path),
                "-i",
                str(overlay_path),
                "-filter_complex",
                filter_complex,
                "-c:a",
                "copy",
                str(next_path),
            ]
            run_ffmpeg(cmd)
            current_path = next_path
            continue

    final_path = OUTPUT_DIR / f"{job_id}_final.mp4"
    if current_path != final_path:
        shutil.copyfile(current_path, final_path)
    return final_path


# ------------ API endpoints ------------

@app.get("/")
def root():
    return {"message": "Buttercut backend running successfully 🚀"}


@app.post("/upload")
async def upload(request: Request):
    """
    Accepts multipart/form-data with:
      - some video file (any field name: we just take the first UploadFile)
      - metadata: JSON string
      - overlay_file_* : extra files for image/clip overlays
    """

    form = await request.form()

    # Collect all UploadFile fields
    file_fields: Dict[str, UploadFile] = {
        k: v for k, v in form.items() if isinstance(v, UploadFile)
    }

    if not file_fields:
        raise HTTPException(status_code=400, detail="No file received in upload")

    # Pick first file as the video (field name can be 'video' or anything)
    video_field_name, video_file = next(iter(file_fields.items()))

    # Other files are overlay files (we'll match via metadata.file_field)
    overlay_files: Dict[str, UploadFile] = {
        k: v for k, v in file_fields.items() if k != video_field_name
    }

    metadata_str = form.get("metadata")
    if metadata_str is None:
        raise HTTPException(status_code=400, detail="Missing 'metadata' field")

    try:
        metadata_obj = json.loads(metadata_str)
    except json.JSONDecodeError:
        raise HTTPException(status_code=400, detail="Invalid JSON in 'metadata'")

    overlays = metadata_obj.get("overlays", [])
    if not isinstance(overlays, list):
        raise HTTPException(status_code=400, detail="metadata.overlays must be a list")

    job_id = generate_job_id()

    # Save main video
    input_video_path = INPUT_DIR / f"{job_id}_input.mp4"
    save_upload_file(video_file, input_video_path)

    JOBS[job_id] = {"status": "processing", "error": None, "result_path": None}

    try:
        result_path = process_video_with_overlays(
            job_id, input_video_path, overlays, overlay_files
        )
        JOBS[job_id]["status"] = "completed"
        JOBS[job_id]["result_path"] = str(result_path)
    except Exception as e:
        JOBS[job_id]["status"] = "failed"
        JOBS[job_id]["error"] = str(e)

    return {"job_id": job_id}


@app.get("/status/{job_id}")
def get_status(job_id: str):
    job = JOBS.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="job_id not found")
    return {
        "job_id": job_id,
        "status": job["status"],
        "error": job["error"],
    }


@app.get("/result/{job_id}")
def get_result(job_id: str):
    job = JOBS.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="job_id not found")

    if job["status"] != "completed" or not job["result_path"]:
        raise HTTPException(status_code=400, detail="Job not completed yet")

    path = Path(job["result_path"])
    if not path.exists():
        raise HTTPException(status_code=404, detail="Result file not found")

    return FileResponse(path, media_type="video/mp4", filename="rendered.mp4")
