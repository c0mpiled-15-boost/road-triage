import { expect, test } from "vite-plus/test";
import { allSituations, firstMatchingRule, situationKey, situationOf } from "../src/index.ts";
import type { CaseFacts, Rule } from "../src/index.ts";

const facts: CaseFacts = {
  caseId: "k1",
  segmentId: "s1",
  damageClass: "D20",
  emergencyRoute: false,
  nearSchool: true,
  trafficClass: 3,
  confidence: 0.9,
  detectionCount: 2,
};
const rule = (id: string, when: Rule["when"], priority: number): Rule => ({
  id,
  when,
  then: { priority, deadlineHours: 72 },
  origin: "loop",
  approvedBy: "human",
  rationale: "test",
});

test("the more specific matching rule wins over a broader one", () => {
  const broad = rule("R1", { damageClass: "D20" }, 90);
  const specific = rule("R2", { damageClass: "D20", nearSchool: true }, 60);
  expect(firstMatchingRule([broad, specific], facts)?.id).toBe("R2");
});

test("a rule whose condition fails does not match", () => {
  expect(firstMatchingRule([rule("R3", { emergencyRoute: true }, 99)], facts)).toBeUndefined();
});

test("allSituations enumerates every situation key exactly once", () => {
  const keys = new Set(allSituations().map(situationKey));
  expect(keys.size).toBe(144);
  expect(keys.has(situationKey(situationOf(facts)))).toBe(true);
});

test("maxConfidence matches only detections below the bound", () => {
  const demote = rule("R9", { maxConfidence: 0.5 }, 5);
  expect(firstMatchingRule([demote], { ...facts, confidence: 0.3 })?.id).toBe("R9");
  expect(firstMatchingRule([demote], { ...facts, confidence: 0.5 })).toBeUndefined();
});
