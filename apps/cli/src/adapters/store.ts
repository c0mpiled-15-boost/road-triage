import {
  appendFileSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { damageClasses } from "@road-triage/domain";
import type { PeriodMetrics, Rule, RuleCode } from "@road-triage/domain";
import { periodRelease, release, rollback } from "@road-triage/factory";
import type {
  GateResult,
  OperatingConditions,
  ProposalOutcome,
  Release,
  ReleaseApproval,
} from "@road-triage/factory";
import { z } from "zod";
import { DATA_DIR, RUNS_DIR } from "../paths.ts";
import { compileRuleCode } from "./code.ts";
import type { LlmUsage } from "./llm.ts";

/** A rule as stored: generated code is kept as its TypeScript source. */
export const RuleSchema = z.object({
  id: z.string(),
  when: z.object({
    damageClass: z.enum(damageClasses).optional(),
    emergencyRoute: z.boolean().optional(),
    nearSchool: z.boolean().optional(),
    minTrafficClass: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
    minConfidence: z.number().optional(),
    maxConfidence: z.number().optional(),
  }),
  then: z.object({ priority: z.number(), deadlineHours: z.number() }),
  origin: z.literal("loop"),
  approvedBy: z.enum(["human", "auto"]),
  rationale: z.string(),
  code: z.object({ source: z.string() }).optional(),
  tickets: z.array(z.number()).optional(),
});

/** Compiles a stored rule's code source, so the rule can run. JSON.stringify drops it again. */
export function withCode<T extends { readonly code?: { readonly source: string } | undefined }>(
  rule: T,
): Omit<T, "code"> & { readonly code?: RuleCode } {
  const { code, ...rest } = rule;
  return code === undefined ? rest : { ...rest, code: compileRuleCode(code.source) };
}

const RunnableRuleSchema = RuleSchema.transform(withCode);

const RULES_FILE = join(DATA_DIR, "rules.json");

export function loadRules(): ReadonlyArray<Rule> {
  return z.array(RunnableRuleSchema).parse(JSON.parse(readFileSync(RULES_FILE, "utf8")));
}

const RELEASES_FILE = join(DATA_DIR, "releases.jsonl");

const ReleaseSchema = z.object({
  version: z.number(),
  releasedAt: z.string(),
  effectiveFrom: z.string(),
  approvedBy: z.enum(["human", "auto"]),
  added: z.array(z.string()),
  removed: z.array(z.string()),
  rollbackTo: z.number().nullable(),
  // Period releases only; older lines have neither.
  effectiveUntil: z.string().optional(),
  revertTo: z.number().nullable().optional(),
  rules: z.array(RunnableRuleSchema),
}) satisfies z.ZodType<Release>;

/** data/releases.jsonl: every rule set ever put in force, oldest first. */
export function loadReleases(): ReadonlyArray<Release> {
  if (!existsSync(RELEASES_FILE)) {
    return [];
  }
  return readFileSync(RELEASES_FILE, "utf8")
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => ReleaseSchema.parse(JSON.parse(line)));
}

const pad = (value: number): string => String(value).padStart(2, "0");

/** A release approved now takes effect the next morning (local date), so today's crew plan stands. */
function approvedNow(approvedBy: "human" | "auto"): ReleaseApproval {
  const now = new Date();
  const morning = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return {
    releasedAt: now.toISOString(),
    effectiveFrom: `${morning.getFullYear()}-${pad(morning.getMonth() + 1)}-${pad(morning.getDate())}`,
    approvedBy,
  };
}

function publish(entry: Release | undefined): Release | undefined {
  if (entry !== undefined) {
    appendFileSync(RELEASES_FILE, `${JSON.stringify(entry)}\n`);
    writeFileSync(RULES_FILE, `${JSON.stringify(entry.rules, undefined, 2)}\n`);
  }
  return entry;
}

/** Records `rules` as the next release and writes them to data/rules.json; undefined if unchanged. */
export function releaseRules(
  rules: ReadonlyArray<Rule>,
  approvedBy: "human" | "auto",
): Release | undefined {
  return publish(release(loadReleases(), rules, approvedNow(approvedBy)));
}

/**
 * Records `rules` as a release for the conditions' period only. data/rules.json keeps the ordinary
 * rules, which the factory builds on and the app returns to when the period ends.
 */
export function releasePeriodRules(
  rules: ReadonlyArray<Rule>,
  conditions: OperatingConditions,
): Release | undefined {
  const approval = { ...approvedNow("human"), effectiveFrom: conditions.from };
  const entry = periodRelease(loadReleases(), rules, approval, conditions.until);
  if (entry !== undefined) {
    appendFileSync(RELEASES_FILE, `${JSON.stringify(entry)}\n`);
  }
  return entry;
}

