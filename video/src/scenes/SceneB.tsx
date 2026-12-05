import type React from "react";
import {
  AbsoluteFill,
  Easing,
  interpolate,
  OffthreadVideo,
  random,
  Sequence,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { staticFile } from "remotion";
import { C, cubic, FONT, MONO, sec } from "../theme";

// シーンB: 見つけることは自動化された → 「どれから？」で止める
// 尺: 12秒（全体の 0:10–0:22）

const Kicker: React.FC<{ text: string; dark?: boolean }> = ({ text, dark }) => {
  const frame = useCurrentFrame();
  const o = interpolate(frame, [0, 8], [0, 1], { extrapolateRight: "clamp" });
  return (
    <div
      style={{
        position: "absolute",
        top: dark ? 62 : 72,
        left: dark ? 86 : 96,
        fontFamily: FONT,
        fontWeight: 600,
        fontSize: 30,
        letterSpacing: 4,
        textTransform: "uppercase",
        color: dark ? C.paper : C.ink,
        opacity: o,
        // 実写の上では読めるよう暗い帯を敷く
        background: dark ? "rgba(22,25,29,0.72)" : "transparent",
        padding: dark ? "10px 20px" : 0,
        borderRadius: 10,
      }}
    >
      <span style={{ color: C.orange }}>●</span>&nbsp;&nbsp;{text}
    </div>
  );
};

// B1: スマホで通報する
const PhoneReport: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const enter = spring({ frame, fps, config: { damping: 18 } });
  const flash = interpolate(frame, [sec(1.1), sec(1.2), sec(1.5)], [0, 1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const toast = spring({
    frame: frame - sec(1.7),
    fps,
    config: { damping: 14 },
  });
  return (
    <AbsoluteFill style={{ background: C.paper }}>
      <Kicker text="Detecting" />
      <div
        style={{
          position: "absolute",
          left: "50%",
          top: "50%",
          width: 420,
          height: 820,
          borderRadius: 64,
          background: C.ink,
          transform: `translate(-50%, -50%) translateY(${(1 - enter) * 200}px) rotate(${(1 - enter) * -6}deg)`,
          padding: 22,
          boxShadow: "0 40px 80px rgba(0,0,0,0.18)",
        }}
      >
        <div
          style={{
            position: "relative",
            width: "100%",
            height: "100%",
            borderRadius: 46,
            overflow: "hidden",
            background: C.asphalt,
          }}
        >
          {/* 実写: スマホのカメラ越しの路面の穴（Higgsfield生成） */}
          <OffthreadVideo
            src={staticFile("broll/b1_phone.mp4")}
            muted
            style={{ position: "absolute", width: "100%", height: "100%", objectFit: "cover" }}
          />
          <svg viewBox="0 0 376 776" width="100%" height="100%" style={{ position: "absolute" }}>
            <path
              d="M60 300 h40 M60 300 v40 M316 300 h-40 M316 300 v40 M60 640 h40 M60 640 v-40 M316 640 h-40 M316 640 v-40"
              stroke={C.white}
              strokeWidth="5"
              fill="none"
            />
          </svg>
          <AbsoluteFill style={{ background: C.white, opacity: flash }} />
          <div
            style={{
              position: "absolute",
              left: 24,
              right: 24,
              bottom: 40,
              padding: "22px 26px",
              borderRadius: 24,
              background: C.white,
              fontFamily: FONT,
              fontWeight: 600,
              fontSize: 28,
              color: C.ink,
              transform: `translateY(${(1 - toast) * 160}px)`,
              opacity: toast,
            }}
          >
            <span style={{ color: C.orange }}>✓</span>&nbsp; Report sent
            <div
              style={{
                fontWeight: 400,
                fontSize: 20,
                color: C.muted,
                marginTop: 6,
              }}
            >
              Pothole · location attached
            </div>
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};

// B2: 車載カメラのAI検知
const CameraDetect: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const boxes = [
    { x: 740, y: 700, w: 330, h: 120, label: "pothole 0.94", at: 8 },
    { x: 1080, y: 760, w: 300, h: 110, label: "crack 0.88", at: 20 },
    { x: 540, y: 830, w: 260, h: 110, label: "crack 0.81", at: 32 },
  ];
  return (
    <AbsoluteFill style={{ background: C.asphalt }}>
      {/* 実写: 車載カメラ（Higgsfield生成） */}
      <OffthreadVideo
        src={staticFile("broll/b2_dashcam.mp4")}
        startFrom={sec(0.6)}
        muted
        style={{ width: "100%", height: "100%", objectFit: "cover" }}
      />
      {boxes.map((b) => {
        const s = spring({
          frame: frame - b.at,
          fps,
          config: { damping: 12, stiffness: 180 },
        });
        return (
          <div
            key={b.label}
            style={{
              position: "absolute",
              left: b.x,
              top: b.y,
              width: b.w,
              height: b.h,
              border: `5px solid ${C.orange}`,
              borderRadius: 8,
              transform: `translateY(${frame * 1.2}px) scale(${(0.6 + 0.4 * s) * (1 + frame * 0.002)})`,
              opacity: s,
            }}
          >
            <div
              style={{
                position: "absolute",
                top: -46,
                left: -5,
                padding: "4px 12px",
                background: C.orange,
                color: C.white,
                fontFamily: MONO,
                fontSize: 24,
                whiteSpace: "nowrap",
              }}
            >
              {b.label}
            </div>
          </div>
        );
      })}
      <div
        style={{
          position: "absolute",
          top: 72,
          right: 96,
          fontFamily: MONO,
          fontSize: 26,
          color: C.paper,
          background: "rgba(22,25,29,0.72)",
          padding: "10px 20px",
          borderRadius: 10,
          opacity: frame % 30 < 20 ? 1 : 0.55,
        }}
      >
        ● REC&nbsp;&nbsp;AI SCAN
      </div>
      <Kicker text="Detecting" dark />
    </AbsoluteFill>
  );
};

// 地図上の通報ピン（B3とB4で共有）
const PIN_COUNT = 64;
const pins = Array.from({ length: PIN_COUNT }, (_, i) => ({
  x: 160 + random(`x${i}`) * 1600,
  y: 200 + random(`y${i}`) * 760,
  at: Math.floor(Math.pow(i / PIN_COUNT, 0.8) * sec(2.6)),
}));

const roads = [
  "M0 300 C400 280 700 360 1920 320",
  "M0 640 C500 600 1100 720 1920 660",
  "M0 900 C600 880 1300 960 1920 920",
  "M360 0 C380 400 300 700 340 1080",
  "M820 0 C860 300 780 800 860 1080",
  "M1320 0 C1300 400 1400 700 1360 1080",
  "M1700 0 C1680 500 1760 800 1720 1080",
];

const PinMap: React.FC<{
  startFrame: number;
  dim: number;
  showCount: boolean;
}> = ({ startFrame, dim, showCount }) => {
  const frame = useCurrentFrame() + startFrame;
  const { fps } = useVideoConfig();
  const visible = pins.filter((p) => frame >= p.at).length;
  return (
    <AbsoluteFill style={{ background: C.paper }}>
      <svg viewBox="0 0 1920 1080" width="100%" height="100%" style={{ position: "absolute" }}>
        {roads.map((d) => (
          <path key={d} d={d} stroke={C.line} strokeWidth="18" fill="none" strokeLinecap="round" />
        ))}
      </svg>
      {pins.map((p, i) => {
        const s = spring({
          frame: frame - p.at,
          fps,
          config: { damping: 10, stiffness: 200 },
        });
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: p.x,
              top: p.y,
              width: 30,
              height: 30,
              borderRadius: "50% 50% 50% 0",
              background: C.orange,
              transform: `translate(-50%, -100%) rotate(-45deg) scale(${s})`,
              boxShadow: "0 4px 8px rgba(0,0,0,0.2)",
            }}
          />
        );
      })}
      <AbsoluteFill style={{ background: C.ink, opacity: dim }} />
      {showCount && (
        <div
          style={{
            position: "absolute",
            top: 64,
            right: 96,
            fontFamily: MONO,
            fontSize: 30,
            color: C.ink,
            background: C.white,
            padding: "12px 22px",
            borderRadius: 12,
          }}
        >
          New reports&nbsp;&nbsp;<b>{visible * 4}</b>
        </div>
      )}
    </AbsoluteFill>
  );
};

