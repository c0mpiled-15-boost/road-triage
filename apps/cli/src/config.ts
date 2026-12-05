import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { DATA_DIR } from "./paths.ts";

const ConfigSchema = z.object({
  models: z.object({ skill: z.string(), analyst: z.string() }),
  pricesUsdPerMillionTokens: z.record(
    z.string(),
    z.object({ input: z.number(), output: z.number() }),
  ),
  objective: z.object({ risk: z.number(), costPerMillionYen: z.number() }),
  episode: z.object({ days: z.number().int().positive(), crews: z.number().positive() }),
  world: z.object({
    segments: z.number().int().positive(),
    newDamagesPerDay: z.number().int().nonnegative(),
    detectionRate: z.number().min(0).max(1),
    duplicateRate: z.number().min(0).max(0.95),
    falsePositivesPerDay: z.number().int().nonnegative(),
  }),
  seeds: z.object({
    improvement: z.array(z.number().int()).min(1),
    holdout: z.array(z.number().int()).min(1),
  }),
  maxProposalsPerRound: z.number().int().positive(),
  /** Minimum relative risk reduction in replay for adoption (0.005 = 0.5%). */
  minRiskImprovement: z.number().min(0).max(1),
});

export type Config = z.infer<typeof ConfigSchema>;

export function loadConfig(): Config {
  return ConfigSchema.parse(JSON.parse(readFileSync(join(DATA_DIR, "config.json"), "utf8")));
}

export function loadPrompt(name: "skill" | "analyst"): string {
  return readFileSync(join(DATA_DIR, `${name}.md`), "utf8");
}
