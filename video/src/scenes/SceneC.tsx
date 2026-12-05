import type React from "react";
import {
  AbsoluteFill,
  Easing,
  interpolate,
  random,
  Sequence,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { C, cubic, FONT, sec } from "../theme";

// シーンC: 決める人が減っている
// 尺: 11秒（全体の 0:17–0:28）

const Source: React.FC<{ text: string }> = ({ text }) => (
  <div
    style={{
      position: "absolute",
      // 左下の顔（FaceCam）と重ならない位置
      left: 210,
      bottom: 56,
      fontFamily: FONT,
      fontSize: 22,
      color: C.muted,
    }}
  >
    {text}
  </div>
);

const Bar: React.FC<{
  h: number;
  color: string;
  label: string;
  x: number;
  o: number;
}> = ({ h, color, label, x, o }) => (
  <div
    style={{
      position: "absolute",
      left: x,
      bottom: 220,
      width: 220,
      opacity: o,
    }}
  >
    <div style={{ height: h, background: color, borderRadius: "10px 10px 0 0" }} />
    <div
      style={{
        marginTop: 18,
        fontFamily: FONT,
        fontWeight: 600,
        fontSize: 34,
        color: C.ink,
        textAlign: "center",
      }}
    >
      {label}
    </div>
  </div>
);

// C1: 土木部門の職員数 1996年ピーク → 現在（2本の棒だけで、途中の推移は描かない）
const StaffBars: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const BAR_MAX = 620;
  const a = spring({ frame: frame - 6, fps, config: { damping: 20 } });
  const b = interpolate(frame, [sec(2.6), sec(5.2)], [1, 0.74], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(cubic),
  });
  const bIn = spring({ frame: frame - 18, fps, config: { damping: 20 } });
  const pct = interpolate(frame, [sec(5.2), sec(5.7)], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  return (
    <AbsoluteFill style={{ background: C.paper }}>
      <div
        style={{
          position: "absolute",
          top: 80,
          left: 96,
          fontFamily: FONT,
          fontWeight: 800,
          fontSize: 64,
          color: C.ink,
          letterSpacing: -1,
        }}
      >
        City civil engineering staff
      </div>
      {/* ピーク時の高さを点線で残す */}
      <div
        style={{
          position: "absolute",
          left: 560,
          width: 820,
          bottom: 220 + BAR_MAX,
          borderTop: `4px dashed ${C.muted}`,
          opacity: bIn,
        }}
      />
      <Bar h={BAR_MAX * a} color={C.asphaltLight} label="1996 (peak)" x={600} o={a} />
      <Bar h={BAR_MAX * b * bIn} color={C.ink} label="2024" x={1100} o={bIn} />
      <div
        style={{
          position: "absolute",
          left: 1360,
          bottom: 220 + BAR_MAX * 0.74 + 20,
          fontFamily: FONT,
          fontWeight: 800,
          fontSize: 140,
          color: C.orange,
          letterSpacing: -4,
          opacity: pct,
          transform: `scale(${0.8 + 0.2 * pct})`,
          transformOrigin: "left bottom",
        }}
      >
        −26%
      </div>
      <Source text="Source: MLIT, “Hito no Gun-Mane” (2025), based on local government staffing surveys" />
    </AbsoluteFill>
  );
};

// C2: 100マスで市区町村を表し、4分の1を消す
const OneInFour: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const N = 10;
  const SIZE = 64;
  const GAP = 14;
  // 消えるマスを盤面に散らす（固定の並び）
  const off = new Set(
    Array.from({ length: 100 }, (_, i) => i)
      .sort((a, b) => random(`w${a}`) - random(`w${b}`))
      .slice(0, 25),
  );
  const order = [...off];
  const big = spring({ frame: frame - sec(0.4), fps, config: { damping: 16 } });
  return (
    <AbsoluteFill style={{ background: C.paper }}>
      <div style={{ position: "absolute", left: 180, top: 170 }}>
        {Array.from({ length: N * N }, (_, i) => {
          const r = Math.floor(i / N);
          const c = i % N;
          const appear = spring({
            frame: frame - (r + c),
            fps,
            config: { damping: 18 },
          });
          const idx = order.indexOf(i);
          const fade =
            idx >= 0
              ? interpolate(frame, [sec(0.9) + idx * 2, sec(0.9) + idx * 2 + 8], [0, 1], {
                  extrapolateLeft: "clamp",
                  extrapolateRight: "clamp",
                })
              : 0;
          return (
            <div
              key={i}
              style={{
                position: "absolute",
                left: c * (SIZE + GAP),
                top: r * (SIZE + GAP),
                width: SIZE,
                height: SIZE,
                borderRadius: 12,
                background: fade > 0.5 ? "transparent" : C.ink,
                border: `4px dashed ${fade > 0.5 ? C.orange : "transparent"}`,
                transform: `scale(${appear * (1 - 0.15 * fade)})`,
                boxSizing: "border-box",
              }}
            />
          );
        })}
      </div>
      <div
        style={{
          position: "absolute",
          left: 1100,
          top: 300,
          width: 700,
          opacity: big,
          transform: `translateX(${(1 - big) * 40}px)`,
        }}
      >
        <div
          style={{
            fontFamily: FONT,
            fontWeight: 800,
            fontSize: 190,
            letterSpacing: -6,
            color: C.orange,
            lineHeight: 1,
          }}
        >
          1 in 4
        </div>
        <div
          style={{
            marginTop: 28,
            fontFamily: FONT,
            fontWeight: 600,
            fontSize: 52,
            lineHeight: 1.2,
            color: C.ink,
          }}
        >
          municipalities have
          <br />
          no technical staff
        </div>
      </div>
      <Source text="Source: MLIT (2025) · 440 municipalities · each square = 1%" />
    </AbsoluteFill>
  );
};

export const SCENE_C_DURATION = sec(11);

export const SceneC: React.FC = () => (
  <AbsoluteFill>
    <Sequence durationInFrames={sec(6.8)}>
      <StaffBars />
    </Sequence>
    <Sequence from={sec(6.8)} durationInFrames={sec(4.2)}>
      <OneInFour />
    </Sequence>
  </AbsoluteFill>
);
