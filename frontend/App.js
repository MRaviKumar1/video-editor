// App.js

import React, { useState, useRef } from "react";
import {
  SafeAreaView,
  View,
  Text,
  ScrollView,
  Button,
  ActivityIndicator,
  TextInput,
  Platform,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import * as DocumentPicker from "expo-document-picker";
import { Video } from "expo-av";

import DraggableOverlay from "./src/components/DraggableOverlay";
import {
  uploadWithMetadata,
  fetchJobStatus,
  getResultUrl,
} from "./src/api/client";

export default function App() {
  const videoRef = useRef(null);

  const [pickedFile, setPickedFile] = useState(null);
  const [overlays, setOverlays] = useState([]);
  const [currentTime, setCurrentTime] = useState(0);
  const [jobStatus, setJobStatus] = useState(null);
  const [renderedUrl, setRenderedUrl] = useState(null);
  const [loading, setLoading] = useState(false);

  // ===== Helpers for overlay state =====

  const addTextOverlay = () => {
    setOverlays((prev) => [
      ...prev,
      {
        id: Date.now().toString(),
        type: "text",
        content: "",
        x: 50,
        y: 50,
        start_time: 0,
        end_time: 3,
        previewUri: null,
        fileAsset: null,
      },
    ]);
  };

  const addImageOverlay = () => {
    setOverlays((prev) => [
      ...prev,
      {
        id: (Date.now() + 1).toString(),
        type: "image",
        content: "",
        x: 80,
        y: 80,
        start_time: 0,
        end_time: 5,
        previewUri: null,
        fileAsset: null,
      },
    ]);
  };

  const addClipOverlay = () => {
    setOverlays((prev) => [
      ...prev,
      {
        id: (Date.now() + 2).toString(),
        type: "clip",
        content: "",
        x: 120,
        y: 120,
        start_time: 0,
        end_time: 5,
        previewUri: null,
        fileAsset: null,
      },
    ]);
  };

  const updateOverlay = (id, patch) => {
    setOverlays((prev) =>
      prev.map((o) => (o.id === id ? { ...o, ...patch } : o))
    );
  };

  const deleteOverlay = (id) => {
    setOverlays((prev) => prev.filter((o) => o.id !== id));
  };

  const handleOverlayPositionChange = (id, x, y) => {
    updateOverlay(id, { x, y });
  };

  // pick image from device
  const pickImageFileForOverlay = async (id) => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: "image/*",
      });
      if (result.canceled) return;

      const file = result.assets[0];
      updateOverlay(id, {
        previewUri: file.uri,
        content: file.name,
        fileAsset: file,
      });
    } catch (e) {
      console.log("Error picking image:", e);
    }
  };

  // pick clip from device
  const pickClipFileForOverlay = async (id) => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: "video/*",
      });
      if (result.canceled) return;

      const file = result.assets[0];
      updateOverlay(id, {
        previewUri: file.uri,
        content: file.name,
        fileAsset: file,
      });
    } catch (e) {
      console.log("Error picking clip:", e);
    }
  };

  const onPlaybackStatusUpdate = (status) => {
    if (status.isLoaded) {
      setCurrentTime(status.positionMillis / 1000);
    }
  };

  // ===== Pick main video =====

  const pickVideo = async () => {
    setOverlays([]);
    setRenderedUrl(null);
    setJobStatus(null);

    const result = await DocumentPicker.getDocumentAsync({
      type: "video/*",
    });
    if (result.canceled) return;

    const file = result.assets[0];
    setPickedFile(file);
  };

  // ===== Backend flow =====

  const handleSubmitToBackend = async () => {
    if (!pickedFile) {
      setJobStatus("Please select a video first.");
      return;
    }
    if (overlays.length === 0) {
      setJobStatus("Please add at least one overlay.");
      return;
    }
    if (overlays.some((o) => o.type === "text" && !String(o.content).trim())) {
      setJobStatus("Please enter text for all text overlays.");
      return;
    }
    if (
      overlays.some(
        (o) =>
          (o.type === "image" || o.type === "clip") &&
          (!o.fileAsset || !o.previewUri)
      )
    ) {
      setJobStatus("Please choose files for all image/clip overlays.");
      return;
    }

    try {
      setLoading(true);
      setJobStatus("Uploading video & overlays...");

      const data = await uploadWithMetadata(pickedFile, overlays);
      const jobId = data.job_id;

      setJobStatus("Job created. Checking status...");
      await pollJobStatus(jobId);
    } catch (err) {
      console.error(err);
      setJobStatus(`Upload failed: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const pollJobStatus = async (jobId) => {
    let done = false;

    while (!done) {
      const statusData = await fetchJobStatus(jobId);
      setJobStatus(`Status: ${statusData.status}`);

      if (statusData.status === "completed") {
        done = true;
        const url = getResultUrl(jobId);
        setRenderedUrl(url);
      } else if (statusData.status === "failed") {
        done = true;
      } else {
        await new Promise((resolve) => setTimeout(resolve, 2000));
      }
    }
  };

  // ===== Render UI =====

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#020617" }}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={{ padding: 12 }}>
        <Text
          style={{
            color: "#e5e7eb",
            fontSize: 20,
            fontWeight: "600",
            marginBottom: 8,
          }}
        >
          🎬 Buttercut Video Editor
        </Text>

        {/* 1. Pick video */}
        <View
          style={{
            backgroundColor: "#0f172a",
            padding: 10,
            borderRadius: 8,
            marginBottom: 8,
          }}
        >
          <Text style={{ color: "#9ca3af", marginBottom: 6 }}>
            1. Choose a video from device
          </Text>
          <Button title="Pick Video" onPress={pickVideo} />
          {pickedFile && (
            <Text style={{ color: "#e5e7eb", marginTop: 6 }}>
              Selected: {pickedFile.name}
            </Text>
          )}
        </View>

        {/* 2. Preview with overlays */}
        {pickedFile && (
          <View
            style={{
              backgroundColor: "#020617",
              borderRadius: 8,
              overflow: "hidden",
              marginBottom: 8,
            }}
          >
            <Text style={{ color: "#9ca3af", marginBottom: 4 }}>
              2. Preview with overlays (drag & drop)
            </Text>
            <View style={{ width: "100%", height: 260 }}>
              <Video
                ref={videoRef}
                style={{ width: "100%", height: "100%" }}
                source={{ uri: pickedFile.uri }}
                resizeMode="contain"
                useNativeControls
                onPlaybackStatusUpdate={onPlaybackStatusUpdate}
              />

              <View
                pointerEvents="box-none"
                style={{
                  position: "absolute",
                  left: 0,
                  right: 0,
                  top: 0,
                  bottom: 0,
                }}
              >
                {overlays.map((ov) => (
                  <DraggableOverlay
                    key={ov.id}
                    overlay={ov}
                    currentTime={currentTime}
                    onPositionChange={handleOverlayPositionChange}
                  />
                ))}
              </View>
            </View>
            <Text
              style={{
                color: "#9ca3af",
                fontSize: 12,
                marginTop: 4,
                marginBottom: 4,
              }}
            >
              Current time: {currentTime.toFixed(1)}s
            </Text>
          </View>
        )}

        {/* 3. Add & edit overlays */}
        <View
          style={{
            backgroundColor: "#0f172a",
            padding: 10,
            borderRadius: 8,
            marginBottom: 8,
          }}
        >
          <Text style={{ color: "#9ca3af", marginBottom: 6 }}>
            3. Add overlays
          </Text>
          <Button title="Add Text Overlay" onPress={addTextOverlay} />
          <View style={{ height: 6 }} />
          <Button title="Add Image Overlay" onPress={addImageOverlay} />
          <View style={{ height: 6 }} />
          <Button title="Add Clip Overlay" onPress={addClipOverlay} />
          <Text
            style={{
              color: "#6b7280",
              fontSize: 12,
              marginTop: 6,
              marginBottom: 6,
            }}
          >
            Drag overlays on the video and edit their content & timing below.
          </Text>

          {overlays.map((o) => (
            <View
              key={o.id}
              style={{
                borderTopWidth: 1,
                borderTopColor: "#1f2937",
                paddingTop: 6,
                marginTop: 6,
              }}
            >
              <Text style={{ color: "#e5e7eb", marginBottom: 4 }}>
                Overlay {String(o.id).slice(-4)} ({o.type})
              </Text>

              {/* CONTENT INPUTS */}
              <View style={{ marginBottom: 4 }}>
                {o.type === "text" && (
                  <>
                    <Text style={{ color: "#9ca3af", fontSize: 12 }}>
                      Text:
                    </Text>
                    <TextInput
                      value={o.content}
                      onChangeText={(text) =>
                        updateOverlay(o.id, { content: text })
                      }
                      placeholder="Enter overlay text"
                      placeholderTextColor="#6b7280"
                      style={{
                        borderWidth: 1,
                        borderColor: "#374151",
                        borderRadius: 4,
                        paddingHorizontal: 6,
                        paddingVertical: 4,
                        color: "#e5e7eb",
                        fontSize: 13,
                      }}
                    />
                  </>
                )}

                {o.type === "image" && (
                  <>
                    <Text style={{ color: "#9ca3af", fontSize: 12 }}>
                      Image file (picked from device)
                    </Text>
                    <Button
                      title="Select image file"
                      onPress={() => pickImageFileForOverlay(o.id)}
                    />
                    <Text
                      style={{
                        color: o.content ? "#e5e7eb" : "#6b7280",
                        marginTop: 4,
                        fontSize: 12,
                      }}
                    >
                      {o.content
                        ? `Selected: ${o.content}`
                        : "No image selected yet"}
                    </Text>
                  </>
                )}

                {o.type === "clip" && (
                  <>
                    <Text style={{ color: "#9ca3af", fontSize: 12 }}>
                      Clip file (picked from device)
                    </Text>
                    <Button
                      title="Select clip file"
                      onPress={() => pickClipFileForOverlay(o.id)}
                    />
                    <Text
                      style={{
                        color: o.content ? "#e5e7eb" : "#6b7280",
                        marginTop: 4,
                        fontSize: 12,
                      }}
                    >
                      {o.content
                        ? `Selected: ${o.content}`
                        : "No clip selected yet"}
                    </Text>
                  </>
                )}
              </View>

              {/* TIMING INPUTS */}
              <View style={{ flexDirection: "row" }}>
                <View style={{ flex: 1, marginRight: 4 }}>
                  <Text style={{ color: "#9ca3af", fontSize: 12 }}>
                    Start (sec)
                  </Text>
                  <TextInput
                    keyboardType="numeric"
                    value={String(o.start_time)}
                    onChangeText={(v) =>
                      updateOverlay(o.id, { start_time: Number(v) || 0 })
                    }
                    style={{
                      borderWidth: 1,
                      borderColor: "#374151",
                      borderRadius: 4,
                      paddingHorizontal: 6,
                      paddingVertical: 4,
                      color: "#e5e7eb",
                      fontSize: 13,
                    }}
                  />
                </View>
                <View style={{ flex: 1, marginLeft: 4 }}>
                  <Text style={{ color: "#9ca3af", fontSize: 12 }}>
                    End (sec)
                  </Text>
                  <TextInput
                    keyboardType="numeric"
                    value={String(o.end_time)}
                    onChangeText={(v) =>
                      updateOverlay(o.id, { end_time: Number(v) || 0 })
                    }
                    style={{
                      borderWidth: 1,
                      borderColor: "#374151",
                      borderRadius: 4,
                      paddingHorizontal: 6,
                      paddingVertical: 4,
                      color: "#e5e7eb",
                      fontSize: 13,
                    }}
                  />
                </View>
              </View>

              {/* DELETE OVERLAY */}
              <View style={{ marginTop: 6 }}>
                <Button
                  title="Remove overlay"
                  color="red"
                  onPress={() => deleteOverlay(o.id)}
                />
              </View>
            </View>
          ))}
        </View>

        {/* 4. Submit & render */}
        <View
          style={{
            backgroundColor: "#0f172a",
            padding: 10,
            borderRadius: 8,
            marginBottom: 8,
          }}
        >
          <Text style={{ color: "#9ca3af", marginBottom: 6 }}>
            4. Upload to backend & render
          </Text>
          <Button
            title="Submit & Render"
            onPress={handleSubmitToBackend}
            disabled={!pickedFile || overlays.length === 0 || loading}
          />
          {loading && (
            <View style={{ marginTop: 8 }}>
              <ActivityIndicator />
            </View>
          )}
          {jobStatus && (
            <Text style={{ color: "#e5e7eb", marginTop: 8 }}>{jobStatus}</Text>
          )}
        </View>

        {/* 5. Rendered result + download */}
        {renderedUrl && (
          <View
            style={{
              backgroundColor: "#0f172a",
              padding: 10,
              borderRadius: 8,
              marginBottom: 40,
            }}
          >
            <Text style={{ color: "#9ca3af", marginBottom: 4 }}>
              5. Rendered video from backend
            </Text>
            <Video
              style={{ width: "100%", height: 220 }}
              source={{ uri: renderedUrl }}
              useNativeControls
              resizeMode="contain"
            />

            {Platform.OS === "web" && (
              <View style={{ marginTop: 10 }}>
                <a
                  href={renderedUrl}
                  download="buttercut_rendered.mp4"
                  style={{
                    display: "inline-block",
                    padding: 8,
                    backgroundColor: "#22c55e",
                    color: "white",
                    borderRadius: 6,
                    textDecoration: "none",
                    fontWeight: "600",
                  }}
                >
                  ⬇ Download Rendered Video
                </a>
              </View>
            )}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
