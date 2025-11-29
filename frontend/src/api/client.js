// src/api/client.js
import { Platform } from "react-native";

export const BACKEND_URL = "http://localhost:8000";

/**
 * Convert an Expo DocumentPicker asset into:
 *  - a real File (on web) so FastAPI sees UploadFile
 *  - or { uri, name, type } (on native)
 */
async function assetToFile(asset, defaultName, defaultType) {
  if (Platform.OS === "web") {
    // asset.uri is a blob/file URL; fetch it and turn into Blob/File
    const res = await fetch(asset.uri);
    const blob = await res.blob();
    const name = asset.name || defaultName;
    const type = asset.mimeType || blob.type || defaultType;
    return new File([blob], name, { type });
  } else {
    // For native, FormData supports this object shape
    return {
      uri: asset.uri,
      name: asset.name || defaultName,
      type: asset.mimeType || defaultType,
    };
  }
}

// Upload video + overlay metadata + overlay files
export async function uploadWithMetadata(videoAsset, overlays) {
  const formData = new FormData();

  // ===== VIDEO FIELD =====
  const videoFile = await assetToFile(
    videoAsset,
    "video.mp4",
    "video/mp4"
  );
  formData.append("video", videoFile);

  // ===== OVERLAYS + FILES =====
  const overlaysForMetadata = [];

  for (let i = 0; i < overlays.length; i++) {
    const ov = overlays[i];
    let fileField = null;

    if ((ov.type === "image" || ov.type === "clip") && ov.fileAsset) {
      fileField = `overlay_file_${i}`;
      const fileObj = await assetToFile(
        ov.fileAsset,
        ov.type === "image" ? "overlay-image.png" : "overlay-clip.mp4",
        ov.type === "image" ? "image/jpeg" : "video/mp4"
      );
      formData.append(fileField, fileObj);
    }

    overlaysForMetadata.push({
      type: ov.type,
      content: ov.content,
      x: ov.x,
      y: ov.y,
      start_time: ov.start_time,
      end_time: ov.end_time,
      file_field: fileField,
    });
  }

  const metadata = { overlays: overlaysForMetadata };
  formData.append("metadata", JSON.stringify(metadata));

  // ===== SEND REQUEST =====
  let res;
  try {
    res = await fetch(`${BACKEND_URL}/upload`, {
      method: "POST",
      body: formData,
    });
  } catch (e) {
    throw new Error(`Network error while calling backend: ${e.message}`);
  }

  let text = "";
  try {
    text = await res.text();
  } catch {
    text = "";
  }

  let json = null;
  try {
    if (text) json = JSON.parse(text);
  } catch {
    json = null;
  }

  if (!res.ok) {
    let detail = "Unknown error from backend";
    if (json && json.detail) {
      detail =
        typeof json.detail === "string"
          ? json.detail
          : JSON.stringify(json.detail);
    } else if (text) {
      detail = text;
    }
    throw new Error(detail);
  }

  return json || {};
}

// Poll status
export async function fetchJobStatus(jobId) {
  let res;
  try {
    res = await fetch(`${BACKEND_URL}/status/${jobId}`);
  } catch (e) {
    throw new Error(`Network error getting status: ${e.message}`);
  }

  let text = "";
  try {
    text = await res.text();
  } catch {
    text = "";
  }

  let json = null;
  try {
    if (text) json = JSON.parse(text);
  } catch {
    json = null;
  }

  if (!res.ok) {
    let detail = "Unknown error from backend";
    if (json && json.detail) {
      detail =
        typeof json.detail === "string"
          ? json.detail
          : JSON.stringify(json.detail);
    } else if (text) {
      detail = text;
    }
    throw new Error(detail);
  }

  return json || {};
}

// URL for final result
export function getResultUrl(jobId) {
  return `${BACKEND_URL}/result/${jobId}`;
}
