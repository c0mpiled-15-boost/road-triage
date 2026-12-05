import { Link, createFileRoute, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { getConditions, saveConditionsAndStart } from "../../conditions/server.ts";
import { conditionsLabel } from "../../triage/wording.ts";

export const Route = createFileRoute("/_desk/conditions")({
  loader: () => getConditions(),
  component: Conditions,
});

const savedFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Tokyo",
});

type Status =
  | { readonly step: "editing" | "saving" | "started" }
  | { readonly step: "offline"; readonly reason: string };

function Conditions() {
  const { saved, from: defaultFrom, until: defaultUntil } = Route.useLoaderData();
  const router = useRouter();
  const [crews, setCrews] = useState(1);
  const [damageMultiplier, setDamageMultiplier] = useState(3);
  const [from, setFrom] = useState(defaultFrom);
  const [until, setUntil] = useState(defaultUntil);
  const [note, setNote] = useState("");
  const [status, setStatus] = useState<Status>({ step: "editing" });

  const save = async () => {
    setStatus({ step: "saving" });
    const reason = await saveConditionsAndStart({
      data: { crews, damageMultiplier, from, until, note },
    });
    setStatus(reason === null ? { step: "started" } : { step: "offline", reason });
    await router.invalidate();
  };

  return (
    <section className="day">
      <header className="desk-head">
        <div>
          <h2>Operating conditions</h2>
          <span>
            Enter a period with fewer crews or more damage than usual; the factory plans a version
            for that period only
          </span>
        </div>
      </header>
      <form
        className="ticket-form conditions-form"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <label>
          Crews available
          <input
            type="number"
            required
            min={1}
            max={10}
            step={1}
            value={crews}
            onChange={(event) => setCrews(Number(event.target.value))}
          />
        </label>
        <label>
          New damage
          <span>×</span>
          <input
            type="number"
            required
            min={0.5}
            max={10}
            step={0.5}
            value={damageMultiplier}
            onChange={(event) => setDamageMultiplier(Number(event.target.value))}
          />
          the usual
        </label>
        <fieldset>
          <legend>Period</legend>
          <label>
            From
            <input
              type="date"
              required
              value={from}
              onChange={(event) => setFrom(event.target.value)}
            />
          </label>
          <label>
            to
            <input
              type="date"
              required
              min={from}
              value={until}
              onChange={(event) => setUntil(event.target.value)}
            />
          </label>
        </fieldset>
        <label className="ticket-reason">
          Note
          <textarea
            maxLength={500}
            rows={2}
            value={note}
            placeholder="e.g. Thaw season: one crew is on snow clearing, and pothole reports run at three times the usual"
            onChange={(event) => setNote(event.target.value)}
          />
        </label>
        {status.step === "started" ? (
          <p className="ticket-note" role="status">
            Saved, and a factory round has started under these conditions. See{" "}
            <Link to="/review">Factory review</Link> for the comparison and the decision. An adopted
            version applies only during the period; the desk then returns to the current version.
          </p>
        ) : null}
        {status.step === "offline" ? (
          <p className="ticket-note" role="alert">
            Saved, but the factory could not be reached, so no round started. ({status.reason})
          </p>
        ) : null}
        <div className="form-actions">
          <button
            type="submit"
            className="primary"
            disabled={status.step === "saving" || from === "" || until === "" || until < from}
          >
            {status.step === "saving" ? "Saving…" : "Save and run a factory round"}
          </button>
        </div>
      </form>
      <h3 className="release-section">Conditions entered so far</h3>
      {saved.length === 0 ? <p className="trace-detail">No conditions entered yet.</p> : null}
      {saved.map(({ savedAt, conditions }) => (
        <p key={savedAt} className="release-entry">
          <small>Entered {savedFormat.format(new Date(savedAt))}</small>
          {conditionsLabel(conditions)}
          {conditions.note === "" ? "" : ` · ${conditions.note}`}
        </p>
      ))}
    </section>
  );
}
