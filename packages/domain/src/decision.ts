/** One triage decision. `origin` feeds the "decided by rule" ratio. */
export interface Decision {
  readonly caseId: string;
  readonly priority: number;
  readonly deadlineHours: number;
  readonly origin: "rule" | "llm" | "guardrail";
  readonly ruleId: string | undefined;
}

/** Fixed policy, not learnable: potholes on emergency routes within 24 hours. */
export const GUARDRAIL_EMERGENCY_POTHOLE_HOURS = 24;
