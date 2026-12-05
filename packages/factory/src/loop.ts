import type { PeriodMetrics, Rule } from "@road-triage/domain";
import type { SkillPort } from "@road-triage/triage";
import { runEpisode } from "./episode.ts";
import type { EpisodeConfig } from "./episode.ts";
import { summarizeByPriority, summarizeBySituation } from "./analysis.ts";
import { gate } from "./gate.ts";
import type { AnalystPort, ApprovalPort, ProposalOutcome } from "./ports.ts";

export interface RoundReport {
  readonly round: number;
  readonly rules: ReadonlyArray<Rule>;
  /** Reported on held-out seeds that never influence adoption. */
  readonly holdout: PeriodMetrics;
  readonly proposals: ReadonlyArray<ProposalOutcome>;
}

export interface LoopDeps {
  readonly skill: SkillPort;
  readonly analyst: AnalystPort;
  readonly approval: ApprovalPort;
}

export interface RoundInput {
  readonly round: number;
  readonly rules: ReadonlyArray<Rule>;
  /** Earlier proposals with their replay results. */
  readonly history: ReadonlyArray<ProposalOutcome>;
  /** Seeds the gate replays to decide adoption. */
  readonly improvement: ReadonlyArray<EpisodeConfig>;
  /** Seeds used only to report; never influence adoption. */
  readonly holdout: ReadonlyArray<EpisodeConfig>;
  /** Minimum relative risk reduction a proposal must show in replay (e.g. 0.005 = 0.5%). */
  readonly minImprovement: number;
}

/** One factory round: run, analyse, gate on improvement seeds, ask a person, adopt, report on holdout. */
export async function runRound(input: RoundInput, deps: LoopDeps): Promise<RoundReport> {
  const { round, rules, history, improvement, holdout, minImprovement } = input;
  const [first] = improvement;
  if (first === undefined) {
    throw new Error("at least one improvement seed is required");
  }
  const result = await runEpisode(first, rules, deps.skill);
  const proposals = await deps.analyst.propose({
    rules,
    metrics: result.metrics,
    situations: summarizeBySituation(result.records).slice(0, 25),
    priorityBands: summarizeByPriority(result.records),
    history,
  });

  const adoptedRules = [...rules];
  const outcomes: Array<ProposalOutcome> = [];
  for (const proposal of proposals) {
    const trial: Rule = { ...proposal, approvedBy: "auto" };
    const verdict = await gate(
      improvement,
      adoptedRules,
      [...adoptedRules, trial],
      deps.skill,
      minImprovement,
    );
    const approvedBy = verdict.passed ? await deps.approval.approve(proposal, verdict) : undefined;
    if (approvedBy !== undefined) {
      adoptedRules.push({ ...proposal, approvedBy });
    }
    outcomes.push({ round, proposal, gate: verdict, adopted: approvedBy !== undefined });
  }

  return {
    round,
    rules: adoptedRules,
    holdout: await evaluate(holdout, adoptedRules, deps.skill),
    proposals: outcomes,
  };
}

/** Mean metrics over several seeds under one rule set. */
export async function evaluate(
  configs: ReadonlyArray<EpisodeConfig>,
  rules: ReadonlyArray<Rule>,
  skill: SkillPort,
): Promise<PeriodMetrics> {
  const runs = await Promise.all(configs.map((config) => runEpisode(config, rules, skill)));
  return meanMetrics(runs.map((run) => run.metrics));
}

function meanMetrics(runs: ReadonlyArray<PeriodMetrics>): PeriodMetrics {
  const mean = (pick: (metrics: PeriodMetrics) => number): number =>
    runs.length === 0 ? 0 : runs.reduce((sum, run) => sum + pick(run), 0) / runs.length;
  return {
    riskExpected: mean((m) => m.riskExpected),
    repairCostYen: mean((m) => m.repairCostYen),
    deadlineViolations: mean((m) => m.deadlineViolations),
    ruleDecidedRatio: mean((m) => m.ruleDecidedRatio),
    llmJudgedCases: mean((m) => m.llmJudgedCases),
    wastedTrips: mean((m) => m.wastedTrips),
    detectionsPerDay: mean((m) => m.detectionsPerDay),
  };
}
