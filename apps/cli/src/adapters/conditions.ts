import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { OperatingConditions } from "@road-triage/factory";
import { z } from "zod";
import { RUNS_DIR } from "../paths.ts";

/** runs/desk/ is ignored by git: the conditions a section chief entered, oldest first. */
export const CONDITIONS_FILE = join(RUNS_DIR, "desk", "conditions.json");

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u);

export const ConditionsSchema = z
  .object({
    crews: z.number().int().min(1).max(10),
    damageMultiplier: z.number().positive().max(10),
    from: date,
    until: date,
    note: z.string().trim().max(500),
  })
  .refine(({ from, until }) => from <= until, {
    message: "the period ends before it starts",
  }) satisfies z.ZodType<OperatingConditions>;

const SavedConditionsSchema = z.array(
  z.object({ savedAt: z.string(), conditions: ConditionsSchema }),
);
export type SavedConditions = z.infer<typeof SavedConditionsSchema>[number];

export function loadConditions(): ReadonlyArray<SavedConditions> {
  if (!existsSync(CONDITIONS_FILE)) {
    return [];
  }
  return SavedConditionsSchema.parse(JSON.parse(readFileSync(CONDITIONS_FILE, "utf8")));
}

/** Appends the conditions to runs/desk/conditions.json. */
export function saveConditions(conditions: OperatingConditions): SavedConditions {
  const saved = { savedAt: new Date().toISOString(), conditions };
  mkdirSync(dirname(CONDITIONS_FILE), { recursive: true });
  writeFileSync(CONDITIONS_FILE, `${JSON.stringify([...loadConditions(), saved], undefined, 2)}\n`);
  return saved;
}
