import type { PeriodMetrics, Rule } from "@road-triage/domain";
import type { PriorityBand, SituationStats } from "./analysis.ts";

/** A rule the analyst wants to add, before any gate has looked at it. */
export type RuleProposal = Omit<Rule, "approvedBy">;

/** What happened to one proposal: the replay evidence and whether it was adopted. */
export interface ProposalOutcome {
  readonly round: number;
  readonly proposal: RuleProposal;
  readonly gate: GateResult;
  readonly adopted: boolean;
}

/** Driven port: reads outcome tables and proposes rules. An LLM implements it in apps. */
export interface AnalystPort {
  propose(input: {
    readonly rules: ReadonlyArray<Rule>;
    readonly metrics: PeriodMetrics;
    readonly situations: ReadonlyArray<SituationStats>;
    /** Repair rate per priority band: shows how high a priority must be for crews to reach a case. */
    readonly priorityBands: ReadonlyArray<PriorityBand>;
    /** Every earlier proposal with its replay result, so the analyst learns from rejections. */
    readonly history: ReadonlyArray<ProposalOutcome>;
  }): Promise<ReadonlyArray<RuleProposal>>;
}

/** Driven port: a person (or --auto-approve) says yes or no after the gate has passed. */
export interface ApprovalPort {
  approve(proposal: RuleProposal, evidence: GateResult): Promise<"human" | "auto" | undefined>;
}

export interface GateResult {
  readonly passed: boolean;
  readonly reasons: ReadonlyArray<string>;
  readonly baselineRisk: number;
  readonly candidateRisk: number;
  readonly candidateViolations: number;
}
