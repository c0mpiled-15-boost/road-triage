import type { Rule, RuleWhen } from "@road-triage/domain";
import { isSooner } from "@road-triage/factory";
import type { Release, RepairPoint, RepairShift, RepairShifts } from "@road-triage/factory";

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

export function describeRule(
  rule: Pick<Rule, "id" | "when" | "then"> & { readonly code?: { readonly source: string } },
): string {
  const then = `priority ${rule.then.priority}, within ${rule.then.deadlineHours}h`;
  return `${rule.id}: ${describeWhen(rule.when)} → ${rule.code === undefined ? then : `computed by code (else ${then})`}`;
}

/** Named as it was where it got repaired first; the other replay says what it had become by then. */
export function describeShift(shift: RepairShift): string {
  const first = isSooner(shift) ? shift.after : shift.before;
  const point = ({ day, damageClass }: RepairPoint): string =>
    `${day === null ? "still open" : `day ${day + 1}`}${damageClass === first.damageClass ? "" : `, a ${CLASS_NAMES[damageClass]} by then`}`;
  const where = [
    shift.emergencyRoute ? "emergency route" : undefined,
    shift.nearSchool ? "near a school" : undefined,
    `traffic class ${shift.trafficClass}`,
  ].filter((part) => part !== undefined);
  return `${CLASS_NAMES[first.damageClass]}, ${where.join(", ")}, appeared day ${shift.openedDay + 1} (seed ${shift.seed}): repaired ${point(shift.before)} → ${point(shift.after)}`;
}

const average = (days: number, count: number): string =>
  count === 0 ? "" : ` (by ${(days / count).toFixed(1)} days on average)`;

export function describeShiftCounts(shifts: RepairShifts): string {
  return `${shifts.sooner} repairs sooner${average(shifts.soonerDays, shifts.sooner)}, ${shifts.later} later${average(shifts.laterDays, shifts.later)} across the replayed seeds`;
}

/** Who gets fixed sooner and who waits longer, one line each, for a reviewer. */
export function describeShifts(shifts: RepairShifts): Array<string> {
  return [
    describeShiftCounts(shifts),
    ...shifts.examples.map(
      (shift) => `${isSooner(shift) ? "sooner" : "later "}  ${describeShift(shift)}`,
    ),
  ];
}

/** e.g. "v3 effective 2026-12-06, approved by human: +R010 -R004 (6 rules)". */
export function describeRelease(entry: Release): string {
  const changes = [...entry.added.map((id) => `+${id}`), ...entry.removed.map((id) => `-${id}`)];
  return [
    `v${entry.version}`,
    entry.rollbackTo === null ? "" : ` rolls back to v${entry.rollbackTo},`,
    ` effective ${entry.effectiveFrom}, approved by ${entry.approvedBy}`,
    changes.length > 0 ? `: ${changes.join(" ")}` : "",
    ` (${entry.rules.length} rules)`,
  ].join("");
}

export const yen = (value: number): string => `¥${Math.round(value).toLocaleString("en-US")}`;
export const percent = (value: number): string => `${(value * 100).toFixed(1)}%`;
