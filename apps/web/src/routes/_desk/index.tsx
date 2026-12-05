import { Link, createFileRoute, useRouter } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { InquiryPhoto } from "../../inbox/InquiryPhoto.tsx";
import type { Inquiry } from "../../inbox/inquiry.ts";
import { addCall, getInbox } from "../../inbox/server.ts";
import { channelLabel, formatReceivedAt } from "../../inbox/wording.ts";
import { Icon } from "../../shell/Icon.tsx";
import type { IconName } from "../../shell/Icon.tsx";

export const Route = createFileRoute("/_desk/")({
  validateSearch: (search): { record?: true } => (search.record === true ? { record: true } : {}),
  loader: () => getInbox(),
  component: Inbox,
});

const channelIcon = {
  phone: "phone",
  app: "inbox",
  patrol: "location",
} as const satisfies Record<Inquiry["channel"], IconName>;

type InboxItem = Awaited<ReturnType<typeof getInbox>>["inquiries"][number];

function Row({ inquiry }: { inquiry: InboxItem }) {
  return (
    <Link className="inquiry-row" to="/inquiries/$id" params={{ id: String(inquiry.id) }}>
      {inquiry.hasPhoto ? (
        <InquiryPhoto id={inquiry.id} thumbnail />
      ) : (
        <span className="channel-icon">
          <Icon name={channelIcon[inquiry.channel]} />
        </span>
      )}
      <span>
        <small>
          {channelLabel[inquiry.channel]} · {inquiry.sender}
        </small>
        <strong>{inquiry.place}</strong>
        <span>{inquiry.text}</span>
      </span>
      <time>{formatReceivedAt(inquiry.receivedAt)}</time>
      <b aria-hidden="true">›</b>
    </Link>
  );
}

function CallForm({ onDone }: { onDone: () => void }) {
  const router = useRouter();
  const placeInput = useRef<HTMLInputElement>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    placeInput.current?.focus();
  }, []);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const place = String(form.get("place") ?? "").trim();
    const text = String(form.get("text") ?? "").trim();
    if (place === "" || text === "") {
      setError("Enter a location or landmark and the report details.");
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await addCall({ data: { place, text } });
      await router.invalidate();
      onDone();
    } catch {
      setError("Could not log the call. Please try again.");
    } finally {
      setSaving(false);
    }
  };
  return (
    <form className="call-form" onSubmit={(event) => void submit(event)}>
      <label className="field">
        Location or landmark
        <input ref={placeInput} name="place" required maxLength={80} />
      </label>
      <label className="field">
        Report details
        <textarea name="text" required rows={3} maxLength={500} />
      </label>
      {error === null ? null : <p role="alert">{error}</p>}
      <div className="form-actions">
        <button type="button" onClick={onDone}>
          Cancel
        </button>
        <button type="submit" className="primary" disabled={saving}>
          Save
        </button>
      </div>
    </form>
  );
}

function Inbox() {
  const { inquiries } = Route.useLoaderData();
  const { record } = Route.useSearch();
  const navigate = Route.useNavigate();
  const recording = record === true;
  const recordButton = useRef<HTMLButtonElement>(null);
  const wasRecording = useRef(recording);

  useEffect(() => {
    if (wasRecording.current && !recording) {
      recordButton.current?.focus();
    }
    wasRecording.current = recording;
  }, [recording]);

  // Closing replaces the history entry, so Back does not reopen an empty form.
  const setRecording = (open: boolean) =>
    void navigate(open ? { search: { record: true } } : { search: {}, replace: true });
  const pending = inquiries.filter(({ caseId }) => caseId === null);
  const done = inquiries.filter(({ caseId }) => caseId !== null);
  return (
    <section>
      <header className="desk-head">
        <div>
          <h2>Incoming reports</h2>
          <span>Awaiting intake {pending.length}</span>
        </div>
        {recording ? null : (
          <button ref={recordButton} type="button" onClick={() => setRecording(true)}>
            Log a call
          </button>
        )}
      </header>
      {recording ? <CallForm onDone={() => setRecording(false)} /> : null}
      <div className="desk-list">
        {pending.length === 0 ? <p>All incoming reports have been logged.</p> : null}
        {pending.map((inquiry) => (
          <Row key={inquiry.id} inquiry={inquiry} />
        ))}
      </div>
      {done.length === 0 ? null : (
        <details>
          <summary>Logged {done.length}</summary>
          {done.map((inquiry) => (
            <Row key={inquiry.id} inquiry={inquiry} />
          ))}
        </details>
      )}
      <p className="trace-detail">Fictional training data</p>
    </section>
  );
}
