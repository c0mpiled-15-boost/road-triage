import { damageClasses } from "@road-triage/domain";
import type { RoundOrigin } from "@road-triage/factory";
import { z } from "zod";

/** The Mastra server running the factory-round workflow (`pnpm --filter @road-triage/agent dev`). */
export const FACTORY_URL = process.env.ROAD_TRIAGE_FACTORY_URL ?? "http://localhost:4111";
const WORKFLOW = `${FACTORY_URL}/api/workflows/factoryRound`;
/** How many recent rounds the review page lists. */
const RECENT_RUNS = 5;

/** A ticket's verdict as a round reports it (TicketUpdate in @road-triage/factory). */
const TicketVerdictSchema = z.object({
  ticketId: z.number(),
  status: z.enum(["classified", "released", "declined"]),
  verdict: z.enum(["A", "B", "C", "D"]),
  verdictReason: z.string(),
  ruleIds: z.array(z.string()),
  version: z.number().nullable(),
});
export type TicketVerdict = z.infer<typeof TicketVerdictSchema>;

const CandidateSchema = z.object({
  id: z.string(),
  rationale: z.string(),
  code: z.string().nullable(),
  when: z.object({
    damageClass: z.enum(damageClasses).optional(),
    emergencyRoute: z.boolean().optional(),
    nearSchool: z.boolean().optional(),
    minTrafficClass: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
    minConfidence: z.number().optional(),
    maxConfidence: z.number().optional(),
  }),
  then: z.object({ priority: z.number(), deadlineHours: z.number() }),
  /** Staff tickets the rule answers; rounds from before tickets have none. */
  tickets: z.array(z.number()).default([]),
  evidence: z.object({
    riskBefore: z.number(),
    riskAfter: z.number(),
    violations: z.number(),
    sooner: z.number(),
    later: z.number(),
  }),
});
export type Candidate = z.infer<typeof CandidateSchema>;

const RoundResultSchema = z.object({
  adopted: z.array(z.string()),
  version: z.number().nullable(),
  effectiveFrom: z.string().nullable(),
  rulesInForce: z.number(),
  holdout: z.object({ riskBefore: z.number(), riskAfter: z.number() }),
  tickets: z.array(TicketVerdictSchema).default([]),
});
export type RoundResult = z.infer<typeof RoundResultSchema>;

/** Operating conditions a round plans under (the factory checks them with ConditionsSchema). */
export const RoundConditionsSchema = z
  .object({
    crews: z.number().int().min(1).max(10),
    damageMultiplier: z.number().positive().max(10),
    from: z.iso.date(),
    until: z.iso.date(),
    note: z.string().trim().max(500),
  })
  .refine(({ from, until }) => from <= until, { message: "The period ends before it starts" });
export type RoundConditions = z.infer<typeof RoundConditionsSchema>;

const RunListSchema = z.object({ runs: z.array(z.object({ runId: z.string() })) });

export const RunDetailSchema = z.object({
  runId: z.string(),
  createdAt: z.string(),
  /** Set by the factory itself on the rounds it starts: "follow-up" or "schedule". */
  resourceId: z.string().nullish(),
  status: z.string(),
  /** The workflow's input: { conditions } for a round under operating conditions. */
  payload: z.unknown().optional(),
  steps: z
    .record(
      z.string(),
      z.object({
        status: z.string(),
        payload: z.unknown().optional(),
        suspendPayload: z.unknown().optional(),
      }),
    )
    .optional(),
  result: z.unknown().optional(),
  error: z.unknown().optional(),
});

/** One factory round as the desk shows it. */
export interface ReviewRun {
  readonly runId: string;
  readonly createdAt: string;
  /** Why the factory started the round by itself; null when a person or a new ticket started it. */
  readonly origin: RoundOrigin | null;
  readonly status: "running" | "waiting" | "done" | "failed";
  /** The step in progress while running: analyze, replay or adopt. */
  readonly step: string | null;
  /** The rules that passed the replay gate, while the round waits for a person. */
  readonly candidates: ReadonlyArray<Candidate>;
  /** The ticket verdicts the round produced, once it waits for a person or has finished. */
  readonly tickets: ReadonlyArray<TicketVerdict>;
  readonly result: RoundResult | null;
  readonly error: string | null;
  /** The operating conditions the round plans under, or null for an ordinary round. */
  readonly conditions: RoundConditions | null;
}

