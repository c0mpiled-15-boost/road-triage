import { createFileRoute, useRouter } from "@tanstack/react-router";
import { Fragment, useEffect, useState } from "react";
import type { Candidate, ReviewRun } from "../../review/factory.ts";
import { decideReview, getReview, startReview } from "../../review/server.ts";
import { statusLabel, verdictLabel } from "../../tickets/wording.ts";
import { conditionsOf } from "../../triage/wording.ts";

export const Route = createFileRoute("/_desk/review")({
  loader: () => getReview(),
  component: Review,
});

const stepLabel = {
  analyze: "分析モデルが1か月の結果とチケットを読み、改善案を作っています",
  replay: "改善用の10シードで、案ごとに同じ1か月を再現しています",
  adopt: "新しい版を発行し、検証用シードで測っています",
} as const;

const progressOf = (step: string | null): string =>
  Object.entries(stepLabel).find(([id]) => id === step)?.[1] ?? "実行中";

const clock = new Intl.DateTimeFormat("ja-JP", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Tokyo",
});

const change = (before: number, after: number): string =>
  `${before.toFixed(2)} → ${after.toFixed(2)}（${((after / before - 1) * 100).toFixed(1)}%）`;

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
          ? `優先度${then.priority}・${then.deadlineHours}時間以内`
          : `案件ごとにコードで計算（コードが答えないときは優先度${then.priority}・${then.deadlineHours}時間以内）`}
      </p>
      {candidate.tickets.length === 0 ? null : (
        <p className="ticket-answers">
          {candidate.tickets.map((id) => `チケット#${id}`).join("、")} に対応
        </p>
      )}
      <p>
        再現（改善用10シード）: リスク {change(evidence.riskBefore, evidence.riskAfter)} ·
        安全基準の違反 {evidence.violations}件 · {evidence.sooner}件が早く直り、{evidence.later}
        件が後回し
      </p>
      <blockquote>分析モデルの根拠: {candidate.rationale}</blockquote>
      {candidate.code === null ? null : (
        <details>
          <summary>生成されたコード</summary>
          <pre>{candidate.code}</pre>
        </details>
      )}
    </article>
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
          <strong>チケット#{ticket.ticketId}</strong> · {verdictLabel[ticket.verdict]} ·{" "}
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
        {clock.format(new Date(run.createdAt))} 開始の周 · 再現ゲートを通った案{" "}
        {run.candidates.length}件
      </h3>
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
          すべて見送る
        </button>
        <button
          type="button"
          className="primary"
          disabled={busy || adopt.size === 0}
          onClick={() => void decide([...adopt])}
        >
          {busy ? "発行しています…" : `選んだ${adopt.size}件を採用して発行`}
        </button>
      </div>
    </section>
  );
}

function outcomeOf(run: ReviewRun): string {
  if (run.status === "failed") {
    return `失敗: ${run.error ?? "理由不明"}`;
  }
  const result = run.result;
  if (result === null) {
    return "";
  }
  if (result.version === null) {
    return "採用なし（再現ゲートを通った案がなかったか、すべて見送り）";
  }
  return `第${result.version}版を発行（${result.effectiveFrom ?? ""} から適用）: ${result.adopted.join("、")} · 検証用シードのリスク ${change(result.holdout.riskBefore, result.holdout.riskAfter)}`;
}

function Review() {
  const state = Route.useLoaderData();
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
          <h2>改善案レビュー</h2>
          <span>採否待ち {pending}</span>
        </div>
        <button
          type="button"
          disabled={!state.connected || starting || running.length > 0 || waiting.length > 0}
          onClick={() => void start()}
        >
          ファクトリーを1周回す
        </button>
      </header>
      {state.connected ? null : (
        <p className="review-progress">
          ファクトリー（{state.url}）に接続できません。
          <code>pnpm --filter @road-triage/agent dev</code> で起動してください。（{state.reason}）
        </p>
      )}
      {running.map((run) => (
        <p key={run.runId} className="review-progress">
          {clock.format(new Date(run.createdAt))} 開始の周: {progressOf(run.step)}…
        </p>
      ))}
      {waiting.map((run) => (
        <Waiting key={run.runId} run={run} />
      ))}
      {state.connected && running.length === 0 && waiting.length === 0 ? (
        <div className="desk-list">
          <p className="empty-note">
            採否を待つ改善案はありません。「ファクトリーを1周回す」で、分析モデルが改善案を作り、再現ゲートを通った案がここに届きます。
          </p>
        </div>
      ) : null}
      {finished.length === 0 ? null : (
        <details>
          <summary>最近の周 {finished.length}</summary>
          {finished.map((run) => (
            <Fragment key={run.runId}>
              <p className="release-entry">
                <small>{clock.format(new Date(run.createdAt))} 開始</small>
                {outcomeOf(run)}
              </p>
              <TicketVerdicts run={run} />
            </Fragment>
          ))}
        </details>
      )}
    </section>
  );
}
