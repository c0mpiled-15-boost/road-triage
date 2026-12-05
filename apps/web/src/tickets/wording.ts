import type {
  Ticket,
  TicketExpectation,
  TicketHold,
  TicketKind,
  Verdict,
} from "@road-triage/factory";
import type { ReviewState } from "../review/factory.ts";

export const expectationLabel = {
  sooner: "Sooner",
  later: "Later",
  other: "Other",
} as const satisfies Record<TicketExpectation, string>;

export const kindLabel = {
  opinion: "Decision feedback",
  outcome: "Report an outcome",
  longWait: "Long wait / past deadline",
  worsened: "Worsened while deferred",
} as const satisfies Record<TicketKind, string>;

export const holdLabel = {
  none: "Nothing",
  jurisdiction: "An inquiry to another office",
  ordering: "An order",
  contractor: "A contractor",
} as const satisfies Record<TicketHold, string>;

export const verdictLabel = {
  A: "A Missing information",
  B: "B Issue with weighting",
  C: "C Delay outside triage",
  D: "D Decision stands",
} as const satisfies Record<Verdict, string>;

/** Where a ticket stands, in the desk's words. */
export function statusLabel(ticket: Pick<Ticket, "status" | "version">): string {
  switch (ticket.status) {
    case "open":
      return "Open";
    case "classified":
      return "Classified";
    case "released":
      return `Addressed in v${ticket.version ?? "?"}`;
    case "declined":
      return "Declined";
  }
}

/** What happened to the factory when a ticket was filed. */
export type Kick = "started" | "busy" | "offline";

/** A round starts for a new ticket only when none is running or waiting for a person. */
export function kickOf(state: ReviewState): Exclude<Kick, "started"> | "start" {
  if (!state.connected) {
    return "offline";
  }
  return state.runs.some(({ status }) => status === "running" || status === "waiting")
    ? "busy"
    : "start";
}

export function kickMessage(id: number, kick: Kick): string {
  switch (kick) {
    case "started":
      return `Ticket #${id} filed. A factory round started. The classification will appear in Tickets.`;
    case "busy":
      return `Ticket #${id} filed. The factory will review it in the next round.`;
    case "offline":
      return `Ticket #${id} filed. The factory is offline and will review it in a later round.`;
  }
}
