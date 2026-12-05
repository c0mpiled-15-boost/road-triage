import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { situationKey, situationOf } from "@road-triage/domain";
import type { CaseFacts, Decision, Situation } from "@road-triage/domain";
import type { SkillPort } from "@road-triage/triage";
import { z } from "zod";
import type { Llm } from "./llm.ts";

/** Urgency levels, least urgent first. Priority is the probability-weighted level, 0..100. */
const LEVELS = [
  {
    label: "defer",
    description: "harmless or likely a false positive; recheck within 90 days",
    hours: 2160,
  },
  { label: "routine", description: "repair within 30 days", hours: 720 },
  { label: "soon", description: "repair within 7 days", hours: 168 },
  { label: "urgent", description: "repair within 3 days", hours: 72 },
  { label: "immediate", description: "repair within 24 hours", hours: 24 },
] as const;

const AnswersSchema = z.object({
  answers: z.array(
    z.discriminatedUnion("type", [
      z.object({
        type: z.literal("score"),
        name: z.string().nullable(),
        confidence: z.number(),
        probabilities: z.array(z.object({ label: z.string(), probability: z.number() })),
      }),
      z.object({ type: z.literal("refusal"), name: z.string().nullable() }),
    ]),
  ),
});

const JudgementSchema = z.object({
  priority: z.number(),
  deadlineHours: z.number(),
  confidence: z.number(),
});
type Judgement = z.output<typeof JudgementSchema>;

/** Used only when the model refuses twice; counted so the report can show it. apps/web uses it too. */
export const FALLBACK: Judgement = { priority: 50, deadlineHours: 168, confidence: 0 };
const MAX_QUESTIONS = 400;
const VERSION = "decisions-v1";

const CLASS_NAMES = {
  D00: "longitudinal crack (D00)",
  D10: "transverse crack (D10)",
  D20: "alligator crack (D20)",
  D40: "pothole (D40)",
} as const;
const CONFIDENCE = { low: "below 0.5", mid: "0.5 to 0.8", high: "0.8 or above" } as const;

function describe(situation: Situation): string {
  return [
    `A ${CLASS_NAMES[situation.damageClass]}`,
    situation.emergencyRoute ? "on an emergency route" : "not on an emergency route",
    situation.nearSchool ? "near a school" : "not near a school",
    `traffic class ${situation.trafficClass} of 3`,
    `detector confidence ${CONFIDENCE[situation.confidenceBand]}`,
  ].join(", ");
}

/** Probability-weighted level → priority; the most likely level → deadline. */
function toJudgement(
  probabilities: ReadonlyArray<{ label: string; probability: number }>,
  confidence: number,
): Judgement | undefined {
  let total = 0;
  let weighted = 0;
  let best: { index: number; probability: number } | undefined;
  for (const { label, probability } of probabilities) {
    const index = LEVELS.findIndex((level) => level.label === label);
    if (index < 0) {
      continue;
    }
    total += probability;
    weighted += probability * index;
    if (best === undefined || probability > best.probability) {
      best = { index, probability };
    }
  }
  const level = best === undefined ? undefined : LEVELS[best.index];
  if (total <= 0 || level === undefined) {
    return undefined;
  }
  return {
    priority: Math.round((weighted / total / (LEVELS.length - 1)) * 100),
    deadlineHours: level.hours,
    confidence,
  };
}

interface SkillSettings {
  readonly model: string;
  readonly instructions: string;
  readonly cacheDir: string;
}

/** One cache file per model and instructions, so a changed skill never reuses stale answers. */
function cacheFileOf({ model, instructions, cacheDir }: SkillSettings): string {
  const version = createHash("sha256")
    .update(VERSION + model + instructions)
    .digest("hex")
    .slice(0, 16);
  return join(cacheDir, `skill-${version}.json`);
}

/**
 * What a skill with these settings has already answered, by situation key, without asking the
 * model: the desk judges with the same answers the factory replayed. Empty before any run.
 */
