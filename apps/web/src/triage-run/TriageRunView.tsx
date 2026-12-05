import type { DeskTriage } from "@road-triage/cli";
import type { SkippedReason } from "@road-triage/triage";
import { Link } from "@tanstack/react-router";
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { TicketButton, reportSnapshot } from "../tickets/TicketButton.tsx";
import { damageName, sourceOf } from "../triage/wording.ts";
import type { TriageRun } from "./outcome.ts";
import { runTriage } from "./server.ts";

type Case = DeskTriage["cases"][number];

const skippedReason = {
  "no-photo": {
    label: "No photo",
    detail: "A photo is needed to rank these reports.",
  },
  "photo-unusable": {
    label: "Unusable photo",
    detail: "Check that each photo file exists and is a JPEG or PNG.",
  },
  "unknown-place": {
    label: "Unknown place",
    detail: "Check each report’s location against the road ledger (data/roads.json).",
  },
  unreadable: {
    label: "Unreadable photo",
    detail: "The vision model could not read the photo. Check the API key or connection.",
  },
} satisfies Record<SkippedReason, { label: string; detail: string }>;

/** The skill answers an expected level, so a priority may fall between two levels. */
function priorityText(priority: number): string {
  return Number.isInteger(priority) ? String(priority) : priority.toFixed(1);
}

const ranAtFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Tokyo",
});

function runLine(triage: DeskTriage): string {
  const rules = triage.release === null ? "No rule release" : `v${triage.release}`;
  return `Ran ${ranAtFormat.format(new Date(triage.ranAt))} · ${rules} · Vision model ${triage.visionModel}`;
}

function decidedBy(triage: DeskTriage, { decision }: Case): string {
  return decision.origin === "rule" && triage.release !== null
    ? `${sourceOf(decision)} · v${triage.release}`
    : sourceOf(decision);
}

function CaseRow({ triage, c, rank }: { triage: DeskTriage; c: Case; rank: number }) {
  const { reading, decision, facts } = c;
  return (
    <li className="intake-row">
      <span className="intake-rank">{rank}</span>
      <div>
        <strong>{c.place}</strong>
        <span className="intake-damage">
          {damageName[facts.damageClass]}
          {c.crewToday ? <em className="crew-today">Crew today</em> : null}
        </span>
        <small>
          Photo {reading.damageClass} · Confidence {reading.confidence.toFixed(2)}
          {reading.note === "" ? "" : ` · ${reading.note}`} · Reports: {c.reportIds.length}
        </small>
        <TicketButton snapshot={reportSnapshot(triage.release, c)} />
      </div>
      <span>{priorityText(decision.priority)}</span>
      <span>{decision.deadlineHours} h</span>
      <span className="case-origin">{decidedBy(triage, c)}</span>
    </li>
  );
}

function Skipped({ skipped }: { skipped: DeskTriage["skipped"] }) {
  if (skipped.length === 0) {
    return null;
  }
  const reportsByReason = new Map<SkippedReason, Array<string>>();
  for (const { reportId, reason } of skipped) {
    const reportIds = reportsByReason.get(reason);
    if (reportIds === undefined) {
      reportsByReason.set(reason, [reportId]);
    } else {
      reportIds.push(reportId);
    }
  }
  const groups = Array.from(reportsByReason);

  return (
    <div className="intake-skipped">
      <details>
        <summary>
          <span className="skipped-heading">
            {skipped.length} skipped {skipped.length === 1 ? "report" : "reports"}
          </span>
          <span className="skipped-breakdown">
            {groups.map(([reason, reportIds]) => (
              <span key={reason}>
                <strong>{reportIds.length}</strong> {skippedReason[reason].label}
              </span>
            ))}
          </span>
          <span className="skipped-chevron" aria-hidden="true" />
        </summary>
        <div className="skipped-groups">
          {groups.map(([reason, reportIds]) => (
            <div className="skipped-group" key={reason}>
              <h5>{skippedReason[reason].label}</h5>
              <p>{skippedReason[reason].detail}</p>
              <ul className="skipped-links">
                {reportIds.map((reportId) => (
                  <li key={reportId}>
                    <Link to="/inquiries/$id" params={{ id: reportId }}>
                      Report #{reportId}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </details>
    </div>
  );
}

function Ranking({ triage }: { triage: DeskTriage }) {
  return (
    <>
      <h4 className="intake-ranking-title">Repair priorities</h4>
      {triage.cases.length === 0 ? (
        <p className="empty-note intake-ranking-empty">No cases ranked.</p>
      ) : (
        <div className="trace-table">
          <div className="intake-labels">
            <span>Rank</span>
            <span>Place and damage</span>
            <span>Priority</span>
            <span>Deadline</span>
            <span>Source</span>
          </div>
          <ol className="intake-list">
            {triage.cases.map((c, i) => (
              <CaseRow key={c.facts.caseId} triage={triage} c={c} rank={i + 1} />
            ))}
          </ol>
        </div>
      )}
    </>
  );
}

const EMPTY =
  "No triage run yet. Select Triage to read photos from pending reports and rank repairs.";

type Press =
  | { readonly status: "idle" }
  | { readonly status: "running" }
  | { readonly status: "ended"; readonly run: TriageRun };

/** Read the pending reports' photos and rank the cases when staff select Triage. */
export function TriageRunPanel({ triage }: { triage: DeskTriage | null }) {
  const router = useRouter();
  const [press, setPress] = useState<Press>({ status: "idle" });

  const start = async () => {
    setPress({ status: "running" });
    try {
      const run = await runTriage();
      if (run.status === "done") {
        // The ranking comes from the route's loader, so a new run survives leaving the page.
        await router.invalidate();
      }
      setPress({ status: "ended", run });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setPress({ status: "ended", run: { status: "failed", log: [], error: message } });
    }
  };

  const run = press.status === "ended" ? press.run : null;
  return (
    <section className="intake" aria-labelledby="intake-title">
      <div className="intake-head">
        <div>
          <h3 id="intake-title">Report triage</h3>
          {triage === null ? null : <p className="intake-run-meta">{runLine(triage)}</p>}
        </div>
        <button
          type="button"
          className="primary"
          onClick={() => void start()}
          disabled={press.status === "running"}
        >
          {press.status === "running" ? "Running triage…" : "Triage"}
        </button>
      </div>
      {press.status === "running" ? (
        <p className="intake-status" role="status">
          Reading photos from pending reports and setting priorities. Each photo takes a few
          seconds.
        </p>
      ) : null}
      {run?.status === "failed" ? (
        <pre className="intake-error" role="alert">
          {run.error}
        </pre>
      ) : null}
      {run === null || run.log.length === 0 ? null : (
        <details className="intake-log">
          <summary>Run log ({run.log.length})</summary>
          <pre>{run.log.join("\n")}</pre>
        </details>
      )}
      {triage === null ? (
        <p className="intake-empty">{EMPTY}</p>
      ) : (
        <div className="intake-results">
          <Ranking triage={triage} />
          <Skipped skipped={triage.skipped} />
        </div>
      )}
    </section>
  );
}
