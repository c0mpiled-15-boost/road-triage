import type { DeskTriage } from "@road-triage/cli";
import type {
  TicketExpectation,
  TicketHold,
  StaffTicketKind,
  TicketSnapshot,
} from "@road-triage/factory";
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { DictateButton } from "../feedback/DictateButton.tsx";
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

const kinds: ReadonlyArray<StaffTicketKind> = ["opinion", "outcome"];
const expectations: ReadonlyArray<TicketExpectation> = ["sooner", "later", "other"];
const holds: ReadonlyArray<TicketHold> = ["none", "jurisdiction", "ordering", "contractor"];

/** The longest reason the form accepts, typed and dictated together. */
const REASON_LIMIT = 500;

const placeholder = {
  opinion: "For example, many children use this school route and the repair should happen sooner.",
  outcome: "For example, the patrol found a false detection or the crew found worse damage.",
} as const satisfies Record<StaffTicketKind, string>;

type State =
  | { readonly step: "closed" }
  | { readonly step: "open" }
  | { readonly step: "saving" }
  | { readonly step: "saved"; readonly message: string }
  | { readonly step: "failed"; readonly message: string };

/** Files a ticket on one decision, with what the desk showed at the time. */
export function TicketButton({ snapshot }: { snapshot: TicketSnapshot }) {
  const router = useRouter();
  const [state, setState] = useState<State>({ step: "closed" });
  const [kind, setKind] = useState<StaffTicketKind>("opinion");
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
        message: `Could not save the ticket. ${error instanceof Error ? error.message : String(error)}`,
      });
    }
  };

  if (state.step === "closed" || state.step === "saved") {
    return (
      <div className="ticket-entry">
        <button type="button" onClick={() => setState({ step: "open" })}>
          Dispute this decision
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
        <legend>Feedback type</legend>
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
        <legend>Expected outcome</legend>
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
        <legend>Held up by</legend>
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
        <span className="ticket-reason-head">
          Reason
          <DictateButton
            onText={(text) =>
              setReason((typed) =>
                (typed.trim() === "" ? text : `${typed.trim()} ${text}`).slice(0, REASON_LIMIT),
              )
            }
          />
        </span>
        <textarea
          required
          maxLength={REASON_LIMIT}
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
          Cancel
        </button>
        <button
          type="submit"
          className="primary"
          disabled={state.step === "saving" || reason.trim() === ""}
        >
          {state.step === "saving" ? "Sending…" : "Send ticket"}
        </button>
      </div>
    </form>
  );
}
