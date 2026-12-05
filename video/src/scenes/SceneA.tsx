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
import { C, cubic, FONT, MONO, sec } from "../theme";
import { RED } from "../ui";

// シーンA: 人口は減るが道路は減らない
// 尺: 8秒（全体の 0:00–0:08）。実写1秒×4の速いカット → 穴の寄り（4秒）で題字。
// 人口が1年分減るのを5秒で見せ、道路の延長は動かさない。
// 出典: 総務省統計局 人口推計（2024年10月1日、日本人人口 1億2029万6千人、前年比 −89万8千人）
//       国土交通省 道路統計年報2025（2024年3月31日、道路実延長 1,231,333 km）

const FAST = sec(1);

const fastClips = [
  "broll/a1_station.mp4",
  "broll/a2_shutters.mp4",
  "broll/a3_akiya.mp4",
  "broll/a5_child.mp4",
];

const POPULATION = 120_296_000;
const LOSS_PER_YEAR = 898_000;
const ROADS_KM = 1_231_333;

const Clip: React.FC<{ src: string; len: number; zoom: number }> = ({ src, len, zoom }) => {
  const frame = useCurrentFrame();
  const scale = interpolate(frame, [0, len], [1.0, zoom]);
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

/** 左上の人口と道路のカウンター */
const Counters: React.FC = () => {
  const frame = useCurrentFrame();
  // 1年分の減少を5秒で（消える前に1年分を数え切る）
  const lost = interpolate(frame, [0, sec(5)], [0, LOSS_PER_YEAR], {
    extrapolateRight: "clamp",
  });
  const people = Math.round(POPULATION - lost);
  const fadeOut = interpolate(frame, [sec(5.2), sec(5.6)], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const label: React.CSSProperties = {
    fontFamily: FONT,
    fontWeight: 600,
    fontSize: 26,
    letterSpacing: 4,
    color: C.paper,
    opacity: 0.8,
  };
  const value: React.CSSProperties = {
    fontFamily: MONO,
    fontSize: 84,
    lineHeight: 1.05,
    textShadow: "0 4px 24px rgba(0,0,0,0.5)",
  };
  const note: React.CSSProperties = { fontFamily: FONT, fontSize: 26, color: C.paper, opacity: 0.85 };
  return (
    <AbsoluteFill
      style={{
        padding: "70px 96px",
        background: "linear-gradient(to bottom, rgba(22,25,29,0.7) 0%, rgba(22,25,29,0) 42%)",
        opacity: fadeOut,
      }}
    >
      <div style={label}>PEOPLE IN JAPAN</div>
      <div style={{ ...value, color: RED }}>▼ {people.toLocaleString("en-US")}</div>
      <div style={note}>−{Math.round(lost).toLocaleString("en-US")} · one year in five seconds</div>
      <div style={{ ...label, marginTop: 34 }}>ROADS</div>
      <div style={{ ...value, color: C.paper }}>■ {ROADS_KM.toLocaleString("en-US")} km</div>
      <div style={note}>not shrinking</div>
    </AbsoluteFill>
  );
};

const Source: React.FC = () => (
  <div
    style={{
      position: "absolute",
      right: 40,
      bottom: 28,
      fontFamily: FONT,
      fontSize: 18,
      color: C.paper,
      opacity: 0.7,
    }}
  >
    Statistics Bureau of Japan (Japanese nationals, Oct 2024) · MLIT Road Statistics (Mar 2024)
  </div>
);

/** カットの変わり目の白いフラッシュ */
const Flash: React.FC = () => {
  const frame = useCurrentFrame();
  const o = interpolate(frame, [0, 2, 8], [0.85, 0.6, 0], { extrapolateRight: "clamp" });
  return <AbsoluteFill style={{ background: C.white, opacity: o }} />;
};

const Title: React.FC = () => {
  const frame = useCurrentFrame();
  const a = interpolate(frame, [0, 8], [0, 1], {
    extrapolateRight: "clamp",
    easing: Easing.out(cubic),
  });
  const b = interpolate(frame, [sec(0.9), sec(0.9) + 8], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(cubic),
  });
  const line: React.CSSProperties = {
    fontFamily: FONT,
    fontWeight: 800,
    fontSize: 124,
    letterSpacing: -3,
    color: C.paper,
    textShadow: "0 4px 30px rgba(0,0,0,0.45)",
  };
  return (
    <AbsoluteFill
      style={{
        justifyContent: "flex-end",
        padding: "0 96px 110px",
        background: "linear-gradient(to top, rgba(22,25,29,0.7) 0%, rgba(22,25,29,0) 50%)",
      }}
    >
      <div style={{ ...line, opacity: a, transform: `scale(${1.08 - a * 0.08})`, transformOrigin: "left bottom" }}>
        Fewer people.
      </div>
      <div
        style={{
          ...line,
          color: C.orange,
          opacity: b,
          transform: `scale(${1.08 - b * 0.08})`,
          transformOrigin: "left bottom",
        }}
      >
        Same roads.
      </div>
    </AbsoluteFill>
  );
};

export const SCENE_A_DURATION = sec(8);

export const SceneA: React.FC = () => (
  <AbsoluteFill>
    {fastClips.map((src, i) => (
      <Sequence key={src} from={i * FAST} durationInFrames={FAST}>
        <Clip src={src} len={FAST} zoom={1.06} />
      </Sequence>
    ))}
    <Sequence from={4 * FAST} durationInFrames={sec(4)}>
      <Clip src="broll/a4_pothole.mp4" len={sec(4)} zoom={1.12} />
    </Sequence>
    <Sequence durationInFrames={sec(5.6)}>
      <Counters />
    </Sequence>
    <Sequence durationInFrames={sec(5.6)}>
      <Source />
    </Sequence>
    <Sequence from={4 * FAST} durationInFrames={sec(0.4)}>
      <Flash />
    </Sequence>
    <Sequence from={sec(5.6)} durationInFrames={sec(2.4)}>
      <Title />
    </Sequence>
  </AbsoluteFill>
);
