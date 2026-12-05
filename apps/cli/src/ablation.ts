import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { allSituations } from "@road-triage/domain";
import type { Rule } from "@road-triage/domain";
import { evaluate, runRound } from "@road-triage/factory";
import type { ApprovalPort } from "@road-triage/factory";
import { z } from "zod";
import { LlmAnalyst } from "./adapters/analyst.ts";
import { Llm } from "./adapters/llm.ts";
import { LlmSkill } from "./adapters/skill.ts";
import { loadReleases } from "./adapters/store.ts";
import { episodesOf, loadApiKey, loadConfig, loadPrompt } from "./config.ts";
import { DATA_DIR, ROOT, RUNS_DIR } from "./paths.ts";

/** The analyst instructions under test. Replicates differ in nothing else. */
export const CONDITIONS = {
  A: join(DATA_DIR, "analyst.md"),
  B: join(ROOT, "tools", "ablation", "analyst.domain.md"),
  C: join(ROOT, "tools", "ablation", "analyst.minimal.md"),
  /** A without the fixed-priority heuristics (promote, demote, size, condition rules). */
  D: join(ROOT, "tools", "ablation", "analyst.scoring-only.md"),
} as const;
export type Condition = keyof typeof CONDITIONS;
const conditionNames = ["A", "B", "C", "D"] as const satisfies ReadonlyArray<Condition>;

/** One factory round from the first release (rules plus the LLM skill), and from no rules. */
const tasks = ["v1", "scratch"] as const;
export type Task = (typeof tasks)[number];
const REPLICATES = 3;
const PARALLEL = 3;

/**
 * Pre-registered before any replicate ran. A condition's score is the mean over tasks of the
 * median cut in held-out risk (percent) across its replicates. A condition with any guardrail
 * violation is out. The smallest text whose score is within this many points of the best is kept;
 * the larger texts are deleted.
 */
export const PRUNE_MARGIN_POINTS = 1;

export const ReplicateSchema = z.object({
  condition: z.enum(conditionNames),
  task: z.enum(tasks),
  replicate: z.number(),
  instructionsSha256: z.string(),
  instructionsBytes: z.number(),
  analystCalls: z.number(),
  analystCacheHits: z.number(),
  analystFailures: z.number(),
  skillCalls: z.number(),
  proposals: z.number(),
  adopted: z.number(),
  brokenCode: z.number(),
  violations: z.number(),
  riskBefore: z.number(),
  riskAfter: z.number(),
  cutPercent: z.number(),
  /** What the analyst proposed and what the gate said, for auditing failure modes. */
  details: z
    .array(
      z.object({
        when: z.record(z.string(), z.unknown()),
        priority: z.number(),
        code: z.string().nullable(),
        adopted: z.boolean(),
        reasons: z.array(z.string()),
        riskChangePercent: z.number(),
      }),
    )
    .optional(),
});
export type Replicate = z.infer<typeof ReplicateSchema>;

export interface ConditionScore {
  readonly condition: Condition;
  readonly bytes: number;
  readonly medians: Readonly<Record<Task, number>>;
  readonly score: number;
  readonly disqualified: boolean;
}

const median = (values: ReadonlyArray<number>): number => {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[middle] ?? Number.NaN)
    : ((sorted[middle - 1] ?? Number.NaN) + (sorted[middle] ?? Number.NaN)) / 2;
};

export interface Verdict {
  readonly scores: ReadonlyArray<ConditionScore>;
  readonly keep: Condition;
}

/** Applies the pre-registered prune rule. */
export function verdict(
  results: ReadonlyArray<Replicate>,
  bytes: Readonly<Record<Condition, number>>,
): Verdict {
  const ran = conditionNames.filter((condition) =>
    results.some((result) => result.condition === condition),
  );
  const scores = ran.map((condition): ConditionScore => {
    const mine = results.filter((result) => result.condition === condition);
    const cutsIn = (wanted: Task): Array<number> =>
      mine.flatMap(({ task, cutPercent }) => (task === wanted ? [cutPercent] : []));
    const medians = { v1: median(cutsIn("v1")), scratch: median(cutsIn("scratch")) };
    return {
      condition,
      bytes: bytes[condition],
      medians,
      score: (medians.v1 + medians.scratch) / 2,
      disqualified: mine.some(({ violations }) => violations > 0),
    };
  });
  const eligible = scores.filter(
    ({ disqualified, score }) => !disqualified && !Number.isNaN(score),
  );
  const best = Math.max(...eligible.map(({ score }) => score));
  const keep = eligible
    .filter(({ score }) => score >= best - PRUNE_MARGIN_POINTS)
    .toSorted((a, b) => a.bytes - b.bytes)[0];
  if (keep === undefined) {
    throw new Error("no condition qualified");
  }
  return { scores, keep: keep.condition };
}

const approveAll: ApprovalPort = { approve: async () => "auto" };

