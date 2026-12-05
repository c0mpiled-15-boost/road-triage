import type React from "react";
import {
  AbsoluteFill,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { C, FONT, MONO, sec } from "../theme";
import { ease, GREEN, Kicker, RED } from "../ui";

// F1: 全体の概略図。上が毎日のトリアージ、下が Software Factory。
// 下の輪で検証と承認を通ったルールだけが、新しい版として上に戻る。
// 尺: 7秒。前半で図を組み立て、後半は光る点で流れを一周させる。

type Pt = readonly [number, number];

const TOP_Y = 360;
const BOT_Y = 790;
const TOP_W = 380;
const BOT_W = 300;
const BOX_H = 150;

const TOP = [
  { x: 360, title: "Reports", sub: "phones · AI cameras · calls" },
  { x: 960, title: "Triage", sub: "" },
  { x: 1560, title: "Today’s work list", sub: "2 crews" },
] as const;

const BOTTOM = [
  { x: 1560, title: "Ticket", sub: "staff feedback · auto-raised", tag: "" },
  { x: 1160, title: "AI agent", sub: "proposes a rule", tag: "AI" },
  { x: 760, title: "Replay test", sub: "same month · 10 seeds", tag: "" },
  { x: 360, title: "Chief approves", sub: "sooner vs. later", tag: "HUMAN" },
] as const;

const topEdge = (x: number): Pt => [x, TOP_Y + BOX_H / 2];
const botEdge = (x: number): Pt => [x, BOT_Y - BOX_H / 2];

// 矢印の経路
const between = (
  ax: number,
  bx: number,
  y: number,
  w: number,
): ReadonlyArray<Pt> =>
  ax < bx
    ? [
        [ax + w / 2, y],
        [bx - w / 2 - 4, y],
      ]
    : [
        [ax - w / 2, y],
        [bx + w / 2 + 4, y],
      ];
const DAILY_1 = between(TOP[0].x, TOP[1].x, TOP_Y, TOP_W);
const DAILY_2 = between(TOP[1].x, TOP[2].x, TOP_Y, TOP_W);
const DAILY: ReadonlyArray<Pt> = [DAILY_1[0], DAILY_2[1]];
const DOWN: ReadonlyArray<Pt> = [topEdge(1560), botEdge(1560)];
const FACTORY_SEGS = [0, 1, 2].map((i) =>
  between(BOTTOM[i].x, BOTTOM[i + 1].x, BOT_Y, BOT_W),
);
const FACTORY: ReadonlyArray<Pt> = [FACTORY_SEGS[0][0], FACTORY_SEGS[2][1]];
const BACK: ReadonlyArray<Pt> = [
  botEdge(360),
  [360, 585],
  [960, 585],
  topEdge(960),
];

const lengthOf = (pts: ReadonlyArray<Pt>): number =>
  pts
    .slice(1)
    .reduce(
      (sum, p, i) => sum + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]),
      0,
    );

const pointAt = (pts: ReadonlyArray<Pt>, t: number): Pt => {
  let left = lengthOf(pts) * Math.min(Math.max(t, 0), 1);
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1];
    const [bx, by] = pts[i];
    const seg = Math.hypot(bx - ax, by - ay);
    if (left <= seg) {
      const r = seg === 0 ? 0 : left / seg;
      return [ax + (bx - ax) * r, ay + (by - ay) * r];
    }
    left -= seg;
  }
  return pts[pts.length - 1];
};

/** 線を引きながら描く矢印 */
const Arrow: React.FC<{
  pts: ReadonlyArray<Pt>;
  draw: number;
  color: string;
  width?: number;
}> = ({ pts, draw, color, width = 5 }) => {
  const len = lengthOf(pts);
  const d = pts
    .map((p, i) => `${i === 0 ? "M" : "L"}${p[0]},${p[1]}`)
    .join(" ");
  const [ex, ey] = pts[pts.length - 1];
  const [px, py] = pts[pts.length - 2];
  const angle = (Math.atan2(ey - py, ex - px) * 180) / Math.PI;
  return (
    <g>
      <path
        d={d}
        fill="none"
        stroke={color}
        strokeWidth={width}
        strokeLinejoin="round"
        strokeDasharray={len}
        strokeDashoffset={len * (1 - draw)}
      />
      <path
        d="M -18 -12 L 2 0 L -18 12 Z"
        fill={color}
        opacity={draw > 0.97 ? 1 : 0}
        transform={`translate(${ex},${ey}) rotate(${angle})`}
      />
    </g>
  );
};

