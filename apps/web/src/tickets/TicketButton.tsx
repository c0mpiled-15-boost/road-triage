import type { DeskTriage } from "@road-triage/cli";
import type {
  TicketExpectation,
  TicketHold,
  TicketKind,
  TicketSnapshot,
} from "@road-triage/factory";
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { fileTicket } from "./server.ts";
import { expectationLabel, holdLabel, kickMessage, kindLabel } from "./wording.ts";

/** The snapshot of a case built from residents' reports, as the triage run judged it. */
export function reportSnapshot(
  release: number | null,
  c: DeskTriage["cases"][number],
): TicketSnapshot {
  return {
    facts: c.facts,
    decision: { ...c.decision, ruleId: c.decision.ruleId ?? null },
    release,
    source: { kind: "reports", place: c.place, reportIds: c.reportIds, crewToday: c.crewToday },
  };
}

const kinds: ReadonlyArray<TicketKind> = ["opinion", "outcome"];
const expectations: ReadonlyArray<TicketExpectation> = ["sooner", "later", "other"];
const holds: ReadonlyArray<TicketHold> = ["none", "jurisdiction", "ordering", "contractor"];

const placeholder = {
  opinion: "例: 通学路で朝夕に子どもが多く、もっと早く直すべき",
  outcome: "例: 巡回したら誤検知だった / 補修したら悪化していた",
} as const satisfies Record<TicketKind, string>;

type State =
  | { readonly step: "closed" }
  | { readonly step: "open" }
  | { readonly step: "saving" }
  | { readonly step: "saved"; readonly message: string }
  | { readonly step: "failed"; readonly message: string };

/** 「この判断は違う」: files a ticket on one decision, with what the desk showed at the time. */
export function TicketButton({ snapshot }: { snapshot: TicketSnapshot }) {
  const router = useRouter();
  const [state, setState] = useState<State>({ step: "closed" });
  const [kind, setKind] = useState<TicketKind>("opinion");
  const [expectation, setExpectation] = useState<TicketExpectation>("sooner");
  const [reason, setReason] = useState("");
  const [hold, setHold] = useState<TicketHold>("none");

  const save = async () => {
    setState({ step: "saving" });
    try {
      const { id, kick } = await fileTicket({
        data: { kind, expectation, reason: reason.trim(), hold, snapshot },
      });
      setState({ step: "saved", message: kickMessage(id, kick) });
      setReason("");
      await router.invalidate();
    } catch (error) {
      setState({
        step: "failed",
        message: `保存できませんでした: ${error instanceof Error ? error.message : String(error)}`,
      });
    }
  };

  if (state.step === "closed" || state.step === "saved") {
    return (
      <div className="ticket-entry">
        <button type="button" onClick={() => setState({ step: "open" })}>
          この判断は違う
        </button>
        {state.step === "saved" ? (
          <p className="ticket-note" role="status">
            {state.message}
          </p>
        ) : null}
      </div>
    );
  }
  return (
    <form
      className="ticket-form"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <fieldset>
        <legend>種別</legend>
        {kinds.map((value) => (
          <label key={value}>
            <input
              type="radio"
              name="ticket-kind"
              checked={kind === value}
              onChange={() => setKind(value)}
            />
            {kindLabel[value]}
          </label>
        ))}
      </fieldset>
      <fieldset>
        <legend>期待</legend>
        {expectations.map((value) => (
          <label key={value}>
            <input
              type="radio"
              name="ticket-expectation"
              checked={expectation === value}
              onChange={() => setExpectation(value)}
            />
            {expectationLabel[value]}
          </label>
        ))}
      </fieldset>
      <fieldset>
        <legend>止まっていた理由</legend>
        {holds.map((value) => (
          <label key={value}>
            <input
              type="radio"
              name="ticket-hold"
              checked={hold === value}
              onChange={() => setHold(value)}
            />
            {holdLabel[value]}
          </label>
        ))}
      </fieldset>
      <label className="ticket-reason">
        理由
        <textarea
          required
          maxLength={500}
          rows={3}
          value={reason}
          placeholder={placeholder[kind]}
          onChange={(event) => setReason(event.target.value)}
        />
      </label>
      {state.step === "failed" ? (
        <p className="ticket-note" role="alert">
          {state.message}
        </p>
      ) : null}
      <div className="form-actions">
        <button type="button" onClick={() => setState({ step: "closed" })}>
          キャンセル
        </button>
        <button
          type="submit"
          className="primary"
          disabled={state.step === "saving" || reason.trim() === ""}
        >
          {state.step === "saving" ? "送信しています…" : "チケットを送る"}
        </button>
      </div>
    </form>
  );
}
