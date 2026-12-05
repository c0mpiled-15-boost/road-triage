import type { PeriodMetrics, Rule } from "@road-triage/domain";
import type { SituationStats } from "./analysis.ts";

/** A rule the analyst wants to add, before any gate has looked at it. */
export type RuleProposal = Omit<Rule, "approvedBy">;

/** Driven port: reads outcome tables and proposes rules. An LLM implements it in apps. */
export interface AnalystPort {
  propose(input: {
    readonly rules: ReadonlyArray<Rule>;
    readonly metrics: PeriodMetrics;
    readonly situations: ReadonlyArray<SituationStats>;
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