// B4: ピンで埋まった地図のまま止めて問いを置く
const WhichFirst: React.FC = () => {
  const frame = useCurrentFrame();
  const dim = interpolate(frame, [0, 12], [0, 0.72], {
    extrapolateRight: "clamp",
  });
  const t = interpolate(frame, [sec(1.0), sec(1.4)], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(cubic),
  });
  return (
    <AbsoluteFill>
      <PinMap startFrame={sec(3)} dim={dim} showCount={false} />
      <AbsoluteFill style={{ justifyContent: "center", alignItems: "center" }}>
        <div
          style={{
            fontFamily: FONT,
            fontWeight: 800,
            fontSize: 150,
            color: C.paper,
            letterSpacing: -4,
            opacity: t,
            transform: `translateY(${(1 - t) * 30}px)`,
          }}
        >
          Which one <span style={{ color: C.orange }}>first?</span>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

export const SCENE_B_DURATION = sec(12);

export const SceneB: React.FC = () => (
  <AbsoluteFill>
    <Sequence durationInFrames={sec(3.2)}>
      <PhoneReport />
    </Sequence>
    <Sequence from={sec(3.2)} durationInFrames={sec(2.4)}>
      <CameraDetect />
    </Sequence>
    <Sequence from={sec(5.6)} durationInFrames={sec(3)}>
      <PinMap startFrame={0} dim={0} showCount />
    </Sequence>
    <Sequence from={sec(8.6)} durationInFrames={sec(3.4)}>
      <WhichFirst />
    </Sequence>
  </AbsoluteFill>
);
