import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import type { Finished } from "../triage-run/outcome.ts";
import { runCommand } from "../triage-run/run.ts";
import type { Audio, Transcription } from "./input.ts";

/** A warm run takes seconds; the first run downloads the 2.3 GB model, so allow for that. */
const TIMEOUT_MS = 15 * 60 * 1000;
const INSTALL = "Install it with `uv tool install parakeet-mlx`, or set PARAKEET_BIN to its path.";
/** Error lines shown with a failure: parakeet-mlx prints ffmpeg's whole banner before them. */
const ERROR_TAIL = 4;

/** The part of parakeet-mlx's `--output-format json` file the desk reads. */
const TranscriptSchema = z.object({ text: z.string() });

/** The transcript in a parakeet-mlx JSON file, or why it has none. */
export function parseTranscript(json: string): Transcription {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return { status: "failed", error: "parakeet-mlx wrote a transcript that is not JSON." };
  }
  const parsed = TranscriptSchema.safeParse(raw);
  if (!parsed.success) {
    return { status: "failed", error: "parakeet-mlx wrote a transcript with no text field." };
  }
  const text = parsed.data.text.trim();
  return text === ""
    ? { status: "failed", error: "No speech was heard in the recording. Record again." }
    : { status: "done", text };
}

/**
 * Why a run wrote no transcript. parakeet-mlx exits 0 even when it cannot read a file, so the
 * missing JSON is the failure and its own "Error ..." lines on stdout are the reason.
 */
export function sttFailure({ code, signal, stdout, stderr }: Finished): string {
  const stop =
    signal === null
      ? `parakeet-mlx wrote no transcript (exit code ${code ?? "?"}).`
      : `parakeet-mlx was stopped by ${signal} (it may have timed out).`;
  const errors = [...stdout, ...stderr].filter((line) => /\berror\b/i.test(line));
  return [stop, ...errors.slice(-ERROR_TAIL)].join("\n");
}

function isMissing(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

/** Server only: transcribe one recording with NVIDIA Parakeet on this machine. */
export async function transcribe(
  audio: Audio,
  bin = process.env.PARAKEET_BIN ?? "parakeet-mlx",
): Promise<Transcription> {
  const dir = await mkdtemp(join(tmpdir(), "road-triage-feedback-"));
  try {
    const clip = join(dir, `feedback.${audio.extension}`);
    await writeFile(clip, audio.bytes);
    let finished: Finished;
    try {
      finished = await runCommand(bin, [clip, "--output-format", "json", "--output-dir", dir], {
        cwd: dir,
        timeoutMs: TIMEOUT_MS,
      });
    } catch (error) {
      return isMissing(error)
        ? {
            status: "failed",
            error: `parakeet-mlx is not installed (looked for "${bin}"). ${INSTALL}`,
          }
        : { status: "failed", error: `parakeet-mlx could not start: ${String(error)}` };
    }
    const transcript = join(dir, "feedback.json");
    return finished.code === 0 && existsSync(transcript)
      ? parseTranscript(await readFile(transcript, "utf8"))
      : { status: "failed", error: sttFailure(finished) };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
