import { useEffect, useRef, useState } from "react";
import { transcribeFeedback } from "./server.ts";

/** Where one dictation is; the button follows this and nothing else. */
type Step =
  | { readonly status: "idle" }
  | { readonly status: "recording"; readonly startedAt: number }
  | { readonly status: "transcribing" }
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

/** Speak instead of typing: records, transcribes on this machine with Parakeet, hands the text over. */
export function DictateButton({ onText }: { onText: (text: string) => void }) {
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

  // Closing the form mid-recording frees the microphone and sends nothing.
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
    data.set("audio", clip, "dictation");
    try {
      const result = await transcribeFeedback({ data });
      if (result.status === "done") {
        onText(result.text);
        setStep({ status: "idle" });
      } else {
        setStep({ status: "error", message: result.error });
      }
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
    <span className="dictate">
      {step.status === "recording" ? (
        <button
          type="button"
          className="dictate-button recording"
          aria-pressed="true"
          onClick={() => recorder.current?.stop()}
        >
          <MicIcon recording />
          Stop <span className="dictate-clock">{clock(now - step.startedAt)}</span>
        </button>
      ) : (
        <button
          type="button"
          className="dictate-button"
          aria-pressed="false"
          disabled={step.status === "transcribing"}
          onClick={() => void start()}
        >
          <MicIcon recording={false} />
          {step.status === "transcribing" ? "Transcribing…" : "Dictate"}
        </button>
      )}
      {step.status === "error" ? (
        <span className="dictate-error" role="alert">
          {step.message}
        </span>
      ) : null}
    </span>
  );
}
