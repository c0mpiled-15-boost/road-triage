import { appendFileSync, copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { damageClasses } from "@road-triage/domain";
import type { PeriodMetrics, Rule } from "@road-triage/domain";
import type { GateResult, RuleProposal } from "@road-triage/factory";
import { z } from "zod";
import { DATA_DIR, RUNS_DIR } from "../paths.ts";
import type { LlmUsage } from "./llm.ts";

const RuleSchema = z.object({
  id: z.string(),
  when: z.object({
    damageClass: z.enum(damageClasses).optional(),
    emergencyRoute: z.boolean().optional(),
    nearSchool: z.boolean().optional(),
    minTrafficClass: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
    minConfidence: z.number().optional(),
  }),
  then: z.object({ priority: z.number(), deadlineHours: z.number() }),
  origin: z.literal("loop"),
  approvedBy: z.enum(["human", "auto"]),
  rationale: z.string(),
});

const RULES_FILE = join(DATA_DIR, "rules.json");

export function loadRules(): ReadonlyArray<Rule> {
  return z.array(RuleSchema).parse(JSON.parse(readFileSync(RULES_FILE, "utf8")));
}

export function saveRules(rules: ReadonlyArray<Rule>): void {
  writeFileSync(RULES_FILE, `${JSON.stringify(rules, undefined, 2)}\n`);
}

/** One line of rounds.jsonl: everything the report needs, so it can be rebuilt from disk. */
export interface RoundRecord {
  readonly round: number;
  readonly rules: ReadonlyArray<Rule>;
  readonly holdout: PeriodMetrics;
  readonly proposals: ReadonlyArray<{
    readonly proposal: RuleProposal;
    readonly gate: GateResult;
    readonly adopted: boolean;
  }>;
  readonly llm: LlmUsage;
  readonly skillFallbacks: number;
}

/** runs/<runId>/round-N/ snapshots (rules, skill, metrics) plus an append-only rounds.jsonl. */
export class RunStore {
  readonly dir: string;

  constructor(runId: string) {
    this.dir = join(RUNS_DIR, runId);
    mkdirSync(this.dir, { recursive: true });
  }

  saveRound(record: RoundRecord): void {
    const roundDir = join(this.dir, `round-${record.round}`);
    mkdirSync(roundDir, { recursive: true });
    writeFileSync(join(roundDir, "rules.json"), JSON.stringify(record.rules, undefined, 2));
    writeFileSync(join(roundDir, "metrics.json"), JSON.stringify(record.holdout, undefined, 2));
    copyFileSync(join(DATA_DIR, "skill.md"), join(roundDir, "skill.md"));
    appendFileSync(join(this.dir, "rounds.jsonl"), `${JSON.stringify(record)}\n`);
  }

  write(name: string, content: string): string {
    const file = join(this.dir, name);
    writeFileSync(file, content);
    return file;
  }
}
