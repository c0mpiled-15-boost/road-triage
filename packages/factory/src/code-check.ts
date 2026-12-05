import { damageClasses, ruleMatches } from "@road-triage/domain";
import type { CaseFacts, Rule, RuleThen } from "@road-triage/domain";

/** What every answer of rule code must be: a whole number in these ranges. */
export const CODE_LIMITS = {
  priority: { min: 0, max: 100 },
  deadlineHours: { min: 1, max: 24 * 90 },
} as const;
const MAX_PROBLEMS = 3;

/** Every kind of case generated code can be shown: 4 × 2 × 2 × 3 × 9 × 5 = 2,160 facts. */
const GRID: ReadonlyArray<CaseFacts> = damageClasses.flatMap((damageClass) =>
  [false, true].flatMap((emergencyRoute) =>
    [false, true].flatMap((nearSchool) =>
      ([1, 2, 3] as const).flatMap((trafficClass) =>
        [0.05, 0.3, 0.49, 0.5, 0.65, 0.79, 0.8, 0.9, 0.99].flatMap((confidence) =>
          [1, 2, 3, 5, 10].map((detectionCount) => ({
            caseId: "check",
            segmentId: "check",
            damageClass,
            emergencyRoute,
            nearSchool,
            trafficClass,
            confidence,
            detectionCount,
          })),
        ),
      ),
    ),
  ),
);

const describeFacts = (facts: CaseFacts): string =>
  [
    facts.damageClass,
    facts.emergencyRoute ? "emergency route" : "",
    facts.nearSchool ? "near a school" : "",
    `traffic ${facts.trafficClass}`,
    `confidence ${facts.confidence}`,
    `${facts.detectionCount} detections`,
  ]
    .filter((part) => part !== "")
    .join(", ");

const isWhole = (value: unknown, min: number, max: number): boolean =>
  typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;

function problemOf(
  decide: (facts: CaseFacts) => RuleThen | undefined,
  facts: CaseFacts,
): string | undefined {
  let first: RuleThen | undefined;
  let second: RuleThen | undefined;
  try {
    first = decide(facts);
    second = decide(facts);
  } catch (error) {
    return `code threw "${error instanceof Error ? error.message : String(error)}" for ${describeFacts(facts)}`;
  }
  if (JSON.stringify(first) !== JSON.stringify(second)) {
    return `code gave two answers for ${describeFacts(facts)}`;
  }
  if (first === undefined) {
    return undefined;
  }
  if (!isWhole(first.priority, CODE_LIMITS.priority.min, CODE_LIMITS.priority.max)) {
    return `code returned priority ${String(first.priority)} for ${describeFacts(facts)} (whole number ${CODE_LIMITS.priority.min}-${CODE_LIMITS.priority.max})`;
  }
  if (!isWhole(first.deadlineHours, CODE_LIMITS.deadlineHours.min, CODE_LIMITS.deadlineHours.max)) {
    return `code returned deadline ${String(first.deadlineHours)}h for ${describeFacts(facts)} (whole hours ${CODE_LIMITS.deadlineHours.min}-${CODE_LIMITS.deadlineHours.max})`;
  }
  return undefined;
}

/**
 * Tests generated code on every kind of case its rule matches, before any replay runs it: it must
 * not throw, must give the same answer twice and must stay in range. Fixed code, not the model.
 */
export function codeProblems(rule: Rule): Array<string> {
  if (rule.code === undefined) {
    return [];
  }
  const problems = new Set<string>();
  for (const facts of GRID) {
    if (problems.size >= MAX_PROBLEMS) {
      break;
    }
    const problem = ruleMatches(rule, facts) ? problemOf(rule.code.decide, facts) : undefined;
    if (problem !== undefined) {
      problems.add(problem);
    }
  }
  return [...problems];
}
