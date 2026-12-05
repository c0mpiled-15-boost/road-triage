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

const filedFormat = new Intl.DateTimeFormat("ja-JP", {
  month: "numeric",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Tokyo",
});

function caseOf({ snapshot }: Ticket): string {
  const { source, facts } = snapshot;
  const where =
    source.kind === "reports"
      ? `${source.place}（通報 ${source.reportIds.length} 件）`
      : `シミュレーション Day ${source.day + 1} / Seed ${source.seed}`;
  return `${damageName[facts.damageClass]} · ${where}`;
}

function decisionOf({ snapshot }: Ticket): string {
  const { decision, facts, release } = snapshot;
  return [
    `優先度 ${decision.priority} · ${decision.deadlineHours} h`,
    `${sourceOf({ ...decision, ruleId: decision.ruleId ?? undefined })}${release === null ? "" : ` · 第${release}版`}`,
    roadOf(facts),
    `確信度 ${facts.confidence.toFixed(2)} · 検出 ${facts.detectionCount} 件`,
  ].join(" ／ ");
}

function TicketCard({ ticket }: { ticket: Ticket }) {
  return (
    <article className="ticket-card">
      <header>
        <strong>チケット#{ticket.id}</strong>
        <small>
          {filedFormat.format(new Date(ticket.filedAt))} · {kindLabel[ticket.kind]} · 期待:{" "}
          {expectationLabel[ticket.expectation]}
          {ticket.hold === "none" ? null : ` · 止まっていた理由: ${holdLabel[ticket.hold]}`}
        </small>
        <span className={`ticket-status ticket-status-${ticket.status}`}>
          {statusLabel(ticket)}
        </span>
      </header>
      <p>{caseOf(ticket)}</p>
      <p className="ticket-snapshot">受付時点の判断: {decisionOf(ticket)}</p>
      <blockquote>{ticket.reason}</blockquote>
      {ticket.verdict === null ? (
        <p className="ticket-verdict">ファクトリーの仕分けを待っています。</p>
      ) : (
        <p className="ticket-verdict">
          <b>{verdictLabel[ticket.verdict]}</b> · {ticket.verdictReason}
          {ticket.ruleIds.length === 0 ? null : (
            <small>
              {ticket.status === "released"
                ? `対応したルール: ${ticket.ruleIds.join("、")}`
                : ticket.status === "declined"
                  ? `見送られた変更候補: ${ticket.ruleIds.join("、")}`
                  : `変更候補 ${ticket.ruleIds.join("、")} が改善案レビューで採否を待っています`}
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
          <h2>チケット</h2>
          <span>
            未処理 {open} · 全 {tickets.length} 件
          </span>
        </div>
      </header>
      {tickets.length === 0 ? (
        <div className="desk-list">
          <p className="empty-note">
            チケットはまだありません。「今日の対応」の案件で「この判断は違う」を押すと、受付時点の事実を添えてファクトリーに届きます。
          </p>
        </div>
      ) : (
        tickets.map((ticket) => <TicketCard key={ticket.id} ticket={ticket} />)
      )}
    </section>
  );
}
