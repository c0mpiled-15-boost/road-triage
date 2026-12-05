import type { CaseFacts, Decision } from "@road-triage/domain";
import type { SkillPort } from "@road-triage/triage";
import { expect, test } from "vite-plus/test";
import { deskDay, runEpisode, traceDay } from "../src/index.ts";
import type { DayTrace, EpisodeConfig } from "../src/index.ts";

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

test("lists the day's new cases by priority, then deadline, with what the crews did", () => {
  const day = deskDay({
    day: 14,
    detections: 9,
    openCases: 5,
    triaged: [triaged("low", 10, 72), triaged("urgent", 90, 48), triaged("sooner", 90, 24)],
    visits: [
      { ...triaged("urgent", 90, 48), repaired: true },
      { ...triaged("sooner", 90, 24), repaired: false },
      { ...triaged("older", 50, 72), repaired: true },
    ],
  });
  expect(day.cases.map((c) => [c.facts.caseId, c.outcome])).toEqual([
    ["sooner", "falsePositive"],
    ["urgent", "repaired"],
    ["low", "waiting"],
  ]);
  expect(day).toMatchObject({ day: 14, detections: 9, openCases: 5, visits: 3, repaired: 2 });
});

const config: EpisodeConfig = {
  days: 10,
  crews: 1,
  world: {
    seed: 7,
    segments: 50,
    newDamagesPerDay: 40,
    detectionRate: 0.5,
    duplicateRate: 0.3,
    falsePositivesPerDay: 3,
  },
};
const skill: SkillPort = {
  judge: async (cases): Promise<ReadonlyArray<Decision>> =>
    cases.map((item, index) => ({
      caseId: item.caseId,
      priority: (index * 37) % 100,
      deadlineHours: 72,
      origin: "llm",
      ruleId: undefined,
    })),
};

test("a day traced alone matches the same day of the full period", async () => {
  const days: Array<DayTrace> = [];
  await runEpisode(config, [], skill, (trace) => days.push(trace));
  expect(await traceDay(config, [], skill, 6)).toEqual(days[6]);
});
