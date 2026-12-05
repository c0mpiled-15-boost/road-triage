import { expect, test } from "vite-plus/test";
import { afterDecision, afterReplay, settleVerdicts } from "../src/index.ts";
import type { GateResult, RuleProposal } from "../src/index.ts";

const rule = (id: string, tickets?: ReadonlyArray<number>): RuleProposal => ({
  id,
  when: { damageClass: "D40" },
  then: { priority: 90, deadlineHours: 48 },
  origin: "loop",
  rationale: "test",
  tickets: tickets ?? [],
});

const gate = (passed: boolean, candidateRisk: number): GateResult => ({
  passed,
  reasons: [],
  baselineRisk: 100,
  candidateRisk,
  candidateViolations: 0,
  shifts: { sooner: 0, later: 0, soonerDays: 0, laterDays: 0, examples: [] },
});

const open = (id: number) => ({ id, hold: "none" as const });

test("a B verdict without a rule citing it becomes D; citations keep only B tickets", () => {
  const { proposals, verdicts } = settleVerdicts([open(1), open(2), open(3)], {
    proposals: [rule("R010", [1, 2, 9])],
    verdicts: [
      { ticketId: 1, verdict: "B", reason: "重みが低い" },
      { ticketId: 2, verdict: "A", reason: "歩行者の多さが記録にない" },
      { ticketId: 3, verdict: "B", reason: "危険度を低く見た" },
      { ticketId: 3, verdict: "C", reason: "duplicate" },
      { ticketId: 7, verdict: "D", reason: "not an open ticket" },
    ],
  });
  expect(proposals.map((proposal) => proposal.tickets)).toEqual([[1]]);
  expect(verdicts.map(({ ticketId, verdict }) => [ticketId, verdict])).toEqual([
    [1, "B"],
    [2, "A"],
    [3, "D"],
  ]);
  expect(verdicts[2]?.reason).toContain("no rule change was proposed");
});

test("a citation of a ticket that is not B is dropped from the rule", () => {
  const { proposals } = settleVerdicts([open(1)], {
    proposals: [rule("R010", [1])],
    verdicts: [{ ticketId: 1, verdict: "D", reason: "妥当" }],
  });
  expect(proposals[0]).not.toHaveProperty("tickets");
});

test("a B ticket whose rules all fail the replay becomes D with the replay numbers", () => {
  const [failed, waiting] = afterReplay(
    [
      { ticketId: 1, verdict: "B", reason: "重みが低い" },
      { ticketId: 2, verdict: "B", reason: "危険度を低く見た" },
    ],
    [
      { proposal: rule("R010", [1]), gate: gate(false, 100.4) },
      { proposal: rule("R011", [2]), gate: gate(false, 101) },
      { proposal: rule("R012", [2]), gate: gate(true, 98) },
    ],
  );
  expect(failed).toMatchObject({ status: "classified", verdict: "D", ruleIds: [] });
  expect(failed?.verdictReason).toContain("R010: risk 100.00 → 100.40 (+0.4%)");
  expect(waiting).toMatchObject({ status: "classified", verdict: "B", ruleIds: ["R012"] });
});

test("a person's decision answers a B ticket with the release, or declines it", () => {
  const updates = afterReplay(
    [
      { ticketId: 1, verdict: "B", reason: "重みが低い" },
      { ticketId: 2, verdict: "B", reason: "危険度を低く見た" },
      { ticketId: 3, verdict: "C", reason: "業者待ち" },
    ],
    [
      { proposal: rule("R010", [1]), gate: gate(true, 97) },
      { proposal: rule("R011", [2]), gate: gate(true, 98) },
    ],
  );
  expect(
    afterDecision(updates, ["R010"], 7).map(({ ticketId, status, version }) => [
      ticketId,
      status,
      version,
    ]),
  ).toEqual([
    [1, "released", 7],
    [2, "declined", null],
    [3, "classified", null],
  ]);
});

test("a case recorded as held up is C by code, whatever the analyst said or left out", () => {
  const { proposals, verdicts } = settleVerdicts(
    [
      { id: 1, hold: "ordering" },
      { id: 2, hold: "contractor" },
    ],
    {
      proposals: [rule("R010", [1])],
      verdicts: [{ ticketId: 1, verdict: "B", reason: "重みが低い" }],
    },
  );
  expect(verdicts.map(({ ticketId, verdict }) => [ticketId, verdict])).toEqual([
    [1, "C"],
    [2, "C"],
  ]);
  expect(verdicts[0]?.reason).toContain("waiting for an order");
  expect(proposals[0]).not.toHaveProperty("tickets");
});
