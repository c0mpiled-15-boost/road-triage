import type { Decision } from "@road-triage/domain";

export interface PlanInput {
  readonly decisions: ReadonlyArray<Decision>;
  /** Estimated crew-days per case, from the case's class. */
  readonly crewDaysOf: (caseId: string) => number;
  readonly crews: number;
}

/** Greedy plan: earliest deadline among the highest priority until crew capacity runs out. */
export function planDay(input: PlanInput): ReadonlyArray<string> {
  const ordered = [...input.decisions].sort(
    (a, b) => b.priority - a.priority || a.deadlineHours - b.deadlineHours,
  );
  let capacity = input.crews;
  const chosen: Array<string> = [];
  for (const decision of ordered) {
    const need = input.crewDaysOf(decision.caseId);
    if (need > capacity) {
      continue;
    }
    capacity -= need;
    chosen.push(decision.caseId);
  }
  return chosen;
}
