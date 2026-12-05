import type { CaseFacts, Decision } from "@road-triage/domain";
import { expect, test } from "vite-plus/test";
import { summarizeByConfidence } from "../src/index.ts";
import type { CaseRecord, DamageFate } from "../src/index.ts";

const decision: Decision = {
  caseId: "c",
  priority: 50,
  deadlineHours: 72,
  origin: "llm",
  ruleId: undefined,
};
const facts = (confidence: number, detectionCount: number): CaseFacts => ({
  caseId: "c",
  segmentId: "s1",
  damageClass: "D20",
  emergencyRoute: false,
  nearSchool: false,
  trafficClass: 2,
  confidence,
  detectionCount,
});
const record = (seen: CaseFacts, outcome: CaseRecord["outcome"]): CaseRecord => ({
  facts: seen,
  decision,
  outcome,
  ageDays: 1,
});
const repaired = (seen: CaseFacts, severity: number): DamageFate => ({
  damage: {
    id: "d",
    segmentId: "s1",
    pos: 0,
    damageClass: "D20",
    severity,
    baseDamaged: false,
    openedDay: 0,
  },
  segment: { id: "s1", trafficClass: 2, emergencyRoute: false, nearSchool: false, x: 0, y: 0 },
  repairedDay: 3,
  triage: { facts: seen, decision },
});

test("confidence bands count false positives and average the severity crews found", () => {
  const bands = summarizeByConfidence(
    [
      record(facts(0.31, 1), "false_positive"),
      record(facts(0.35, 1), "open"),
      record(facts(0.72, 1), "repaired"),
      record(facts(0.78, 1), "repaired"),
      record(facts(0.75, 3), "repaired"),
    ],
    [repaired(facts(0.72, 1), 0.4), repaired(facts(0.78, 1), 0.6), repaired(facts(0.75, 3), 0.9)],
  );
  expect(bands).toEqual([
    {
      from: 0.3,
      repeated: false,
      cases: 2,
      visited: 1,
      falsePositives: 1,
      meanSeverityFound: undefined,
    },
    { from: 0.7, repeated: false, cases: 2, visited: 2, falsePositives: 0, meanSeverityFound: 0.5 },
    { from: 0.7, repeated: true, cases: 1, visited: 1, falsePositives: 0, meanSeverityFound: 0.9 },
  ]);
});
