import type { Ticket } from "@road-triage/factory";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useEffect } from "react";
import { getTickets } from "../../tickets/server.ts";
import {
  expectationLabel,
  holdLabel,
  kindLabel,
  statusLabel,
  verdictLabel,
} from "../../tickets/wording.ts";
import { damageName, roadOf, sourceOf } from "../../triage/wording.ts";

export const Route = createFileRoute("/_desk/tickets")({
  loader: () => getTickets(),
  component: Tickets,
});

const filedFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Tokyo",
});

function caseOf({ snapshot }: Ticket): string {
  const { source, facts } = snapshot;
  const where =
    source.kind === "reports"
      ? `${source.place} · Reports (${source.reportIds.length})`
      : `Simulation · Day ${source.day + 1} / Seed ${source.seed}`;
  return `${damageName[facts.damageClass]} · ${where}`;
}

function decisionOf({ snapshot }: Ticket): string {
  const { decision, facts, release } = snapshot;
  return [
    `Priority ${decision.priority} · ${decision.deadlineHours} h`,
    `${sourceOf({ ...decision, ruleId: decision.ruleId ?? undefined })}${release === null ? "" : ` · v${release}`}`,
    roadOf(facts),
    `Confidence ${facts.confidence.toFixed(2)} · Detections (${facts.detectionCount})`,
  ].join(" · ");
}

function TicketCard({ ticket }: { ticket: Ticket }) {
  return (
    <article className="ticket-card">
      <header>
        <strong>Ticket #{ticket.id}</strong>
        <small>
          {filedFormat.format(new Date(ticket.filedAt))} ·{" "}
          {ticket.source === "app"
            ? `Raised by the app · ${kindLabel[ticket.kind]}`
            : kindLabel[ticket.kind]}{" "}
          · Expected outcome · {expectationLabel[ticket.expectation]}
          {ticket.hold === "none" ? null : ` · Held up by: ${holdLabel[ticket.hold]}`}
        </small>
        <span className={`ticket-status ticket-status-${ticket.status}`}>
          {statusLabel(ticket)}
        </span>
      </header>
      <p>{caseOf(ticket)}</p>
      <p className="ticket-snapshot">Decision when filed · {decisionOf(ticket)}</p>
      <blockquote>{ticket.reason}</blockquote>
      {ticket.snapshot.detail === undefined ? null : (
        <p className="ticket-snapshot">What happened next · {ticket.snapshot.detail}</p>
      )}
      {ticket.verdict === null ? (
        <p className="ticket-verdict">Awaiting factory classification.</p>
      ) : (
        <p className="ticket-verdict">
          <b>{verdictLabel[ticket.verdict]}</b> · {ticket.verdictReason}
          {ticket.ruleIds.length === 0 ? null : (
            <small>
              {ticket.status === "released"
                ? `Rules adopted · ${ticket.ruleIds.join(", ")}`
                : ticket.status === "declined"
                  ? `Proposals declined · ${ticket.ruleIds.join(", ")}`
                  : `Proposals ${ticket.ruleIds.join(", ")} are awaiting a decision in Factory review.`}
            </small>
          )}
        </p>
      )}
    </article>
  );
}

function Tickets() {
  const tickets = Route.useLoaderData();
  const router = useRouter();
  const open = tickets.filter(({ status }) => status === "open").length;

  // While the factory has tickets to classify, check on them every few seconds.
  useEffect(() => {
    if (open === 0) {
      return undefined;
    }
    const timer = setInterval(() => void router.invalidate(), 10_000);
    return () => clearInterval(timer);
  }, [open, router]);

  return (
    <section>
      <header className="desk-head">
        <div>
          <h2>Tickets</h2>
          <span>
            Open {open} · Total {tickets.length}
          </span>
        </div>
      </header>
      {tickets.length === 0 ? (
        <div className="desk-list">
          <p className="empty-note">
            No tickets yet. Select Dispute this decision on a case in Today’s dispatch to send it to
            the factory with the facts on record.
          </p>
        </div>
      ) : (
        tickets.map((ticket) => <TicketCard key={ticket.id} ticket={ticket} />)
      )}
    </section>
  );
}
