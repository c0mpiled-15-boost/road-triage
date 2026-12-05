import type React from "react";
import {
  AbsoluteFill,
  interpolate,
  Sequence,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { C, FONT, MONO, sec } from "../theme";
import { ease, Footnote, GREEN, Kicker, RED, Tag } from "../ui";

// シーンF: デモ（対応表 → フィードバックがチケットに → ルール案と再生検証 → 新旧比較 → 承認）
// 尺: 42秒（全体の 0:36–1:18）
// ルール R004・R007 と比較の例は docs/sample-run/rounds.jsonl の実データ。
// 職員のフィードバックからチケットを起こす部分は設計段階の流れを示す演出。

type By = "guardrail" | "rule" | "ai";

interface Row {
  readonly id: string;
  readonly damage: string;
  readonly where: string;
  readonly priority: number;
  readonly due: string;
  readonly by: By;
  readonly rule?: string;
}

const ROWS: Record<string, Row> = {
  a: {
    id: "a",
    damage: "Pothole",
    where: "Emergency route",
    priority: 100,
    due: "24 h",
    by: "guardrail",
  },
  b: {
    id: "b",
    damage: "Pothole",
    where: "Near a school",
    priority: 86,
    due: "3 days",
    by: "ai",
  },
  c: {
    id: "c",
    damage: "Longitudinal crack",
    where: "Busy road",
    priority: 43,
    due: "4 days",
    by: "rule",
    rule: "R002",
  },
  d: {
    id: "d",
    damage: "Alligator crack",
    where: "Residential",
    priority: 34,
    due: "7 days",
    by: "ai",
  },
  e: {
    id: "e",
    damage: "Transverse crack",
    where: "Busy road",
    priority: 28,
    due: "30 days",
    by: "ai",
  },
};
// R004 採用後の行
const E_AFTER: Row = {
  ...ROWS.e,
  priority: 44,
  due: "4 days",
  by: "rule",
  rule: "R004",
};

const TODAY = ["a", "b", "c", "d", "e"];
const TOMORROW = ["a", "b", "e", "c", "d"];

const ROW_H = 132;
const LIST_W = 1240;

const ByTag: React.FC<{ row: Row }> = ({ row }) => {
  if (row.by === "guardrail") {
    return <Tag text="Safety guardrail" color={RED} />;
  }
  if (row.by === "rule") {
    return <Tag text={`Rule ${row.rule ?? ""}`} color={C.orange} filled />;
  }
  return <Tag text="AI judgment" color={C.asphaltLight} />;
};

const RowView: React.FC<{ row: Row; rank: number; highlight: number }> = ({
  row,
  rank,
  highlight,
}) => (
  <div
    style={{
      height: ROW_H - 12,
      display: "flex",
      alignItems: "center",
      gap: 28,
      padding: "0 32px",
      borderRadius: 18,
      background: C.white,
      boxShadow: `0 0 0 ${highlight * 4}px ${C.orange}, 0 8px 20px rgba(0,0,0,0.06)`,
      fontFamily: FONT,
      color: C.ink,
    }}
  >
    <div style={{ width: 48, fontFamily: MONO, fontSize: 34, color: C.muted }}>
      {rank}
    </div>
    <div style={{ flex: 1 }}>
      <div style={{ fontSize: 34, fontWeight: 600 }}>{row.damage}</div>
      <div style={{ fontSize: 24, color: C.asphaltLight }}>{row.where}</div>
    </div>
    <div
      style={{ width: 140, fontFamily: MONO, fontSize: 34, textAlign: "right" }}
    >
      {row.priority}
    </div>
    <div
      style={{
        width: 150,
        fontSize: 28,
        color: C.asphaltLight,
        textAlign: "right",
      }}
    >
      {row.due}
    </div>
    <div style={{ width: 260, display: "flex", justifyContent: "flex-end" }}>
      <ByTag row={row} />
    </div>
  </div>
);

/** 対応表。from→to の並べ替えを t（0..1）で補間する */
const WorkList: React.FC<{
  title: string;
  from: ReadonlyArray<string>;
  to?: ReadonlyArray<string>;
  t?: number;
  highlightId?: string;
  highlight?: number;
  enterFrame?: number;
  left?: number;
  after?: boolean;
}> = ({
  title,
  from,
  to,
  t = 0,
  highlightId,
  highlight = 0,
  enterFrame,
  left = 96,
  after,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const order = to ?? from;
  return (
    <div style={{ position: "absolute", left, top: 190, width: LIST_W }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          fontFamily: FONT,
          fontSize: 26,
          color: C.muted,
          padding: "0 32px 14px",
        }}
      >
        <span style={{ fontWeight: 600, color: C.ink, fontSize: 30 }}>
          {title}
        </span>
        <span>priority · fix within · decided by</span>
      </div>
      <div style={{ position: "relative", height: ROW_H * from.length }}>
        {from.map((id) => {
          const a = from.indexOf(id);
          const b = order.indexOf(id);
          const pos = interpolate(t, [0, 1], [a, b]);
          const enter =
            enterFrame === undefined
              ? 1
              : spring({
                  frame: frame - enterFrame - a * 4,
                  fps,
                  config: { damping: 18 },
                });
          const row = after && id === "e" ? E_AFTER : ROWS[id];
          return (
            <div
              key={id}
              style={{
                position: "absolute",
                left: (1 - enter) * 120,
                right: 0,
                top: pos * ROW_H,
                opacity: enter,
                zIndex: id === highlightId ? 2 : 1,
              }}
            >
              <RowView
                row={row}
                rank={Math.round(pos) + 1}
                highlight={id === highlightId ? highlight : 0}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
};

// F1: 通報が対応表になる
const F1: React.FC = () => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: C.paper }}>
      <Kicker text="Right of Way · Software Factory for road triage" />
      <WorkList title="Today · 2 crews" from={TODAY} enterFrame={sec(0.6)} />
      <div
        style={{
          position: "absolute",
          right: 96,
          top: 300,
          width: 400,
          fontFamily: FONT,
          color: C.ink,
          opacity: ease(frame, sec(1.8)),
        }}
      >
        <div style={{ fontFamily: MONO, fontSize: 96, color: C.orange }}>
          134
        </div>
        <div style={{ fontSize: 34 }}>detections a day (sample run)</div>
        <div style={{ fontSize: 34, color: C.muted, marginTop: 24 }}>
          merged by damage, ranked by rules first, AI for the rest
        </div>
      </div>
      <Footnote text="Simulated city: 200 road segments, 2 crews, 30 days" />
    </AbsoluteFill>
  );
};

// F2: 職員のフィードバックがチケットになる
const F2: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const card = spring({
    frame: frame - sec(0.4),
    fps,
    config: { damping: 16 },
  });
  const toTicket = ease(frame, sec(3.0), 14);
  return (
    <AbsoluteFill style={{ background: C.paper }}>
      <Kicker text="Staff feedback becomes a ticket" />
      <WorkList
        title="Today · 2 crews"
        from={TODAY}
        highlightId="e"
        highlight={ease(frame, sec(0.2))}
      />
      {/* フィードバックのカード → チケットに縮む */}
      <div
        style={{
          position: "absolute",
          right: 80,
          top: interpolate(toTicket, [0, 1], [430, 200]),
          width: interpolate(toTicket, [0, 1], [500, 480]),
          padding: interpolate(toTicket, [0, 1], [32, 22]),
          borderRadius: 24,
          background:
            interpolate(toTicket, [0, 1], [0, 1]) > 0.5 ? C.ink : C.white,
          color: interpolate(toTicket, [0, 1], [0, 1]) > 0.5 ? C.paper : C.ink,
          transform: `translateX(${(1 - card) * 600}px)`,
          boxShadow: "0 24px 48px rgba(0,0,0,0.14)",
          fontFamily: FONT,
        }}
      >
        {toTicket < 0.5 ? (
          <>
            <div style={{ fontSize: 22, color: C.muted, marginBottom: 12 }}>
              Road staff · North office
            </div>
            <div style={{ fontSize: 34, fontWeight: 600, lineHeight: 1.3 }}>
              “Cracks on this busy road keep waiting, and they turn into
              potholes.”
            </div>
          </>
        ) : (
          <>
            <div
              style={{
                fontFamily: MONO,
                fontSize: 22,
                color: C.orange,
                marginBottom: 10,
              }}
            >
              TICKET · FEEDBACK
            </div>
            <div style={{ fontSize: 28, lineHeight: 1.35 }}>
              Target: transverse cracks, busy roads
              <br />
              Expect: fixed sooner
              <br />
              Cause: weighting (B)
            </div>
          </>
        )}
      </div>
    </AbsoluteFill>
  );
};

// F3: エージェントがルール案を作り、同じ1か月を再生検証する
const F3: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const card = spring({ frame, fps, config: { damping: 18 } });
  const result = ease(frame, sec(4.6), 12);
  const line: React.CSSProperties = {
    fontFamily: MONO,
    fontSize: 30,
    lineHeight: 1.6,
  };
  return (
    <AbsoluteFill style={{ background: C.paper }}>
      <Kicker text="AI agent proposes · code replays" />
      <div
        style={{
          position: "absolute",
          left: 96,
          top: 200,
          width: 800,
          padding: 44,
          borderRadius: 28,
          background: C.ink,
          color: C.paper,
          opacity: card,
          transform: `translateY(${(1 - card) * 60}px)`,
        }}
      >
        <div
          style={{
            fontFamily: FONT,
            fontSize: 26,
            color: C.muted,
            marginBottom: 18,
          }}
        >
          Proposed rule
        </div>
        <div
          style={{ ...line, color: C.orange, fontSize: 44, marginBottom: 12 }}
        >
          R004
        </div>
        <div style={line}>
          <span style={{ color: C.muted }}>WHEN</span> transverse crack (D10)
        </div>
        <div style={{ ...line, paddingLeft: 108 }}>traffic class 3</div>
        <div style={{ ...line, paddingLeft: 108 }}>
          not emergency route, not school
        </div>
        <div style={{ ...line, marginTop: 10 }}>
          <span style={{ color: C.muted }}>THEN</span>&nbsp;&nbsp;priority 28 →{" "}
          <span style={{ color: C.orange }}>44</span>
        </div>
        <div style={{ ...line, paddingLeft: 108 }}>fix within 4 days</div>
      </div>
      <div
        style={{
          position: "absolute",
          left: 1000,
          top: 200,
          width: 820,
          fontFamily: FONT,
        }}
      >
        <div
          style={{
            fontSize: 30,
            fontWeight: 600,
            color: C.ink,
            marginBottom: 22,
          }}
        >
          Replay the same month · 10 scenarios
        </div>
        {Array.from({ length: 10 }, (_, i) => {
          const p = interpolate(
            frame,
            [sec(0.8) + i * 5, sec(3.6) + i * 5],
            [0, 1],
            {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            },
          );
          return (
            <div
              key={i}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 18,
                marginBottom: 14,
              }}
            >
              <div
                style={{
                  width: 150,
                  fontFamily: MONO,
                  fontSize: 20,
                  color: C.muted,
                }}
              >
                scenario {i + 1}
              </div>
              <div
                style={{
                  flex: 1,
                  height: 16,
                  borderRadius: 8,
                  background: C.line,
                }}
              >
                <div
                  style={{
                    width: `${p * 100}%`,
                    height: "100%",
                    borderRadius: 8,
                    background: C.asphaltLight,
                  }}
                />
              </div>
              <div
                style={{
                  width: 90,
                  fontFamily: MONO,
                  fontSize: 20,
                  color: C.muted,
                  textAlign: "right",
                }}
              >
                day {Math.round(p * 30)}
              </div>
            </div>
          );
        })}
        <div
          style={{ display: "flex", gap: 40, marginTop: 30, opacity: result }}
        >
          <div>
            <div style={{ fontFamily: MONO, fontSize: 72, color: GREEN }}>
              −4.1%
            </div>
            <div style={{ fontSize: 26, color: C.asphaltLight }}>
              expected risk
            </div>
          </div>
          <div>
            <div style={{ fontFamily: MONO, fontSize: 72, color: C.ink }}>
              0
            </div>
            <div style={{ fontSize: 26, color: C.asphaltLight }}>
              guardrail violations
            </div>
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};

