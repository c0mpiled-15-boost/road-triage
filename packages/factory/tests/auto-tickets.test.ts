import type { CaseFacts, DamageClass, Decision } from "@road-triage/domain";
import { expect, test } from "vite-plus/test";
import { raiseAppTickets } from "../src/index.ts";
import type { AppTicketContext, CaseRecord, DamageFate } from "../src/index.ts";

const facts = (
  caseId: string,
  damageClass: DamageClass,
  trafficClass: 1 | 2 | 3,
  nearSchool = false,
): CaseFacts => ({
  caseId,
  segmentId: `s-${caseId}`,
  damageClass,
  emergencyRoute: false,
  nearSchool,
  trafficClass,
  confidence: 0.8,
  detectionCount: 1,
});
const decision = (caseId: string, priority: number, deadlineHours: number): Decision => ({
  caseId,
  priority,
  deadlineHours,
  origin: "rule",
  ruleId: "R001",
});
const record = (
  seen: CaseFacts,
  ageDays: number,
  deadlineHours: number,
  outcome: CaseRecord["outcome"] = "open",
): CaseRecord => ({
  facts: seen,
  decision: decision(seen.caseId, 40, deadlineHours),
  outcome,
  ageDays,
});
const fate = (
  seen: CaseFacts,
  nowClass: DamageClass,
  severity: number,
  repairedDay: number | undefined,
): DamageFate => ({
  damage: {
    id: `d-${seen.caseId}`,
    segmentId: seen.segmentId,
    pos: 0,
    damageClass: nowClass,
    severity,
    baseDamaged: false,
    openedDay: 0,
  },
  segment: {
    id: seen.segmentId,
    trafficClass: seen.trafficClass,
    emergencyRoute: false,
    nearSchool: seen.nearSchool,
    x: 0,
    y: 0,
  },
  repairedDay,
  triage: { facts: seen, decision: decision(seen.caseId, 20, 720) },
});
const context: AppTicketContext = { seed: 7, days: 30, release: 3, existing: [] };

// Ten short waits so the 90th percentile sits at the longest case.
const quiet = Array.from({ length: 10 }, (_, index) =>
  record(facts(`q${index}`, "D00", 1), 1, 720, "repaired"),
);

test("a high-risk case past its deadline raises a long-wait ticket with the days it waited", () => {
  const overdue = facts("late", "D40", 2);
  const tickets = raiseAppTickets(
    {
      records: [
        ...quiet,
        record(overdue, 5, 48),
        // Low risk: a quiet-road crack past its deadline is not raised.
        record(facts("crack", "D00", 1), 9, 48),
        // Crews found nothing: no risk was at stake.
        record(facts("ghost", "D40", 3), 9, 24, "false_positive"),
      ],
      fates: [],
    },
    context,
  );
  expect(tickets).toHaveLength(1);
  const [ticket] = tickets;
  expect(ticket?.kind).toBe("longWait");
  expect(ticket?.hold).toBe("none");
  expect(ticket?.snapshot.facts).toBe(overdue);
  expect(ticket?.snapshot.release).toBe(3);
  expect(ticket?.snapshot.source).toEqual({
    kind: "simulation",
    seed: 7,
    day: 29,
    outcome: "waiting",
  });
  expect(ticket?.snapshot.detail).toBe(
    "Waited 5 days since intake; 3 days past its 48-hour deadline; still unrepaired at month end.",
  );
});

test("a high-risk wait in the month's longest 10% is raised even within its deadline", () => {
  const [ticket] = raiseAppTickets(
    { records: [...quiet, record(facts("slow", "D20", 3), 12, 720, "repaired")], fates: [] },
    context,
  );
  expect(ticket?.reason).toContain("longest 10%");
  expect(ticket?.snapshot.detail).toBe(
    "Waited 12 days since intake; deadline 720 hours; among the month's longest 10% of waits; repaired since.",
  );
});

test("a crack left waiting that became a pothole raises a worsened ticket", () => {
  const crack = facts("c1", "D10", 2);
  const tickets = raiseAppTickets(
    {
      records: [],
      fates: [
        fate(crack, "D40", 0.6, 12),
        // Stayed a crack: nothing worsened.
        fate(facts("c2", "D10", 3), "D10", 0.9, undefined),
        // Already a pothole when triaged.
        fate(facts("c3", "D40", 3), "D40", 0.9, undefined),
      ],
    },
    context,
  );
  expect(tickets.map(({ kind, snapshot }) => [kind, snapshot.facts.caseId])).toEqual([
    ["worsened", "c1"],
  ]);
  expect(tickets[0]?.snapshot.facts.damageClass).toBe("D10");
  expect(tickets[0]?.snapshot.detail).toBe(
    "At intake: a crack (D10), priority 20, deadline 720 hours (R001). When a crew repaired it on Day 13, it had become a pothole (D40).",
  );
});

test("tickets are capped per kind, one per situation, riskiest first", () => {
  const fates = [
    fate(facts("low", "D00", 1), "D40", 0.3, undefined),
    fate(facts("high", "D00", 3, true), "D40", 0.9, undefined),
    // Same situation as "high", less at stake: skipped.
    fate(facts("twin", "D00", 3, true), "D40", 0.5, undefined),
    fate(facts("mid", "D20", 2), "D40", 0.7, undefined),
  ];
  const tickets = raiseAppTickets({ records: [], fates }, { ...context, perKind: 2 });
  expect(tickets.map(({ snapshot }) => snapshot.facts.caseId)).toEqual(["high", "mid"]);
});

test("a situation with an open or classified ticket of the same kind is not raised again", () => {
  const month = { records: [], fates: [fate(facts("c1", "D10", 2), "D40", 0.6, undefined)] };
  const [raised] = raiseAppTickets(month, context);
  if (raised === undefined) {
    throw new Error("expected a ticket");
  }
  for (const status of ["open", "classified"] as const) {
    expect(raiseAppTickets(month, { ...context, existing: [{ ...raised, status }] })).toEqual([]);
  }
  for (const status of ["released", "declined"] as const) {
    expect(raiseAppTickets(month, { ...context, existing: [{ ...raised, status }] })).toHaveLength(
      1,
    );
  }
  // A staff ticket on the same situation does not stop the app's.
  expect(
    raiseAppTickets(month, {
      ...context,
      existing: [{ ...raised, kind: "opinion", status: "open" }],
    }),
  ).toHaveLength(1);
});
