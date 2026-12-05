// ナレーションと字幕の唯一のデータ。Prototype.tsx は音声の配置に、
// scripts/captions.ts は英語・日本語の .srt の書き出しに使う。
// duration は各 wav の実測秒。文ごとの字幕の時間は、英文の長さで按分する。

export interface NarrationLine {
  /** 全体の開始秒 */
  readonly at: number;
  readonly file: string;
  /** 音声の長さ（秒） */
  readonly duration: number;
  /** 文ごとの字幕。en と ja は同じ数にする */
  readonly en: ReadonlyArray<string>;
  readonly ja: ReadonlyArray<string>;
}

export const NARRATION: ReadonlyArray<NarrationLine> = [
  {
    at: 0.4,
    file: "audio/a1.wav",
    duration: 6.04,
    en: ["Japan's countryside is emptying.", "But the roads don't shrink, and every city hall must keep them safe."],
    ja: ["日本の地方では、人が減り続けています。", "それでも道路は減らず、市役所はその安全を守り続けなければなりません。"],
  },
  {
    at: 8.3,
    file: "audio/b1.wav",
    duration: 5.25,
    en: ["Phones and AI cameras now find damage automatically.", "But someone still has to decide —"],
    ja: ["スマートフォンや AI カメラが、損傷を自動で見つけるようになりました。", "それでも、誰かが決めなければなりません。"],
  },
  {
    at: 15.3,
    file: "audio/b2.wav",
    duration: 1.3,
    en: ["which one first?"],
    ja: ["どれから直すのか。"],
  },
  {
    at: 17.3,
    file: "audio/c1.wav",
    duration: 6.51,
    en: ["And those people are disappearing.", "Civil engineering staff are down 26% since 1996."],
    ja: ["その「決める人」が減っています。", "市区町村の土木部門の職員は、1996年から26%減りました。"],
  },
  {
    at: 23.85,
    file: "audio/c2.wav",
    duration: 3.54,
    en: ["One in four municipalities has no technical staff at all."],
    ja: ["4つに1つの市区町村には、技術系の職員が一人もいません。"],
  },
  {
    at: 27.4,
    file: "audio/d1.wav",
    duration: 6.4,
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
    at: 36.3,
    file: "audio/f1.wav",
    duration: 5.49,
    en: ["Right of Way is a Software Factory for road triage.", "It turns reports into today's work list."],
    ja: ["Right of Way は、道路のトリアージのための Software Factory です。", "通報を、今日の対応表に変えます。"],
  },
  {
    at: 42.3,
    file: "audio/f2.wav",
    duration: 3.91,
    en: ["When staff push back on the order, their feedback becomes a ticket."],
    ja: ["職員が順番に異議を出すと、そのフィードバックがチケットになります。"],
  },
  {
    at: 48.3,
    file: "audio/f3.wav",
    duration: 4.37,
    en: ["An AI agent proposes a new rule, and replays a month of roads to test it."],
    ja: ["AI エージェントが新しいルールを提案し、同じ1か月の道路を再現して検証します。"],
  },
  {
    at: 55.5,
    file: "audio/f4.wav",
    duration: 5.1,
    en: ["With the same crews and budget, the chief sees who gets fixed sooner, and who waits longer."],
    ja: ["同じ班数と予算のまま、誰が早く直り、誰が長く待つのかを、係長が確かめます。"],
  },
  {
    at: 68.3,
    file: "audio/f5.wav",
    duration: 5.54,
    en: ["Only after approval does tomorrow's list change.", "Rules that fail the test never reach the street."],
    ja: ["承認されて初めて、翌日の対応表が変わります。", "検証に通らないルールが、現場に出ることはありません。"],
  },
  {
    at: 78.4,
    file: "audio/g1.wav",
    duration: 3.13,
    en: ["Every human judgment becomes a better rule for that town."],
    ja: ["人の判断の一つひとつが、その街のより良いルールになります。"],
  },
  {
    at: 82.3,
    file: "audio/g2.wav",
    duration: 3.91,
    en: ["Fewer people.", "Safer roads.", "Decisions you can explain."],
    ja: ["人は減っても。", "道路はより安全に。", "説明できる判断を。"],
  },
  {
    at: 87.0,
    file: "audio/g3.wav",
    duration: 1.06,
    en: ["Right of Way."],
    ja: ["Right of Way"],
  },
];
