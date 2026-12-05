import type { Rule, RuleWhen } from "@road-triage/domain";
import { isSooner } from "@road-triage/factory";
import type { RepairShift, RepairShifts } from "@road-triage/factory";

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

const dayOf = (day: number | null): string => (day === null ? "still open" : `day ${day + 1}`);

export function describeShift(shift: RepairShift): string {
  const where = [
    shift.emergencyRoute ? "emergency route" : undefined,
    shift.nearSchool ? "near a school" : undefined,
    `traffic class ${shift.trafficClass}`,
  ].filter((part) => part !== undefined);
  return `${CLASS_NAMES[shift.damageClass]}, ${where.join(", ")}, since day ${shift.openedDay + 1} (seed ${shift.seed}): repaired ${dayOf(shift.before)} → ${dayOf(shift.after)}`;
}

/** Who gets fixed sooner and who waits longer, one line each, for a reviewer. */
export function describeShifts(shifts: RepairShifts): Array<string> {
  return [
    `${shifts.sooner} repairs sooner, ${shifts.later} later across the replayed seeds`,
    ...shifts.examples.map(
      (shift) => `${isSooner(shift) ? "sooner" : "later "}  ${describeShift(shift)}`,
    ),
  ];
}

export const yen = (value: number): string => `¥${Math.round(value).toLocaleString("en-US")}`;
export const percent = (value: number): string => `${(value * 100).toFixed(1)}%`;
