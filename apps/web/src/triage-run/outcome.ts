import type { DeskTriage } from "@road-triage/cli";

/** What the Triage button gets back: the CLI log and the priorities or why there are none. */
export type TriageRun =
  | { readonly status: "done"; readonly log: ReadonlyArray<string>; readonly triage: DeskTriage }
  | { readonly status: "failed"; readonly log: ReadonlyArray<string>; readonly error: string };

/** How a finished child process ended, with its output split into lines. */
export interface Finished {
  readonly code: number | null;
  readonly signal: string | null;
  readonly stdout: ReadonlyArray<string>;
  readonly stderr: ReadonlyArray<string>;
}

/** Lines of stderr shown with a failure: enough for the error and the top of its stack. */
const STDERR_TAIL = 8;

export function linesOf(text: string): ReadonlyArray<string> {
  return text.split(/\r?\n/).filter((line) => line.trim() !== "");
}

/** Why the run failed, in a sentence the staff can read, then the end of stderr; null if it did not. */
export function failureOf({ code, signal, stderr }: Finished): string | null {
  if (code === 0) {
    return null;
  }
  const stop =
    signal === null
      ? `Triage exited with code ${code ?? "?"}.`
      : `Triage was stopped by ${signal}. It may have timed out.`;
  return [stop, ...stderr.slice(-STDERR_TAIL)].join("\n");
}