/** Puts an earlier version's rules back in force as a new release; undefined if already in force. */
export function rollbackRules(version: number): Release | undefined {
  return publish(rollback(loadReleases(), version, approvedNow("human")));
}

const ReferenceImagesSchema = z.array(
  z.object({
    damageClass: z.enum(damageClasses),
    file: z.string(),
    source: z.string(),
    width: z.number(),
    height: z.number(),
    boxes: z.array(
      z.object({
        damageClass: z.string(),
        xmin: z.number(),
        ymin: z.number(),
        xmax: z.number(),
        ymax: z.number(),
      }),
    ),
  }),
);

/** A dataset photo of one damage class with its annotated boxes, inlined as a data URI. */
export type ReferenceImage = z.infer<typeof ReferenceImagesSchema>[number] & {
  readonly dataUri: string;
};

/** data/rdd2022: one RDD2022 photo per damage class (see the README there for the license). */
export function loadReferenceImages(): ReadonlyArray<ReferenceImage> {
  const dir = join(DATA_DIR, "rdd2022");
  return ReferenceImagesSchema.parse(
    JSON.parse(readFileSync(join(dir, "annotations.json"), "utf8")),
  ).map((image) => ({
    ...image,
    dataUri: `data:image/jpeg;base64,${readFileSync(join(dir, image.file)).toString("base64")}`,
  }));
}

/** One line of rounds.jsonl: everything the report needs, so it can be rebuilt from disk. */
export interface RoundRecord {
  readonly round: number;
  readonly rules: ReadonlyArray<Rule>;
  readonly holdout: PeriodMetrics;
  readonly proposals: ReadonlyArray<ProposalOutcome>;
  readonly llm: LlmUsage;
  readonly skillFallbacks: number;
}

const RepairPointSchema = z.object({
  day: z.number().nullable(),
  damageClass: z.enum(damageClasses),
  triage: z
    .object({
      confidence: z.number(),
      origin: z.enum(["rule", "llm", "guardrail"]),
      ruleId: z.string().nullable(),
      priority: z.number(),
      deadlineHours: z.number(),
    })
    .nullable(),
});

export const GateResultSchema = z.object({
  passed: z.boolean(),
  reasons: z.array(z.string()),
  baselineRisk: z.number(),
  candidateRisk: z.number(),
  candidateViolations: z.number(),
  shifts: z.object({
    sooner: z.number(),
    later: z.number(),
    soonerDays: z.number(),
    laterDays: z.number(),
    examples: z.array(
      z.object({
        seed: z.number(),
        damageId: z.string(),
        emergencyRoute: z.boolean(),
        nearSchool: z.boolean(),
        trafficClass: z.union([z.literal(1), z.literal(2), z.literal(3)]),
        openedDay: z.number(),
        before: RepairPointSchema,
        after: RepairPointSchema,
      }),
    ),
  }),
}) satisfies z.ZodType<GateResult>;

const RoundRecordSchema = z.object({
  round: z.number(),
  rules: z.array(RunnableRuleSchema),
  holdout: z.object({
    riskExpected: z.number(),
    repairCostYen: z.number(),
    deadlineViolations: z.number(),
    ruleDecidedRatio: z.number(),
    llmJudgedCases: z.number(),
    wastedTrips: z.number(),
    detectionsPerDay: z.number(),
  }),
  proposals: z.array(
    z.object({
      round: z.number(),
      proposal: RuleSchema.omit({ approvedBy: true }).transform(withCode),
      gate: GateResultSchema,
      adopted: z.boolean(),
    }),
  ),
  llm: z.object({
    calls: z.number(),
    decisionCalls: z.number(),
    cacheHits: z.number(),
    failures: z.number(),
    inputTokens: z.number(),
    outputTokens: z.number(),
    costUsd: z.number(),
  }),
  skillFallbacks: z.number(),
}) satisfies z.ZodType<RoundRecord>;

/** runs/<runId>/round-N/ snapshots (rules, skill, metrics) plus an append-only rounds.jsonl. */
export class RunStore {
  readonly runId: string;
  readonly dir: string;

  constructor(runId: string) {
    this.runId = runId;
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

  /** rounds.jsonl as saveRound wrote it. */
  readRounds(): ReadonlyArray<RoundRecord> {
    return readFileSync(join(this.dir, "rounds.jsonl"), "utf8")
      .split("\n")
      .filter((line) => line !== "")
      .map((line) => RoundRecordSchema.parse(JSON.parse(line)));
  }

  write(name: string, content: string): string {
    const file = join(this.dir, name);
    writeFileSync(file, content);
    return file;
  }
}