export type ReviewState =
  | { readonly connected: true; readonly runs: ReadonlyArray<ReviewRun> }
  | { readonly connected: false; readonly url: string; readonly reason: string };

/** Reads a Mastra run into what the desk needs; anything unexpected becomes a failed round. */
export function toReviewRun(detail: z.infer<typeof RunDetailSchema>): ReviewRun {
  const steps = Object.entries(detail.steps ?? {});
  // The run's input, or the first step's when the run detail leaves the input out.
  const input = z
    .object({ conditions: RoundConditionsSchema })
    .safeParse(detail.payload ?? detail.steps?.["analyze"]?.payload);
  const base = {
    runId: detail.runId,
    createdAt: detail.createdAt,
    origin:
      detail.resourceId === "follow-up" || detail.resourceId === "schedule"
        ? detail.resourceId
        : null,
    step: null,
    candidates: [],
    tickets: [],
    result: null,
    error: null,
    conditions: input.success ? input.data.conditions : null,
  };
  if (detail.status === "running") {
    return {
      ...base,
      status: "running",
      step: steps.find(([, step]) => step.status === "running")?.[0] ?? null,
    };
  }
  if (detail.status === "suspended") {
    const payload = z
      .object({
        candidates: z.array(CandidateSchema),
        tickets: z.array(TicketVerdictSchema).default([]),
      })
      .safeParse(steps.find(([, step]) => step.status === "suspended")?.[1].suspendPayload);
    return payload.success
      ? { ...base, status: "waiting", ...payload.data }
      : { ...base, status: "failed", error: "Could not read the proposals awaiting approval" };
  }
  if (detail.status === "success") {
    const result = RoundResultSchema.safeParse(detail.result);
    return result.success
      ? { ...base, status: "done", tickets: result.data.tickets, result: result.data }
      : { ...base, status: "failed", error: "Could not read the round result" };
  }
  return { ...base, status: "failed", error: JSON.stringify(detail.error ?? detail.status) };
}

async function call<Schema extends z.ZodType>(
  schema: Schema,
  path: string,
  init?: { readonly body: unknown; readonly timeoutMs: number },
): Promise<z.output<Schema>> {
  const response = await fetch(`${WORKFLOW}${path}`, {
    method: init === undefined ? "GET" : "POST",
    headers: { "content-type": "application/json" },
    body: init === undefined ? undefined : JSON.stringify(init.body),
    signal: AbortSignal.timeout(init?.timeoutMs ?? 5000),
  });
  if (!response.ok) {
    throw new Error(`${response.status} ${await response.text()}`);
  }
  return schema.parse(await response.json());
}

/** The recent rounds, newest first, or why the factory cannot be reached. */
export async function reviewState(): Promise<ReviewState> {
  try {
    const { runs } = await call(RunListSchema, `/runs?perPage=${RECENT_RUNS}&summary=true`);
    const details = await Promise.all(
      runs.map(({ runId }) =>
        call(
          RunDetailSchema,
          `/runs/${encodeURIComponent(runId)}?fields=steps,result,error,payload`,
        ),
      ),
    );
    return { connected: true, runs: details.map(toReviewRun) };
  } catch (error) {
    return {
      connected: false,
      url: FACTORY_URL,
      reason: error instanceof Error ? error.message : String(error),
    };
  }
}

/**
 * Starts a round in the background; the analyst and the replay take a few minutes. With conditions
 * the round simulates under them and an adopted rule set applies only for their period.
 */
export async function startRound(conditions?: RoundConditions): Promise<void> {
  const { runId } = await call(z.object({ runId: z.string() }), "/create-run", {
    body: {},
    timeoutMs: 5000,
  });
  await call(z.unknown(), `/start?runId=${encodeURIComponent(runId)}`, {
    body: { inputData: conditions === undefined ? {} : { conditions } },
    timeoutMs: 5000,
  });
}

/** A person's decision: the ids to adopt ([] declines all). Waits for the release. */
export async function decideRound(runId: string, adopt: ReadonlyArray<string>): Promise<void> {
  await call(z.unknown(), `/resume-async?runId=${encodeURIComponent(runId)}`, {
    body: { step: "approve", resumeData: { adopt } },
    timeoutMs: 120_000,
  });
}
