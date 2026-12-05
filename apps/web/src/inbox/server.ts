import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { referencePhotoMatcher } from "./inquiry.ts";
import { CallSchema, loadInbox, recordCall } from "./store.ts";

export const getInbox = createServerFn({ method: "GET" }).handler(async () => loadInbox());

export const addCall = createServerFn({ method: "POST" })
  .validator(CallSchema)
  .handler(async ({ data }) => recordCall(data, new Date()));

export const getInquiry = createServerFn({ method: "GET" })
  .validator(z.object({ id: z.number().int() }))
  .handler(async ({ data }) => {
    const inquiry = loadInbox().inquiries.find(({ id }) => id === data.id) ?? null;
    const matchesPhoto = inquiry === null ? null : referencePhotoMatcher(inquiry);
    if (matchesPhoto === null) {
      return { inquiry, photo: null };
    }
    const { loadReferencePhotos } = await import("../desk/files.ts");
    return { inquiry, photo: loadReferencePhotos().find(matchesPhoto) ?? null };
  });
