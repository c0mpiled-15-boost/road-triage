import type { DeskCase, DeskDay } from "@road-triage/domain";
import { Fragment, useState } from "react";
import type { DeskView, ReleaseSummary } from "../desk/build.ts";
import { TicketButton } from "../tickets/TicketButton.tsx";
import { AnnotatedPhoto } from "./AnnotatedPhoto.tsx";
import {
  approver,
  damageName,
  origin,
  outcome,
  periodLabel,
  periodRelease,
  roadOf,
  ruleLabel,
  sourceOf,
} from "./wording.ts";

/** Rows shown before "Show all cases", as in the mock desk. */
const FIRST_ROWS = 6;

const releaseDateFormat = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeZone: "Asia/Tokyo",
});

function releaseDate(effectiveFrom: string): string {
  const date = new Date(effectiveFrom);
  return Number.isNaN(date.getTime()) ? effectiveFrom : releaseDateFormat.format(date);
}

function Metrics({ values }: { values: ReadonlyArray<readonly [string, number]> }) {
  return (
    <dl className="trace-metrics">
      {values.map(([label, n]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{n}</dd>
        </div>
      ))}
    </dl>
  );
}

function decidedBy(view: DeskView, c: DeskCase): string {
  const { decision } = c;
  if (decision.origin === "llm") {
    const { priority, deadlineHours } = view.judgement;
    return view.skillCached
      ? "Cached LLM decision used in factory replays"
      : `LLM unavailable. Using defaults (priority ${priority}, ${deadlineHours} h)`;
  }
  if (decision.origin === "rule" && view.release !== null) {
    return `${sourceOf(decision)} · v${view.release.version}`;
  }
  return sourceOf(decision);
}

function CaseRow({ view, c }: { view: DeskView; c: DeskCase }) {
  const { facts, decision } = c;
  const photo = view.references.find((r) => r.damageClass === facts.damageClass);
  const name = damageName[facts.damageClass];
  const caseOutcome = outcome[c.outcome];
  return (
    // One case open at a time, as in the Mock desk.
    <details className="trace-case" name="trace-selection">
      <summary>
        <span className="trace-code">{facts.damageClass}</span>
        <strong>{name}</strong>
        <span className="case-origin">{sourceOf(decision)}</span>
        <span className="case-rank">{decision.priority}</span>
        <span className="case-out">{caseOutcome}</span>
        <span className="case-chevron" aria-hidden="true">
          ›
        </span>
      </summary>
      <div className="case-inside">
        {photo === undefined ? null : (
          <figure>
            <AnnotatedPhoto photo={photo} alt={name} />
            <figcaption>Reference example · RDD2022</figcaption>
          </figure>
        )}
        <div>
          <h3>{origin[decision.origin].reason}</h3>
          <dl className="trace-facts">
            <dt>Road context</dt>
            <dd>{roadOf(facts)}</dd>
            <dt>Confidence</dt>
            <dd>{facts.confidence.toFixed(2)}</dd>
            <dt>Deadline</dt>
            <dd>{decision.deadlineHours} h</dd>
            <dt>Source</dt>
            <dd>{decidedBy(view, c)}</dd>
            <dt className="case-outcome">Outcome</dt>
            <dd className="case-outcome">{caseOutcome}</dd>
          </dl>
          <TicketButton
            snapshot={{
              facts,
              decision: { ...decision, ruleId: decision.ruleId ?? null },
              release: view.release?.version ?? null,
              source: {
                kind: "simulation",
                seed: view.seed,
                day: view.today.day,
                outcome: c.outcome,
              },
            }}
          />
        </div>
      </div>
    </details>
  );
}

function Comparison({ label, before, after }: { label: string; before: DeskDay; after: DeskDay }) {
  const rows = [
    ["Dispatches", before.visits, after.visits],
    ["Repairs completed", before.repaired, after.repaired],
    ["Wasted trips", before.visits - before.repaired, after.visits - after.repaired],
  ] as const;
  return (
    <details className="brief-pop">
      <summary>{label}</summary>
      <dl className="trace-facts">
        {rows.map(([label, from, to]) => (
          <Fragment key={label}>
            <dt>{label}</dt>
            <dd>
              {from} → {to}
            </dd>
          </Fragment>
        ))}
      </dl>
    </details>
  );
}

