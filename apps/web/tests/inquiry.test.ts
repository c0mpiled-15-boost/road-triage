import { expect, test } from "vite-plus/test";
import { InquirySchema, referencePhotoMatcher } from "../src/inbox/inquiry.ts";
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
} satisfies Omit<Inquiry, "referenceFile">;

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
  expect(InquirySchema.parse(patrol)).toEqual({ ...patrol, referenceFile: null });
  const recordedCall = { ...patrol, channel: "電話", sample: false, damage: null, kind: null };
  expect(InquirySchema.parse(recordedCall)).toEqual({ ...recordedCall, referenceFile: null });
});

test("a reference file selects that photo even when another has the same damage class", () => {
  const matches = referencePhotoMatcher({ ...patrol, referenceFile: secondPhoto.file });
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
