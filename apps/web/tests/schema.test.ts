import type { RunSnapshot, SnapshotDay } from "@road-triage/domain";
import { expect, test } from "vite-plus/test";
import { RunSnapshotSchema } from "../src/snapshot/schema.ts";

const day: SnapshotDay = {
  day: 14,
  detections: 3,
  openCases: 2,
  visits: 1,
  repaired: 1,
  cases: [
    {
      facts: {
        caseId: "C1",
        segmentId: "S1",
        damageClass: "D40",
        emergencyRoute: true,
        nearSchool: false,
        trafficClass: 3,
        confidence: 0.92,
        detectionCount: 2,
      },
      decision: {
        caseId: "C1",
        priority: 95,
        deadlineHours: 24,
        origin: "guardrail",
        ruleId: undefined,
      },
      outcome: "repaired",
    },
  ],
};

const snapshot: RunSnapshot = {
  version: 1,
  runId: "run-1",
  models: { skill: "skill-model", analyst: "analyst-model" },
  seed: 901,
  before: day,
  after: day,
  rounds: [
    {
      round: 1,
      riskExpected: 12.5,
      deadlineViolations: 0,
      rules: 1,
      proposals: [
        { id: "R001", passed: true, adopted: true, baselineRisk: 13, candidateRisk: 12.5 },
      ],
    },
  ],
  references: [
    {
      damageClass: "D40",
      width: 600,
      height: 600,
      boxes: [{ xmin: 1, ymin: 2, xmax: 3, ymax: 4 }],
      dataUri: "data:,",
    },
  ],
};

test("reads back what the CLI wrote, including decisions without a rule id", () => {
  const written = JSON.stringify(snapshot);
  expect(written).not.toContain('"ruleId"');
  expect(RunSnapshotSchema.parse(JSON.parse(written))).toEqual(snapshot);
});

test("rejects a snapshot from another contract version", () => {
  expect(() => RunSnapshotSchema.parse({ ...snapshot, version: 2 })).toThrow();
});
