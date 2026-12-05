/** What the desk sends in for voice feedback: a recording to transcribe, then the text to file. */
export const FEEDBACK_TEXT_LIMIT = 2000;
/** Opus at browser bitrates is well under 1 MB a minute, so this is several minutes of speech. */
export const AUDIO_LIMIT_BYTES = 10 * 1024 * 1024;

/** What MediaRecorder produces in Chrome, Firefox and Safari, by the extension the file is saved with. */
const audioExtensions = {
  "audio/webm": "webm",
  "audio/ogg": "ogg",
  "audio/mp4": "m4a",
} as const;
type AudioType = keyof typeof audioExtensions;
export type AudioExtension = (typeof audioExtensions)[AudioType];

export interface Audio {
  readonly bytes: Uint8Array;
  readonly extension: AudioExtension;
}

/** What 「Stop」 gets back: the transcript to check, or why there is none. */
export type Transcription =
  | { readonly status: "done"; readonly text: string }
  | { readonly status: "failed"; readonly error: string };

function isAudioType(type: string): type is AudioType {
  return Object.hasOwn(audioExtensions, type);
}

/** The recording in a transcribe request, or a message the staff can act on. */
export async function audioOf(
  form: FormData,
): Promise<
  | { readonly kind: "valid"; readonly audio: Audio }
  | { readonly kind: "invalid"; readonly message: string }
> {
  const file = form.get("audio");
  if (file === null || typeof file === "string" || file.size === 0) {
    return { kind: "invalid", message: "The recording is empty. Record again." };
  }
  if (file.size > AUDIO_LIMIT_BYTES) {
    return { kind: "invalid", message: "The recording is over 10 MB. Keep it to a few minutes." };
  }
  // "audio/webm;codecs=opus" and "audio/ogg; codecs=opus" name their container first.
  const type = file.type.split(";")[0]?.trim().toLowerCase() ?? "";
  if (!isAudioType(type)) {
    return {
      kind: "invalid",
      message: `This browser recorded ${file.type || "an unknown type"}; send WebM, Ogg or MP4 audio.`,
    };
  }
  return {
    kind: "valid",
    audio: { bytes: new Uint8Array(await file.arrayBuffer()), extension: audioExtensions[type] },
  };
}
