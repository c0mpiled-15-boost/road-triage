import type { Decision } from "@road-triage/domain";
import type { SkillPort } from "@road-triage/triage";
import { expect, test } from "vite-plus/test";
import { gate, isSooner, needsFollowUp, propose, runEpisode, runRound } from "../src/index.ts";
import type {
  AnalystPort,
  AppTicketPort,
  ApprovalPort,
  DayTrace,
  EpisodeConfig,
  Ticket,
} from "../src/index.ts";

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
  propose: async () => ({
    proposals: [
      {
        id: "R001",
        when: { damageClass: "D40" },
        then: { priority: 90, deadlineHours: 48 },
        origin: "loop",
        rationale: "potholes carry the highest risk",
        tickets: [1],
      },
    ],
    verdicts: [{ ticketId: 1, verdict: "B", reason: "ポットホールの優先度が低すぎました。" }],
  }),
};
const ticket: Ticket = {
  id: 1,
  filedAt: "2026-12-05T09:00:00.000Z",
  source: "staff",
  kind: "opinion",
  expectation: "sooner",
  hold: "none",
  reason: "穴なのに後回しになっている",
  snapshot: {
    facts: {
      caseId: "c1",
      segmentId: "s1",
      damageClass: "D40",
      emergencyRoute: false,
      nearSchool: false,
      trafficClass: 2,
      confidence: 0.8,
      detectionCount: 2,
    },
    decision: { caseId: "c1", priority: 10, deadlineHours: 720, origin: "llm", ruleId: null },
    release: null,
    source: { kind: "simulation", seed: 1, day: 3, outcome: "waiting" },
  },
  status: "open",
  verdict: null,
  verdictReason: null,
  ruleIds: [],
  version: null,
};
const yes: ApprovalPort = { approve: async () => "auto" };

test("a round gates the analyst's proposal by replay and reports on holdout seeds", async () => {
  const input = {
    round: 1,
    rules: [],
    history: [],
    tickets: [ticket],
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
  expect(report.tickets).toEqual([
    {
      ticketId: 1,
      status: "classified",
      verdict: "B",
      verdictReason: "ポットホールの優先度が低すぎました。",
      ruleIds: ["R001"],
      version: null,
    },
  ]);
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

test("propose files the app's tickets from the month and has the analyst classify them too", async () => {
  const stored: Array<Ticket> = [];
  const store: AppTicketPort = {
    tickets: () => stored,
    release: () => 4,
    file: (filings) => {
      const raised = filings.map((filing, index): Ticket => ({
        ...filing,
        id: 100 + index,
        filedAt: "2026-12-05T09:00:00.000Z",
        source: "app",
        status: "open",
        verdict: null,
        verdictReason: null,
        ruleIds: [],
        version: null,
      }));
      stored.push(...raised);
      return raised;
    },
  };
  let seen: ReadonlyArray<Ticket> = [];
  const analyst: AnalystPort = {
    propose: async ({ tickets }) => {
      seen = tickets;
      return {
        proposals: [],
        verdicts: tickets.map(({ id }) => ({ ticketId: id, verdict: "D", reason: "妥当" })),
      };
    },
  };
  // Every case waits at priority 10, so potholes wait long and cracks have time to worsen.
  const answer = await propose(
    { rules: [], history: [], tickets: [ticket], improvement: [config(1)] },
    { skill: lowPrioritySkill, analyst, appTickets: store },
  );
  const raised = seen.filter(({ source }) => source === "app");
  expect(seen[0]).toBe(ticket);
  expect(raised.length).toBeGreaterThan(0);
  expect(raised.every(({ snapshot }) => snapshot.release === 4)).toBe(true);
  expect(raised.every(({ snapshot }) => snapshot.detail !== undefined)).toBe(true);
  expect(answer.verdicts.map(({ ticketId }) => ticketId)).toEqual(seen.map(({ id }) => id));
  // The app's new tickets count as seen, so they never start a follow-up round on their own.
  expect(answer.seen).toEqual(seen.map(({ id }) => id));
  expect(needsFollowUp([ticket, ...stored], answer.seen)).toBe(false);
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
