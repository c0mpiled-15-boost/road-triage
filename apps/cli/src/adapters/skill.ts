import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { situationKey, situationOf } from "@road-triage/domain";
import type { CaseFacts, Decision, Situation } from "@road-triage/domain";
import type { SkillPort } from "@road-triage/triage";
import { z } from "zod";
import type { Llm } from "./llm.ts";

const JudgementsSchema = z.object({
  decisions: z.array(
    z.object({
      key: z.string(),
      priority: z.number(),
      deadlineHours: z.number(),
      reason: z.string(),
    }),
  ),
});

const StoredSchema = z.record(
  z.string(),
  z.object({ priority: z.number(), deadlineHours: z.number() }),
);

interface Judgement {
  readonly priority: number;
  readonly deadlineHours: number;
}

const BATCH_SIZE = 40;
/** Used only when the model fails twice; counted so the report can show it. */
const FALLBACK: Judgement = { priority: 50, deadlineHours: 168 };

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, Math.round(value)));

/**
 * The LLM skill judges a situation (class × route × school × traffic × confidence band), not a case.
 * One answer per situation is cached on disk, so every replay of every seed sees the same judgement.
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
    const version = createHash("sha256")
      .update(options.model + options.instructions)
      .digest("hex")
      .slice(0, 16);
    this.cacheFile = join(options.cacheDir, `skill-${version}.json`);
    const stored = existsSync(this.cacheFile)
      ? StoredSchema.parse(JSON.parse(readFileSync(this.cacheFile, "utf8")))
      : {};
    this.judged = new Map(Object.entries(stored));
  }

  /** Serialized so parallel episodes never ask about the same situation twice. */
  judge(cases: ReadonlyArray<CaseFacts>): Promise<ReadonlyArray<Decision>> {
    const run = this.queue.then(() => this.judgeNow(cases));
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async judgeNow(cases: ReadonlyArray<CaseFacts>): Promise<ReadonlyArray<Decision>> {
    const unknown = new Map<string, Situation>();
    for (const facts of cases) {
      const situation = situationOf(facts);
      const key = situationKey(situation);
      if (!this.judged.has(key) && !this.failed.has(key)) {
        unknown.set(key, situation);
      }
    }
    if (unknown.size > 0) {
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
    return cases.map((facts) => {
      const judgement = this.judged.get(situationKey(situationOf(facts))) ?? FALLBACK;
      return { caseId: facts.caseId, ...judgement, origin: "llm", ruleId: undefined };
    });
  }

  private async ask(situations: ReadonlyMap<string, Situation>): Promise<void> {
    const entries = [...situations];
    const batches = Array.from({ length: Math.ceil(entries.length / BATCH_SIZE) }, (_, index) =>
      entries.slice(index * BATCH_SIZE, (index + 1) * BATCH_SIZE),
    );
    const answers = await Promise.all(
      batches.map((batch) =>
        this.llm.structured({
          role: "skill",
          model: this.model,
          instructions: this.instructions,
          name: "triage_judgements",
          schema: JudgementsSchema,
          input: [
            "Judge every situation below. Return exactly one decision per key, copying the key verbatim.",
            JSON.stringify(batch.map(([key, situation]) => ({ key, ...situation }))),
          ].join("\n"),
        }),
      ),
    );
    for (const answer of answers) {
      for (const decision of answer?.decisions ?? []) {
        if (situations.has(decision.key)) {
          this.judged.set(decision.key, {
            priority: clamp(decision.priority, 0, 100),
            deadlineHours: clamp(decision.deadlineHours, 1, 24 * 90),
          });
        }
      }
    }
  }
}
