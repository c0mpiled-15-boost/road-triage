import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { Transcription } from "./input.ts";

export const transcribeFeedback = createServerFn({ method: "POST" })
  .validator(z.instanceof(FormData))
  .handler(async ({ data }): Promise<Transcription> => {
    const { audioOf } = await import("./input.ts");
    // Start parses the body before this size check. Guard Content-Length before parsing in a public deployment.
    const upload = await audioOf(data);
    if (upload.kind === "invalid") {
      return { status: "failed", error: upload.message };
    }
    const { transcribe } = await import("./stt.ts");
    return transcribe(upload.audio);
  });