const Box: React.FC<{
  x: number;
  y: number;
  w: number;
  enter: number;
  dark: boolean;
  title: string;
  sub: React.ReactNode;
  tag?: string;
  accent?: boolean;
}> = ({ x, y, w, enter, dark, title, sub, tag, accent }) => (
  <div
    style={{
      position: "absolute",
      left: x - w / 2,
      top: y - BOX_H / 2,
      width: w,
      height: BOX_H,
      borderRadius: 22,
      background: dark ? C.asphalt : C.white,
      border: `3px solid ${accent ? C.orange : dark ? C.asphaltLight : C.line}`,
      boxShadow: dark ? "none" : "0 18px 36px rgba(0,0,0,0.08)",
      display: "flex",
      flexDirection: "column",
      justifyContent: "center",
      alignItems: "center",
      textAlign: "center",
      fontFamily: FONT,
      color: dark ? C.paper : C.ink,
      opacity: enter,
      transform: `translateY(${(1 - enter) * 40}px) scale(${0.92 + enter * 0.08})`,
    }}
  >
    {tag ? (
      <div
        style={{
          position: "absolute",
          top: -16,
          right: 18,
          fontFamily: MONO,
          fontSize: 18,
          padding: "3px 10px",
          borderRadius: 8,
          background: tag === "AI" ? C.orange : C.paper,
          color: tag === "AI" ? C.white : C.ink,
        }}
      >
        {tag}
      </div>
    ) : null}
    <div
      style={{ fontSize: dark ? 36 : 42, fontWeight: 800, letterSpacing: -0.8 }}
    >
      {title}
    </div>
    <div
      style={{
        fontSize: dark ? 22 : 24,
        color: dark ? C.line : C.muted,
        marginTop: 6,
      }}
    >
      {sub}
    </div>
  </div>
);

const Dot: React.FC<{ at: Pt; show: number }> = ({ at, show }) => (
  <div
    style={{
      position: "absolute",
      left: at[0] - 15,
      top: at[1] - 15,
      width: 30,
      height: 30,
      borderRadius: 15,
      background: C.orange,
      boxShadow: `0 0 0 8px rgba(242,107,29,0.25), 0 0 28px ${C.orange}`,
      opacity: show,
    }}
  />
);

