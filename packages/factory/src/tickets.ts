import type { CaseFacts, CaseOutcome, Decision } from "@road-triage/domain";
import type { AnalystAnswer, GateResult, RuleProposal } from "./ports.ts";

/**
 * Why a triage decision went wrong, as the factory sorts it (docs/requirements/factory-tickets.md §3):
 * A the facts it needed were not recorded, B the rules weighed recorded facts too low or too high,
 * C the delay came from outside triage (permits, orders, contractors), D the decision was right.
 */
export const verdicts = ["A", "B", "C", "D"] as const;
export type Verdict = (typeof verdicts)[number];

/** What the staff member filing the ticket wanted instead. */
export type TicketExpectation = "sooner" | "later" | "other";

/** What a staff member files: an opinion about the decision (F), or what crews found afterwards. */
export type StaffTicketKind = "opinion" | "outcome";

/**
 * What the app raises from the simulated month (factory-tickets.md §2): T2 a high-risk case waited
 * past its deadline or among the month's longest, T3 a crack left waiting became a pothole.
 */
export type AppTicketKind = "longWait" | "worsened";

export type TicketKind = StaffTicketKind | AppTicketKind;

/** Who raised the ticket: a staff member, or the app from the data. */
export type TicketOrigin = "staff" | "app";

/** Why work on the case stood still, if it did: inquiries to another office, orders, contractors. */
export const ticketHolds = ["none", "jurisdiction", "ordering", "contractor"] as const;
export type TicketHold = (typeof ticketHolds)[number];

/** What the desk knew when the ticket was filed; later findings never leak into it. */
export interface TicketSnapshot {
  readonly facts: CaseFacts;
  readonly decision: Omit<Decision, "ruleId"> & { readonly ruleId: string | null };
  /** The release that judged the case, or null before the factory has released any. */
  readonly release: number | null;
  readonly source: TicketSource;
  /** App tickets: what the data showed after the decision (days waited, what the damage became). */
  readonly detail?: string;
}

/** The case a ticket is about: one built from residents' reports, or a simulated desk day. */
export type TicketSource =
  | {
      readonly kind: "reports";
      readonly place: string;
      readonly reportIds: ReadonlyArray<string>;
      /** Whether the day's crew plan sent a crew. */
      readonly crewToday: boolean;
    }
  | {
      readonly kind: "simulation";
      readonly seed: number;
      /** Zero-based day of the episode. */
      readonly day: number;
      /** Where the day's crew visits left the case. */
      readonly outcome: CaseOutcome;
    };

export type TicketStatus = "open" | "classified" | "released" | "declined";

/** An objection to one triage decision, and what the factory made of it. */
export interface Ticket {
  readonly id: number;
  readonly filedAt: string;
  readonly source: TicketOrigin;
  readonly kind: TicketKind;
  readonly expectation: TicketExpectation;
  readonly reason: string;
  /** Recorded by the staff member: a hold makes the ticket C (outside triage) by code. */
  readonly hold: TicketHold;
  readonly snapshot: TicketSnapshot;
  /** open → classified (A–D) → for B: released (a version cites it) or declined (by a person). */
  readonly status: TicketStatus;
  readonly verdict: Verdict | null;
  /** For the staff member: why the factory sorted the ticket so. */
  readonly verdictReason: string | null;
  /** For B: the rules answering it that passed the replay gate (or were released). */
  readonly ruleIds: ReadonlyArray<string>;
  readonly version: number | null;
}

/** The analyst's verdict on one ticket. */
export interface TicketVerdict {
  readonly ticketId: number;
  readonly verdict: Verdict;
  readonly reason: string;
}

/** A ticket's new status, written back to the ticket store. */
export interface TicketUpdate {
  readonly ticketId: number;
  readonly status: Exclude<TicketStatus, "open">;
  readonly verdict: Verdict;
  readonly verdictReason: string;
  readonly ruleIds: ReadonlyArray<string>;
  readonly version: number | null;
}

const citing = (proposals: ReadonlyArray<RuleProposal>, ticketId: number) =>
  proposals.filter(({ tickets }) => tickets?.includes(ticketId) === true);

const holdName = {
  jurisdiction: "an inquiry to another office",
  ordering: "waiting for an order",
  contractor: "waiting for a contractor",
} as const satisfies Record<Exclude<TicketHold, "none">, string>;

