import type React from "react";
import {
  AbsoluteFill,
  Sequence,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { C, FONT, MONO, sec } from "../theme";
import { ease } from "../ui";

// シーンG/H: 締め（街ごとに違うルールの版 → ロゴ）
// 尺: 12秒（全体の 1:18–1:30）。町名はすべて架空。

const TOWNS: Array<{ name: string; version: string; rule: string }> = [
  {
    name: "Kitayuki City",
    version: "rules v7",
    rule: "Snow season: potholes first",
  },
  {
    name: "Yamabuki Town",
    version: "rules v3",
    rule: "Single access road: never wait",
  },
  {
    name: "Shiomino City",
    version: "rules v12",
    rule: "Busy-road cracks: fix in 4 days",
  },
];

const Towns: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return (
    <AbsoluteFill style={{ background: C.paper, justifyContent: "center" }}>
      <div
        style={{
          position: "absolute",
          top: 170,
          width: "100%",
          textAlign: "center",
          fontFamily: FONT,
          fontWeight: 800,
          fontSize: 66,
          letterSpacing: -1.5,
          color: C.ink,
          opacity: ease(frame, 0, 10),
        }}
      >
        Every judgment becomes{" "}
        <span style={{ color: C.orange }}>that town’s</span> rule.
      </div>
      <div
        style={{
          display: "flex",
          justifyContent: "center",
          gap: 40,
          marginTop: 120,
        }}
      >
        {TOWNS.map((town, i) => {
          const enter = spring({
            frame: frame - sec(0.4) - i * 6,
            fps,
            config: { damping: 16 },
          });
          return (
            <div
              key={town.name}
              style={{
                width: 500,
                padding: 40,
                borderRadius: 28,
                background: C.white,
                boxShadow: "0 20px 44px rgba(0,0,0,0.08)",
                fontFamily: FONT,
                color: C.ink,
                opacity: enter,
                transform: `translateY(${(1 - enter) * 80}px)`,
              }}
            >
              <div style={{ fontSize: 38, fontWeight: 600 }}>{town.name}</div>
              <div
                style={{
                  fontFamily: MONO,
                  fontSize: 30,
                  color: C.orange,
                  margin: "10px 0 22px",
                }}
              >
                {town.version}
              </div>
              <div style={{ fontSize: 28, color: C.asphaltLight }}>
                {town.rule}
              </div>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

const Logo: React.FC = () => {
  const frame = useCurrentFrame();
  const lines = ["Fewer people.", "Safer roads.", "Decisions you can explain."];
  return (
    <AbsoluteFill
      style={{
        background: C.ink,
        justifyContent: "center",
        alignItems: "center",
      }}
    >
      <div style={{ textAlign: "center", fontFamily: FONT }}>
        {lines.map((text, i) => (
          <div
            key={text}
            style={{
              fontSize: 54,
              fontWeight: 600,
              color: i === 2 ? C.orange : C.paper,
              opacity: ease(frame, sec(0.1 + i * 1.1), 10),
            }}
          >
            {text}
          </div>
        ))}
        <div
          style={{
            marginTop: 70,
            fontWeight: 800,
            fontSize: 140,
            letterSpacing: -4,
            color: C.paper,
            opacity: ease(frame, sec(4.9), 14),
          }}
        >
          Right <span style={{ color: C.orange }}>of</span> Way
        </div>
        <div
          style={{
            fontSize: 30,
            color: C.muted,
            opacity: ease(frame, sec(5.5), 14),
          }}
        >
          A Software Factory for road triage
        </div>
      </div>
    </AbsoluteFill>
  );
};

export const SCENE_G_DURATION = sec(12);

export const SceneG: React.FC = () => (
  <AbsoluteFill>
    <Sequence durationInFrames={sec(4)}>
      <Towns />
    </Sequence>
    <Sequence from={sec(4)} durationInFrames={sec(8)}>
      <Logo />
    </Sequence>
  </AbsoluteFill>
);
