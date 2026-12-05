import type { Rule, RuleWhen } from "@road-triage/domain";

const CLASS_NAMES = {
  D00: "longitudinal crack (D00)",
  D10: "transverse crack (D10)",
  D20: "alligator crack (D20)",
  D40: "pothole (D40)",
} as const;

export function describeWhen(when: RuleWhen): string {
  const parts = [
    when.damageClass === undefined ? "any damage" : CLASS_NAMES[when.damageClass],
    when.emergencyRoute === undefined
      ? undefined
      : when.emergencyRoute
        ? "on an emergency route"
        : "off emergency routes",
    when.nearSchool === undefined
      ? undefined
      : when.nearSchool
        ? "near a school"
        : "not near a school",
    when.minTrafficClass === undefined ? undefined : `traffic class ≥ ${when.minTrafficClass}`,
    when.minConfidence === undefined ? undefined : `confidence ≥ ${when.minConfidence}`,
    when.maxConfidence === undefined ? undefined : `confidence < ${when.maxConfidence}`,
  ];
  return parts.filter((part) => part !== undefined).join(", ");
}

export function describeRule(rule: Pick<Rule, "id" | "when" | "then">): string {
  return `${rule.id}: ${describeWhen(rule.when)} → priority ${rule.then.priority}, within ${rule.then.deadlineHours}h`;
}

export const yen = (value: number): string => `¥${Math.round(value).toLocaleString("en-US")}`;
export const percent = (value: number): string => `${(value * 100).toFixed(1)}%`;