/**
 * Holds the analyst to the contract: one verdict per open ticket, a B verdict only with a rule
 * citing it (otherwise D), and citations only of B tickets. A ticket whose case was recorded as
 * held up is C, whatever the analyst said. Other tickets without a verdict stay open.
 */
export function settleVerdicts(
  tickets: ReadonlyArray<Pick<Ticket, "id" | "hold">>,
  answer: AnalystAnswer,
): AnalystAnswer {
  const open = new Set(tickets.map(({ id }) => id));
  const settled = new Map<number, TicketVerdict>();
  for (const { id, hold } of tickets) {
    if (hold !== "none") {
      settled.set(id, {
        ticketId: id,
        verdict: "C",
        reason: `The ticket records that work stood still (${holdName[hold]}). The delay came from outside triage, so the rules stay as they are and the hold is recorded.`,
      });
    }
  }
  for (const entry of answer.verdicts) {
    if (!open.has(entry.ticketId) || settled.has(entry.ticketId)) {
      continue;
    }
    settled.set(
      entry.ticketId,
      entry.verdict === "B" && citing(answer.proposals, entry.ticketId).length === 0
        ? {
            ...entry,
            verdict: "D",
            reason: `This looked like a scoring problem, but no rule change was proposed for it, so the current rules stay. Analyst's note: ${entry.reason}`,
          }
        : entry,
    );
  }
  const weighed = new Set(
    [...settled.values()].flatMap(({ verdict, ticketId }) => (verdict === "B" ? [ticketId] : [])),
  );
  const proposals = answer.proposals.map(({ tickets: cited, ...proposal }) => {
    const kept = (cited ?? []).filter((id) => weighed.has(id));
    return kept.length === 0 ? proposal : { ...proposal, tickets: kept };
  });
  return { proposals, verdicts: [...settled.values()] };
}

const percent = (gate: Pick<GateResult, "baselineRisk" | "candidateRisk">): string => {
  const change = (gate.candidateRisk / gate.baselineRisk - 1) * 100;
  return `${change > 0 ? "+" : ""}${change.toFixed(1)}%`;
};

/**
 * Ticket statuses once the replay gate has spoken: a B ticket whose rules all failed becomes D
 * with the replay numbers; one with a passing rule waits for a person.
 */
export function afterReplay(
  verdicts: ReadonlyArray<TicketVerdict>,
  outcomes: ReadonlyArray<{ readonly proposal: RuleProposal; readonly gate: GateResult }>,
): ReadonlyArray<TicketUpdate> {
  return verdicts.map(({ ticketId, verdict, reason }): TicketUpdate => {
    const base = { ticketId, status: "classified", version: null } as const;
    if (verdict !== "B") {
      return { ...base, verdict, verdictReason: reason, ruleIds: [] };
    }
    const tried = outcomes.filter(({ proposal }) => proposal.tickets?.includes(ticketId) === true);
    const passed = tried.filter(({ gate }) => gate.passed);
    if (passed.length > 0) {
      return {
        ...base,
        verdict,
        verdictReason: reason,
        ruleIds: passed.map(({ proposal }) => proposal.id),
      };
    }
    const replays = tried
      .map(
        ({ proposal, gate }) =>
          `${proposal.id}: risk ${gate.baselineRisk.toFixed(2)} → ${gate.candidateRisk.toFixed(2)} (${percent(gate)}), safety violations ${gate.candidateViolations}`,
      )
      .join("; ");
    return {
      ...base,
      verdict: "D",
      verdictReason: `This looked like a scoring problem and a rule change was tried, but replaying the same month gave ${replays}, short of the adoption bar. The current rules stay.`,
      ruleIds: [],
    };
  });
}

/** After a person's decision: a B ticket is answered by the release, or declined. */
export function afterDecision(
  updates: ReadonlyArray<TicketUpdate>,
  adopted: ReadonlyArray<string>,
  version: number | null,
): ReadonlyArray<TicketUpdate> {
  return updates.map((update) => {
    if (update.verdict !== "B" || update.ruleIds.length === 0) {
      return update;
    }
    const released = update.ruleIds.filter((id) => adopted.includes(id));
    return released.length > 0 && version !== null
      ? { ...update, status: "released", ruleIds: released, version }
      : { ...update, status: "declined" };
  });
}
