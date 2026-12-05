import { useEffect, useRef, useState } from "react";
import { FEEDBACK_TEXT_LIMIT } from "./input.ts";
import { transcribeFeedback } from "./server.ts";

/** Where the staff are in one piece of feedback; the screen follows this and nothing else. */
type Step =
  | { readonly status: "idle" }
  | { readonly status: "recording"; readonly startedAt: number }
  | { readonly status: "transcribing" }
  | { readonly status: "review"; readonly text: string }
  | { readonly status: "error"; readonly message: string };

function clock(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function micProblem(error: unknown): string {
  if (error instanceof DOMException && error.name === "NotAllowedError") {
    return "Microphone access is blocked. Allow it in the browser's site settings, then record again.";
  }
  if (error instanceof DOMException && error.name === "NotFoundError") {
    return "No microphone was found. Connect one, then record again.";
  }
  if (error instanceof TypeError) {
    // navigator.mediaDevices is missing outside https and localhost.
    return "Recording needs the desk to be opened over https or on localhost.";
  }
  return `The microphone could not start: ${messageOf(error)}`;
}

function release(recorder: MediaRecorder): void {
  if (recorder.state !== "inactive") {
    recorder.stop();
  }
  for (const track of recorder.stream.getTracks()) {
    track.stop();
  }
}

function MicIcon({ recording }: { recording: boolean }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      {recording ? (
        <rect x="7" y="7" width="10" height="10" rx="1.5" />
      ) : (
        <>
          <rect x="9" y="3" width="6" height="11" rx="3" />
          <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
        </>
      )}
    </svg>
  );
}

/** Voice feedback on the triage: record and check the transcript. */
export function FeedbackPanel() {
  const [step, setStep] = useState<Step>({ status: "idle" });
  const [now, setNow] = useState(() => Date.now());
  const recorder = useRef<MediaRecorder | null>(null);

  const recording = step.status === "recording";
  useEffect(() => {
    if (!recording) {
      return undefined;
    }
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [recording]);

  // Leaving the page mid-recording frees the microphone and sends nothing.
  useEffect(
    () => () => {
      const current = recorder.current;
      if (current !== null) {
        current.onstop = null;
        release(current);
      }
    },
    [],
  );

  const transcribe = async (clip: Blob) => {
    setStep({ status: "transcribing" });
    const data = new FormData();
    data.set("audio", clip, "feedback");
    try {
      const result = await transcribeFeedback({ data });
      setStep(
        result.status === "done"
          ? { status: "review", text: result.text }
          : { status: "error", message: result.error },
      );
    } catch (error) {
      setStep({ status: "error", message: messageOf(error) });
    }
  };

  const start = async () => {
    let next: MediaRecorder;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      next = new MediaRecorder(stream);
    } catch (error) {
      setStep({ status: "error", message: micProblem(error) });
      return;
    }
    const chunks: Array<Blob> = [];
    next.ondataavailable = (event) => chunks.push(event.data);
    next.onstop = () => {
      recorder.current = null;
      release(next);
      void transcribe(new Blob(chunks, { type: next.mimeType }));
    };
    next.start();
    recorder.current = next;
    const startedAt = Date.now();
    setNow(startedAt);
    setStep({ status: "recording", startedAt });
  };

  return (
    <section className="feedback" aria-labelledby="feedback-title">
      <div className="feedback-head">
        <div>
          <h3 id="feedback-title">Feedback on this triage</h3>
          <p>Record a note about the dispatch decisions.</p>
        </div>
        {step.status === "recording" ? (
          <button
            type="button"
            className="feedback-mic recording"
            aria-pressed="true"
            onClick={() => recorder.current?.stop()}
          >
            <MicIcon recording />
            Stop <span className="feedback-clock">{clock(now - step.startedAt)}</span>
          </button>
        ) : step.status === "transcribing" ? (
          <button type="button" className="feedback-mic" disabled>
            Transcribing…
          </button>
        ) : step.status === "review" ? null : (
          <button
            type="button"
            className="feedback-mic primary"
            aria-pressed="false"
            onClick={() => void start()}
          >
            <MicIcon recording={false} />
            Record
          </button>
        )}
      </div>

      {step.status === "idle" ? (
        <p className="feedback-note">
          Press Record and speak in English. You can correct the transcript after recording.
        </p>
      ) : null}
      {step.status === "recording" ? (
        <p className="feedback-note" role="status">
          Recording. Press Stop when you are done.
        </p>
      ) : null}
      {step.status === "transcribing" ? (
        <p className="feedback-note" role="status">
          Transcribing on this machine. It takes a few seconds; the very first run also downloads
          the speech model.
        </p>
      ) : null}
      {step.status === "review" ? (
        <div className="feedback-review">
          <label className="field">
            Transcript
            <textarea
              value={step.text}
              onChange={(event) => setStep({ status: "review", text: event.target.value })}
              rows={4}
              maxLength={FEEDBACK_TEXT_LIMIT}
            />
          </label>
          <div className="form-actions">
            <button type="button" onClick={() => setStep({ status: "idle" })}>
              Discard
            </button>
          </div>
        </div>
      ) : null}
      {step.status === "error" ? (
        <pre className="feedback-error" role="alert">
          {step.message}
        </pre>
      ) : null}
    </section>
  );
}
