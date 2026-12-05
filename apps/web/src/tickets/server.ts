import type { Ticket } from "@road-triage/factory";
import { createServerFn } from "@tanstack/react-start";
import { kickOf } from "./wording.ts";
import type { Kick } from "./wording.ts";

/** Every ticket, newest first. */
export const getTickets = createServerFn({ method: "GET" }).handler(
  async (): Promise<ReadonlyArray<Ticket>> => {
    const { loadTickets } = await import("@road-triage/cli");
    return [...loadTickets()].reverse();
  },
);

/**
 * Saves a staff member's ticket, then starts a factory round unless one is already running or
 * waiting for a person; that round classifies it.
 */
export const fileTicket = createServerFn({ method: "POST" })
  // Parsed in the handler: the schema lives with the store, which must stay out of the browser.
  .validator((data: Pick<Ticket, "kind" | "expectation" | "reason" | "hold" | "snapshot">) => data)
  .handler(async ({ data }): Promise<{ id: number; kick: Kick }> => {
    const { TicketFilingSchema, fileTicket: save } = await import("@road-triage/cli");
    const { reviewState, startRound } = await import("../review/factory.ts");
    const { id } = save(TicketFilingSchema.parse(data), new Date());
    const kick = kickOf(await reviewState());
    if (kick !== "start") {
      return { id, kick };
    }
    try {
      await startRound();
      return { id, kick: "started" };
    } catch {
      // The ticket is saved either way; the next round picks it up.
      return { id, kick: "offline" };
    }
  });
