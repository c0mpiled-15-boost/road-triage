// ナレーション台本（docs/demo/pitch-90s-script.md）を narration.ts から書き出す。
// 実行: cd video && pnpm run script
import { writeFileSync } from "node:fs";
import { NARRATION } from "../src/narration.ts";

const scenes: Array<[number, string, string]> = [
  [0, "A", "Hook — fewer people, same roads"],
  [8, "B", "Shift — finding is automated, deciding is not"],
  [17, "C", "Bottleneck — the people who decide are disappearing"],
  [28, "D", "Why it's hard — triage, explaining, different rules"],
  [38, "F", "Demo — the Software Factory"],
  [78, "G", "Close"],
];
const END = 90;
const tc = (s: number): string => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;
const words = (t: string): number => t.split(/\s+/).filter(Boolean).length;

let out = "";
out += "# 90秒ピッチ動画 ナレーション台本\n\n";
out += "`video/src/narration.ts` から書き出したもの。時刻と文面を変えるときは narration.ts を直し、この台本を作り直す。\n\n";
out += "- **開始**: 動画の中でそのセリフが始まる時刻\n";
out += "- **使える長さ**: 次のセリフが始まるまでの秒数。収録はこれより短く収める\n";
out += "- **仮音声**: 今入っている macOS の仮ナレーションの長さ（目安）\n\n";
let total = 0;
for (const [i, line] of NARRATION.entries()) {
  const scene = [...scenes].reverse().find(([at]) => line.at >= at);
  const prevScene = i === 0 ? undefined : [...scenes].reverse().find(([at]) => NARRATION[i - 1].at >= at);
  if (scene && scene !== prevScene) out += `## ${scene[1]}. ${scene[2]}\n\n`;
  const next = NARRATION[i + 1]?.at ?? END;
  const en = line.en.join(" ");
  total += words(en);
  out += `**${tc(line.at)}** · 使える長さ ${(next - line.at).toFixed(1)}秒 · 仮音声 ${line.duration.toFixed(1)}秒 · ${words(en)}語\n\n`;
  out += `> ${en}\n\n`;
  out += `訳: ${line.ja.join("")}\n\n`;
}
out += `---\n\n英語の総語数: ${total}語（1分150語の速さで約${Math.round((total / 150) * 60)}秒）。残りは無音の間とデモの山場で止める時間。\n`;
const file = new URL("../../docs/demo/pitch-90s-script.md", import.meta.url);
writeFileSync(file, out);
process.stdout.write(`${file.pathname}\n`);
