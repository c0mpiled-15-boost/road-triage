import type React from "react";
import { Easing, interpolate, useCurrentFrame } from "remotion";
import { C, cubic, FONT, MONO } from "./theme";

// シーンD〜Gで共有する部品と色

export const GREEN = "#2E9E5B";
export const RED = "#D64545";

/** start フレームから len フレームで 0→1（ease-out） */
export const ease = (frame: number, start: number, len = 12): number =>
  interpolate(frame, [start, start + len], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(cubic),
  });

/** 画面左上の小見出し */
export const Kicker: React.FC<{ text: string }> = ({ text }) => {
  const frame = useCurrentFrame();
  return (
    <div
      style={{
        position: "absolute",
        top: 64,
        left: 96,
        fontFamily: FONT,
        fontWeight: 600,
        fontSize: 26,
        letterSpacing: 4,
        textTransform: "uppercase",
        color: C.ink,
        opacity: ease(frame, 0, 8),
      }}
    >
      <span style={{ color: C.orange }}>●</span>&nbsp;&nbsp;{text}
    </div>
  );
};

/** 画面下の注記（出典やシミュレーションである旨） */
export const Footnote: React.FC<{ text: string }> = ({ text }) => (
  <div
    style={{
      position: "absolute",
      left: 96,
      bottom: 44,
      fontFamily: FONT,
      fontSize: 20,
      color: C.muted,
    }}
  >
    {text}
  </div>
);

/** 等幅の小さなラベル（ルールIDや判定元） */
export const Tag: React.FC<{
  text: string;
  color: string;
  filled?: boolean;
}> = ({ text, color, filled }) => (
  <span
    style={{
      fontFamily: MONO,
      fontSize: 22,
      padding: "4px 12px",
      borderRadius: 8,
      border: `2px solid ${color}`,
      background: filled ? color : "transparent",
      color: filled ? C.white : color,
      whiteSpace: "nowrap",
    }}
  >
    {text}
  </span>
);