const ShiftRow: React.FC<{
  kind: "sooner" | "later";
  title: string;
  without: string;
  withRule: string;
  enterAt: number;
  dim: number;
  glow: number;
}> = ({ kind, title, without, withRule, enterAt, dim, glow }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const enter = spring({
    frame: frame - enterAt,
    fps,
    config: { damping: 18 },
  });
  const color = kind === "sooner" ? GREEN : RED;
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 36,
        padding: "34px 44px",
        marginBottom: 28,
        borderRadius: 26,
        background: C.white,
        borderLeft: `14px solid ${color}`,
        boxShadow: `0 0 0 ${glow * 5}px ${color}, 0 12px 28px rgba(0,0,0,0.07)`,
        opacity: enter * (1 - dim * 0.65),
        transform: `translateX(${(1 - enter) * -120}px)`,
        fontFamily: FONT,
        color: C.ink,
      }}
    >
      <div style={{ width: 190, fontFamily: MONO, fontSize: 34, color }}>
        {kind.toUpperCase()}
      </div>
      <div style={{ flex: 1, fontSize: 34, fontWeight: 600 }}>{title}</div>
      <div style={{ width: 420 }}>
        <div style={{ fontSize: 22, color: C.muted }}>Without the rule</div>
        <div style={{ fontSize: 30 }}>{without}</div>
      </div>
      <div style={{ width: 420 }}>
        <div style={{ fontSize: 22, color: C.muted }}>With the rule</div>
        <div style={{ fontSize: 30, fontWeight: 600, color }}>{withRule}</div>
      </div>
    </div>
  );
};

