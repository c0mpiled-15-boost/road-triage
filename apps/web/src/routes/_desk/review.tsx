import { createFileRoute, useRouter } from "@tanstack/react-router";
import { Fragment, useEffect, useState } from "react";
import type { Candidate, ReviewRun } from "../../review/factory.ts";
import { decideReview, getReview, startReview } from "../../review/server.ts";
import { statusLabel, verdictLabel } from "../../tickets/wording.ts";
import { conditionsLabel, conditionsOf, periodLabel } from "../../triage/wording.ts";

export const Route = createFileRoute("/_desk/review")({
  loader: () => getReview(),
  component: Review,
});

const stepLabel = {
  analyze: "The analyst is reviewing a month of results and staff tickets",
  replay: "Replaying the same month for each proposal on 10 improvement seeds",
  adopt: "Releasing a new version and measuring risk on held-out seeds",
} as const;

const progressOf = (step: string | null): string =>
  Object.entries(stepLabel).find(([id]) => id === step)?.[1] ?? "Running";

const clock = new Intl.DateTimeFormat("en-US", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Tokyo",
});

const releaseDate = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeZone: "Asia/Tokyo",
});

const originLabel = {
  schedule: " · started by the monthly review",
  "follow-up": " · started for tickets filed during the previous round",
} as const;

const originOf = (run: ReviewRun): string => (run.origin === null ? "" : originLabel[run.origin]);

const change = (before: number, after: number): string =>
  `${before.toFixed(2)} → ${after.toFixed(2)} (${((after / before - 1) * 100).toFixed(1)}%)`;

function CandidateCard({
  candidate,
  chosen,
  onToggle,
}: {
  candidate: Candidate;
  chosen: boolean;
  onToggle: () => void;
}) {
  const { evidence, then } = candidate;
  return (
    <article className="review-candidate">
      <label>
        <input type="checkbox" checked={chosen} onChange={onToggle} />
        <span>
          <strong>{candidate.id}</strong> · {conditionsOf(candidate.when)}
        </span>
      </label>
      <p>
        {candidate.code === null
          ? `Priority ${then.priority} · within ${then.deadlineHours} h`
          : `Calculated in code for each case (defaults to priority ${then.priority} and a deadline of ${then.deadlineHours} h)`}
      </p>
      {candidate.tickets.length === 0 ? null : (
        <p className="ticket-answers">
          Answers {candidate.tickets.map((id) => `ticket #${id}`).join(", ")}
        </p>
      )}
      <p>
        Replay on 10 improvement seeds · Risk {change(evidence.riskBefore, evidence.riskAfter)} ·
        Guardrail violations {evidence.violations} · {evidence.sooner} repaired sooner ·{" "}
        {evidence.later} repaired later
      </p>
      <blockquote>Analyst rationale · {candidate.rationale}</blockquote>
      {candidate.code === null ? null : (
        <details>
          <summary>Generated code</summary>
          <pre>{candidate.code}</pre>
        </details>
      )}
    </article>
  );
}

/** For a round under operating conditions: what it planned for, and that its release is temporary. */
function RunConditions({ run }: { run: ReviewRun }) {
  if (run.conditions === null) {
    return null;
  }
  const { note } = run.conditions;
  return (
    <p className="review-progress">
      Under operating conditions: {conditionsLabel(run.conditions)}
      {note === "" ? "" : ` (${note})`}. The replay runs under them too. A release from this round
      applies only during the period; the desk then returns to the current version.
    </p>
  );
}

/** The ticket verdicts a round produced, as the staff who filed them will read them. */
function TicketVerdicts({ run }: { run: ReviewRun }) {
  if (run.tickets.length === 0) {
    return null;
  }
  return (
    <ul className="ticket-verdicts">
      {run.tickets.map((ticket) => (
        <li key={ticket.ticketId}>
          <strong>Ticket #{ticket.ticketId}</strong> · {verdictLabel[ticket.verdict]} ·{" "}
          {statusLabel(ticket)}
          <small>{ticket.verdictReason}</small>
        </li>
      ))}
    </ul>
  );
}

