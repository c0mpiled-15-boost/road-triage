import type { CaseFacts, Decision } from "@road-triage/domain";
import type { DayTrace } from "@road-triage/factory";
import { expect, test } from "vite-plus/test";
import { snapshotOf } from "../src/snapshot.ts";

function triaged(caseId: string, priority: number, deadlineHours: number) {
  const facts: CaseFacts = {
    caseId,
    segmentId: "S1",
    damageClass: "D40",
    emergencyRoute: false,
    nearSchool: false,
    trafficClass: 2,
    confidence: 0.9,
    detectionCount: 1,
  };
  const decision: Decision = { caseId, priority, deadlineHours, origin: "llm", ruleId: undefined };
  return { facts, decision };
}

const day: DayTrace = {
  day: 14,
  detections: 9,
  openCases: 5,
  triaged: [triaged("low", 10, 72), triaged("urgent", 90, 48), triaged("sooner", 90, 24)],
  visits: [
    { ...triaged("urgent", 90, 48), repaired: true },
    { ...triaged("sooner", 90, 24), repaired: false },
    { ...triaged("older", 50, 72), repaired: true },
  ],
};

test("lists the day's new cases by priority, then deadline, with what the crews did", () => {
  const snapshot = snapshotOf({
    runId: "run-1",
    models: { skill: "skill-model", analyst: "analyst-model" },
    records: [],
    images: [],
    seed: 7,
    before: day,
    after: day,
    days: 30,
  });
  expect(snapshot.after.cases.map((c) => [c.facts.caseId, c.outcome])).toEqual([
    ["sooner", "falsePositive"],
    ["urgent", "repaired"],
    ["low", "waiting"],
  ]);
  expect(snapshot.after).toMatchObject({ day: 14, detections: 9, openCases: 5, visits: 3 });
  expect(snapshot.after.repaired).toBe(2);
});
