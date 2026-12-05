import type { DamageClass, Decision, PeriodMetrics, Rule } from "@road-triage/domain";
import type { ConfidenceBand, PriorityBand, SituationStats } from "./analysis.ts";
import type { Ticket, TicketVerdict } from "./tickets.ts";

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
    /** What crews found per detector confidence: how often false, how severe when real. */
    readonly confidenceBands: ReadonlyArray<ConfidenceBand>;
    /** Every earlier proposal with its replay result, so the analyst learns from rejections. */
    readonly history: ReadonlyArray<ProposalOutcome>;
    /** Staff tickets not yet classified, each with what the desk knew when it was filed. */
    readonly tickets: ReadonlyArray<Ticket>;
  }): Promise<AnalystAnswer>;
}

/** New rules, and a verdict on each ticket; rules answering a B ticket cite it in `tickets`. */
export interface AnalystAnswer {
  readonly proposals: ReadonlyArray<RuleProposal>;
  readonly verdicts: ReadonlyArray<TicketVerdict>;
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
  /** Days moved each way, summed; damage still open at the end counts as repaired that day. */
  readonly soonerDays: number;
  readonly laterDays: number;
  /** Up to three moves each way with the most risk at stake (days moved × daily risk), sooner first. */
  readonly examples: ReadonlyArray<RepairShift>;
}

/** One real damage repaired on a different day with the candidate than without it. */
export interface RepairShift {
  readonly seed: number;
  readonly damageId: string;
  readonly emergencyRoute: boolean;
  readonly nearSchool: boolean;
  readonly trafficClass: 1 | 2 | 3;
  readonly openedDay: number;
  /** Under the rules in force / with the candidate. */
  readonly before: RepairPoint;
  readonly after: RepairPoint;
}

/** When a damage was repaired in one replay, and what it had become by then (cracks can turn into potholes). */
export interface RepairPoint {
  /** null: still open when the episode ended. */
  readonly day: number | null;
  readonly damageClass: DamageClass;
  /** How triage first judged the case that reported it; null if it was never reported. */
  readonly triage: TriageNote | null;
}

/** One triage decision with the detection confidence it was made on. */
export interface TriageNote {
  readonly confidence: number;
  readonly origin: Decision["origin"];
  readonly ruleId: string | null;
  readonly priority: number;
  readonly deadlineHours: number;
}
