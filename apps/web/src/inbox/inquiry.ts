import { damageClasses } from "@road-triage/domain";
import type { DamageClass, ReferencePhoto } from "@road-triage/domain";
import { z } from "zod";
import { reportPhotoExtensions } from "./report.ts";
import type { ReportPhotoExtension } from "./report.ts";

const channels = ["phone", "app", "patrol"] as const;

// Values written to runs/desk/inbox.json before the desk switched to English.
const legacyChannels = new Map<string, (typeof channels)[number]>([
  ["電話", "phone"],
  ["通報アプリ", "app"],
  ["巡回", "patrol"],
]);
const legacyPlaces = new Map([
  ["青葉小学校 北門前", "Aoba Elementary, north gate"],
  ["桜町駅 東口通り", "Sakuramachi Station, east exit"],
  ["港橋 西詰", "Minato Bridge, west end"],
  ["若松一丁目 交差点", "Wakamatsu 1-chome intersection"],
  ["中央市場 南通り", "Central Market, south street"],
]);
const legacySenders = new Map([
  ["住民", "Resident"],
  ["路線バスの運転手", "Bus driver"],
  ["近隣の住民", "Local resident"],
  ["道路巡回班", "Road patrol"],
]);

export const InquirySchema = z.object({
  id: z.number().int(),
  /** HH:MM, local time of the desk. */
  receivedAt: z.string(),
  channel: z.preprocess(
    (value) => (typeof value === "string" ? (legacyChannels.get(value) ?? value) : value),
    z.enum(channels),
  ),
  sender: z.string().transform((value) => legacySenders.get(value) ?? value),
  place: z.string().transform((value) => legacyPlaces.get(value) ?? value),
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
  source: { channel: "phone" } | { channel: "app"; photo: ReportPhotoExtension };
}): Inquiry {
  return {
    id,
    receivedAt: now.toLocaleTimeString("en-US", {
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone: "Asia/Tokyo",
    }),
    channel: source.channel,
    sender: "Resident",
    place,
    text,
    damage: null,
    kind: null,
    caseId: null,
    sample: false,
    referenceFile: null,
    photo: source.channel === "app" ? source.photo : null,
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
  if (sample && channel === "patrol" && damage !== null) {
    return (photo) => photo.damageClass === damage;
  }
  return null;
}
