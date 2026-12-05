import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export const getInbox = createServerFn({ method: "GET" }).handler(async () => {
  const { referencePhotoMatcher } = await import("./inquiry.ts");
  const { loadInbox } = await import("./store.ts");
  return {
    inquiries: loadInbox().inquiries.map((inquiry) => {
      const { photo, ...row } = inquiry;
      return { ...row, hasPhoto: photo !== null || referencePhotoMatcher(inquiry) !== null };
    }),
  };
});

export const addCall = createServerFn({ method: "POST" })
  .validator(
    z.object({ place: z.string().trim().min(1).max(80), text: z.string().trim().min(1).max(500) }),
  )
  .handler(async ({ data }) => {
    const { recordCall } = await import("./store.ts");
    return recordCall(data, new Date());
  });

export const getInquiry = createServerFn({ method: "GET" })
  .validator(z.object({ id: z.number().int() }))
  .handler(async ({ data }) => {
    const { loadInbox } = await import("./store.ts");
    const { findReferencePhoto } = await import("./photos.server.ts");
    const saved = loadInbox().inquiries.find(({ id }) => id === data.id);
    if (saved === undefined) {
      return { inquiry: null, hasUploadedPhoto: false, photo: null };
    }
    const { photo, ...inquiry } = saved;
    const hasUploadedPhoto = photo !== null;
    return {
      inquiry,
      hasUploadedPhoto,
      photo: hasUploadedPhoto ? null : await findReferencePhoto(saved),
    };
  });

export const getReportPlaces = createServerFn({ method: "GET" }).handler(async () => {
  const { loadRoads } = await import("@road-triage/cli");
  return Array.from(loadRoads().keys());
});

export const addResidentReport = createServerFn({ method: "POST" })
  .validator(z.instanceof(FormData))
  .handler(async ({ data }) => {
    const { loadRoads } = await import("@road-triage/cli");
    const { validateResidentReport } = await import("./report.ts");
    // Start parses the body before this size check. Guard Content-Length before parsing in a public deployment.
    const validation = await validateResidentReport(data, loadRoads());
    if (validation.kind === "invalid") {
      return validation;
    }
    const { recordResidentReport } = await import("./store.ts");
    const { id } = recordResidentReport(validation.report, new Date());
    return { kind: "received", id } as const;
  });
