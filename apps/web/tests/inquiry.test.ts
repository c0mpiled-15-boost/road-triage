import { expect, test } from "vite-plus/test";
import { InquirySchema, filedUnderCases, referencePhotoMatcher } from "../src/inbox/inquiry.ts";
import type { Inquiry } from "../src/inbox/inquiry.ts";
import type { ReferencePhoto } from "@road-triage/domain";

const patrol = {
  id: 1,
  receivedAt: "08:25",
  channel: "巡回",
  sender: "道路巡回班",
  place: "若松一丁目 交差点",
  text: "路面に新しい穴を確認しました。",
  damage: "D40",
  kind: "new",
  caseId: null,
  sample: true,
} satisfies Omit<Inquiry, "referenceFile" | "photo">;

const potholePhoto: ReferencePhoto = {
  file: "pothole.jpg",
  damageClass: "D40",
  width: 10,
  height: 10,
  boxes: [],
  dataUri: "data:image/jpeg;base64,",
};
const secondPhoto = { ...potholePhoto, file: "second-pothole.jpg" };

test("reads old inbox rows and rows with intake still pending", () => {
  expect(InquirySchema.parse(patrol)).toEqual({ ...patrol, referenceFile: null, photo: null });
  const recordedCall = { ...patrol, channel: "電話", sample: false, damage: null, kind: null };
  expect(InquirySchema.parse(recordedCall)).toEqual({
    ...recordedCall,
    referenceFile: null,
    photo: null,
  });
});

test("a reference file selects that photo even when another has the same damage class", () => {
  const matches = referencePhotoMatcher({
    ...patrol,
    referenceFile: secondPhoto.file,
    photo: null,
  });
  expect([potholePhoto, secondPhoto].filter((photo) => matches?.(photo))).toEqual([secondPhoto]);
});

test("only patrol samples without a reference file fall back to damage class", () => {
  const inquiry = InquirySchema.parse(patrol);
  const matches = referencePhotoMatcher(inquiry);
  expect(matches?.(potholePhoto)).toBe(true);
  expect(matches?.({ ...potholePhoto, damageClass: "D00" })).toBe(false);
  expect(referencePhotoMatcher({ ...inquiry, sample: false })).toBeNull();
  expect(referencePhotoMatcher({ ...inquiry, channel: "電話" })).toBeNull();
});

test("stores a known upload extension and rejects filesystem paths", () => {
  expect(InquirySchema.parse({ ...patrol, photo: "png" }).photo).toBe("png");
  expect(InquirySchema.safeParse({ ...patrol, photo: "/up/9.jpg" }).success).toBe(false);
});

test("triaged inquiries are filed under their case, numbered by its first report", () => {
  const base: Inquiry = { ...patrol, referenceFile: null, photo: null, damage: null, kind: null };
  const inquiries: ReadonlyArray<Inquiry> = [
    { ...base, id: 4 },
    { ...base, id: 2 },
    { ...base, id: 3, damage: "D00" },
    { ...base, id: 1 },
  ];
  const filed = filedUnderCases(inquiries, [
    { reportIds: ["4", "2"], reading: { damageClass: "D20" } },
    { reportIds: ["3"], reading: { damageClass: "D40" } },
  ]);
  expect(filed.map(({ id, caseId, damage }) => [id, caseId, damage])).toEqual([
    [4, 2, "D20"],
    [2, 2, "D20"],
    // What staff recorded is kept; the photo reading only fills a gap.
    [3, 3, "D00"],
    // Not in any case (no photo, unknown place): still waiting for intake.
    [1, null, null],
  ]);
});
