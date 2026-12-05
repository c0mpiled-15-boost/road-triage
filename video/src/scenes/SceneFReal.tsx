import type React from "react";
import { AbsoluteFill, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from "remotion";
import { C, FONT, MONO, sec } from "../theme";
import { ease, Kicker } from "../ui";
import { FactoryDiagram } from "./FactoryDiagram";

// シーンF（実画面版）: 概略図のあと、録画したアプリの画面で流れを見せる。
// 尺: 40秒（全体の 0:38–1:18）。各カットの下に、どの画面かを明記する。
// 録画は docs/demo/video-assets/screens/clips/（2880px 幅、CSS 1440px の2倍）。
// 旧版（Remotion で描いた画面）は SceneF.tsx に残してある。

const CLIP_DIR = "screens/clips";
/** 録画のピクセル比（CSS 1px = 2px） */
const DPR = 2;

// 画面の枠
const WIN = { left: 192, top: 128, width: 1536, height: 864 } as const;

interface Cut {
  readonly file: string;
  /** 録画の何秒目から使うか */
  readonly from: number;
  /** 再生速度 */
  readonly rate: number;
  /** 録画のどこを枠に映すか（CSS px）。高さは枠の比率で決まる */
  readonly crop: { readonly x: number; readonly y: number; readonly w: number };
  /** 録画の横幅（px） */
  readonly srcWidth?: number;
  readonly label: string;
  readonly real: boolean;
}

/** 録画の一部を、枠いっぱいに切り抜いて映す */
const ClipWindow: React.FC<{ cut: Cut }> = ({ cut }) => {
  const frame = useCurrentFrame();
  const s = WIN.width / (cut.crop.w * DPR);
  const srcWidth = cut.srcWidth ?? 2880;
  return (
    <>
      <div
        style={{
          position: "absolute",
          left: WIN.left,
          top: WIN.top,
          width: WIN.width,
          height: WIN.height,
          borderRadius: 20,
          overflow: "hidden",
          background: C.white,
          border: `2px solid ${C.line}`,
          boxShadow: "0 30px 70px rgba(0,0,0,0.16)",
          opacity: ease(frame, 0, 6),
        }}
      >
        <OffthreadVideo
          src={staticFile(`${CLIP_DIR}/${cut.file}`)}
          startFrom={sec(cut.from)}
          playbackRate={cut.rate}
          muted
          style={{
            position: "absolute",
            left: -cut.crop.x * DPR * s,
            top: -cut.crop.y * DPR * s,
            width: srcWidth * s,
            maxWidth: "none",
          }}
        />
      </div>
      <div
        style={{
          position: "absolute",
          left: WIN.left,
          top: WIN.top + WIN.height + 22,
          display: "flex",
          alignItems: "center",
          gap: 14,
          fontFamily: FONT,
          fontSize: 24,
          color: C.asphaltLight,
          opacity: ease(frame, 4, 8),
        }}
      >
        <span
          style={{
            fontFamily: MONO,
            fontSize: 18,
            padding: "3px 10px",
            borderRadius: 8,
            background: cut.real ? C.ink : C.paper,
            color: cut.real ? C.paper : C.asphaltLight,
            border: `2px solid ${cut.real ? C.ink : C.line}`,
          }}
        >
          {cut.real ? "REAL RUN" : "UI PROTOTYPE"}
        </span>
        {cut.label}
      </div>
    </>
  );
};

interface Shot {
  readonly at: number;
  readonly len: number;
  readonly kicker: string;
  readonly cut: Cut;
}

// モックは左の約1000px に中身がある。ダッシュボードは左の約760px
const MOCK = { x: 0, y: 0, w: 1000 } as const;
// 実アプリ（1280×720 を2倍で録画）。左のメニューを外し、中身を枠いっぱいに
const WEB = { x: 280, y: 80, w: 1000 } as const;

const SHOTS: ReadonlyArray<Shot> = [
  // F2: 実アプリで異議を出す → チケット #15 → factory のラウンドが自動で始まる
  {
    at: 7,
    len: 2.6,
    kicker: "Staff feedback becomes a ticket",
    cut: {
      file: "web/f2-web-ticket.mp4",
      from: 12.5,
      rate: 2,
      crop: WEB,
      srcWidth: 2560,
      label: "Staff desk · “Dispute this decision” on a school-route crack",
      real: true,
    },
  },
  {
    at: 9.6,
    len: 3.4,
    kicker: "Staff feedback becomes a ticket",
    cut: {
      file: "web/f2-web-ticket.mp4",
      from: 18,
      rate: 3,
      crop: WEB,
      srcWidth: 2560,
      label: "Staff desk · ticket #15 filed, a factory round starts by itself",
      real: true,
    },
  },
  // F3: Mastra で factory-round を実行（analyze → replay → approve → adopt）
  {
    at: 13,
    len: 2.6,
    kicker: "AI agent proposes · code replays",
    cut: {
      file: "f3-mastra-run.mp4",
      from: 0.6,
      rate: 1,
      crop: { x: 230, y: 90, w: 1020 },
      srcWidth: 2880,
      label: "Mastra Studio · factory-round workflow (analyst model → replay gate → approval)",
      real: true,
    },
  },
  {
    at: 15.6,
    len: 4.4,
    kicker: "AI agent proposes · code replays",
    cut: {
      file: "f3-mastra-run.mp4",
      from: 3.2,
      rate: 8,
      crop: { x: 230, y: 90, w: 1020 },
      srcWidth: 2880,
      label: "Mastra Studio · one round in 31.7 s (shown 8× faster)",
      real: true,
    },
  },
  // F4: 同じ穴が27日目 → 6日目に（ダッシュボード）→ 係長の画面で早まる / 遅れる
  {
    at: 20,
    len: 4.5,
    kicker: "Same crews · same budget",
    cut: {
      file: "f4-dash-before-after.mp4",
      from: 0.6,
      rate: 1.2,
      crop: { x: 0, y: 0, w: 1150 },
      label: "Factory dashboard · one crack, before and after rule R002 (sample run)",
      real: true,
    },
  },
  {
    at: 24.5,
    len: 5.5,
    kicker: "Who gets fixed sooner · who waits longer",
    cut: {
      file: "f4-mock-tradeoff.mp4",
      from: 0.3,
      rate: 1.6,
      crop: MOCK,
      label: "Chief’s review · rule R004’s replay numbers from the sample run",
      real: false,
    },
  },
  // F5: 承認 → 翌朝の対応表が v2 に。検証に落ちたルールは出ない（Mastra の実行結果）
  {
    at: 30,
    len: 4.3,
    kicker: "A person approves",
    cut: {
      file: "f5-mock-approve.mp4",
      from: 0.4,
      rate: 1.4,
      crop: MOCK,
      label: "Chief approves → next morning’s board runs on v2",
      real: false,
    },
  },
  {
    at: 34.3,
    len: 5.7,
    kicker: "Failed rules never ship",
    cut: {
      file: "web/f4-web-verdicts.mp4",
      from: 6,
      rate: 1,
      crop: { x: 290, y: 20, w: 960 },
      srcWidth: 2560,
      label: "Tickets · the AI’s rule for ticket #15 failed replay (108.95 → 108.91) · current rules stay",
      real: true,
    },
  },
];

export const SCENE_F_REAL_DURATION = sec(40);

export const SceneFReal: React.FC = () => (
  <AbsoluteFill style={{ background: C.paper }}>
    <Sequence durationInFrames={sec(7)}>
      <FactoryDiagram />
    </Sequence>
    {SHOTS.map((shot) => (
      <Sequence key={`${shot.cut.file}-${shot.at}`} from={sec(shot.at)} durationInFrames={sec(shot.len)}>
        <AbsoluteFill style={{ background: C.paper }}>
          <Kicker text={shot.kicker} />
          <ClipWindow cut={shot.cut} />
        </AbsoluteFill>
      </Sequence>
    ))}
  </AbsoluteFill>
);
