import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { damageClasses } from "@road-triage/domain";
import { ticketHolds, verdicts } from "@road-triage/factory";
import type { AppTicketFiling, AppTicketPort, Ticket, TicketUpdate } from "@road-triage/factory";
import { z } from "zod";
import { RUNS_DIR } from "../paths.ts";
import { loadReleases } from "./store.ts";

/** runs/desk/ is ignored by git: tickets are the desk's working state, shared by web and agent. */
export const TICKETS_FILE = join(RUNS_DIR, "desk", "tickets.json");

export const TicketSnapshotSchema = z.object({
  facts: z.object({
    caseId: z.string(),
    segmentId: z.string(),
    damageClass: z.enum(damageClasses),
    emergencyRoute: z.boolean(),
    nearSchool: z.boolean(),
    trafficClass: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    confidence: z.number(),
    detectionCount: z.number(),
  }),
  decision: z.object({
    caseId: z.string(),
    priority: z.number(),
    deadlineHours: z.number(),
    origin: z.enum(["rule", "llm", "guardrail"]),
    ruleId: z.string().nullable(),
  }),
  release: z.number().nullable(),
  detail: z.string().optional(),
  source: z.discriminatedUnion("kind", [
    z.object({
      kind: z.literal("reports"),
      place: z.string(),
      reportIds: z.array(z.string()),
      crewToday: z.boolean(),
    }),
    z.object({
      kind: z.literal("simulation"),
      seed: z.number(),
      day: z.number(),
      outcome: z.enum(["repaired", "falsePositive", "waiting"]),
    }),
  ]),
});

/** What a staff member fills in; the snapshot is what the desk showed them. */
export const TicketFilingSchema = z.object({
  kind: z.enum(["opinion", "outcome"]),
  expectation: z.enum(["sooner", "later", "other"]),
  reason: z.string().trim().min(1).max(500),
  // Tickets filed before the field existed had no hold.
  hold: z.enum(ticketHolds).default("none"),
  snapshot: TicketSnapshotSchema,
});
export type TicketFiling = z.infer<typeof TicketFilingSchema>;

export const TicketUpdateSchema = z.object({
  ticketId: z.number(),
  status: z.enum(["classified", "released", "declined"]),
  verdict: z.enum(verdicts),
  verdictReason: z.string(),
  ruleIds: z.array(z.string()),
  version: z.number().nullable(),
}) satisfies z.ZodType<TicketUpdate, unknown>;

const TicketSchema = TicketFilingSchema.extend({
  // Tickets filed before the app raised its own were all the staff's.
  source: z.enum(["staff", "app"]).default("staff"),
  kind: z.enum(["opinion", "outcome", "longWait", "worsened"]),
  id: z.number(),
  filedAt: z.string(),
  status: z.enum(["open", "classified", "released", "declined"]),
  verdict: z.enum(verdicts).nullable(),
  verdictReason: z.string().nullable(),
  ruleIds: z.array(z.string()),
  version: z.number().nullable(),
}) satisfies z.ZodType<Ticket, unknown>;

/** Every ticket, oldest first; [] before the first one. */
export function loadTickets(file = TICKETS_FILE): ReadonlyArray<Ticket> {
  return existsSync(file)
    ? z.array(TicketSchema).parse(JSON.parse(readFileSync(file, "utf8")))
    : [];
}

/** Tickets the factory has not classified yet. */
export const openTickets = (file = TICKETS_FILE): ReadonlyArray<Ticket> =>
  loadTickets(file).filter(({ status }) => status === "open");

function saveTickets(tickets: ReadonlyArray<Ticket>, file: string): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(tickets, undefined, 2)}\n`);
}

const opened = (
  filing: TicketFiling | AppTicketFiling,
  source: Ticket["source"],
  id: number,
  now: Date,
): Ticket => ({
  ...filing,
  source,
  id,
  filedAt: now.toISOString(),
  status: "open",
  verdict: null,
  verdictReason: null,
  ruleIds: [],
  version: null,
});

const nextId = (tickets: ReadonlyArray<Ticket>): number =>
  Math.max(0, ...tickets.map(({ id }) => id)) + 1;

/** Records a staff member's ticket as open, with the next id. */
export function fileTicket(filing: TicketFiling, now: Date, file = TICKETS_FILE): Ticket {
  const tickets = loadTickets(file);
  const ticket = opened(filing, "staff", nextId(tickets), now);
  saveTickets([...tickets, ticket], file);
  return ticket;
}

/** Records the tickets the app raised as open, with the next ids. */
export function fileAppTickets(
  filings: ReadonlyArray<AppTicketFiling>,
  now: Date,
  file = TICKETS_FILE,
): ReadonlyArray<Ticket> {
  if (filings.length === 0) {
    return [];
  }
  const tickets = loadTickets(file);
  const first = nextId(tickets);
  const raised = filings.map((filing, index) => opened(filing, "app", first + index, now));
  saveTickets([...tickets, ...raised], file);
  return raised;
}

/** The ticket store as the factory's propose step sees it: app tickets join the staff's. */
export const appTicketStore = (file = TICKETS_FILE): AppTicketPort => ({
  tickets: () => loadTickets(file),
  release: () => loadReleases().at(-1)?.version ?? null,
  file: (filings) => fileAppTickets(filings, new Date(), file),
});

/** Writes the factory's verdicts and outcomes back to the tickets they name. */
export function updateTickets(updates: ReadonlyArray<TicketUpdate>, file = TICKETS_FILE): void {
  if (updates.length === 0) {
    return;
  }
  const byId = new Map(updates.map((update) => [update.ticketId, update]));
  saveTickets(
    loadTickets(file).map((ticket) => {
      const update = byId.get(ticket.id);
      if (update === undefined) {
        return ticket;
      }
      const { ticketId: _id, ...status } = update;
      return { ...ticket, ...status };
    }),
    file,
  );
}
