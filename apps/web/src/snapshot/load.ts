import { readFileSync } from "node:fs";
import type { RunSnapshot } from "@road-triage/domain";
import { createServerFn } from "@tanstack/react-start";
import { RUN_DIR_VARIABLE, locate } from "./locate.ts";
import { RunSnapshotSchema } from "./schema.ts";

export type SnapshotResult =
  | { readonly kind: "ready"; readonly file: string; readonly snapshot: RunSnapshot }
  | { readonly kind: "missing"; readonly searched: string }
  /** Unreadable, half-written by the CLI, or from another contract version. */
  | { readonly kind: "invalid"; readonly file: string; readonly problem: string };

function parse(text: string) {
  try {
    return RunSnapshotSchema.safeParse(JSON.parse(text));
  } catch (error) {
    return { success: false as const, error };
  }
}

export const loadSnapshot = createServerFn({ method: "GET" }).handler(
  async (): Promise<SnapshotResult> => {
    const { file, searched } = locate(process.cwd(), process.env[RUN_DIR_VARIABLE]);
    if (file === undefined) {
      return { kind: "missing", searched };
    }
    const parsed = parse(readFileSync(file, "utf8"));
    return parsed.success
      ? { kind: "ready", file, snapshot: parsed.data }
      : { kind: "invalid", file, problem: String(parsed.error) };
  },
);