async function runReplicate(
  condition: Condition,
  task: Task,
  replicate: number,
  outFile: string,
): Promise<void> {
  const config = loadConfig();
  const apiKey = loadApiKey();
  const prices = config.pricesUsdPerMillionTokens;
  const instructions = readFileSync(CONDITIONS[condition], "utf8");
  // Skill answers come from the shared cache, so every condition is judged against the same table.
  const skillLlm = new Llm({ apiKey, runsDir: RUNS_DIR, prices });
  const skill = new LlmSkill({
    llm: skillLlm,
    model: config.models.skill,
    instructions: loadPrompt("skill"),
    cacheDir: join(RUNS_DIR, "cache"),
  });
  // A fresh cache per replicate, so no replicate reuses another one's analyst answer.
  const analystLlm = new Llm({
    apiKey,
    runsDir: mkdtempSync(join(tmpdir(), "road-triage-ablation-")),
    prices,
  });
  const releases = loadReleases();
  const first = releases.find(({ version }) => version === 1);
  if (first === undefined) {
    throw new Error("data/releases.jsonl has no v1");
  }
  const rules: ReadonlyArray<Rule> = task === "v1" ? first.rules : [];
  const analyst = new LlmAnalyst({
    llm: analystLlm,
    model: config.models.analyst,
    instructions,
    maxProposals: config.maxProposalsPerRound,
    minImprovement: config.minRiskImprovement,
    existingRules: releases.flatMap((entry) => entry.rules),
  });
  await skill.prepare(allSituations());
  const holdout = episodesOf(config, config.seeds.holdout);
  const before = await evaluate(holdout, rules, skill);
  const report = await runRound(
    {
      round: 1,
      rules,
      history: [],
      tickets: [],
      improvement: episodesOf(config, config.seeds.improvement),
      holdout,
      minImprovement: config.minRiskImprovement,
    },
    { skill, analyst, approval: approveAll },
  );
  const result: Replicate = {
    condition,
    task,
    replicate,
    instructionsSha256: createHash("sha256").update(instructions).digest("hex"),
    instructionsBytes: Buffer.byteLength(instructions),
    analystCalls: analystLlm.usage.calls,
    analystCacheHits: analystLlm.usage.cacheHits,
    analystFailures: analystLlm.usage.failures,
    skillCalls: skillLlm.usage.calls,
    proposals: report.proposals.length,
    adopted: report.proposals.filter(({ adopted }) => adopted).length,
    brokenCode: report.proposals.filter(({ gate }) =>
      gate.reasons.some((reason) => /^R\d+: code /.test(reason)),
    ).length,
    violations: report.holdout.deadlineViolations,
    riskBefore: before.riskExpected,
    riskAfter: report.holdout.riskExpected,
    cutPercent: (1 - report.holdout.riskExpected / before.riskExpected) * 100,
    details: report.proposals.map(({ proposal, gate, adopted }) => ({
      when: { ...proposal.when },
      priority: proposal.then.priority,
      code: proposal.code?.source ?? null,
      adopted,
      reasons: [...gate.reasons],
      riskChangePercent: (gate.candidateRisk / gate.baselineRisk - 1) * 100,
    })),
  };
  appendFileSync(outFile, `${JSON.stringify(result)}\n`);
}

function readResults(outFile: string): Array<Replicate> {
  return readFileSync(outFile, "utf8")
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => ReplicateSchema.parse(JSON.parse(line)));
}

function scorecard(outFile: string): string {
  const results = readResults(outFile);
  const bytes = {
    A: statSync(CONDITIONS.A).size,
    B: statSync(CONDITIONS.B).size,
    C: statSync(CONDITIONS.C).size,
    D: statSync(CONDITIONS.D).size,
  };
  const { scores, keep } = verdict(results, bytes);
  const lines = scores.map(
    ({ condition, medians, score, disqualified }) =>
      `${condition} ${String(bytes[condition]).padStart(5)} B | v1 median ${medians.v1.toFixed(2)}% | scratch median ${medians.scratch.toFixed(2)}% | score ${score.toFixed(2)}${disqualified ? " | disqualified" : ""}`,
  );
  const leaks = results.filter(
    ({ analystCalls, analystCacheHits }) => analystCalls !== 1 || analystCacheHits !== 0,
  );
  return [
    ...lines,
    `keep ${keep} (smallest within ${PRUNE_MARGIN_POINTS} point of the best)`,
    `replicates ${results.length}, analyst answers not fresh: ${leaks.length}`,
  ].join("\n");
}

/** Runs every replicate in its own process, PARALLEL at a time, then prints the scorecard. */
async function runAll(conditions: ReadonlyArray<Condition>): Promise<void> {
  const dir = join(RUNS_DIR, `ablation-${new Date().toISOString().replaceAll(/[:.]/g, "-")}`);
  mkdirSync(dir, { recursive: true });
  const outFile = join(dir, "results.jsonl");
  const jobs = Array.from({ length: REPLICATES }, (_, index) => index + 1).flatMap((replicate) =>
    tasks.flatMap((task) => conditions.map((condition) => ({ condition, task, replicate }))),
  );
  process.stdout.write(`ablation ${dir}: ${jobs.length} replicates\n`);
  const worker = async (): Promise<void> => {
    for (let job = jobs.shift(); job !== undefined; job = jobs.shift()) {
      const { condition, task, replicate } = job;
      const args = [import.meta.filename, "one", condition, task, String(replicate), outFile];
      const code = await new Promise<number | null>((resolve) => {
        spawn(process.execPath, args, { stdio: "inherit" }).on("close", resolve);
      });
      process.stdout.write(`${condition} ${task} #${replicate} exit ${String(code)}\n`);
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
  process.stdout.write(`${scorecard(outFile)}\n`);
}

if (import.meta.main) {
  const [command, ...args] = process.argv.slice(2);
  if (command === "all") {
    await runAll(args.length === 0 ? ["A", "B", "C"] : z.array(z.enum(conditionNames)).parse(args));
  } else if (command === "one") {
    const [condition, task, replicate, outFile] = args;
    await runReplicate(
      z.enum(conditionNames).parse(condition),
      z.enum(tasks).parse(task),
      Number(replicate),
      z.string().parse(outFile),
    );
  } else if (command === "score") {
    process.stdout.write(`${scorecard(z.string().parse(args[0]))}\n`);
  } else {
    process.stdout.write(
      "usage: node apps/cli/src/ablation.ts all [A B C D] | score <runs/ablation-*/results.jsonl>\n",
    );
  }
}
