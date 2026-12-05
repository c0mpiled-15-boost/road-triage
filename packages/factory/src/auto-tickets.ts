import { situationKey, situationOf } from "@road-triage/domain";
import type { CaseFacts, Decision } from "@road-triage/domain";
import { CLASS_RISK, dailyRiskOf } from "@road-triage/sim";
import type { EpisodeResult } from "./episode.ts";
import type { AppTicketKind, Ticket, TicketSnapshot } from "./tickets.ts";

/** A ticket the app raises itself; the store gives it an id and files it as open. */
export interface AppTicketFiling {
  readonly kind: AppTicketKind;
  readonly expectation: "sooner";
  // The app sees no reason a case stood still; only staff record holds.
  readonly hold: "none";
  readonly reason: string;
  readonly snapshot: TicketSnapshot;
}

/** Where app tickets are kept: the same store as the staff's tickets. */
export interface AppTicketPort {
  /** Every ticket filed so far, to skip a kind and situation already raised and not closed. */
  tickets(): ReadonlyArray<Ticket>;
  /** The release whose rules are in force; null before the first release. */
  release(): number | null;
  /** Saves the filings as open app tickets and returns them with their ids. */
  file(filings: ReadonlyArray<AppTicketFiling>): ReadonlyArray<Ticket>;
}

export interface AppTicketContext {
  /** The simulated month the tickets come from. */
  readonly seed: number;
  readonly days: number;
  readonly release: number | null;
  readonly existing: ReadonlyArray<Pick<Ticket, "kind" | "status" | "snapshot">>;
  /** At most this many tickets per kind, the most risk at stake first. */
  readonly perKind?: number;
}

/**
 * Daily risk per unit of severity, from the facts triage had: the simulator's dailyRiskOf without
 * the severity triage cannot see.
 */
export const riskWeight = (facts: CaseFacts): number =>
  CLASS_RISK[facts.damageClass] * facts.trafficClass * (facts.nearSchool ? 1.5 : 1);

/** High risk: at least as risky per day as a pothole on a quiet road. */
export const HIGH_RISK_WEIGHT = 1;

const PER_KIND = 3;

const days = (value: number): string =>
  Number.isInteger(value) ? String(value) : value.toFixed(1);

const keyOf = (kind: AppTicketKind, facts: CaseFacts): string =>
  `${kind}/${situationKey(situationOf(facts))}`;

const decided = (decision: Decision): TicketSnapshot["decision"] => ({
  ...decision,
  ruleId: decision.ruleId ?? null,
});

interface Candidate {
  readonly key: string;
  readonly atStake: number;
  readonly filing: AppTicketFiling;
}

/** The riskiest candidates, one per situation, skipping situations with a ticket not yet closed. */
function pick(
  candidates: ReadonlyArray<Candidate>,
  taken: Set<string>,
  limit: number,
): ReadonlyArray<AppTicketFiling> {
  const picked: Array<AppTicketFiling> = [];
  for (const candidate of [...candidates].sort((a, b) => b.atStake - a.atStake)) {
    if (picked.length >= limit) {
      break;
    }
    if (!taken.has(candidate.key)) {
      taken.add(candidate.key);
      picked.push(candidate.filing);
    }
  }
  return picked;
}

/**
 * Tickets the app raises from one simulated month under the rules in force (factory-tickets.md §2):
 * T2 `longWait`, a high-risk case that waited past its deadline or among the month's longest 10%;
 * T3 `worsened`, a crack triage left waiting that became a pothole before a crew came. A kind and
 * situation that already has an open or classified ticket is not raised again until that ticket is
 * released or declined. The snapshot keeps the facts and decision triage had; what happened next is
 * in `detail`.
 */
export function raiseAppTickets(
  result: Pick<EpisodeResult, "records" | "fates">,
  context: AppTicketContext,
): ReadonlyArray<AppTicketFiling> {
  const limit = context.perKind ?? PER_KIND;
  const taken = new Set(
    context.existing
      .filter(({ status }) => status === "open" || status === "classified")
      .flatMap(({ kind, snapshot }) =>
        kind === "longWait" || kind === "worsened" ? [keyOf(kind, snapshot.facts)] : [],
      ),
  );
  const snapshot = (
    facts: CaseFacts,
    decision: Decision,
    repaired: boolean,
    detail: string,
  ): TicketSnapshot => ({
    facts,
    decision: decided(decision),
    release: context.release,
    source: {
      kind: "simulation",
      seed: context.seed,
      day: context.days - 1,
      outcome: repaired ? "repaired" : "waiting",
    },
    detail,
  });

  // A wait is in the top 10% when at most a tenth of the month's cases waited as long or longer.
  const waits = result.records.map(({ ageDays }) => ageDays).sort((a, b) => b - a);
  const cutoff = waits[Math.floor(waits.length * 0.1)] ?? Number.POSITIVE_INFINITY;
  const longWaits = result.records.flatMap((record): Array<Candidate> => {
    const { facts, decision, ageDays, outcome } = record;
    const overBy = ageDays - decision.deadlineHours / 24;
    const top = ageDays > cutoff;
    if (
      outcome === "false_positive" ||
      ageDays === 0 ||
      riskWeight(facts) < HIGH_RISK_WEIGHT ||
      (overBy <= 0 && !top)
    ) {
      return [];
    }
    const repaired = outcome === "repaired";
    const detail = [
      `Waited ${ageDays} days since intake`,
      overBy > 0
        ? `${days(overBy)} days past its ${decision.deadlineHours}-hour deadline`
        : `deadline ${decision.deadlineHours} hours`,
      ...(top ? ["among the month's longest 10% of waits"] : []),
      repaired ? "repaired since" : "still unrepaired at month end",
    ].join("; ");
    return [
      {
        key: keyOf("longWait", facts),
        atStake: riskWeight(facts) * ageDays,
        filing: {
          kind: "longWait",
          expectation: "sooner",
          hold: "none",
          reason:
            overBy > 0
              ? "A high-risk case waited past its deadline."
              : "A high-risk case's wait was among the month's longest 10%.",
          snapshot: snapshot(facts, decision, repaired, `${detail}.`),
        },
      },
    ];
  });

  const worsened = result.fates.flatMap(
    ({ damage, segment, repairedDay, triage }): Array<Candidate> => {
      if (
        triage === undefined ||
        triage.facts.damageClass === "D40" ||
        damage.damageClass !== "D40"
      ) {
        return [];
      }
      const { facts, decision } = triage;
      const repaired = repairedDay !== undefined;
      const detail = `At intake: a crack (${facts.damageClass}), priority ${decision.priority}, deadline ${decision.deadlineHours} hours (${decision.ruleId ?? "LLM judgement"}). ${repaired ? `When a crew repaired it on Day ${repairedDay + 1}, it had become a pothole (D40).` : "Still unrepaired at month end, and now a pothole (D40)."}`;
      return [
        {
          key: keyOf("worsened", facts),
          atStake: dailyRiskOf(damage, segment),
          filing: {
            kind: "worsened",
            expectation: "sooner",
            hold: "none",
            reason: "A crack left waiting became a pothole before it was repaired.",
            snapshot: snapshot(facts, decision, repaired, detail),
          },
        },
      ];
    },
  );

  return [...pick(longWaits, taken, limit), ...pick(worsened, taken, limit)];
}
