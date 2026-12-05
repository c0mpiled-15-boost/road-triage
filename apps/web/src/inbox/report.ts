export const REPORT_TEXT_LIMIT = 500;
export const REPORT_PHOTO_LIMIT = 8 * 1024 * 1024;
export const REPORT_PHOTO_SIZE_ERROR = "写真は8 MB以内にしてください。";
export const reportPhotoExtensions = ["jpg", "png"] as const;
export type ReportPhotoExtension = (typeof reportPhotoExtensions)[number];

const photoSignatures: Record<ReportPhotoExtension, ReadonlyArray<number>> = {
  jpg: [0xff, 0xd8, 0xff],
  png: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
};

export type ResidentReport = {
  place: string;
  text: string;
  photo: { bytes: Uint8Array; extension: ReportPhotoExtension };
};

type Validation = { kind: "valid"; report: ResidentReport } | { kind: "invalid"; message: string };

export async function validateResidentReport(
  form: FormData,
  places: Pick<ReadonlySet<string>, "has">,
): Promise<Validation> {
  const place = form.get("place");
  if (typeof place !== "string" || !places.has(place)) {
    return { kind: "invalid", message: "一覧から損傷の場所を選んでください。" };
  }

  const description = form.get("text");
  const text = typeof description === "string" ? description.trim() : "";
  if (text.length === 0 || text.length > REPORT_TEXT_LIMIT) {
    return { kind: "invalid", message: "損傷の状況を1〜500文字で入力してください。" };
  }

  const file = form.get("photo");
  if (file === null || typeof file === "string" || file.size === 0) {
    return { kind: "invalid", message: "道路の写真を添付してください。" };
  }
  if (file.size > REPORT_PHOTO_LIMIT) {
    return { kind: "invalid", message: REPORT_PHOTO_SIZE_ERROR };
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const extension = reportPhotoExtensions.find((candidate) =>
    photoSignatures[candidate].every((byte, index) => bytes[index] === byte),
  );
  if (extension === undefined) {
    return { kind: "invalid", message: "JPEGまたはPNGの写真を添付してください。" };
  }
  return { kind: "valid", report: { place, text, photo: { bytes, extension } } };
}
