import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { DATA_DIR } from "@road-triage/cli";
import { damageClasses } from "@road-triage/domain";
import type { ReferencePhoto } from "@road-triage/domain";
import { z } from "zod";
import { referencePhotoMatcher } from "./inquiry.ts";
import type { Inquiry } from "./inquiry.ts";
import { uploadedPhotoPath } from "./photo-path.server.ts";
import { loadInbox } from "./store.ts";

const RDD_DIR = join(DATA_DIR, "rdd2022");

const ReferenceAnnotations = z.array(
  z.object({
    file: z.string(),
    damageClass: z.enum(damageClasses),
    width: z.number(),
    height: z.number(),
    boxes: z.array(
      z.object({ xmin: z.number(), ymin: z.number(), xmax: z.number(), ymax: z.number() }),
    ),
  }),
);

async function findReferenceAnnotation(inquiry: Inquiry) {
  const matches = referencePhotoMatcher(inquiry);
  if (matches === null) {
    return null;
  }
  const annotations = ReferenceAnnotations.parse(
    JSON.parse(await readFile(join(RDD_DIR, "annotations.json"), "utf8")),
  );
  return annotations.find(matches) ?? null;
}

export async function findReferencePhoto(inquiry: Inquiry): Promise<ReferencePhoto | null> {
  const annotation = await findReferenceAnnotation(inquiry);
  if (annotation === null) {
    return null;
  }
  const photo = await readFile(join(RDD_DIR, annotation.file));
  return { ...annotation, dataUri: `data:image/jpeg;base64,${photo.toString("base64")}` };
}

export async function serveInquiryPhoto(id: number): Promise<Response> {
  const inquiry = loadInbox().inquiries.find((item) => item.id === id);
  if (inquiry === undefined) {
    return new Response(null, { status: 404 });
  }

  const { photo } = inquiry;
  try {
    if (photo !== null) {
      const bytes = await readFile(uploadedPhotoPath(id, photo));
      return imageResponse(bytes, photo === "jpg" ? "image/jpeg" : "image/png");
    }

    const reference = await findReferenceAnnotation(inquiry);
    if (reference === null) {
      return new Response(null, { status: 404 });
    }
    return imageResponse(await readFile(join(RDD_DIR, reference.file)), "image/jpeg");
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return new Response(null, { status: 404 });
    }
    throw error;
  }
}

function imageResponse(bytes: Uint8Array<ArrayBuffer>, mime: string): Response {
  return new Response(bytes, {
    headers: {
      "Content-Type": mime,
      "Cache-Control": "private, no-cache",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
