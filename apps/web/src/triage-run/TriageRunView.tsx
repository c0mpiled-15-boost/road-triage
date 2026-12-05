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
  "no-photo": "写真が添付されていません",
  "photo-unusable": "写真ファイルが見つからないか、JPEG・PNG 以外の形式です",
  "unknown-place": "場所が道路台帳（data/roads.json）にありません",
  unreadable: "画像モデルが写真を読み取れませんでした（API キーや接続を確認してください）",
} as const satisfies Record<SkippedReason, string>;

/** The skill answers an expected level, so a priority may fall between two levels. */
function priorityText(priority: number): string {
  return Number.isInteger(priority) ? String(priority) : priority.toFixed(1);
}

const ranAtFormat = new Intl.DateTimeFormat("ja-JP", {
  month: "numeric",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Tokyo",
});

function runLine(triage: DeskTriage): string {
  const rules = triage.release === null ? "ルールの版なし" : `第${triage.release}版`;
  return `${ranAtFormat.format(new Date(triage.ranAt))} 実行 · ${rules} · 写真判読 ${triage.visionModel}`;
}

function decidedBy(triage: DeskTriage, { decision }: Case): string {
  return decision.origin === "rule" && triage.release !== null
    ? `${sourceOf(decision)} · 第${triage.release}版`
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
          {c.crewToday ? <em className="crew-today">今日出動</em> : null}
        </span>
        <small>
          写真 {reading.damageClass} · 確信度 {reading.confidence.toFixed(2)}
          {reading.note === "" ? "" : ` · ${reading.note}`} · 通報 {c.reportIds.length} 件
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
  return (
    <>
      <div className="trace-section">
        <h3>判定できなかった通報</h3>
        <small>{skipped.length}</small>
      </div>
      <ul className="intake-skipped">
        {skipped.map(({ reportId, reason }) => (
          <li key={reportId}>
            <Link to="/inquiries/$id" params={{ id: reportId }}>
              通報 #{reportId}
            </Link>
            <span>{skippedReason[reason]}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

function Ranking({ triage }: { triage: DeskTriage }) {
  return (
    <>
      <div className="trace-section intake-ranking-head">
        <h3>修理の優先順位</h3>
        <small>{runLine(triage)}</small>
      </div>
      {triage.cases.length === 0 ? (
        <p className="empty-note">判定できた案件はありません。</p>
      ) : (
        <div className="trace-table">
          <div className="intake-labels">
            <span>順位</span>
            <span>場所・損傷</span>
            <span>優先度</span>
            <span>期限</span>
            <span>判定元</span>
          </div>
          <ol className="intake-list">
            {triage.cases.map((c, i) => (
              <CaseRow key={c.facts.caseId} triage={triage} c={c} rank={i + 1} />
            ))}
          </ol>
        </div>
      )}
      <Skipped skipped={triage.skipped} />
    </>
  );
}

const EMPTY =
  "まだトリアージしていません。「トリアージ」を押すと、受付待ちの通報の写真を画像モデルが読み、" +
  "同じ場所・同じ損傷の通報を 1 件にまとめ、最新の採用ルールで優先度と期限を決めて、" +
  "今日出動する案件を選びます。";

type Press =
  | { readonly status: "idle" }
  | { readonly status: "running" }
  | { readonly status: "ended"; readonly run: TriageRun };

/** 通報のトリアージ: read the pending reports' photos and rank them, on the staff's press. */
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
        <h3 id="intake-title">通報のトリアージ</h3>
        <button
          type="button"
          className="primary"
          onClick={() => void start()}
          disabled={press.status === "running"}
        >
          {press.status === "running" ? "トリアージ中…" : "トリアージ"}
        </button>
      </div>
      {press.status === "running" ? (
        <p className="intake-status" role="status">
          受付待ちの通報の写真を読み、優先度を判定しています。写真 1 枚につき数秒かかります。
        </p>
      ) : null}
      {run?.status === "failed" ? (
        <pre className="intake-error" role="alert">
          {run.error}
        </pre>
      ) : null}
      {run === null || run.log.length === 0 ? null : (
        <details className="intake-log">
          <summary>実行ログ（{run.log.length} 行）</summary>
          <pre>{run.log.join("\n")}</pre>
        </details>
      )}
      {triage === null ? <p className="intake-empty">{EMPTY}</p> : <Ranking triage={triage} />}
    </section>
  );
}
