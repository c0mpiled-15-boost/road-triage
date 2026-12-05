import type { CaseFacts, CaseOutcome, DamageClass, Decision, RuleWhen } from "@road-triage/domain";

/** English wording shared with the mock desk. */
export const damageName = {
  D00: "Longitudinal crack",
  D10: "Transverse crack",
  D20: "Alligator crack",
  D40: "Pothole",
} as const satisfies Record<DamageClass, string>;

export const origin = {
  guardrail: { label: "Guardrail", reason: "Emergency-route safeguard" },
  rule: { label: "Adopted rule", reason: "Matched an adopted rule" },
  llm: { label: "LLM skill", reason: "No matching rule" },
} as const satisfies Record<Decision["origin"], { label: string; reason: string }>;

export const outcome = {
  repaired: "Repaired",
  falsePositive: "False positive",
  waiting: "Queued",
} as const satisfies Record<CaseOutcome, string>;

/** The rule id for a rule decision, otherwise who decided. */
export function sourceOf(decision: Decision): string {
  return decision.origin === "rule"
    ? (decision.ruleId ?? origin.rule.label)
    : origin[decision.origin].label;
}

export function roadOf(facts: CaseFacts): string {
  return [
    facts.emergencyRoute ? "Emergency route" : undefined,
    facts.nearSchool ? "School route" : undefined,
    `Traffic class ${facts.trafficClass}`,
  ]
    .filter((part) => part !== undefined)
    .join(" · ");
}

export const approver = {
  human: "Approved by supervisor",
  auto: "Approved automatically",
} as const satisfies Record<"human" | "auto", string>;

/** A rule's conditions in a few words, as the mock's release feed names them. */
export function ruleLabel(when: RuleWhen): string {
  if (Object.keys(when).length === 0) {
    return "All case types";
  }
  const road = when.emergencyRoute
    ? "Emergency route"
    : (when.minTrafficClass ?? 0) >= 3
      ? "Busy road"
      : "Local road";
  return `${road} · ${when.damageClass === undefined ? "Review dispatch priorities" : damageName[when.damageClass]}`;
}

/** Every condition of a rule, as the review queue lists them. */
export function conditionsOf(when: RuleWhen): string {
  const parts = [
    when.damageClass === undefined ? undefined : damageName[when.damageClass],
    when.emergencyRoute === undefined
      ? undefined
      : when.emergencyRoute
        ? "Emergency route"
        : "Non-emergency route",
    when.nearSchool === undefined
      ? undefined
      : when.nearSchool
        ? "School route"
        : "Outside school routes",
    when.minTrafficClass === undefined
      ? undefined
      : `Traffic class ${when.minTrafficClass} or higher`,
    when.minConfidence === undefined ? undefined : `Confidence ${when.minConfidence} or higher`,
    when.maxConfidence === undefined ? undefined : `Confidence below ${when.maxConfidence}`,
  ].filter((part) => part !== undefined);
  return parts.length === 0 ? "All cases without another matching rule" : parts.join(" · ");
}

const monthDay = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;

/** A period of YYYY-MM-DD days as the desk writes it, e.g. 3/1–3/14. */
export function periodLabel(from: string, until: string): string {
  return `${monthDay(from)}–${monthDay(until)}`;
}

/** A period release as the feed words it, e.g. Limited to 3/1–3/14 · then back to v3. */
export function periodRelease(
  effectiveFrom: string,
  effectiveUntil: string,
  revertTo: number | null | undefined,
): string {
  const back = revertTo === null || revertTo === undefined ? "no rules" : `v${revertTo}`;
  return `Limited to ${periodLabel(effectiveFrom, effectiveUntil)} · then back to ${back}`;
}

/** Operating conditions as the desk words them, e.g. 3/1–3/14 · 1 crew · 3× the usual damage. */
export function conditionsLabel(conditions: {
  readonly crews: number;
  readonly damageMultiplier: number;
  readonly from: string;
  readonly until: string;
}): string {
  const crews = conditions.crews === 1 ? "1 crew" : `${conditions.crews} crews`;
  return `${periodLabel(conditions.from, conditions.until)} · ${crews} · ${conditions.damageMultiplier}× the usual damage`;
}
