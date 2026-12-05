import { damageClasses } from "@road-triage/domain";
import type { Decision } from "@road-triage/domain";
import { expect, test } from "vite-plus/test";
import { triageReports } from "../src/index.ts";
import type { Photo, PhotoReaderPort, Report, Road, SkillPort } from "../src/index.ts";

const photo = (label: string): Photo => ({ mime: "image/jpeg", base64: label });

/** Reads the damage written into the fake photo; anything else, like "blur", cannot be read. */
const reader: PhotoReaderPort = {
  read: async ({ base64 }) => {
    const [label, confidence] = base64.split(":");
    const damageClass = damageClasses.find((known) => known === label);
    return damageClass === undefined
      ? undefined
      : { damageClass, confidence: Number(confidence), note: base64 };
  },
};

const skill: SkillPort = {
  judge: async (cases): Promise<ReadonlyArray<Decision>> =>
    cases.map(({ caseId }) => ({
      caseId,
      priority: 40,
      deadlineHours: 168,
      origin: "llm",
      ruleId: undefined,
    })),
};

const roads = new Map<string, Road>([
  ["駅前", { segmentId: "S1", emergencyRoute: false, nearSchool: false, trafficClass: 3 }],
  ["港橋", { segmentId: "S2", emergencyRoute: true, nearSchool: false, trafficClass: 3 }],
]);

const report = (id: string, place: string, image: string | undefined): Report => ({
  id,
  place,
  text: "",
  photo: image === undefined ? { status: "none" } : { status: "ok", photo: photo(image) },
});

test("merges reports of one damage, puts emergency potholes first and skips what it cannot read", async () => {
  const result = await triageReports({
    reports: [
      report("1", "駅前", "D00:0.6"),
      report("2", "駅前", "D00:0.9"),
      report("3", "港橋", "D40:0.8"),
      report("4", "駅前", undefined),
      report("5", "どこか", "D10:0.7"),
      report("6", "駅前", "blur"),
      { id: "7", place: "駅前", text: "", photo: { status: "unusable", problem: "photo.heic" } },
    ],
    roads,
    rules: [],
    skill,
    reader,
    crews: 1,
    crewDaysOf: () => 1,
  });
  expect(result.cases.map((c) => [c.place, c.reportIds, c.decision.origin, c.crewToday])).toEqual([
    ["港橋", ["3"], "guardrail", true],
    ["駅前", ["1", "2"], "llm", false],
  ]);
  expect(result.cases[1]?.facts).toMatchObject({ confidence: 0.9, detectionCount: 2 });
  expect(result.skipped).toEqual([
    { reportId: "4", reason: "no-photo" },
    { reportId: "5", reason: "unknown-place" },
    { reportId: "6", reason: "unreadable" },
    { reportId: "7", reason: "photo-unusable" },
  ]);
});
