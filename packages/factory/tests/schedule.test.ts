import { expect, test } from "vite-plus/test";
import { needsFollowUp, nextScheduledReview, scheduledRound, tokyoMonth } from "../src/index.ts";

test("a follow-up round starts only for open tickets the ended round never read", () => {
  expect(needsFollowUp([], [1, 2])).toBe(false);
  // Seen but left open (the analyst skipped it): no loop on it.
  expect(needsFollowUp([{ id: 2 }], [1, 2])).toBe(false);
  // Filed while the round was running or waiting for a person.
  expect(needsFollowUp([{ id: 2 }, { id: 3 }], [1, 2])).toBe(true);
  expect(needsFollowUp([{ id: 1 }], [])).toBe(true);
});

test("months and days are counted in Asia/Tokyo", () => {
  // 2026-11-30 15:30 UTC is already 1 December in Tokyo.
  expect(tokyoMonth(new Date("2026-11-30T15:30:00Z"))).toBe("2026-12");
  expect(tokyoMonth(new Date("2026-11-30T14:30:00Z"))).toBe("2026-11");
});

test("the first start records the month without a round; the schedule begins next month", () => {
  const demo = new Date("2026-12-05T10:00:00+09:00");
  expect(scheduledRound(demo, 1, null)).toBe("record");
  expect(scheduledRound(demo, 1, "2026-12")).toBe("skip");
  expect(nextScheduledReview(demo, 1, null)).toEqual({ year: 2027, month: 1, day: 1 });
  expect(nextScheduledReview(demo, 1, "2026-12")).toEqual({ year: 2027, month: 1, day: 1 });
});

test("a scheduled round is due once a month, on or after its day", () => {
  const first = new Date("2027-01-01T00:05:00+09:00");
  expect(scheduledRound(first, 1, "2026-12")).toBe("run");
  expect(scheduledRound(first, 1, "2027-01")).toBe("skip");
  // Before the day: wait, and say when.
  const early = new Date("2027-01-03T12:00:00+09:00");
  expect(scheduledRound(early, 5, "2026-12")).toBe("skip");
  expect(nextScheduledReview(early, 5, "2026-12")).toEqual({ year: 2027, month: 1, day: 5 });
  // The server was down on the day: the round runs when it is back, later that month.
  const late = new Date("2027-01-20T12:00:00+09:00");
  expect(scheduledRound(late, 5, "2026-12")).toBe("run");
  expect(nextScheduledReview(late, 5, "2026-12")).toEqual({ year: 2027, month: 1, day: 20 });
  expect(nextScheduledReview(late, 5, "2027-01")).toEqual({ year: 2027, month: 2, day: 5 });
});
