import type { DeskCase, DeskDay } from "@road-triage/domain";
import { Link } from "@tanstack/react-router";
import { Fragment, useState } from "react";
import type { DeskView } from "../desk/build.ts";
import { approver, damageName, origin, outcome, roadOf, sourceOf } from "./wording.ts";

export type TriageTab = "daily" | "factory";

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

function Tabs({ tab }: { tab: TriageTab }) {
  const tabs = [
    ["daily", "毎日の判定"],
    ["factory", "ルールの版"],
  ] as const;
  return (
    <nav className="trace-tabs" aria-label="記録の種類">
      {tabs.map(([id, label]) => (
        <Link key={id} to="/" search={{ tab: id }} aria-current={tab === id ? "page" : undefined}>
          {label}
        </Link>
      ))}
    </nav>
  );
}

function decidedBy(view: DeskView, c: DeskCase): string {
  const { decision } = c;
  if (decision.origin === "llm") {
    const { priority, deadlineHours } = view.judgement;
    return `LLM 未接続のため既定値（優先度${priority}・${deadlineHours} h）`;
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
  return (
    // One case open at a time, as in the Mock desk.
    <details className="trace-case" name="trace-selection">
      <summary>
        <span className="trace-code">{facts.damageClass}</span>
        <strong>{name}</strong>
        <span className="case-origin">{sourceOf(decision)}</span>
        <span className="case-rank">{decision.priority}</span>
        <span className="case-out">{outcome[c.outcome]}</span>
        <span aria-hidden="true">›</span>
      </summary>
      <div className="case-inside">
        {photo === undefined ? null : (
          <figure>
            <div className="trace-photo">
              <img
                loading="lazy"
                width={photo.width}
                height={photo.height}
                src={photo.dataUri}
                alt={name}
              />
              {photo.boxes.map((b) => (
                <i
                  key={`${b.xmin}-${b.ymin}`}
                  style={{
                    left: `${(100 * b.xmin) / photo.width}%`,
                    top: `${(100 * b.ymin) / photo.height}%`,
                    width: `${(100 * (b.xmax - b.xmin)) / photo.width}%`,
                    height: `${(100 * (b.ymax - b.ymin)) / photo.height}%`,
                  }}
                />
              ))}
            </div>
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
          </dl>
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

function DailyView({ view }: { view: DeskView }) {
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

function ReleasesView({ view }: { view: DeskView }) {
  const latest = view.releases[0];
  return (
    <>
      <Metrics
        values={[
          ["公開済みの版", view.releases.length],
          ["最新版のルール", latest?.rules ?? 0],
          ["係長の承認", view.releases.filter((r) => r.approvedBy === "human").length],
        ]}
      />
      <div className="trace-section">
        <h3>ファクトリーが公開した版</h3>
        <span>新しい順</span>
      </div>
      {view.releases.length === 0 ? (
        <p className="trace-detail">
          まだ版はありません。ファクトリーが承認されたルールを公開すると、ここに並びます。
        </p>
      ) : (
        <div className="release-list">
          {view.releases.map((r) => (
            <div key={r.version}>
              <strong>第{r.version}版</strong>
              <span>{r.effectiveFrom} から適用</span>
              <span>{approver[r.approvedBy]}</span>
              <span>
                {r.rollbackTo === null
                  ? `追加 ${r.added.join("・") || "なし"} / 削除 ${r.removed.join("・") || "なし"}`
                  : `第${r.rollbackTo}版に戻す`}
              </span>
            </div>
          ))}
        </div>
      )}
      <p className="trace-detail">
        分析モデルの提案 → 同じ条件で再検証 → 承認 → 版として公開 → 翌朝の対応表に反映
      </p>
    </>
  );
}

export function TriageView({ view, tab }: { view: DeskView; tab: TriageTab }) {
  const { release } = view;
  return (
    <section className="day">
      <header className="trace-head">
        <h2>道路トリアージ</h2>
        <span>
          {release === null
            ? "ルールの版なし"
            : `第${release.version}版（${release.effectiveFrom} から適用）`}{" "}
          · シミュレーション · Day {view.today.day + 1} / Seed {view.seed}
        </span>
      </header>
      <Tabs tab={tab} />
      {tab === "factory" ? <ReleasesView view={view} /> : <DailyView view={view} />}
    </section>
  );
}
