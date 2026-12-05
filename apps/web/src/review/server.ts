import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { decideRound, reviewState, startRound } from "./factory.ts";

/** The recent rounds, and the monthly review's day and next date (Asia/Tokyo). */
export const getReview = createServerFn({ method: "GET" }).handler(async () => {
  const { loadConfig, loadScheduleMonth } = await import("@road-triage/cli");
  const { nextScheduledReview } = await import("@road-triage/factory");
  const { dayOfMonth } = loadConfig().review;
  const schedule = {
    dayOfMonth,
    next: nextScheduledReview(new Date(), dayOfMonth, loadScheduleMonth()),
  };
  return { ...(await reviewState()), schedule };
});

export const startReview = createServerFn({ method: "POST" }).handler(async () => startRound());

export const decideReview = createServerFn({ method: "POST" })
  .validator(z.object({ runId: z.string(), adopt: z.array(z.string()) }))
  .handler(async ({ data }) => decideRound(data.runId, data.adopt));
