import { spawn } from "node:child_process";
import { join } from "node:path";
import { DATA_DIR, ROOT, loadTriage, saveReports } from "@road-triage/cli";
import type { DeskReport, DeskTriage } from "@road-triage/cli";
import type { Inquiry } from "../inbox/inquiry.ts";
import { uploadedPhotoPath } from "../inbox/photo-path.server.ts";
import { fileTriaged, loadInbox } from "../inbox/store.ts";
import { failureOf, linesOf } from "./outcome.ts";
import type { Finished, TriageRun } from "./outcome.ts";

const RDD_DIR = join(DATA_DIR, "rdd2022");
const CLI = ["apps/cli/src/cli.ts", "triage"];
/** One vision call per photo; well past that means the API is hanging, not working. */
const TIMEOUT_MS = 5 * 60 * 1000;

/**
 * Every inquiry as the reports `triage` reads: the new ones and those already filed, so today's
 * ranking covers every open case. Photos already read come back from the model cache.
 */
export function openReports(
  inquiries: ReadonlyArray<Inquiry>,
  rddDir: string,
): ReadonlyArray<DeskReport> {
  return inquiries.map((inquiry) => deskReportOf(inquiry, rddDir));
}

function deskReportOf(
  { id, place, text, photo, referenceFile }: Inquiry,
  rddDir: string,
): DeskReport {
  const referencePath = referenceFile === null ? null : join(rddDir, referenceFile);
  return {
    id: String(id),
    place,
    text,
    photoFile: photo === null ? referencePath : uploadedPhotoPath(id, photo),
  };
}

/** Runs a command to the end and keeps its output; never rejects on a non-zero exit. */
export function runCommand(
  command: string,
  args: ReadonlyArray<string>,
  options: { readonly cwd: string; readonly timeoutMs: number },
): Promise<Finished> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: options.cwd, timeout: options.timeoutMs });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => (stdout += chunk));
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => (stderr += chunk));
    child.on("error", reject);
    child.on("close", (code, signal) =>
      resolve({ code, signal, stdout: linesOf(stdout), stderr: linesOf(stderr) }),
    );
  });
}

async function runOnce(): Promise<TriageRun> {
  saveReports(openReports(loadInbox().inquiries, RDD_DIR));
  const finished = await runCommand(process.execPath, CLI, { cwd: ROOT, timeoutMs: TIMEOUT_MS });
  const error = failureOf(finished);
  if (error !== null) {
    return { status: "failed", log: finished.stdout, error };
  }
  try {
    const triage = loadTriage();
    if (triage === undefined) {
      return { status: "failed", log: finished.stdout, error: "triage.json is missing." };
    }
    fileTriaged(triage.cases);
    return { status: "done", log: finished.stdout, triage };
  } catch (error_) {
    // A triage.json the desk cannot read: keep the CLI log so staff can see what ran.
    return {
      status: "failed",
      log: finished.stdout,
      error: `Could not read triage.json: ${String(error_)}`,
    };
  }
}

let running: Promise<TriageRun> | undefined;

/** Server only: triage the pending reports; a second press while one runs waits for the same run. */
export function triagePending(): Promise<TriageRun> {
  running ??= runOnce().finally(() => {
    running = undefined;
  });
  return running;
}

/** Server only: the last triage, or null before the first. */
export function lastTriage(): DeskTriage | null {
  return loadTriage() ?? null;
}