export const FactoryDiagram: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pop = (s: number): number =>
    spring({ frame: frame - sec(s), fps, config: { damping: 16 } });

  // 組み立て
  const topIn = [pop(0.2), pop(0.45), pop(0.7)];
  const botIn = [pop(1.5), pop(1.7), pop(1.9), pop(2.1)];
  const band = ease(frame, sec(1.2), 12);
  const drawDaily = ease(frame, sec(0.6), 24);
  const drawDown = ease(frame, sec(1.3), 15);
  const drawFactory = ease(frame, sec(2.0), 24);
  const drawBack = ease(frame, sec(2.6), 21);

  // 流れを一周（上の輪 → 下の輪 → 新しい版として戻る）
  const t1 = interpolate(frame, [sec(3.6), sec(4.9)], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const t2 = interpolate(frame, [sec(5.0), sec(6.5)], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const loop: ReadonlyArray<Pt> = [
    ...DAILY.slice(-1),
    ...DOWN,
    ...FACTORY,
    ...BACK,
  ];
  const dot1 = t1 > 0 && t1 < 1 ? 1 : 0;
  const dot2 = t2 > 0 && t2 < 1 ? 1 : 0;
  const released = ease(frame, sec(6.5), 8);
  const flash = interpolate(frame, [sec(6.5), sec(6.6), sec(7)], [0, 1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const version = (
    <span style={{ fontFamily: MONO }}>
      rules{" "}
      <span style={{ color: released > 0.5 ? C.orange : C.muted }}>
        {released > 0.5 ? "v12" : "v11"}
      </span>
    </span>
  );

  const label: React.CSSProperties = {
    position: "absolute",
    fontFamily: FONT,
    fontWeight: 600,
    fontSize: 24,
    letterSpacing: 4,
    textTransform: "uppercase",
  };

  return (
    <AbsoluteFill style={{ background: C.paper }}>
      <Kicker text="Right of Way · Software Factory for road triage" />

      {/* 段の見出し */}
      <div
        style={{
          ...label,
          left: 96,
          top: 190,
          color: C.asphaltLight,
          opacity: topIn[0],
        }}
      >
        Daily triage{" "}
        <span
          style={{ color: C.muted, letterSpacing: 1, textTransform: "none" }}
        >
          · every morning
        </span>
      </div>
      <div
        style={{
          position: "absolute",
          left: 60,
          right: 60,
          top: 620,
          height: 400,
          borderRadius: 36,
          background: C.ink,
          opacity: band,
        }}
      />
      <div
        style={{
          ...label,
          left: 220,
          top: 960,
          color: C.orange,
          opacity: band,
        }}
      >
        Software Factory{" "}
        <span
          style={{ color: C.muted, letterSpacing: 1, textTransform: "none" }}
        >
          · improves the rules
        </span>
      </div>

      <svg
        width={1920}
        height={1080}
        style={{ position: "absolute", inset: 0 }}
      >
        <Arrow
          pts={DAILY_1}
          draw={Math.min(drawDaily * 2, 1)}
          color={C.asphaltLight}
        />
        <Arrow
          pts={DAILY_2}
          draw={Math.max(drawDaily * 2 - 1, 0)}
          color={C.asphaltLight}
        />
        <Arrow pts={DOWN} draw={drawDown} color={C.orange} />
        {FACTORY_SEGS.map((seg, i) => (
          <Arrow
            key={seg[0][0]}
            pts={seg}
            draw={Math.min(Math.max(drawFactory * 3 - i, 0), 1)}
            color={C.paper}
          />
        ))}
        <Arrow pts={BACK} draw={drawBack} color={GREEN} width={6} />
      </svg>

      {/* 光る点は箱の下を通す（箱に入って出てくるように見せる） */}
      <Dot at={pointAt(DAILY, t1)} show={dot1} />
      <Dot at={pointAt(loop, t2)} show={dot2} />

      {/* 矢印の注記 */}
      <div
        style={{
          position: "absolute",
          left: 1590,
          top: 520,
          width: 300,
          fontFamily: FONT,
          fontSize: 24,
          color: C.orange,
          fontWeight: 600,
          opacity: drawDown,
        }}
      >
        staff push back
        <br />· app spots a pattern
      </div>
      <div
        style={{
          position: "absolute",
          left: 400,
          top: 538,
          fontFamily: FONT,
          fontSize: 24,
          fontWeight: 600,
          color: GREEN,
          opacity: ease(frame, sec(3.1), 10),
        }}
      >
        new version · only after approval
      </div>
      <div
        style={{
          position: "absolute",
          left: 760 - 200,
          top: 890,
          width: 400,
          textAlign: "center",
          fontFamily: FONT,
          fontSize: 24,
          fontWeight: 600,
          color: RED,
          opacity: ease(frame, sec(3.0), 10),
        }}
      >
        ✗ fails → never ships
      </div>

      {TOP.map((n, i) => (
        <Box
          key={n.title}
          x={n.x}
          y={TOP_Y}
          w={TOP_W}
          enter={topIn[i]}
          dark={false}
          title={n.title}
          sub={i === 1 ? version : n.sub}
        />
      ))}
      {BOTTOM.map((n, i) => (
        <Box
          key={n.title}
          x={n.x}
          y={BOT_Y}
          w={BOT_W}
          enter={botIn[i]}
          dark
          title={n.title}
          sub={n.sub}
          tag={n.tag}
          accent={n.tag === "HUMAN"}
        />
      ))}

      {/* 版が上がった瞬間に判定の箱を光らせる */}
      <div
        style={{
          position: "absolute",
          left: 960 - TOP_W / 2 - 6,
          top: TOP_Y - BOX_H / 2 - 6,
          width: TOP_W + 12,
          height: BOX_H + 12,
          borderRadius: 26,
          border: `6px solid ${C.orange}`,
          opacity: flash,
        }}
      />
    </AbsoluteFill>
  );
};
