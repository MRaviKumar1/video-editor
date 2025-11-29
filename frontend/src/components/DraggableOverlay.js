// DraggableOverlay.js
// A single overlay (text / image / clip) that can be dragged on top of the video.

import React, { useRef } from "react";
import { View, Text, PanResponder, Image } from "react-native";
import { Video } from "expo-av";

export default function DraggableOverlay({
  overlay,
  currentTime,
  onPositionChange,
}) {
  // Remember starting x,y when drag begins
  const startPos = useRef({ x: overlay.x, y: overlay.y });

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        startPos.current = { x: overlay.x, y: overlay.y };
      },
      onPanResponderMove: (_, gestureState) => {
        const newX = startPos.current.x + gestureState.dx;
        const newY = startPos.current.y + gestureState.dy;
        onPositionChange(overlay.id, newX, newY);
      },
      onPanResponderRelease: () => {},
    })
  ).current;

  // Show only while overlay is active in time range
  const visible =
    currentTime >= overlay.start_time && currentTime <= overlay.end_time;

  if (!visible) return null;

  return (
    <View
      {...panResponder.panHandlers}
      style={{
        position: "absolute",
        left: overlay.x,
        top: overlay.y,
        padding: 4,
      }}
    >
      {/* TEXT OVERLAY */}
      {overlay.type === "text" && (
        <Text
          style={{
            color: "white",
            fontWeight: "bold",
            backgroundColor: "rgba(0,0,0,0.5)",
            paddingHorizontal: 4,
          }}
        >
          {overlay.content}
        </Text>
      )}

      {/* IMAGE OVERLAY – show actual picked image if previewUri exists */}
      {overlay.type === "image" && (
        <View
          style={{
            width: 80,
            height: 80,
            borderRadius: 6,
            overflow: "hidden",
            borderWidth: 1,
            borderColor: "#e5e7eb",
            backgroundColor: "#111827",
            justifyContent: "center",
            alignItems: "center",
          }}
        >
          {overlay.previewUri ? (
            <Image
              source={{ uri: overlay.previewUri }}
              style={{ width: "100%", height: "100%" }}
              resizeMode="cover"
            />
          ) : (
            <Text style={{ color: "#e5e7eb", fontSize: 10 }}>[image]</Text>
          )}
        </View>
      )}

      {/* CLIP OVERLAY – small PIP video if previewUri exists */}
      {overlay.type === "clip" && (
        <View
          style={{
            width: 100,
            height: 70,
            borderRadius: 6,
            overflow: "hidden",
            borderWidth: 1,
            borderColor: "#e5e7eb",
            backgroundColor: "#020617",
            justifyContent: "center",
            alignItems: "center",
          }}
        >
          {overlay.previewUri ? (
            <Video
              style={{ width: "100%", height: "100%" }}
              source={{ uri: overlay.previewUri }}
              resizeMode="cover"
              isLooping
              shouldPlay
              isMuted
            />
          ) : (
            <Text style={{ color: "#e5e7eb", fontSize: 10 }}>[clip]</Text>
          )}
        </View>
      )}
    </View>
  );
}
