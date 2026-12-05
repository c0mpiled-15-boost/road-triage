import { damageClasses } from "@road-triage/domain";
import type { RunSnapshot } from "@road-triage/domain";
import { z } from "zod";

const FactsSchema = z.object({
  caseId: z.string(),
  segmentId: z.string(),
  damageClass: z.enum(damageClasses),
  emergencyRoute: z.boolean(),
  nearSchool: z.boolean(),
  trafficClass: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  confidence: z.number(),
  detectionCount: z.number(),
});

// JSON drops a ruleId of undefined, so the key is optional on disk but always present in memory.
const DecisionSchema = z
  .object({
    caseId: z.string(),
    priority: z.number(),
    deadlineHours: z.number(),
    origin: z.enum(["rule", "llm", "guardrail"]),
    ruleId: z.string().optional(),
  })
  .transform(({ caseId, priority, deadlineHours, origin, ruleId }) => ({
    caseId,
    priority,
    deadlineHours,
    origin,
    ruleId,
  }));

const DaySchema = z.object({
  day: z.number(),
  detections: z.number(),
  openCases: z.number(),
  visits: z.number(),
  repaired: z.number(),
  cases: z.array(
    z.object({
      facts: FactsSchema,
      decision: DecisionSchema,
      outcome: z.enum(["repaired", "falsePositive", "waiting"]),
    }),
  ),
});

export const RunSnapshotSchema = z.object({
  version: z.literal(1),
  runId: z.string(),
  models: z.object({ skill: z.string(), analyst: z.string() }),
  seed: z.number(),
  before: DaySchema,
  after: DaySchema,
  rounds: z.array(
    z.object({
      round: z.number(),
      riskExpected: z.number(),
      deadlineViolations: z.number(),
      rules: z.number(),
      proposals: z.array(
        z.object({
          id: z.string(),
          passed: z.boolean(),
          adopted: z.boolean(),
          baselineRisk: z.number(),
          candidateRisk: z.number(),
        }),
      ),
    }),
  ),
  references: z.array(
    z.object({
      damageClass: z.enum(damageClasses),
      width: z.number(),
      height: z.number(),
      boxes: z.array(
        z.object({ xmin: z.number(), ymin: z.number(), xmax: z.number(), ymax: z.number() }),
      ),
      dataUri: z.string(),
    }),
  ),
}) satisfies z.ZodType<RunSnapshot, unknown>;
