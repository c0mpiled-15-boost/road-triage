import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { REPORT_PHOTO_LIMIT, REPORT_PHOTO_SIZE_ERROR, REPORT_TEXT_LIMIT } from "../inbox/report.ts";
import { addResidentReport, getReportPlaces } from "../inbox/server.ts";
import { CityEmblem } from "../shell/CityEmblem.tsx";

export const Route = createFileRoute("/report")({
  head: () => ({ meta: [{ title: "潮見野市 道路の損傷を通報する" }] }),
  loader: () => getReportPlaces(),
  component: ReportPage,
});

function ReportPage() {
  const [receipt, setReceipt] = useState<number | null>(null);
  return (
    <main className="resident-report">
      <header className="resident-report-header">
        <CityEmblem size={44} />
        <h1>
          <span>潮見野市</span>道路の損傷を通報する
        </h1>
      </header>
      {receipt === null ? (
        <ReportForm onReceived={setReceipt} />
      ) : (
        <section className="report-receipt" role="status">
          <h2>通報を受け付けました</h2>
          <p>通報ありがとうございます。</p>
          <p>
            受付番号 <strong>{receipt}</strong>
          </p>
        </section>
      )}
    </main>
  );
}

function ReportForm({ onReceived }: { onReceived: (id: number) => void }) {
  const places = Route.useLoaderData();
  const [preview, setPreview] = useState<string | null>(null);
  const [photoTooLarge, setPhotoTooLarge] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (preview !== null) {
      return () => URL.revokeObjectURL(preview);
    }
  }, [preview]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setError(null);
    setSending(true);
    try {
      const result = await addResidentReport({ data });
      if (result.kind === "received") {
        onReceived(result.id);
      } else {
        setError(result.message);
      }
    } catch {
      setError("通報を送信できませんでした。もう一度お試しください。");
    } finally {
      setSending(false);
    }
  }

  return (
    <form className="resident-report-form" onSubmit={(event) => void submit(event)}>
      <fieldset disabled={sending}>
        <label className="field">
          損傷の場所
          <select name="place" defaultValue="" required>
            <option value="" disabled>
              場所を選んでください
            </option>
            {places.map((place) => (
              <option key={place}>{place}</option>
            ))}
          </select>
        </label>
        <label className="field">
          損傷の状況
          <textarea name="text" rows={3} maxLength={REPORT_TEXT_LIMIT} required />
        </label>
        <div>
          <label className="field">
            道路の写真
            <input
              name="photo"
              type="file"
              accept="image/jpeg,image/png"
              capture="environment"
              aria-describedby={
                photoTooLarge ? "report-photo-hint report-photo-error" : "report-photo-hint"
              }
              aria-invalid={photoTooLarge}
              required
              onChange={(event) => {
                const input = event.currentTarget;
                const file = input.files?.item(0) ?? null;
                const tooLarge = file !== null && file.size > REPORT_PHOTO_LIMIT;
                input.setCustomValidity(tooLarge ? REPORT_PHOTO_SIZE_ERROR : "");
                setPhotoTooLarge(tooLarge);
                setPreview(file !== null && !tooLarge ? URL.createObjectURL(file) : null);
              }}
            />
          </label>
          <p id="report-photo-hint">JPEGまたはPNG、8 MBまで</p>
          {photoTooLarge ? (
            <p id="report-photo-error" role="alert">
              {REPORT_PHOTO_SIZE_ERROR}
            </p>
          ) : null}
          {preview === null ? null : (
            <img className="report-preview" src={preview} alt="添付する写真のプレビュー" />
          )}
        </div>
        {error === null ? null : <p role="alert">{error}</p>}
        <button className="primary" type="submit">
          {sending ? "送信中…" : "通報する"}
        </button>
      </fieldset>
    </form>
  );
}
