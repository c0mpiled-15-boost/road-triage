// ナレーションと字幕の唯一のデータ。Prototype.tsx は音声の配置に、
// scripts/captions.ts は英語・日本語の .srt の書き出しに使う。
// duration は各 wav の実測秒。音声は本番の声（2026-12-05 収録の c0mpiled-voices.mov からセリフごとに切り出し）。
// faceFrom は顔映像（face/voices-face.mp4、収録と同じ時間軸）の何秒目からそのセリフか。文ごとの字幕の時間は、英文の長さで按分する。

export interface NarrationLine {
  /** 全体の開始秒 */
  readonly at: number;
  readonly file: string;
  /** 音声の長さ（秒） */
  readonly duration: number;
  /** 顔映像の何秒目からこのセリフか */
  readonly faceFrom: number;
  /** 文ごとの字幕。en と ja は同じ数にする */
  readonly en: ReadonlyArray<string>;
  readonly ja: ReadonlyArray<string>;
}

export const NARRATION: ReadonlyArray<NarrationLine> = [
  {
    at: 0.4,
    file: "audio/voice/a1.wav",
    duration: 5.66,
    faceFrom: 1.23,
    en: ["Japan's countryside is emptying.", "But the roads don't shrink, and every city hall must keep them safe."],
    ja: ["日本の地方では、人が減り続けています。", "それでも道路は減らず、市役所はその安全を守り続けなければなりません。"],
  },
  {
    at: 8.3,
    file: "audio/voice/b1.wav",
    duration: 4.62,
    faceFrom: 7.44,
    en: ["Phones and AI cameras now find damage automatically.", "But someone still has to decide —"],
    ja: ["スマートフォンや AI カメラが、損傷を自動で見つけるようになりました。", "それでも、誰かが決めなければなりません。"],
  },
  {
    at: 15.3,
    file: "audio/voice/b2.wav",
    duration: 1.11,
    faceFrom: 12.23,
    en: ["which one first?"],
    ja: ["どれを優先で直すべきか？"],
  },
  {
    at: 17.3,
    file: "audio/voice/c1.wav",
    duration: 4.55,
    faceFrom: 13.71,
    en: ["Civil engineering staff are down 26% since 1996."],
    ja: ["市区町村の土木部門の職員は、1996年から26%減りました。"],
  },
  {
    at: 24.2,
    file: "audio/voice/c2.wav",
    duration: 3.94,
    faceFrom: 18.58,
    en: ["One in four municipalities has no technical staff at all."],
    ja: ["4つに1つの市区町村には、技術系の職員が一人もいません。"],
  },
  {
    at: 28.4,
    file: "audio/voice/d1.wav",
    duration: 6.85,
    faceFrom: 23.12,
    en: [
      "Roads need triage, like an ER.",
      "Every choice must be explained to residents.",
      "And every town's rules are different.",
    ],
    ja: [
      "道路にも、救急外来のようなトリアージが必要です。",
      "どの判断も、住民に説明できなければなりません。",
      "そして、正しいルールは街ごとに違います。",
    ],
  },
  {
    at: 38.3,
    file: "audio/voice/f1.wav",
    duration: 6.8,
    faceFrom: 30.39,
    en: ["Right of Way is a Software Factory for road triage.", "It turns reports into today's work list."],
    ja: ["Right of Way は、道路のトリアージのための Software Factory です。", "通報を、今日の対応表に変えます。"],
  },
  {
    at: 45.7,
    file: "audio/voice/f2.wav",
    duration: 3.72,
    faceFrom: 37.64,
    en: ["When staff push back on the order, their feedback becomes a ticket."],
    ja: ["職員が順番に異議を出すと、そのフィードバックがチケットになります。"],
  },
  {
    at: 51.3,
    file: "audio/voice/f3.wav",
    duration: 5.69,
    faceFrom: 41.78,
    en: ["An AI agent proposes a new rule, and replays a month of roads to test it."],
    ja: ["AI エージェントが新しいルールを提案し、同じ1か月の道路を再現して検証します。"],
  },
  {
    at: 58.5,
    file: "audio/voice/f4.wav",
    duration: 5.11,
    faceFrom: 47.9,
    en: ["With the same crews and budget, the chief sees who gets fixed sooner, and who waits longer."],
    ja: ["同じ班数と予算のまま、誰が早く直り、誰が長く待つのかを、係長が確かめます。"],
  },
  {
    at: 64.4,
    file: "audio/voice/f4b.wav",
    duration: 3.38,
    faceFrom: 53.6,
    en: ["The chief decides whether that trade is fair."],
    ja: ["その入れ替わりが妥当かどうかは、係長が決めます。"],
  },
  {
    at: 68.3,
    file: "audio/voice/f5.wav",
    duration: 5.13,
    faceFrom: 57.36,
    en: ["Only after approval does tomorrow's list change.", "Rules that fail the test never reach the street."],
    ja: ["承認されて初めて、翌日の対応表が変わります。", "検証に通らないルールが、現場に出ることはありません。"],
  },
  {
    at: 74.6,
    file: "audio/voice/f6.wav",
    duration: 1.26,
    faceFrom: 65.6,
    en: ["Nothing shipped."],
    ja: ["現場には何も出ていません。"],
  },
  {
    at: 78.4,
    file: "audio/voice/g1.wav",
    duration: 3.2,
    faceFrom: 67.43,
    en: ["Every human judgment becomes a better rule for that town."],
    ja: ["人の判断の一つひとつが、その街のより良いルールになります。"],
  },
  {
    at: 82.8,
    file: "audio/voice/g2.wav",
    duration: 4.13,
    faceFrom: 71.13,
    en: ["Fewer people.", "Safer roads.", "Decisions you can explain."],
    ja: ["人は減っても。", "道路はより安全に。", "説明できる判断を。"],
  },
  {
    at: 87.0,
    file: "audio/voice/g3.wav",
    duration: 1.22,
    faceFrom: 75.53,
    en: ["Right of Way."],
    ja: ["Right of Way"],
  },
];
