import type { RunSnapshot, SnapshotCase, SnapshotDay } from "@road-triage/domain";
import { Link } from "@tanstack/react-router";
import { Fragment, useState } from "react";
import { damageName, origin, outcome, roadOf, sourceOf } from "./wording.ts";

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
    ["factory", "改善ラウンド"],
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

function decidedBy(snapshot: RunSnapshot, c: SnapshotCase): string {
  const { decision } = c;
  if (decision.origin === "llm") {
    return snapshot.models.skill;
  }
  const proposal = snapshot.rounds
    .flatMap((round) => round.proposals)
    .find((p) => p.adopted && p.id === decision.ruleId);
  if (proposal === undefined) {
    return sourceOf(decision);
  }
  const drop = (1 - proposal.candidateRisk / proposal.baselineRisk) * 100;
  return `${proposal.id} · ${drop.toFixed(1)}% リスク低下`;
}

function CaseRow({ snapshot, c }: { snapshot: RunSnapshot; c: SnapshotCase }) {
  const { facts, decision } = c;
  const photo = snapshot.references.find((r) => r.damageClass === facts.damageClass);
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
            <dd>{decidedBy(snapshot, c)}</dd>
          </dl>
        </div>
      </div>
    </details>
  );
}

function Comparison({ before, after }: { before: SnapshotDay; after: SnapshotDay }) {
  const rows = [
    ["出動", before.visits, after.visits],
    ["修理完了", before.repaired, after.repaired],
    ["誤検知で出動", before.visits - before.repaired, after.visits - after.repaired],
  ] as const;
  return (
    <details className="brief-pop">
      <summary>変更前と比較</summary>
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

function DailyView({ snapshot }: { snapshot: RunSnapshot }) {
  const { before, after } = snapshot;
  const [showAll, setShowAll] = useState(false);
  const count = (o: SnapshotCase["decision"]["origin"]) =>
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
        <Comparison before={before} after={after} />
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
          <CaseRow key={c.facts.caseId} snapshot={snapshot} c={c} />
        ))}
      </div>
      {showAll || after.cases.length <= FIRST_ROWS ? null : (
        <button type="button" className="more-cases" onClick={() => setShowAll(true)}>
          すべての案件を表示
        </button>
      )}
      <details className="source-note">
        <summary>データの出典</summary>
        <p>検出と配班は保存済みの合成シミュレーション。写真と枠は日本の道路損傷の参考例です。</p>
        <p>
          RDD2022 · Arya, Maeda, Sekimoto et al. (2022) ·{" "}
          <a href="https://doi.org/10.6084/m9.figshare.21431547.v1">Dataset</a> ·{" "}
          <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>
        </p>
      </details>
    </>
  );
}

function FactoryView({ snapshot }: { snapshot: RunSnapshot }) {
  const proposals = snapshot.rounds.flatMap((round) => round.proposals);
  const firstRisk = snapshot.rounds[0]?.riskExpected ?? 1;
  return (
    <>
      <Metrics
        values={[
          ["ルール候補", proposals.length],
          ["検査合格", proposals.filter((p) => p.passed).length],
          ["採用済み", proposals.filter((p) => p.adopted).length],
        ]}
      />
      <div className="trace-section">
        <h3>採用後の期待リスク</h3>
        <span>独立した検証条件</span>
      </div>
      <div className="round-plot">
        {snapshot.rounds.map((round) => (
          <div key={round.round}>
            <span>R{round.round}</span>
            <i style={{ width: `${(100 * round.riskExpected) / firstRisk}%` }} />
            <b>{round.riskExpected.toFixed(2)}</b>
          </div>
        ))}
      </div>
      <p className="trace-detail">分析モデルの提案 → 同じ条件で再検証 → 承認 → 採用ルール</p>
    </>
  );
}

export function TriageView({ snapshot, tab }: { snapshot: RunSnapshot; tab: TriageTab }) {
  return (
    <section className="day">
      <header className="trace-head">
        <h2>道路トリアージ</h2>
        <span>
          シミュレーション · Day {snapshot.after.day + 1} / Seed {snapshot.seed}
        </span>
      </header>
      <Tabs tab={tab} />
      {tab === "factory" ? <FactoryView snapshot={snapshot} /> : <DailyView snapshot={snapshot} />}
    </section>
  );
}
