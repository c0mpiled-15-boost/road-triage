// 英語・日本語の字幕ファイル（.srt）を runs/video/ に書き出す。
// 実行: cd video && pnpm run captions
import { mkdirSync, writeFileSync } from "node:fs";
import { NARRATION } from "../src/narration.ts";

type Lang = "en" | "ja";

interface Cue {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

// 1本の音声を文ごとに分け、英文の長さで時間を按分する
function cues(lang: Lang): Array<Cue> {
  return NARRATION.flatMap((line) => {
    if (line.en.length !== line.ja.length) {
      throw new Error(`${line.file}: en と ja の文の数が違う`);
    }
    const total = line.en.reduce((sum, s) => sum + s.length, 0);
    let t = line.at;
    return line[lang].map((text, i) => {
      const len = (line.en[i].length / total) * line.duration;
      const cue = { start: t, end: t + len, text };
      t += len;
      return cue;
    });
  });
}

function stamp(seconds: number): string {
  const ms = Math.round(seconds * 1000);
  const pad = (n: number, w = 2): string => String(n).padStart(w, "0");
  return `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)},${pad(ms % 1000, 3)}`;
}

function srt(lang: Lang): string {
  const list = cues(lang);
  return list
    .map((cue, i) => {
      // 読み終える余裕として0.3秒残す。ただし次の字幕とは重ねない
      const next = list[i + 1]?.start ?? Number.POSITIVE_INFINITY;
      const end = Math.min(cue.end + 0.3, next);
      return `${i + 1}\n${stamp(cue.start)} --> ${stamp(end)}\n${cue.text}\n`;
    })
    .join("\n");
}

const outDir = new URL("../../runs/video/", import.meta.url);
mkdirSync(outDir, { recursive: true });
for (const lang of ["en", "ja"] as const) {
  const file = new URL(`prototype.${lang}.srt`, outDir);
  writeFileSync(file, srt(lang));
  process.stdout.write(`${file.pathname}\n`);
}
