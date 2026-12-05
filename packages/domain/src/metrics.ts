/** Outcome of one simulated period. Judged by results, never by agreement with a reference rule. */
export interface PeriodMetrics {
  /** North star: expected accidents + complaints. Lower is better. */
  readonly riskExpected: number;
  readonly repairCostYen: number;
  /** Guardrail: must stay 0. */
  readonly deadlineViolations: number;
  /** Share of decisions made by guardrail or compiled rules rather than the LLM. */
  readonly ruleDecidedRatio: number;
  readonly llmJudgedCases: number;
  /** Crew trips that found no real damage. */
  readonly wastedTrips: number;
  /** Raw detections per day before deduplication (the inbound load). */
  readonly detectionsPerDay: number;
}

/** Objective weights are the only thing the city sets by hand. */
export interface ObjectiveWeights {
  readonly risk: number;
  readonly costPerMillionYen: number;
}

export const objectiveScore = (metrics: PeriodMetrics, weights: ObjectiveWeights): number =>
  metrics.riskExpected * weights.risk +
  (metrics.repairCostYen / 1_000_000) * weights.costPerMillionYen;