// F4: 新旧比較。早まる案件と待つ案件を見せ、待つ案件で止める
const F4: React.FC = () => {
  const frame = useCurrentFrame();
  const focusRed = ease(frame, sec(6.2), 15);
  return (
    <AbsoluteFill style={{ background: C.paper }}>
      <Kicker text="Same crews · same budget" />
      <div style={{ position: "absolute", left: 96, right: 96, top: 210 }}>
        <ShiftRow
          kind="sooner"
          title="Transverse crack · busy road · day 7"
          without="Not fixed this month, became a pothole"
          withRule="Fixed day 8"
          enterAt={sec(0.6)}
          dim={focusRed}
          glow={0}
        />
        <ShiftRow
          kind="later"
          title="Longitudinal crack · near a school · day 6"
          without="Fixed day 10"
          withRule="Fixed day 22, a pothole by then"
          enterAt={sec(2.8)}
          dim={0}
          glow={focusRed}
        />
        <div
          style={{
            display: "flex",
            gap: 70,
            marginTop: 26,
            fontFamily: FONT,
            fontSize: 34,
            color: C.ink,
            opacity: ease(frame, sec(4.6)) * (1 - focusRed * 0.6),
          }}
        >
          <span>
            <span style={{ fontFamily: MONO, color: GREEN }}>228</span> repairs
            sooner
          </span>
          <span>
            <span style={{ fontFamily: MONO, color: RED }}>562</span> repairs
            later
          </span>
        </div>
        <div
          style={{
            marginTop: 48,
            fontFamily: FONT,
            fontWeight: 800,
            fontSize: 62,
            letterSpacing: -1.5,
            color: C.ink,
            opacity: ease(frame, sec(8.0), 14),
          }}
        >
          Is this trade acceptable?{" "}
          <span style={{ color: C.orange }}>The chief decides.</span>
        </div>
      </div>
      <Footnote text="From a sample run: rule R004 replayed on 10 simulated months (docs/sample-run)" />
    </AbsoluteFill>
  );
};

