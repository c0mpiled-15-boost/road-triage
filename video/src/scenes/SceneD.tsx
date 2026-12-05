import type React from "react";
import {
  AbsoluteFill,
  interpolate,
  OffthreadVideo,
  Sequence,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { C, FONT, sec } from "../theme";
import { ease, GREEN, RED } from "../ui";

// シーンD: なぜ難しいか（トリアージ・説明責任・街ごとに違うルール）
// 尺: 10秒（全体の 0:28–0:38）

const TAGS: Array<{ label: string; color: string }> = [
  { label: "NOW", color: RED },
  { label: "SOON", color: "#E0A526" },
  { label: "CAN WAIT", color: GREEN },
];

// D1: 救急外来のトリアージタグが、地図のピンになる
const TriageTags: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const toPins = ease(frame, sec(1.5), 18);
  return (
    <AbsoluteFill style={{ background: C.paper }}>
      <div
        style={{
          position: "absolute",
          top: 150,
          width: "100%",
          textAlign: "center",
          fontFamily: FONT,
          fontWeight: 800,
          fontSize: 84,
          letterSpacing: -2,
          color: C.ink,
          opacity: ease(frame, 0, 10),
        }}
      >
        Triage, like an <span style={{ color: RED }}>ER</span>
      </div>
      {TAGS.map((tag, i) => {
        const enter = spring({
          frame: frame - i * 4,
          fps,
          config: { damping: 16 },
        });
        const x = (i - 1) * 420;
        // タグの角丸が円（ピン）に縮む
        const w = interpolate(toPins, [0, 1], [340, 64]);
        const h = interpolate(toPins, [0, 1], [180, 64]);
        return (
          <div
            key={tag.label}
            style={{
              position: "absolute",
              left: "50%",
              top: 560,
              width: w,
              height: h,
              marginLeft: -w / 2 + x,
              marginTop: -h / 2 + (1 - enter) * 160,
              opacity: enter,
              borderRadius: interpolate(toPins, [0, 1], [18, 32]),
              background: tag.color,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontFamily: FONT,
              fontWeight: 800,
              fontSize: 46,
              color: C.white,
              boxShadow: "0 20px 40px rgba(0,0,0,0.12)",
            }}
          >
            <span style={{ opacity: 1 - toPins }}>{tag.label}</span>
          </div>
        );
      })}
      <div
        style={{
          position: "absolute",
          top: 700,
          width: "100%",
          textAlign: "center",
          fontFamily: FONT,
          fontSize: 40,
          color: C.asphaltLight,
          opacity: ease(frame, sec(1.9)),
        }}
      >
        Two crews a day cannot fix everything.
      </div>
    </AbsoluteFill>
  );
};

// D2: 住民に説明する
const Explain: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pop = spring({ frame, fps, config: { damping: 14 } });
  return (
    <AbsoluteFill
      style={{
        background: C.paper,
        justifyContent: "center",
        alignItems: "center",
      }}
    >
      <div
        style={{
          position: "relative",
          background: C.white,
          borderRadius: 40,
          padding: "56px 80px",
          fontFamily: FONT,
          fontWeight: 600,
          fontSize: 72,
          letterSpacing: -1.5,
          color: C.ink,
          transform: `scale(${0.85 + pop * 0.15})`,
          opacity: pop,
          boxShadow: "0 30px 60px rgba(0,0,0,0.10)",
        }}
      >
        “When will <span style={{ color: C.orange }}>my</span> road be fixed?”
        <div
          style={{
            position: "absolute",
            left: 120,
            bottom: -34,
            width: 0,
            height: 0,
            borderLeft: "36px solid transparent",
            borderRight: "36px solid transparent",
            borderTop: `40px solid ${C.white}`,
          }}
        />
      </div>
      <div
        style={{
          position: "absolute",
          bottom: 190,
          fontFamily: FONT,
          fontSize: 38,
          color: C.asphaltLight,
          opacity: ease(frame, sec(0.6)),
        }}
      >
        Every choice must be explained to residents.
      </div>
    </AbsoluteFill>
  );
};

const TOWNS: Array<{ src: string; label: string }> = [
  { src: "broll/e1_snow.mp4", label: "Snow country" },
  { src: "broll/e2_village.mp4", label: "Mountain village" },
  { src: "broll/e3_city_crew.mp4", label: "City" },
];

// D3: 街ごとに正しいルールが違う（実写1.5秒×3）
const TownClip: React.FC<{ src: string; label: string; last: boolean }> = ({
  src,
  label,
  last,
}) => {
  const frame = useCurrentFrame();
  const scale = interpolate(frame, [0, sec(1.5)], [1.0, 1.04]);
  return (
    <AbsoluteFill style={{ background: C.ink, overflow: "hidden" }}>
      <OffthreadVideo
        src={staticFile(src)}
        startFrom={sec(0.8)}
        muted
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
          transform: `scale(${scale})`,
          // 都市のカットは看板の生成文字が目立たないようぼかす
          filter: last ? "blur(3px)" : "none",
        }}
      />
      <AbsoluteFill
        style={{
          justifyContent: "flex-end",
          padding: "0 96px 96px",
          background:
            "linear-gradient(to top, rgba(22,25,29,0.7) 0%, rgba(22,25,29,0) 45%)",
        }}
      >
        <div
          style={{
            fontFamily: FONT,
            fontWeight: 800,
            fontSize: 76,
            letterSpacing: -2,
            color: C.paper,
            opacity: ease(frame, 0, 6),
          }}
        >
          {label}
        </div>
        <div
          style={{
            fontFamily: FONT,
            fontWeight: 600,
            fontSize: 40,
            color: C.orange,
            opacity: ease(frame, 4, 6),
          }}
        >
          different rules
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

export const SCENE_D_DURATION = sec(10);

export const SceneD: React.FC = () => (
  <AbsoluteFill>
    <Sequence durationInFrames={sec(3.0)}>
      <TriageTags />
    </Sequence>
    <Sequence from={sec(3.0)} durationInFrames={sec(2.4)}>
      <Explain />
    </Sequence>
    {TOWNS.map((town, i) => (
      <Sequence
        key={town.src}
        from={sec(5.4 + i * 1.5)}
        durationInFrames={sec(i === 2 ? 1.6 : 1.5)}
      >
        <TownClip src={town.src} label={town.label} last={i === 2} />
      </Sequence>
    ))}
  </AbsoluteFill>
);
