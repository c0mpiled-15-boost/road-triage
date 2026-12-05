import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { z } from "zod";
import { RUNS_DIR } from "../paths.ts";

/** The last month the factory's monthly review handled, e.g. {"month": "2026-12"}. */
export const SCHEDULE_FILE = join(RUNS_DIR, "schedule.json");

const ScheduleSchema = z.object({ month: z.string() });

/** The last month handled, or null before the Mastra server first started. */
export function loadScheduleMonth(file = SCHEDULE_FILE): string | null {
  return existsSync(file)
    ? ScheduleSchema.parse(JSON.parse(readFileSync(file, "utf8"))).month
    : null;
}

export function saveScheduleMonth(month: string, file = SCHEDULE_FILE): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify({ month }, undefined, 2)}\n`);
}
