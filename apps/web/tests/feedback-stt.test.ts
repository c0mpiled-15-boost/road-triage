import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vite-plus/test";
import { AUDIO_LIMIT_BYTES, audioOf } from "../src/feedback/input.ts";
import { parseTranscript, sttFailure, transcribe } from "../src/feedback/stt.ts";

let dir = "";
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "feedback-stt-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const clip = { bytes: new Uint8Array([1, 2, 3]), extension: "webm" } as const;

test("reads the text of a parakeet-mlx JSON transcript", () => {
  const json = JSON.stringify({
    text: " The pothole near the north school should come first. ",
    sentences: [{ text: "The pothole", start: 0, end: 1.2, duration: 1.2, confidence: 0.99 }],
  });
  expect(parseTranscript(json)).toEqual({
    status: "done",
    text: "The pothole near the north school should come first.",
  });
});

test("a silent recording, a missing text field or broken JSON is no transcript", () => {
  expect(parseTranscript(JSON.stringify({ text: "  ", sentences: [] })).status).toBe("failed");
  expect(parseTranscript(JSON.stringify({ sentences: [] })).status).toBe("failed");
  expect(parseTranscript("{").status).toBe("failed");
});

test("a failed run shows its error lines, not ffmpeg's banner", () => {
  const stdout = [
    "Error transcribing file junk.webm: Failed to load audio: ffmpeg version 9.0.2",
    "  built with clang version 21.1.8",
    " Error opening input: Invalid data found when processing input",
    "parakeet-tdt-0.6b-v3 transcription complete.",
  ];
  expect(sttFailure({ code: 0, signal: null, stdout, stderr: [] }).split("\n")).toEqual([
    "parakeet-mlx wrote no transcript (exit code 0).",
    stdout[0],
    stdout[2],
  ]);
  expect(sttFailure({ code: null, signal: "SIGTERM", stdout: [], stderr: [] })).toContain(
    "SIGTERM",
  );
});

test("a missing binary says how to install it", async () => {
  const result = await transcribe(clip, join(dir, "no-such-parakeet"));
  expect(result.status).toBe("failed");
  expect(result.status === "failed" && result.error).toContain("uv tool install parakeet-mlx");
});

test("a run that exits 0 without a transcript fails with parakeet's own error", async () => {
  // parakeet-mlx's behaviour on an unreadable file: an error on stdout, exit 0, no JSON written.
  const bin = join(dir, "fake-parakeet");
  writeFileSync(bin, '#!/bin/sh\necho "Error transcribing file $1: Failed to load audio"\n');
  chmodSync(bin, 0o755);
  const result = await transcribe(clip, bin);
  expect(result.status).toBe("failed");
  expect(result.status === "failed" && result.error).toContain("Failed to load audio");
});

test("hands the recording to the binary and reads the JSON it writes", async () => {
  const bin = join(dir, "echo-parakeet");
  const seen = join(dir, "seen");
  // Writes <output-dir>/<basename>.json as parakeet-mlx does, after copying what it was given.
  writeFileSync(
    bin,
    `#!/bin/sh\ncp "$1" "${seen}"\nbase=$(basename "$1")\n` +
      `printf '{"text": " heard it ", "sentences": []}' > "$5/\${base%.*}.json"\n`,
  );
  chmodSync(bin, 0o755);
  expect(await transcribe(clip, bin)).toEqual({ status: "done", text: "heard it" });
  expect([...readFileSync(seen)]).toEqual([1, 2, 3]);
});

function formOf(blob: Blob | null): FormData {
  const form = new FormData();
  if (blob !== null) {
    form.set("audio", blob, "feedback");
  }
  return form;
}

test("accepts what browsers record and keeps the container as the file type", async () => {
  const webm = await audioOf(
    formOf(new Blob([new Uint8Array([7])], { type: "audio/webm;codecs=opus" })),
  );
  expect(webm).toEqual({ kind: "valid", audio: { bytes: new Uint8Array([7]), extension: "webm" } });
  const safari = await audioOf(formOf(new Blob([new Uint8Array([7])], { type: "audio/mp4" })));
  expect(safari.kind === "valid" && safari.audio.extension).toBe("m4a");
});

test("refuses a missing, empty, oversized or non-audio upload", async () => {
  expect((await audioOf(formOf(null))).kind).toBe("invalid");
  expect((await audioOf(formOf(new Blob([], { type: "audio/webm" })))).kind).toBe("invalid");
  const big = new Blob([new Uint8Array(AUDIO_LIMIT_BYTES + 1)], { type: "audio/webm" });
  expect((await audioOf(formOf(big))).kind).toBe("invalid");
  const text = new Blob(["hello"], { type: "text/plain" });
  expect((await audioOf(formOf(text))).kind).toBe("invalid");
});

// The binary transcribe() runs, plus macOS `say` and ffmpeg to make the clip.
const tools = spawnSync("sh", [
  "-c",
  'command -v "$0" && command -v say && command -v ffmpeg',
  process.env.PARAKEET_BIN ?? "parakeet-mlx",
]);

test.skipIf(tools.status !== 0)(
  "transcribes a spoken WebM clip with the real parakeet-mlx",
  async () => {
    const aiff = join(dir, "clip.aiff");
    const webm = join(dir, "clip.webm");
    spawnSync("say", ["-o", aiff, "The pothole near the north school should come first."]);
    spawnSync("ffmpeg", ["-loglevel", "error", "-y", "-i", aiff, "-c:a", "libopus", webm]);
    const result = await transcribe({ bytes: readFileSync(webm), extension: "webm" });
    expect(result.status).toBe("done");
    expect(result.status === "done" && result.text.toLowerCase()).toContain("pothole");
  },
  120_000,
);