export function DailyView({ view }: { view: DeskView }) {
  const before = view.baseline.day;
  const after = view.today;
  const label =
    view.baseline.version === null
      ? "Compare with no rules"
      : `Compare with v${view.baseline.version}`;
  const [showAll, setShowAll] = useState(false);
  const count = (o: DeskCase["decision"]["origin"]) =>
    after.cases.filter((c) => c.decision.origin === o).length;
  const visible = showAll ? after.cases : after.cases.slice(0, FIRST_ROWS);
  return (
    <>
      <Metrics
        values={[
          ["Detections", after.detections],
          ["New cases", after.cases.length],
          ["Repairs completed", after.repaired],
        ]}
      />
      <div className="trace-section">
        <h3>Decision source</h3>
        <Comparison label={label} before={before} after={after} />
      </div>
      <div className="trace-band" aria-hidden="true">
        <i style={{ flex: count("rule") }} />
        <i style={{ flex: count("llm") }} />
      </div>
      <div className="trace-legend">
        <span>
          {origin.guardrail.label} {count("guardrail")}
        </span>
        <span>Adopted rules {count("rule")}</span>
        <span>
          {origin.llm.label} {count("llm")}
        </span>
      </div>
      <div className="trace-section">
        <h3>Cases for this day</h3>
        <small>{after.cases.length}</small>
      </div>
      <div className="trace-table">
        <div className="trace-labels">
          <span>Damage</span>
          <span>Source</span>
          <span>Priority</span>
          <span>Outcome</span>
        </div>
        {visible.map((c) => (
          <CaseRow key={c.facts.caseId} view={view} c={c} />
        ))}
      </div>
      {showAll || after.cases.length <= FIRST_ROWS ? null : (
        <button type="button" className="more-cases" onClick={() => setShowAll(true)}>
          Show all cases
        </button>
      )}
      <details className="source-note">
        <summary>Data sources</summary>
        <p>
          Detections and dispatches are simulated. Images and annotated boxes are reference examples
          from Japan.
        </p>
        <p>
          RDD2022 · Arya, Maeda, Sekimoto et al. (2022) ·{" "}
          <a href="https://doi.org/10.6084/m9.figshare.21431547.v1">Dataset</a> ·{" "}
          <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>
        </p>
      </details>
    </>
  );
}

export function ReleasesView({
  releases,
  busy,
  onRollback,
}: {
  releases: ReadonlyArray<ReleaseSummary>;
  busy: boolean;
  onRollback: (version: number) => void;
}) {
  return (
    <>
      <h3 className="release-section">Recorded factory releases</h3>
      {releases.length === 0 ? (
        <p className="trace-detail">No updates have been approved yet.</p>
      ) : null}
      {releases.map((r, index) => {
        const changes = [
          r.added.length > 0 ? `Added ${r.added.join(" · ")}` : "",
          r.removed.length > 0 ? `Removed ${r.removed.join(" · ")}` : "",
        ]
          .filter((part) => part !== "")
          .join(" / ");
        return (
          <details key={r.version} className="release-entry">
            <summary>
              <strong>v{r.version}</strong> ·{" "}
              {r.effectiveUntil === undefined
                ? `Effective ${releaseDate(r.effectiveFrom)}`
                : periodRelease(r.effectiveFrom, r.effectiveUntil, r.revertTo)}
            </summary>
            <p>{changes || "No rule changes"}</p>
            <small>
              {approver[r.approvedBy]}
              {r.rollbackTo === null ? "" : ` · Restored v${r.rollbackTo}`}
            </small>
            {r.addedRules.map((rule) => (
              <div key={rule.id}>
                <strong>{rule.id}</strong> · {ruleLabel(rule.when)} ·{" "}
                {rule.computed
                  ? "Calculated from case facts"
                  : `Priority ${rule.priority} · ${rule.deadlineHours} h`}
              </div>
            ))}
            <small>data/releases.jsonl</small>
            {index === 0 ? null : (
              <div className="form-actions">
                <button type="button" disabled={busy} onClick={() => onRollback(r.version)}>
                  Restore these rules
                </button>
              </div>
            )}
          </details>
        );
      })}
    </>
  );
}

/** Which rules judged the day, shown beside a page title. */
/** Today's date at the desk (Asia/Tokyo), as YYYY-MM-DD like a release's effectiveFrom. */
const deskDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tokyo" });

export function releaseLine(view: DeskView): string {
  const { release } = view;
  // The desk previews a release the day it is approved; crews switch the next morning.
  const preview =
    release !== null && release.effectiveFrom > deskDate.format(new Date()) ? " · Preview" : "";
  const rules =
    release === null
      ? "No rule release"
      : release.effectiveUntil === undefined
        ? `v${release.version} (effective ${releaseDate(release.effectiveFrom)}${preview})`
        : `v${release.version} (limited to ${periodLabel(release.effectiveFrom, release.effectiveUntil)})`;
  return `${rules} · Day ${view.today.day + 1} · Seed ${view.seed}`;
}
