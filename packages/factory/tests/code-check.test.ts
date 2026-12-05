import type { CaseFacts, Decision, Rule, RuleThen } from "@road-triage/domain";
import { triage } from "@road-triage/triage";
import type { SkillPort } from "@road-triage/triage";
import { expect, test } from "vite-plus/test";
import { codeProblems, gate } from "../src/index.ts";
import type { EpisodeConfig } from "../src/index.ts";

const potholes = (decide: (facts: CaseFacts) => RuleThen | undefined): Rule => ({
  id: "R1",
  when: { damageClass: "D40" },
  then: { priority: 60, deadlineHours: 72 },
  origin: "loop",
  approvedBy: "auto",
  rationale: "test",
  code: { source: "(compiled by the test)", decide },
});
const byReports = potholes((facts) =>
  facts.detectionCount >= 3 ? { priority: 90, deadlineHours: 48 } : undefined,
);
const lowPrioritySkill: SkillPort = {
  judge: async (cases): Promise<ReadonlyArray<Decision>> =>
    cases.map((item) => ({
      caseId: item.caseId,
      priority: 10,
      deadlineHours: 720,
      origin: "llm",
      ruleId: undefined,
    })),
};

const fact = (caseId: string, detectionCount: number): CaseFacts => ({
  caseId,
  segmentId: "s1",
  damageClass: "D40",
  emergencyRoute: false,
  nearSchool: false,
  trafficClass: 2,
  confidence: 0.9,
  detectionCount,
});

test("a rule's code decides the cases it matches and falls back to then", async () => {
  const decisions = await triage([fact("many", 4), fact("one", 1)], [byReports], lowPrioritySkill);
  expect(decisions.map(({ caseId, priority, origin }) => ({ caseId, priority, origin }))).toEqual([
    { caseId: "many", priority: 90, origin: "rule" },
    { caseId: "one", priority: 60, origin: "rule" },
  ]);
});

test("code that stays in range and answers the same twice passes its tests", () => {
  expect(codeProblems(byReports)).toEqual([]);
});

test("code tests report out-of-range answers, throws and changing answers", () => {
  let calls = 0;
  expect(
    codeProblems(potholes((facts) => ({ priority: facts.trafficClass * 50, deadlineHours: 72 }))),
  ).toContain(
    "code returned priority 150 for D40, traffic 3, confidence 0.05, 1 detections (whole number 0-100)",
  );
  expect(
    codeProblems(
      potholes(() => {
        throw new Error("boom");
      }),
    )[0],
  ).toMatch(/^code threw "boom" for D40/);
  expect(
    codeProblems(
      potholes(() => ({ priority: (calls += 1) % 2 === 0 ? 10 : 20, deadlineHours: 72 })),
    )[0],
  ).toMatch(/^code gave two answers for D40/);
});

test("the gate rejects code that fails its tests without replaying it", async () => {
  const config: EpisodeConfig = {
    days: 5,
    crews: 1,
    world: {
      seed: 3,
      segments: 30,
      newDamagesPerDay: 20,
      detectionRate: 0.5,
      duplicateRate: 0.3,
      falsePositivesPerDay: 2,
    },
  };
  const broken = potholes(() => ({ priority: 101, deadlineHours: 72 }));
  const result = await gate([config], [], [broken], lowPrioritySkill, 0.005);
  expect(result.passed).toBe(false);
  expect(result.reasons[0]).toMatch(/^R1: code returned priority 101/);
  expect(result.candidateRisk).toBe(result.baselineRisk);
});

test("the gate rejects code that does no better than its rule's then", async () => {
  const config: EpisodeConfig = {
    days: 5,
    crews: 1,
    world: {
      seed: 4,
      segments: 30,
      newDamagesPerDay: 20,
      detectionRate: 0.5,
      duplicateRate: 0.3,
      falsePositivesPerDay: 2,
    },
  };
  const echo = potholes(() => ({ priority: 60, deadlineHours: 72 }));
  const result = await gate([config], [], [echo], lowPrioritySkill, 0.005);
  expect(result.reasons).toContain(
    `code did not beat the same rule without it by 0.5% (${result.candidateRisk.toFixed(2)} without, ${result.candidateRisk.toFixed(2)} with)`,
  );
});
