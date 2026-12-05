import { expect, test } from "vite-plus/test";
import { InquirySchema, filedUnderCases, referencePhotoMatcher } from "../src/inbox/inquiry.ts";
import type { Inquiry } from "../src/inbox/inquiry.ts";
import type { ReferencePhoto } from "@road-triage/domain";

const patrol = {
  id: 1,
  receivedAt: "08:25",
  channel: "patrol",
  sender: "Road patrol",
  place: "Wakamatsu 1-chome intersection",
  text: "We found a new pothole in the roadway.",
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

test("defaults missing photo fields and reads rows with intake still pending", () => {
  expect(InquirySchema.parse(patrol)).toEqual({ ...patrol, referenceFile: null, photo: null });
  const recordedCall = { ...patrol, channel: "phone", sample: false, damage: null, kind: null };
  expect(InquirySchema.parse(recordedCall)).toEqual({
    ...recordedCall,
    referenceFile: null,
    photo: null,
  });
});

test.each([
  {
    channel: "電話",
    sender: "住民",
    place: "青葉小学校 北門前",
    expected: ["phone", "Resident", "Aoba Elementary, north gate"],
  },
  {
    channel: "通報アプリ",
    sender: "近隣の住民",
    place: "桜町駅 東口通り",
    expected: ["app", "Local resident", "Sakuramachi Station, east exit"],
  },
  {
    channel: "巡回",
    sender: "道路巡回班",
    place: "港橋 西詰",
    expected: ["patrol", "Road patrol", "Minato Bridge, west end"],
  },
  {
    channel: "巡回",
    sender: "道路巡回班",
    place: "若松一丁目 交差点",
    expected: ["patrol", "Road patrol", "Wakamatsu 1-chome intersection"],
  },
  {
    channel: "電話",
    sender: "路線バスの運転手",
    place: "中央市場 南通り",
    expected: ["phone", "Bus driver", "Central Market, south street"],
  },
])("reads legacy channel, sender, and place for $place", ({ channel, sender, place, expected }) => {
  const parsed = InquirySchema.parse({ ...patrol, channel, sender, place });
  expect([parsed.channel, parsed.sender, parsed.place]).toEqual(expected);
});

test("preserves free-form locations and descriptions", () => {
  const call = { ...patrol, place: "駅前の角", text: "車道に穴があります。", sample: false };
  expect(InquirySchema.parse(call)).toMatchObject({ place: call.place, text: call.text });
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
  expect(referencePhotoMatcher({ ...inquiry, channel: "phone" })).toBeNull();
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
