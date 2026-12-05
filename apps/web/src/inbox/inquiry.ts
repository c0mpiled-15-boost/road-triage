import { damageClasses } from "@road-triage/domain";
import type { DamageClass, ReferencePhoto } from "@road-triage/domain";
import { z } from "zod";
import { reportPhotoExtensions } from "./report.ts";
import type { ReportPhotoExtension } from "./report.ts";

const channels = ["電話", "通報アプリ", "巡回"] as const;

export const InquirySchema = z.object({
  id: z.number().int(),
  /** HH:MM, local time of the desk. */
  receivedAt: z.string(),
  channel: z.enum(channels),
  sender: z.string(),
  place: z.string(),
  text: z.string(),
  damage: z.enum(damageClasses).nullable(),
  kind: z.enum(["new", "worse", "followup"]).nullable(),
  /** The repair case it was filed under, or null while it waits for intake. */
  caseId: z.number().int().nullable(),
  /** Fictional examples the desk starts with. */
  sample: z.boolean(),
  /** The RDD2022 reference photo, if specified. */
  referenceFile: z.string().nullable().default(null),
  /** File extension of the uploaded photo, named after the inquiry ID. */
  photo: z.enum(reportPhotoExtensions).nullable().default(null),
});
export type Inquiry = z.infer<typeof InquirySchema>;

export function createResidentInquiry({
  id,
  now,
  place,
  text,
  source,
}: {
  id: number;
  now: Date;
  place: string;
  text: string;
  source: { channel: "電話" } | { channel: "通報アプリ"; photo: ReportPhotoExtension };
}): Inquiry {
  return {
    id,
    receivedAt: now.toLocaleTimeString("ja-JP", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Asia/Tokyo",
    }),
    channel: source.channel,
    sender: "住民",
    place,
    text,
    damage: null,
    kind: null,
    caseId: null,
    sample: false,
    referenceFile: null,
    photo: source.channel === "通報アプリ" ? source.photo : null,
  };
}

/**
 * Files each triaged inquiry under its case, numbered by the case's first report so the number
 * stays the same when the day is triaged again, and keeps the damage the photo showed.
 */
export function filedUnderCases(
  inquiries: ReadonlyArray<Inquiry>,
  cases: ReadonlyArray<{
    readonly reportIds: ReadonlyArray<string>;
    readonly reading: { readonly damageClass: DamageClass };
  }>,
): ReadonlyArray<Inquiry> {
  const filed = new Map(
    cases.flatMap(({ reportIds, reading }) => {
      const caseId = Math.min(...reportIds.map(Number));
      return reportIds.map((id) => [Number(id), { caseId, damage: reading.damageClass }] as const);
    }),
  );
  return inquiries.map((inquiry) => {
    const into = filed.get(inquiry.id);
    return into === undefined
      ? inquiry
      : { ...inquiry, caseId: into.caseId, damage: inquiry.damage ?? into.damage };
  });
}

export function referencePhotoMatcher(
  inquiry: Inquiry,
): ((photo: Pick<ReferencePhoto, "file" | "damageClass">) => boolean) | null {
  const { referenceFile, sample, channel, damage } = inquiry;
  if (referenceFile !== null) {
    return (photo) => photo.file === referenceFile;
  }
  if (sample && channel === "巡回" && damage !== null) {
    return (photo) => photo.damageClass === damage;
  }
  return null;
}
