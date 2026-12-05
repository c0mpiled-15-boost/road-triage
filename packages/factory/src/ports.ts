import type { DamageClass, PeriodMetrics, Rule } from "@road-triage/domain";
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
  /** Who gets fixed sooner and who waits longer: what a reviewer trades for the risk change. */
  readonly shifts: RepairShifts;
}

/** Real damage the candidate repairs on a different day than the rules in force, over all replayed seeds. */
export interface RepairShifts {
  readonly sooner: number;
  readonly later: number;
  /** Up to three moves each way with the most risk at stake (days moved × daily risk), sooner first. */
  readonly examples: ReadonlyArray<RepairShift>;
}

/** One real damage repaired on a different day with the candidate than without it. */
export interface RepairShift {
  readonly seed: number;
  readonly damageId: string;
  /** As it stood in the replay where it waited longer. */
  readonly damageClass: DamageClass;
  readonly emergencyRoute: boolean;
  readonly nearSchool: boolean;
  readonly trafficClass: 1 | 2 | 3;
  readonly openedDay: number;
  /** Day repaired under the rules in force / with the candidate; null = still open at the end. */
  readonly before: number | null;
  readonly after: number | null;
}
