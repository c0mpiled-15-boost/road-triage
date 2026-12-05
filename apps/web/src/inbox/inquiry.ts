import { damageClasses } from "@road-triage/domain";
import type { ReferencePhoto } from "@road-triage/domain";
import { z } from "zod";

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
});
export type Inquiry = z.infer<typeof InquirySchema>;

export function referencePhotoMatcher(
  inquiry: Inquiry,
): ((photo: ReferencePhoto) => boolean) | null {
  const { referenceFile, sample, channel, damage } = inquiry;
  if (referenceFile !== null) {
    return (photo) => photo.file === referenceFile;
  }
  if (sample && channel === "巡回" && damage !== null) {
    return (photo) => photo.damageClass === damage;
  }
  return null;
}
