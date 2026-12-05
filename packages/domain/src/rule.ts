import { damageClasses } from "./road.ts";
import type { DamageClass } from "./road.ts";

/** Conditions a rule can test. All present keys must hold. */
export interface RuleWhen {
  readonly damageClass?: DamageClass;
  readonly emergencyRoute?: boolean;
  readonly nearSchool?: boolean;
  readonly minTrafficClass?: 1 | 2 | 3;
  readonly minConfidence?: number;
  /** Matches only detections below this confidence (likely false positives). */
  readonly maxConfidence?: number;
}

export interface RuleThen {
  /** 0..100. Higher is repaired first. */
  readonly priority: number;
  readonly deadlineHours: number;
}

/** A triage rule is data, compiled by the loop from outcomes; people approve, they do not write it. */
export interface Rule {
  readonly id: string;
  readonly when: RuleWhen;
  readonly then: RuleThen;
  readonly origin: "loop";
  readonly approvedBy: "human" | "auto";
  readonly rationale: string;
  /** Generated code that computes the decision from the facts, for cases `when` matches. */
  readonly code?: RuleCode;
  /** Ids of the staff tickets (runs/desk/tickets.json) this rule answers. */
  readonly tickets?: ReadonlyArray<number>;
}

/**
 * A rule body written by the factory as TypeScript: `function decide(facts: CaseFacts)` returning
 * a priority and deadline, or undefined to keep `then`. Adapters compile it; the core only calls it.
 */
export interface RuleCode {
  readonly source: string;
  readonly decide: (facts: CaseFacts) => RuleThen | undefined;
}

/** Facts about one deduplicated case that rules and the LLM skill may look at. */
export interface CaseFacts {
  readonly caseId: string;
  readonly segmentId: string;
  readonly damageClass: DamageClass;
  readonly emergencyRoute: boolean;
  readonly nearSchool: boolean;
  readonly trafficClass: 1 | 2 | 3;
  readonly confidence: number;
  readonly detectionCount: number;
}

export function ruleMatches(rule: Rule, facts: CaseFacts): boolean {
  const { when } = rule;
  return (
    (when.damageClass === undefined || when.damageClass === facts.damageClass) &&
    (when.emergencyRoute === undefined || when.emergencyRoute === facts.emergencyRoute) &&
    (when.nearSchool === undefined || when.nearSchool === facts.nearSchool) &&
    (when.minTrafficClass === undefined || facts.trafficClass >= when.minTrafficClass) &&
    (when.minConfidence === undefined || facts.confidence >= when.minConfidence) &&
    (when.maxConfidence === undefined || facts.confidence < when.maxConfidence)
  );
}

/** What a matching rule decides: its code's answer for these facts, or `then`. */
export const ruleDecision = (rule: Rule, facts: CaseFacts): RuleThen =>
  rule.code?.decide(facts) ?? rule.then;

/** The most specific matching rule wins; ties go to the higher priority. */
export function firstMatchingRule(rules: ReadonlyArray<Rule>, facts: CaseFacts): Rule | undefined {
  const specificity = (rule: Rule): number => Object.keys(rule.when).length;
  return rules
    .filter((rule) => ruleMatches(rule, facts))
    .sort((a, b) => specificity(b) - specificity(a) || b.then.priority - a.then.priority)[0];
}

export type ConfidenceBand = "low" | "mid" | "high";

export const confidenceBand = (confidence: number): ConfidenceBand =>
  confidence < 0.5 ? "low" : confidence < 0.8 ? "mid" : "high";

/** The coarse view of a case that both rules and the LLM skill reason about. */
export interface Situation {
  readonly damageClass: CaseFacts["damageClass"];
  readonly emergencyRoute: boolean;
  readonly nearSchool: boolean;
  readonly trafficClass: 1 | 2 | 3;
  readonly confidenceBand: ConfidenceBand;
}

export const situationOf = (facts: CaseFacts): Situation => ({
  damageClass: facts.damageClass,
  emergencyRoute: facts.emergencyRoute,
  nearSchool: facts.nearSchool,
  trafficClass: facts.trafficClass,
  confidenceBand: confidenceBand(facts.confidence),
});

/** Every situation that can occur (4 × 2 × 2 × 3 × 3 = 144), so judgements never depend on order. */
export function allSituations(): ReadonlyArray<Situation> {
  const bands: ReadonlyArray<ConfidenceBand> = ["low", "mid", "high"];
  const traffic: ReadonlyArray<1 | 2 | 3> = [1, 2, 3];
  const flags: ReadonlyArray<boolean> = [false, true];
  return damageClasses.flatMap((damageClass) =>
    flags.flatMap((emergencyRoute) =>
      flags.flatMap((nearSchool) =>
        traffic.flatMap((trafficClass) =>
          bands.map((confidenceBand) => ({
            damageClass,
            emergencyRoute,
            nearSchool,
            trafficClass,
            confidenceBand,
          })),
        ),
      ),
    ),
  );
}

export const situationKey = (situation: Situation): string =>
  [
    situation.damageClass,
    situation.emergencyRoute ? "emergency-route" : "-",
    situation.nearSchool ? "school" : "-",
    `traffic-${situation.trafficClass}`,
    `confidence-${situation.confidenceBand}`,
  ].join("|");
