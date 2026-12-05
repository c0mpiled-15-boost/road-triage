import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vite-plus/test";
import { analystContract } from "../src/adapters/analyst.ts";
import {
  fileAppTickets,
  fileTicket,
  loadTickets,
  openTickets,
  updateTickets,
} from "../src/adapters/tickets.ts";
import type { TicketFiling } from "../src/adapters/tickets.ts";

const filing: TicketFiling = {
  kind: "outcome",
  expectation: "later",
  hold: "none",
  reason: "巡回したら誤検知だった",
  snapshot: {
    facts: {
      caseId: "c1",
      segmentId: "s1",
      damageClass: "D20",
      emergencyRoute: false,
      nearSchool: true,
      trafficClass: 2,
      confidence: 0.42,
      detectionCount: 1,
    },
    decision: { caseId: "c1", priority: 70, deadlineHours: 48, origin: "rule", ruleId: "R004" },
    release: 3,
    source: { kind: "reports", place: "桜町駅 東口通り", reportIds: ["5"], crewToday: true },
  },
};

test("a filed ticket is open with its snapshot until the factory writes a verdict", () => {
  const file = join(mkdtempSync(join(tmpdir(), "tickets-")), "tickets.json");
  expect(loadTickets(file)).toEqual([]);
  const first = fileTicket(filing, new Date("2026-12-05T09:00:00Z"), file);
  const second = fileTicket(filing, new Date("2026-12-05T09:05:00Z"), file);
  expect([first.id, second.id]).toEqual([1, 2]);
  expect(first).toMatchObject({ status: "open", verdict: null, snapshot: filing.snapshot });

  updateTickets(
    [
      {
        ticketId: 2,
        status: "classified",
        verdict: "B",
        verdictReason: "低い確信度の単発検知を高く見すぎていました。",
        ruleIds: ["R012"],
        version: null,
      },
    ],
    file,
  );
  expect(openTickets(file).map(({ id }) => id)).toEqual([1]);
  expect(loadTickets(file)[1]).toMatchObject({
    status: "classified",
    verdict: "B",
    ruleIds: ["R012"],
  });
});

test("tickets saved before app tickets load as staff's; app tickets take the next ids", () => {
  const file = join(mkdtempSync(join(tmpdir(), "tickets-")), "tickets.json");
  const { source: _source, ...old } = fileTicket(filing, new Date("2026-12-05T09:00:00Z"), file);
  writeFileSync(file, JSON.stringify([old]));
  expect(loadTickets(file)[0]?.source).toBe("staff");

  const raised = fileAppTickets(
    [
      {
        kind: "worsened",
        expectation: "sooner",
        hold: "none",
        reason: "A crack left waiting became a pothole before it was repaired.",
        snapshot: {
          ...filing.snapshot,
          detail: "When a crew repaired it on Day 13, it had become a pothole (D40).",
        },
      },
    ],
    new Date("2026-12-05T10:00:00Z"),
    file,
  );
  expect(raised.map(({ id, source, status }) => [id, source, status])).toEqual([
    [2, "app", "open"],
  ]);
  expect(loadTickets(file)[1]?.snapshot.detail).toContain("Day 13");
});

test("the analyst contract states the ticket rules the code enforces", () => {
  expect(analystContract(0.005)).toContain("A B verdict needs at least one rule citing the ticket");
});