function Waiting({ run }: { run: ReviewRun }) {
  const router = useRouter();
  const [adopt, setAdopt] = useState<ReadonlySet<string>>(
    () => new Set(run.candidates.map(({ id }) => id)),
  );
  const [busy, setBusy] = useState(false);
  const toggle = (id: string) =>
    setAdopt((current) => {
      const next = new Set(current);
      if (!next.delete(id)) {
        next.add(id);
      }
      return next;
    });
  const decide = async (ids: ReadonlyArray<string>) => {
    setBusy(true);
    await decideReview({ data: { runId: run.runId, adopt: [...ids] } });
    await router.invalidate();
    setBusy(false);
  };
  return (
    <section className="review-run">
      <h3>
        Round started at {clock.format(new Date(run.createdAt))} · Replay passed (
        {run.candidates.length})
      </h3>
      <RunConditions run={run} />
      <TicketVerdicts run={run} />
      {run.candidates.map((candidate) => (
        <CandidateCard
          key={candidate.id}
          candidate={candidate}
          chosen={adopt.has(candidate.id)}
          onToggle={() => toggle(candidate.id)}
        />
      ))}
      <div className="form-actions">
        <button type="button" disabled={busy} onClick={() => void decide([])}>
          Decline all
        </button>
        <button
          type="button"
          className="primary"
          disabled={busy || adopt.size === 0}
          onClick={() => void decide([...adopt])}
        >
          {busy ? "Releasing…" : `Adopt and release (${adopt.size})`}
        </button>
      </div>
    </section>
  );
}

function outcomeOf(run: ReviewRun): string {
  if (run.status === "failed") {
    return `Failed · ${run.error ?? "Unknown reason"}`;
  }
  const result = run.result;
  if (result === null) {
    return "";
  }
  if (result.version === null) {
    return "No rules adopted (no proposals passed replay or all were declined)";
  }
  if (run.conditions !== null) {
    return `Released v${result.version} · Limited to ${periodLabel(run.conditions.from, run.conditions.until)} · Adopted ${result.adopted.join(", ")} · Held-out risk under the conditions ${change(result.holdout.riskBefore, result.holdout.riskAfter)}`;
  }
  const effectiveFrom = result.effectiveFrom ?? "";
  const effectiveDate = new Date(effectiveFrom);
  const effective = Number.isNaN(effectiveDate.getTime())
    ? effectiveFrom
    : releaseDate.format(effectiveDate);
  return `Released v${result.version}${effective ? ` · Effective ${effective}` : ""} · Adopted ${result.adopted.join(", ")} · Held-out risk ${change(result.holdout.riskBefore, result.holdout.riskAfter)}`;
}

function Review() {
  const state = Route.useLoaderData();
  const { schedule } = state;
  const router = useRouter();
  const [starting, setStarting] = useState(false);
  const runs = state.connected ? state.runs : [];
  const running = runs.filter(({ status }) => status === "running");
  const waiting = runs.filter(({ status }) => status === "waiting");
  const finished = runs.filter(({ status }) => status === "done" || status === "failed");
  const pending = waiting.reduce((sum, run) => sum + run.candidates.length, 0);

  // While a round runs, check on it every few seconds.
  useEffect(() => {
    if (running.length === 0) {
      return undefined;
    }
    const timer = setInterval(() => void router.invalidate(), 5000);
    return () => clearInterval(timer);
  }, [running.length, router]);

  const start = async () => {
    setStarting(true);
    await startReview();
    await router.invalidate();
    setStarting(false);
  };

  return (
    <section>
      <header className="desk-head review-head">
        <div>
          <h2>Factory review</h2>
          <span>Awaiting decision ({pending})</span>
          <span>
            Monthly review: day {schedule.dayOfMonth} of each month (next{" "}
            {releaseDate.format(
              new Date(Date.UTC(schedule.next.year, schedule.next.month - 1, schedule.next.day, 3)),
            )}
            )
          </span>
        </div>
        <button
          type="button"
          disabled={!state.connected || starting || running.length > 0 || waiting.length > 0}
          onClick={() => void start()}
        >
          Run a factory round
        </button>
      </header>
      {state.connected ? null : (
        <p className="review-progress">
          Could not connect to the factory at {state.url}. Start it with{" "}
          <code>pnpm --filter @road-triage/agent dev</code> ({state.reason}).
        </p>
      )}
      {running.map((run) => (
        <Fragment key={run.runId}>
          <p className="review-progress">
            Round started at {clock.format(new Date(run.createdAt))}
            {originOf(run)} · {progressOf(run.step)}…
          </p>
          <RunConditions run={run} />
        </Fragment>
      ))}
      {waiting.map((run) => (
        <Waiting key={run.runId} run={run} />
      ))}
      {state.connected && running.length === 0 && waiting.length === 0 ? (
        <div className="desk-list">
          <p className="empty-note">
            No proposals awaiting a decision. Choose “Run a factory round” to generate proposals.
            They appear here if they pass replay.
          </p>
        </div>
      ) : null}
      {finished.length === 0 ? null : (
        <details>
          <summary>Recent rounds ({finished.length})</summary>
          {finished.map((run) => (
            <Fragment key={run.runId}>
              <p className="release-entry">
                <small>
                  Started at {clock.format(new Date(run.createdAt))}
                  {originOf(run)}
                </small>
                {outcomeOf(run)}
              </p>
              <RunConditions run={run} />
              <TicketVerdicts run={run} />
            </Fragment>
          ))}
        </details>
      )}
    </section>
  );
}
