import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { EpisodeConfig } from "@road-triage/factory";
import { z } from "zod";
import { DATA_DIR, ROOT } from "./paths.ts";

const ConfigSchema = z.object({
  /** vision reads report photos; it falls back to the skill model when unset. */
  models: z.object({ skill: z.string(), analyst: z.string(), vision: z.string().optional() }),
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
  /** The monthly scheduled round starts on or after this day (Asia/Tokyo); 28 at most, so every month has it. */
  review: z.object({ dayOfMonth: z.number().int().min(1).max(28) }),
});

export type Config = z.infer<typeof ConfigSchema>;

export function loadConfig(): Config {
  return ConfigSchema.parse(JSON.parse(readFileSync(join(DATA_DIR, "config.json"), "utf8")));
}

export function loadPrompt(name: "skill" | "analyst"): string {
  return readFileSync(join(DATA_DIR, `${name}.md`), "utf8");
}

/** One simulated period per seed, with the world, length and crews from the config. */
export function episodesOf(config: Config, seeds: ReadonlyArray<number>): Array<EpisodeConfig> {
  return seeds.map((seed) => ({
    world: { ...config.world, seed },
    days: config.episode.days,
    crews: config.episode.crews,
  }));
}

/** First one set wins: a service-account key, then a regular API key under either common name. */
const API_KEY_VARIABLES = ["OPEN_AI_SERVICE_ACCOUNT", "OPEN_AI_API_KEY", "OPENAI_API_KEY"] as const;

/** Reads the OpenAI key from the environment, after loading .env at the repository root if present. */
export function loadApiKey(): string {
  const envFile = join(ROOT, ".env");
  if (existsSync(envFile)) {
    process.loadEnvFile(envFile);
  }
  const apiKey = API_KEY_VARIABLES.map((name) => process.env[name]).find(
    (value) => value !== undefined && value !== "",
  );
  if (apiKey === undefined) {
    throw new Error(
      `Set one of ${API_KEY_VARIABLES.join(", ")} (in the environment or .env at the repository root)`,
    );
  }
  return apiKey;
}
