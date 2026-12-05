import type { Decision } from "@road-triage/domain";
import type { SkillPort } from "@road-triage/triage";
import { expect, test } from "vite-plus/test";
import { gate, isSooner, runEpisode, runRound } from "../src/index.ts";
import type { AnalystPort, ApprovalPort, DayTrace, EpisodeConfig } from "../src/index.ts";

const config = (seed: number): EpisodeConfig => ({
  days: 10,
  crews: 1,
  world: {
    seed,
    segments: 50,
    newDamagesPerDay: 40,
    detectionRate: 0.5,
    duplicateRate: 0.3,
    falsePositivesPerDay: 3,
  },
});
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
const potholesFirst: AnalystPort = {
  propose: async () => [
    {
      id: "R001",
      when: { damageClass: "D40" },
      then: { priority: 90, deadlineHours: 48 },
      origin: "loop",
      rationale: "potholes carry the highest risk",
    },
  ],
};
const yes: ApprovalPort = { approve: async () => "auto" };

test("a round gates the analyst's proposal by replay and reports on holdout seeds", async () => {
  const input = {
    round: 1,
    rules: [],
    history: [],
    improvement: [config(1), config(2)],
    holdout: [config(900)],
    minImprovement: 0.005,
  };
  const report = await runRound(input, {
    skill: lowPrioritySkill,
    analyst: potholesFirst,
    approval: yes,
  });
  const [only] = report.proposals;
  expect(only?.gate.candidateRisk).toBeLessThan(only?.gate.baselineRisk ?? 0);
  expect(only?.adopted).toBe(true);
  expect(report.holdout.ruleDecidedRatio).toBeGreaterThan(0);
});

test("records carry the facts each decision was made on", async () => {
  const highConfidenceRule = {
    id: "R1",
    when: { minConfidence: 0.8 },
    then: { priority: 60, deadlineHours: 72 },
    origin: "loop",
    approvedBy: "auto",
    rationale: "test",
  } as const;
  const { records } = await runEpisode(config(3), [highConfidenceRule], lowPrioritySkill);
  const contradicting = records.filter(
    (record) => record.decision.origin === "llm" && record.facts.confidence >= 0.8,
  );
  expect(records.length).toBeGreaterThan(0);
  expect(contradicting).toEqual([]);
});

test("the gate finds no repair shifts when the rules do not change", async () => {
  const result = await gate([config(5)], [], [], lowPrioritySkill, 0.005);
  expect(result.shifts).toEqual({
    sooner: 0,
    later: 0,
    soonerDays: 0,
    laterDays: 0,
    examples: [],
  });
});

test("the gate lists damage the candidate repairs sooner and later", async () => {
  const potholeRule = {
    id: "R001",
    when: { damageClass: "D40" },
    then: { priority: 90, deadlineHours: 48 },
    origin: "loop",
    approvedBy: "auto",
    rationale: "test",
  } as const;
  const { shifts } = await gate([config(6), config(7)], [], [potholeRule], lowPrioritySkill, 0.005);
  const fixedEarlier = shifts.examples.filter((shift) => isSooner(shift));
  expect(shifts.sooner).toBeGreaterThan(0);
  expect(fixedEarlier.length).toBe(Math.min(3, shifts.sooner));
  expect(shifts.examples.slice(0, fixedEarlier.length)).toEqual(fixedEarlier);
  expect(shifts.examples.length).toBe(fixedEarlier.length + Math.min(3, shifts.later));
  expect(fixedEarlier.some((shift) => shift.after.damageClass === "D40")).toBe(true);
  expect(
    fixedEarlier.some(
      ({ before, after }) => before.triage?.origin === "llm" && after.triage?.ruleId === "R001",
    ),
  ).toBe(true);
  expect(shifts.soonerDays).toBeGreaterThanOrEqual(shifts.sooner);
  expect(shifts.laterDays).toBeGreaterThanOrEqual(shifts.later);
});

test("day traces add up to the episode's metrics", async () => {
  const traces: Array<DayTrace> = [];
  const { metrics } = await runEpisode(config(4), [], lowPrioritySkill, (trace) =>
    traces.push(trace),
  );
  const visits = traces.flatMap((trace) => trace.visits);
  expect(traces.map((trace) => trace.day)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  expect(traces.reduce((sum, trace) => sum + trace.detections, 0)).toBe(
    metrics.detectionsPerDay * 10,
  );
  expect(
    traces.flatMap((trace) => trace.triaged).filter(({ decision }) => decision.origin === "llm")
      .length,
  ).toBe(metrics.llmJudgedCases);
  expect(visits.filter((visit) => !visit.repaired).length).toBe(metrics.wastedTrips);
});
