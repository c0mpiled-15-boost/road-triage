import { expect, test } from "vite-plus/test";
import { toReviewRun } from "../src/review/factory.ts";
import type { Candidate } from "../src/review/factory.ts";
import { conditionsOf } from "../src/triage/wording.ts";

const run = { runId: "r1", createdAt: "2026-12-05T08:54:08.194Z" };
const candidate: Candidate = {
  id: "R010",
  rationale: "test",
  code: null,
  when: { damageClass: "D20", minConfidence: 0.6 },
  then: { priority: 55, deadlineHours: 96 },
  evidence: { riskBefore: 110, riskAfter: 108, violations: 0, sooner: 300, later: 200 },
};

test("a running round reports the step in progress", () => {
  expect(
    toReviewRun({
      ...run,
      status: "running",
      steps: { analyze: { status: "success" }, replay: { status: "running" } },
    }),
  ).toMatchObject({ status: "running", step: "replay" });
});

test("a suspended round waits for a person with the rules that passed the gate", () => {
  expect(
    toReviewRun({
      ...run,
      status: "suspended",
      steps: {
        replay: { status: "success" },
        approve: { status: "suspended", suspendPayload: { candidates: [candidate] } },
      },
    }),
  ).toMatchObject({ status: "waiting", candidates: [candidate] });
});

test("a payload or result the desk cannot read is a failed round, not an empty one", () => {
  expect(
    toReviewRun({
      ...run,
      status: "suspended",
      steps: { approve: { status: "suspended", suspendPayload: { candidates: [{ id: 1 }] } } },
    }).status,
  ).toBe("failed");
  expect(toReviewRun({ ...run, status: "success", result: { adopted: "R010" } }).status).toBe(
    "failed",
  );
});

test("a finished round carries the release it made", () => {
  const result = {
    adopted: ["R010"],
    version: 3,
    effectiveFrom: "2026-12-06",
    rulesInForce: 8,
    holdout: { riskBefore: 11.01, riskAfter: 10.9 },
  };
  expect(toReviewRun({ ...run, status: "success", result })).toMatchObject({
    status: "done",
    result,
  });
});

test("conditions are worded in Japanese, and no conditions mean every other case", () => {
  expect(conditionsOf({ damageClass: "D40", emergencyRoute: false, minConfidence: 0.5 })).toBe(
    "ポットホール・緊急路線以外・確信度0.5以上",
  );
  expect(conditionsOf({})).toBe("ほかのルールに当たらないすべての案件");
});
