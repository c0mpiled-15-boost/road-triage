import { expect, test } from "vite-plus/test";
import { toReviewRun } from "../src/review/factory.ts";
import type { Candidate, TicketVerdict } from "../src/review/factory.ts";
import { kickOf, statusLabel } from "../src/tickets/wording.ts";
import { conditionsOf } from "../src/triage/wording.ts";

const run = { runId: "r1", createdAt: "2026-12-05T08:54:08.194Z" };
const finished = {
  adopted: [],
  version: null,
  effectiveFrom: null,
  rulesInForce: 8,
  holdout: { riskBefore: 11, riskAfter: 11 },
};
const candidate: Candidate = {
  id: "R010",
  rationale: "test",
  code: null,
  when: { damageClass: "D20", minConfidence: 0.6 },
  then: { priority: 55, deadlineHours: 96 },
  tickets: [],
  evidence: { riskBefore: 110, riskAfter: 108, violations: 0, sooner: 300, later: 200 },
};

const verdict: TicketVerdict = {
  ticketId: 3,
  status: "classified",
  verdict: "B",
  verdictReason: "通学路の亀甲状ひび割れを低く評価していました。",
  ruleIds: ["R010"],
  version: null,
};

test("a waiting round shows which tickets each candidate answers, and the round's verdicts", () => {
  const answering = { ...candidate, tickets: [3] };
  expect(
    toReviewRun({
      ...run,
      status: "suspended",
      steps: {
        approve: {
          status: "suspended",
          suspendPayload: { candidates: [answering], tickets: [verdict] },
        },
      },
    }),
  ).toMatchObject({ status: "waiting", candidates: [answering], tickets: [verdict] });
});

test("rounds from before tickets read as answering none", () => {
  const { tickets: _none, ...older } = candidate;
  const waiting = toReviewRun({
    ...run,
    status: "suspended",
    steps: { approve: { status: "suspended", suspendPayload: { candidates: [older] } } },
  });
  expect(waiting).toMatchObject({ status: "waiting", tickets: [] });
  expect(waiting.candidates[0]?.tickets).toEqual([]);
});

test("a finished round carries the tickets its release answered", () => {
  const released = { ...verdict, status: "released", version: 4 } as const;
  const result = {
    adopted: ["R010"],
    version: 4,
    effectiveFrom: "2026-12-06",
    rulesInForce: 9,
    holdout: { riskBefore: 11, riskAfter: 10.8 },
    tickets: [released],
  };
  const done = toReviewRun({ ...run, status: "success", result });
  expect(done).toMatchObject({ status: "done", tickets: [released] });
  expect(statusLabel(released)).toBe("Addressed in v4");
});

test("a new ticket starts a round only when the factory is free", () => {
  const free = toReviewRun({ ...run, status: "success", result: { ...finished, tickets: [] } });
  const busy = toReviewRun({ ...run, status: "running", steps: {} });
  expect(kickOf({ connected: true, runs: [free] })).toBe("start");
  expect(kickOf({ connected: true, runs: [busy, free] })).toBe("busy");
  expect(kickOf({ connected: false, url: "http://localhost:4111", reason: "down" })).toBe(
    "offline",
  );
});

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

test("conditions use English wording, and no conditions mean every other case", () => {
  expect(conditionsOf({ damageClass: "D40", emergencyRoute: false, minConfidence: 0.5 })).toBe(
    "Pothole · Non-emergency route · Confidence 0.5 or higher",
  );
  expect(conditionsOf({})).toBe("All cases without another matching rule");
});
