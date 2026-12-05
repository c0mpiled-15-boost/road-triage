import type {
  Ticket,
  TicketExpectation,
  TicketHold,
  TicketKind,
  Verdict,
} from "@road-triage/factory";
import type { ReviewState } from "../review/factory.ts";

export const expectationLabel = {
  sooner: "もっと早く",
  later: "もっと遅く",
  other: "その他",
} as const satisfies Record<TicketExpectation, string>;

export const kindLabel = {
  opinion: "判断への意見",
  outcome: "結果の報告",
} as const satisfies Record<TicketKind, string>;

export const holdLabel = {
  none: "なし",
  jurisdiction: "所管の照会",
  ordering: "発注待ち",
  contractor: "業者待ち",
} as const satisfies Record<TicketHold, string>;

export const verdictLabel = {
  A: "A 入力不足",
  B: "B 重みの問題",
  C: "C ルール外の滞留",
  D: "D 現行ルールで妥当",
} as const satisfies Record<Verdict, string>;

/** Where a ticket stands, in the desk's words. */
export function statusLabel(ticket: Pick<Ticket, "status" | "version">): string {
  switch (ticket.status) {
    case "open":
      return "未処理";
    case "classified":
      return "仕分け済み";
    case "released":
      return `第${ticket.version ?? "?"}版で対応`;
    case "declined":
      return "見送り";
  }
}

/** What happened to the factory when a ticket was filed. */
export type Kick = "started" | "busy" | "offline";

/** A round starts for a new ticket only when none is running or waiting for a person. */
export function kickOf(state: ReviewState): Exclude<Kick, "started"> | "start" {
  if (!state.connected) {
    return "offline";
  }
  return state.runs.some(({ status }) => status === "running" || status === "waiting")
    ? "busy"
    : "start";
}

export function kickMessage(id: number, kick: Kick): string {
  switch (kick) {
    case "started":
      return `チケット#${id} を受け付け、ファクトリーの見直しを始めました。仕分けの結果は「チケット」に届きます。`;
    case "busy":
      return `チケット#${id} を受け付けました。ファクトリーは別の見直しの途中のため、次の周で扱います。`;
    case "offline":
      return `チケット#${id} を受け付けました。ファクトリーに接続できないため、起動後の周で扱います。`;
  }
}
