import type { DeskCase, DeskDay } from "@road-triage/domain";
import { Fragment, useState } from "react";
import type { DeskView, ReleaseSummary } from "../desk/build.ts";
import { TicketButton } from "../tickets/TicketButton.tsx";
import { AnnotatedPhoto } from "./AnnotatedPhoto.tsx";
import { approver, damageName, origin, outcome, roadOf, ruleLabel, sourceOf } from "./wording.ts";

/** Rows shown before "すべての案件を表示", as in the Mock desk. */
const FIRST_ROWS = 6;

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
      ? "LLM の判定（ファクトリーの再現と同じ答え）"
      : `LLM 未接続のため既定値（優先度${priority}・${deadlineHours} h）`;
  }
  if (decision.origin === "rule" && view.release !== null) {
    return `${sourceOf(decision)} · 第${view.release.version}版`;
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
            <figcaption>同種損傷の参考画像 · RDD2022</figcaption>
          </figure>
        )}
        <div>
          <h3>{origin[decision.origin].reason}</h3>
          <dl className="trace-facts">
            <dt>道路条件</dt>
            <dd>{roadOf(facts)}</dd>
            <dt>検出確信度</dt>
            <dd>{facts.confidence.toFixed(2)}</dd>
            <dt>判定期限</dt>
            <dd>{decision.deadlineHours} h</dd>
            <dt>判定元</dt>
            <dd>{decidedBy(view, c)}</dd>
            <dt className="case-outcome">対応</dt>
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
    ["出動", before.visits, after.visits],
    ["修理完了", before.repaired, after.repaired],
    ["誤検知で出動", before.visits - before.repaired, after.visits - after.repaired],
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
    view.baseline.version === null ? "ルールなしと比較" : `第${view.baseline.version}版と比較`;
  const [showAll, setShowAll] = useState(false);
  const count = (o: DeskCase["decision"]["origin"]) =>
    after.cases.filter((c) => c.decision.origin === o).length;
  const visible = showAll ? after.cases : after.cases.slice(0, FIRST_ROWS);
  return (
    <>
      <Metrics
        values={[
          ["検出", after.detections],
          ["重複統合後", after.cases.length],
          ["修理完了", after.repaired],
        ]}
      />
      <div className="trace-section">
        <h3>判定の内訳</h3>
        <Comparison label={label} before={before} after={after} />
      </div>
      <div className="trace-band" aria-hidden="true">
        <i style={{ flex: count("rule") }} />
        <i style={{ flex: count("llm") }} />
      </div>
      <div className="trace-legend">
        <span>固定基準 {count("guardrail")}</span>
        <span>採用ルール {count("rule")}</span>
        <span>LLM スキル {count("llm")}</span>
      </div>
      <div className="trace-section">
        <h3>当日の新規案件</h3>
        <small>{after.cases.length}</small>
      </div>
      <div className="trace-table">
        <div className="trace-labels">
          <span>損傷</span>
          <span>判定元</span>
          <span>優先度</span>
          <span>対応</span>
        </div>
        {visible.map((c) => (
          <CaseRow key={c.facts.caseId} view={view} c={c} />
        ))}
      </div>
      {showAll || after.cases.length <= FIRST_ROWS ? null : (
        <button type="button" className="more-cases" onClick={() => setShowAll(true)}>
          すべての案件を表示
        </button>
      )}
      <details className="source-note">
        <summary>データの出典</summary>
        <p>検出と配班は合成シミュレーション。写真と枠は日本の道路損傷の参考例です。</p>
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
      <h3 className="release-section">ファクトリーのリリース記録</h3>
      {releases.length === 0 ? (
        <p className="trace-detail">採用された更新はまだありません。</p>
      ) : null}
      {releases.map((r, index) => {
        const changes = [
          r.added.length > 0 ? `追加 ${r.added.join(" · ")}` : "",
          r.removed.length > 0 ? `削除 ${r.removed.join(" · ")}` : "",
        ]
          .filter((part) => part !== "")
          .join(" / ");
        return (
          <details key={r.version} className="release-entry">
            <summary>
              <strong>第{r.version}版</strong> · {r.effectiveFrom} · 適用開始
            </summary>
            <p>{changes || "ルールの変更なし"}</p>
            <small>
              {approver[r.approvedBy]}
              {r.rollbackTo === null ? "" : ` · 第${r.rollbackTo}版に戻す`}
            </small>
            {r.addedRules.map((rule) => (
              <div key={rule.id}>
                <strong>{rule.id}</strong> · {ruleLabel(rule.when)} ·{" "}
                {rule.computed
                  ? "案件条件から計算"
                  : `優先度 ${rule.priority} · ${rule.deadlineHours} h`}
              </div>
            ))}
            <small>data/releases.jsonl</small>
            {index === 0 ? null : (
              <div className="form-actions">
                <button type="button" disabled={busy} onClick={() => onRollback(r.version)}>
                  この版のルールに戻す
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
    release !== null && release.effectiveFrom > deskDate.format(new Date()) ? "・先に表示中" : "";
  const rules =
    release === null
      ? "ルールの版なし"
      : `第${release.version}版（${release.effectiveFrom} から適用${preview}）`;
  return `${rules} · シミュレーション · Day ${view.today.day + 1} / Seed ${view.seed}`;
}
