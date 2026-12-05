import type React from "react";
import {
  AbsoluteFill,
  Easing,
  interpolate,
  OffthreadVideo,
  Sequence,
  staticFile,
  useCurrentFrame,
} from "remotion";
import { C, cubic, FONT, sec } from "../theme";

// シーンA: 人口は減るが道路は減らない（実写5カット×2秒）
// 尺: 10秒（全体の 0:00–0:10）

const CUT = sec(2);

const clips = [
  "broll/a1_station.mp4",
  "broll/a2_shutters.mp4",
  "broll/a3_akiya.mp4",
  "broll/a4_pothole.mp4",
  "broll/a5_child.mp4",
];

const Clip: React.FC<{ src: string }> = ({ src }) => {
  const frame = useCurrentFrame();
  // ゆっくり寄る（2秒で4%）
  const scale = interpolate(frame, [0, CUT], [1.0, 1.04]);
  return (
    <AbsoluteFill style={{ background: C.ink, overflow: "hidden" }}>
      <OffthreadVideo
        src={staticFile(src)}
        startFrom={sec(0.5)}
        muted
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
          transform: `scale(${scale})`,
        }}
      />
    </AbsoluteFill>
  );
};

const Title: React.FC = () => {
  const frame = useCurrentFrame();
  const a = interpolate(frame, [0, 10], [0, 1], {
    extrapolateRight: "clamp",
    easing: Easing.out(cubic),
  });
  const b = interpolate(frame, [sec(1.2), sec(1.2) + 10], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(cubic),
  });
  const line: React.CSSProperties = {
    fontFamily: FONT,
    fontWeight: 800,
    fontSize: 104,
    letterSpacing: -3,
    color: C.paper,
    textShadow: "0 4px 30px rgba(0,0,0,0.45)",
  };
  return (
    <AbsoluteFill
      style={{
        justifyContent: "flex-end",
        padding: "0 96px 110px",
        background: "linear-gradient(to top, rgba(22,25,29,0.65) 0%, rgba(22,25,29,0) 45%)",
      }}
    >
      <div
        style={{
          ...line,
          opacity: a,
          transform: `translateY(${(1 - a) * 24}px)`,
        }}
      >
        Fewer people.
      </div>
      <div
        style={{
          ...line,
          color: C.orange,
          opacity: b,
          transform: `translateY(${(1 - b) * 24}px)`,
        }}
      >
        Same roads.
      </div>
    </AbsoluteFill>
  );
};

export const SCENE_A_DURATION = sec(10);

export const SceneA: React.FC = () => (
  <AbsoluteFill>
    {clips.map((src, i) => (
      <Sequence key={src} from={i * CUT} durationInFrames={CUT}>
        <Clip src={src} />
      </Sequence>
    ))}
    <Sequence from={sec(6.4)} durationInFrames={sec(3.6)}>
      <Title />
    </Sequence>
  </AbsoluteFill>
);
