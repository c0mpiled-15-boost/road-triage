import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { decideRound, reviewState, startRound } from "./factory.ts";

export const getReview = createServerFn({ method: "GET" }).handler(async () => reviewState());

export const startReview = createServerFn({ method: "POST" }).handler(async () => startRound());

export const decideReview = createServerFn({ method: "POST" })
  .validator(z.object({ runId: z.string(), adopt: z.array(z.string()) }))
  .handler(async ({ data }) => decideRound(data.runId, data.adopt));