export function cachedJudgements(settings: SkillSettings): ReadonlyMap<string, Judgement> {
  const file = cacheFileOf(settings);
  const stored = existsSync(file)
    ? z.record(z.string(), JudgementSchema).parse(JSON.parse(readFileSync(file, "utf8")))
    : {};
  return new Map(Object.entries(stored));
}

/**
 * The LLM skill judges a situation (class × route × school × traffic × confidence band), not a case,
 * through the Decisions API: one score question per situation, all in a single request.
 * Answers are cached on disk, so every replay of every seed sees the same judgement.
 */
export class LlmSkill implements SkillPort {
  fallbacks = 0;
  private readonly llm: Llm;
  private readonly model: string;
  private readonly instructions: string;
  private readonly cacheFile: string;
  private readonly judged: Map<string, Judgement>;
  private readonly failed = new Set<string>();
  private queue: Promise<unknown> = Promise.resolve();

  constructor(options: { llm: Llm; model: string; instructions: string; cacheDir: string }) {
    this.llm = options.llm;
    this.model = options.model;
    this.instructions = options.instructions;
    this.cacheFile = cacheFileOf(options);
    this.judged = new Map(cachedJudgements(options));
  }

  /** Judges every situation up front instead of one call per newly seen situation. */
  prepare(situations: ReadonlyArray<Situation>): Promise<void> {
    return this.serialized(() => this.learn(situations));
  }

  /** Serialized so parallel episodes never ask about the same situation twice. */
  judge(cases: ReadonlyArray<CaseFacts>): Promise<ReadonlyArray<Decision>> {
    return this.serialized(() => this.judgeNow(cases));
  }

  private serialized<Result>(task: () => Promise<Result>): Promise<Result> {
    const run = this.queue.then(task);
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async learn(situations: ReadonlyArray<Situation>): Promise<void> {
    const unknown = new Map<string, Situation>();
    for (const situation of situations) {
      const key = situationKey(situation);
      if (!this.judged.has(key) && !this.failed.has(key)) {
        unknown.set(key, situation);
      }
    }
    if (unknown.size === 0) {
      return;
    }
    await this.ask(unknown);
    const missing = new Map([...unknown].filter(([key]) => !this.judged.has(key)));
    if (missing.size > 0) {
      await this.ask(missing);
    }
    for (const key of unknown.keys()) {
      if (!this.judged.has(key)) {
        this.failed.add(key);
        this.fallbacks += 1;
      }
    }
    writeFileSync(this.cacheFile, JSON.stringify(Object.fromEntries(this.judged), undefined, 1));
  }

  private async judgeNow(cases: ReadonlyArray<CaseFacts>): Promise<ReadonlyArray<Decision>> {
    await this.learn(cases.map(situationOf));
    return cases.map((facts) => {
      const { priority, deadlineHours } =
        this.judged.get(situationKey(situationOf(facts))) ?? FALLBACK;
      return { caseId: facts.caseId, priority, deadlineHours, origin: "llm", ruleId: undefined };
    });
  }

  private async ask(situations: ReadonlyMap<string, Situation>): Promise<void> {
    const entries = [...situations];
    for (let start = 0; start < entries.length; start += MAX_QUESTIONS) {
      const batch = entries.slice(start, start + MAX_QUESTIONS);
      const answer = await this.llm.decide({
        role: "skill",
        schema: AnswersSchema,
        params: {
          model: this.model,
          input: [
            { role: "developer", content: this.instructions },
            {
              role: "user",
              content: "Rate the urgency of each road-damage situation in the questions.",
            },
          ],
          questions: batch.map(([key, situation]) => ({
            type: "score",
            name: key,
            instructions: `${describe(situation)}. How urgently should a crew repair it?`,
            levels: LEVELS.map(({ label, description }) => ({ label, description })),
          })),
        },
      });
      for (const [index, item] of (answer?.answers ?? []).entries()) {
        const key = item.name ?? batch[index]?.[0];
        const judgement =
          item.type === "score" ? toJudgement(item.probabilities, item.confidence) : undefined;
        if (key !== undefined && situations.has(key) && judgement !== undefined) {
          this.judged.set(key, judgement);
        }
      }
    }
  }
}