// F5: 承認すると翌日の対応表が変わる。不合格の案は現場に出ない
const F5: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const click = frame >= sec(1.0);
  const cursor = ease(frame, 0, sec(0.9));
  const reorder = ease(frame, sec(1.6), sec(1.0));
  const reject = spring({
    frame: frame - sec(3.4),
    fps,
    config: { damping: 16 },
  });
  return (
    <AbsoluteFill style={{ background: C.paper }}>
      <Kicker text="A person approves" />
      <WorkList
        title={click ? "Tomorrow · Shiomino City" : "Today · Shiomino City"}
        from={TODAY}
        to={TOMORROW}
        t={reorder}
        highlightId="e"
        highlight={reorder}
        after={reorder > 0.5}
      />
      {/* 承認パネル */}
      <div
        style={{
          position: "absolute",
          right: 96,
          top: 200,
          width: 440,
          padding: 36,
          borderRadius: 26,
          background: C.white,
          boxShadow: "0 20px 44px rgba(0,0,0,0.10)",
          fontFamily: FONT,
          color: C.ink,
        }}
      >
        <div style={{ fontSize: 22, color: C.muted }}>Section chief</div>
        <div style={{ fontSize: 34, fontWeight: 600, margin: "8px 0 26px" }}>
          Adopt rule R004?
        </div>
        <div style={{ display: "flex", gap: 18 }}>
          <div
            style={{
              flex: 1,
              textAlign: "center",
              padding: "16px 0",
              borderRadius: 14,
              fontSize: 30,
              fontWeight: 600,
              background: click ? GREEN : C.white,
              color: click ? C.white : GREEN,
              border: `3px solid ${GREEN}`,
            }}
          >
            {click ? "Approved" : "Approve"}
          </div>
          <div
            style={{
              flex: 1,
              textAlign: "center",
              padding: "16px 0",
              borderRadius: 14,
              fontSize: 30,
              color: C.muted,
              border: `3px solid ${C.line}`,
            }}
          >
            Reject
          </div>
        </div>
      </div>
      {/* カーソル */}
      <div
        style={{
          position: "absolute",
          left: interpolate(cursor, [0, 1], [1500, 1600]),
          top: interpolate(cursor, [0, 1], [700, 400]),
          width: 0,
          height: 0,
          borderLeft: "18px solid transparent",
          borderRight: "18px solid transparent",
          borderBottom: `40px solid ${C.ink}`,
          transform: `rotate(-30deg) scale(${frame >= sec(1.0) && frame < sec(1.2) ? 0.85 : 1})`,
          opacity: 1 - ease(frame, sec(1.4), 8),
        }}
      />
      {/* 不合格の案 */}
      <div
        style={{
          position: "absolute",
          right: 96,
          top: 560,
          width: 440,
          padding: 32,
          borderRadius: 26,
          background: C.ink,
          color: C.paper,
          fontFamily: FONT,
          opacity: reject,
          transform: `translateY(${(1 - reject) * 80}px)`,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <span style={{ fontFamily: MONO, fontSize: 34 }}>R007</span>
          <span style={{ fontSize: 44, color: RED, fontWeight: 800 }}>✕</span>
        </div>
        <div style={{ fontSize: 26, lineHeight: 1.4, marginTop: 10 }}>
          Failed the replay: risk did not drop.
          <br />
          <span style={{ color: C.orange }}>Never reaches the street.</span>
        </div>
      </div>
    </AbsoluteFill>
  );
};

export const SCENE_F_DURATION = sec(42);

export const SceneF: React.FC = () => (
  <AbsoluteFill>
    <Sequence durationInFrames={sec(6)}>
      <F1 />
    </Sequence>
    <Sequence from={sec(6)} durationInFrames={sec(6)}>
      <F2 />
    </Sequence>
    <Sequence from={sec(12)} durationInFrames={sec(7)}>
      <F3 />
    </Sequence>
    <Sequence from={sec(19)} durationInFrames={sec(13)}>
      <F4 />
    </Sequence>
    <Sequence from={sec(32)} durationInFrames={sec(10)}>
      <F5 />
    </Sequence>
  </AbsoluteFill>
);
