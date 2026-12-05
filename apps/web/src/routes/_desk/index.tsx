import { Link, createFileRoute, useRouter } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { InquiryPhoto } from "../../inbox/InquiryPhoto.tsx";
import type { Inquiry } from "../../inbox/inquiry.ts";
import { addCall, getInbox } from "../../inbox/server.ts";
import { Icon } from "../../shell/Icon.tsx";
import type { IconName } from "../../shell/Icon.tsx";

export const Route = createFileRoute("/_desk/")({
  validateSearch: (search): { record?: true } => (search.record === true ? { record: true } : {}),
  loader: () => getInbox(),
  component: Inbox,
});

const channelIcon = {
  電話: "phone",
  通報アプリ: "inbox",
  巡回: "location",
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
          {inquiry.channel} · {inquiry.sender}
        </small>
        <strong>{inquiry.place}</strong>
        <span>{inquiry.text}</span>
      </span>
      <time>{inquiry.receivedAt}</time>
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
      setError("場所・目印と受け取った内容を入力してください。");
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await addCall({ data: { place, text } });
      await router.invalidate();
      onDone();
    } catch {
      setError("電話を記録できませんでした。もう一度お試しください。");
    } finally {
      setSaving(false);
    }
  };
  return (
    <form className="call-form" onSubmit={(event) => void submit(event)}>
      <label className="field">
        場所・目印
        <input ref={placeInput} name="place" required maxLength={80} />
      </label>
      <label className="field">
        受け取った内容
        <textarea name="text" required rows={3} maxLength={500} />
      </label>
      {error === null ? null : <p role="alert">{error}</p>}
      <div className="form-actions">
        <button type="button" onClick={onDone}>
          やめる
        </button>
        <button type="submit" className="primary" disabled={saving}>
          記録する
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
          <h2>届いた連絡</h2>
          <span>受付待ち {pending.length}</span>
        </div>
        {recording ? null : (
          <button ref={recordButton} type="button" onClick={() => setRecording(true)}>
            電話を記録
          </button>
        )}
      </header>
      {recording ? <CallForm onDone={() => setRecording(false)} /> : null}
      <div className="desk-list">
        {pending.length === 0 ? <p>届いた連絡はすべて受付済みです。</p> : null}
        {pending.map((inquiry) => (
          <Row key={inquiry.id} inquiry={inquiry} />
        ))}
      </div>
      {done.length === 0 ? null : (
        <details>
          <summary>受付済み {done.length}</summary>
          {done.map((inquiry) => (
            <Row key={inquiry.id} inquiry={inquiry} />
          ))}
        </details>
      )}
      <p className="trace-detail">架空の訓練用データ</p>
    </section>
  );
}
