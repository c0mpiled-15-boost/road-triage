import type { PeriodMetrics, Rule } from "@road-triage/domain";
import type { SkillPort } from "@road-triage/triage";
import { runEpisode } from "./episode.ts";
import type { EpisodeConfig } from "./episode.ts";
import { summarizeByConfidence, summarizeByPriority, summarizeBySituation } from "./analysis.ts";
import { raiseAppTickets } from "./auto-tickets.ts";
import type { AppTicketPort } from "./auto-tickets.ts";
import { gate } from "./gate.ts";
import type {
  AnalystAnswer,
  AnalystPort,
  ApprovalPort,
  ProposalOutcome,
  RuleProposal,
} from "./ports.ts";
import { afterReplay, settleVerdicts } from "./tickets.ts";
import type { Ticket, TicketUpdate } from "./tickets.ts";

export interface RoundReport {
  readonly round: number;
  readonly rules: ReadonlyArray<Rule>;
  /** Reported on held-out seeds that never influence adoption. */
  readonly holdout: PeriodMetrics;
  readonly proposals: ReadonlyArray<ProposalOutcome>;
  /** The tickets classified this round, after the replay gate; afterDecision settles B tickets. */
  readonly tickets: ReadonlyArray<TicketUpdate>;
}

export interface LoopDeps {
  readonly skill: SkillPort;
  readonly analyst: AnalystPort;
  readonly approval: ApprovalPort;
  /** Where the tickets the app raises from the analysed month are saved; none raised without it. */
  readonly appTickets?: AppTicketPort;
}

export interface RoundInput {
  readonly round: number;
  readonly rules: ReadonlyArray<Rule>;
  /** Earlier proposals with their replay results. */
  readonly history: ReadonlyArray<ProposalOutcome>;
  /** Open tickets (staff and earlier app tickets) for the analyst to classify. */
  readonly tickets: ReadonlyArray<Ticket>;
  /** Seeds the gate replays to decide adoption. */
  readonly improvement: ReadonlyArray<EpisodeConfig>;
  /** Seeds used only to report; never influence adoption. */
  readonly holdout: ReadonlyArray<EpisodeConfig>;
  /** Minimum relative risk reduction a proposal must show in replay (e.g. 0.005 = 0.5%). */
  readonly minImprovement: number;
}

/** One factory round: run, analyse, gate on improvement seeds, ask a person, adopt, report on holdout. */
export async function runRound(input: RoundInput, deps: LoopDeps): Promise<RoundReport> {
  const { proposals, verdicts } = await propose(input, deps);
  const { rules, outcomes } = await review({ ...input, proposals }, deps);
  return {
    round: input.round,
    rules,
    holdout: await evaluate(input.holdout, rules, deps.skill),
    proposals: outcomes,
    tickets: afterReplay(verdicts, outcomes),
  };
}

/**
 * Runs one month under the adopted rules on the first improvement seed, raises the app's own
 * tickets from it (when a store is given) and asks the analyst to classify them with the open
 * tickets; its ticket verdicts are held to the contract (settleVerdicts). `seen` lists every
 * ticket the analyst was given, the app's new ones included, so a follow-up check
 * (needsFollowUp) never mistakes them for tickets filed during the round.
 */
export async function propose(
  input: Pick<RoundInput, "rules" | "history" | "improvement" | "tickets">,
  deps: Pick<LoopDeps, "skill" | "analyst" | "appTickets">,
): Promise<AnalystAnswer & { readonly seen: ReadonlyArray<number> }> {
  const [first] = input.improvement;
  if (first === undefined) {
    throw new Error("at least one improvement seed is required");
  }
  const result = await runEpisode(first, input.rules, deps.skill);
  const store = deps.appTickets;
  const raised =
    store === undefined
      ? []
      : store.file(
          raiseAppTickets(result, {
            seed: first.world.seed,
            days: first.days,
            release: store.release(),
            existing: store.tickets(),
          }),
        );
  const tickets = [...input.tickets, ...raised];
  const answer = await deps.analyst.propose({
    rules: input.rules,
    metrics: result.metrics,
    situations: summarizeBySituation(result.records).slice(0, 25),
    priorityBands: summarizeByPriority(result.records),
    confidenceBands: summarizeByConfidence(result.records, result.fates),
    history: input.history,
    tickets,
  });
  return { ...settleVerdicts(tickets, answer), seen: tickets.map(({ id }) => id) };
}

/**
 * Replays proposals one at a time, in order, each on top of the rules adopted so far, and asks
 * for approval only when the gate passes.
 */
export async function review(
  input: Pick<RoundInput, "round" | "rules" | "improvement" | "minImprovement"> & {
    readonly proposals: ReadonlyArray<RuleProposal>;
  },
  deps: Pick<LoopDeps, "skill" | "approval">,
): Promise<{ rules: ReadonlyArray<Rule>; outcomes: ReadonlyArray<ProposalOutcome> }> {
  const adoptedRules = [...input.rules];
  const outcomes: Array<ProposalOutcome> = [];
  for (const proposal of input.proposals) {
    const trial: Rule = { ...proposal, approvedBy: "auto" };
    const verdict = await gate(
      input.improvement,
      adoptedRules,
      [...adoptedRules, trial],
      deps.skill,
      input.minImprovement,
    );
    const approvedBy = verdict.passed ? await deps.approval.approve(proposal, verdict) : undefined;
    if (approvedBy !== undefined) {
      adoptedRules.push({ ...proposal, approvedBy });
    }
    outcomes.push({
      round: input.round,
      proposal,
      gate: verdict,
      adopted: approvedBy !== undefined,
    });
  }
  return { rules: adoptedRules, outcomes };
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
