/** Why a round started on its own, besides a person or a new ticket starting it. */
export type RoundOrigin = "follow-up" | "schedule";

/**
 * Whether a round that just ended should start another: only for open tickets it never read, so a
 * ticket the round saw but left open can never start round after round.
 */
export function needsFollowUp(
  open: ReadonlyArray<{ readonly id: number }>,
  seen: ReadonlyArray<number>,
): boolean {
  const known = new Set(seen);
  return open.some(({ id }) => !known.has(id));
}

/** A calendar date in Asia/Tokyo, where the city works. */
export interface TokyoDate {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

const tokyo = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Tokyo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function tokyoDate(now: Date): TokyoDate {
  const [year, month, day] = tokyo.format(now).split("-").map(Number);
  return { year: year ?? 0, month: month ?? 0, day: day ?? 0 };
}

/** The month a scheduled review belongs to, e.g. "2026-12". */
export function tokyoMonth(now: Date): string {
  const { year, month } = tokyoDate(now);
  return `${year}-${String(month).padStart(2, "0")}`;
}

/**
 * What the monthly timer does now, given the last month it handled (null before it ever ran):
 * "record" marks the current month without a round, so the schedule begins next month;
 * "run" starts this month's round; "skip" waits.
 */
export function scheduledRound(
  now: Date,
  dayOfMonth: number,
  lastMonth: string | null,
): "skip" | "record" | "run" {
  if (lastMonth === null) {
    return "record";
  }
  if (lastMonth === tokyoMonth(now) || tokyoDate(now).day < dayOfMonth) {
    return "skip";
  }
  return "run";
}

/** The day the next scheduled round is due: today when it is due but has not started yet. */
export function nextScheduledReview(
  now: Date,
  dayOfMonth: number,
  lastMonth: string | null,
): TokyoDate {
  const today = tokyoDate(now);
  if (lastMonth !== null && lastMonth !== tokyoMonth(now)) {
    return today.day < dayOfMonth ? { ...today, day: dayOfMonth } : today;
  }
  return today.month === 12
    ? { year: today.year + 1, month: 1, day: dayOfMonth }
    : { year: today.year, month: today.month + 1, day: dayOfMonth };
}
