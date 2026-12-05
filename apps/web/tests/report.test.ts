import { expect, test } from "vite-plus/test";
import { createResidentInquiry } from "../src/inbox/inquiry.ts";
import { REPORT_PHOTO_LIMIT, validateResidentReport } from "../src/inbox/report.ts";
import { formatReceivedAt } from "../src/inbox/wording.ts";

const place = "Minato Bridge, west end";
const description = "There is a pothole in the roadway.";
const places = new Set([place]);
const jpeg = Uint8Array.of(0xff, 0xd8, 0xff, 0xe0, 0xff, 0xd9);
const png = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);

function formWith(photo = new File([jpeg], "photo.jpg", { type: "image/jpeg" })): FormData {
  const form = new FormData();
  form.set("place", place);
  form.set("text", `  ${description}  `);
  form.set("photo", photo);
  return form;
}

test.each([
  { bytes: jpeg, extension: "jpg" },
  { bytes: png, extension: "png" },
])("detects $extension by its bytes and trims the description", async ({ bytes, extension }) => {
  const form = formWith(new File([bytes], "photo.txt", { type: "text/plain" }));
  expect(await validateResidentReport(form, places)).toEqual({
    kind: "valid",
    report: { place, text: description, photo: { bytes, extension } },
  });
});

test("rejects an unknown road", async () => {
  const form = formWith();
  form.set("place", "Unlisted road");
  expect(await validateResidentReport(form, places)).toMatchObject({ kind: "invalid" });
});

test.each(["   ", "x".repeat(501)])(
  "rejects a description outside the length limit",
  async (text) => {
    const form = formWith();
    form.set("text", text);
    expect(await validateResidentReport(form, places)).toMatchObject({ kind: "invalid" });
  },
);

test("allows a 500-character description and a photo at the size limit", async () => {
  const bytes = new Uint8Array(REPORT_PHOTO_LIMIT);
  bytes.set(jpeg);
  const form = formWith(new File([bytes], "photo.jpg"));
  form.set("text", "x".repeat(500));
  expect(await validateResidentReport(form, places)).toMatchObject({ kind: "valid" });
});

test("requires a file", async () => {
  const form = formWith();
  form.delete("photo");
  expect(await validateResidentReport(form, places)).toMatchObject({ kind: "invalid" });
});

test.each([
  new File([], "empty.jpg"),
  new File(["not a photo"], "pretending.jpg", { type: "image/jpeg" }),
  new File([jpeg, new Uint8Array(REPORT_PHOTO_LIMIT)], "oversized.jpg"),
])("rejects $name", async (file) => {
  expect(await validateResidentReport(formWith(file), places)).toMatchObject({ kind: "invalid" });
});

test("creates a pending inquiry for a resident's upload", () => {
  expect(
    createResidentInquiry({
      id: 5,
      now: new Date("2026-12-05T00:38:00Z"),
      place,
      text: description,
      source: { channel: "app", photo: "png" },
    }),
  ).toEqual({
    id: 5,
    receivedAt: "09:38",
    channel: "app",
    sender: "Resident",
    place,
    text: description,
    damage: null,
    kind: null,
    caseId: null,
    sample: false,
    referenceFile: null,
    photo: "png",
  });
});

test.each([
  ["00:00", "12:00 AM"],
  ["09:38", "9:38 AM"],
  ["12:00", "12:00 PM"],
  ["18:23", "6:23 PM"],
])("displays stored Tokyo time %s as %s", (stored, displayed) => {
  expect(formatReceivedAt(stored)).toBe(displayed);
});
