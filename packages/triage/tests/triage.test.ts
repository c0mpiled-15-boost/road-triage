import type { CaseFacts, Decision } from "@road-triage/domain";
import { expect, test } from "vite-plus/test";
import { dedupe, triage } from "../src/index.ts";
import type { SkillPort } from "../src/index.ts";

const pothole: CaseFacts = {
  caseId: "k1",
  segmentId: "s1",
  damageClass: "D40",
  emergencyRoute: true,
  nearSchool: false,
  trafficClass: 1,
  confidence: 0.5,
  detectionCount: 1,
};
const neverCalled: SkillPort = {
  judge: async (): Promise<ReadonlyArray<Decision>> => {
    throw new Error("skill must not be called");
  },
};

test("an emergency-route pothole is decided by the guardrail, never by the LLM", async () => {
  const [decision] = await triage([pothole], [], neverCalled);
  expect(decision?.origin).toBe("guardrail");
  expect(decision?.deadlineHours).toBe(24);
});

test("duplicate detections of one damage become one case", () => {
  const cases = dedupe([
    { id: "a", day: 0, segmentId: "s1", pos: 10, damageClass: "D40", confidence: 0.6 },
    { id: "b", day: 0, segmentId: "s1", pos: 12, damageClass: "D40", confidence: 0.8 },
  ]);
  expect(cases).toHaveLength(1);
  expect(cases[0]?.confidence).toBe(0.8);
});
