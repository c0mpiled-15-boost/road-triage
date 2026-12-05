import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { RUNS_DIR } from "@road-triage/cli";
import { z } from "zod";
import { InquirySchema, createResidentInquiry, filedUnderCases } from "./inquiry.ts";
import type { Inquiry } from "./inquiry.ts";
import { uploadedPhotoPath } from "./photo-path.server.ts";
import type { ResidentReport } from "./report.ts";

const sampleText = {
  spreadingCrack: "The crack from yesterday has spread. It’s directly under the bus’s left wheels.",
  followup: "I reported this spot yesterday. Is anyone scheduled to inspect it?",
  newPothole: "We found a new pothole just past the intersection.",
  alligatorCrack: "Alligator crack · RDD2022 Japan · Japan_000036.jpg",
};

// Translate the built-in examples already present in saved inboxes.
const legacySampleText = new Map([
  ["昨日のひびが広がっています。バスの左車輪が通る位置です。", sampleText.spreadingCrack],
  ["同じ場所を昨日通報しました。確認の予定はありますか。", sampleText.followup],
  ["交差点を曲がった先で、路面に新しい穴を確認しました。", sampleText.newPothole],
  ["亀甲状ひび割れ · RDD2022 Japan · Japan_000036.jpg", sampleText.alligatorCrack],
]);

const InboxSchema = z.object({
  inquiries: z.array(
    InquirySchema.transform((inquiry) => {
      const text = inquiry.sample ? legacySampleText.get(inquiry.text) : undefined;
      return text === undefined ? inquiry : { ...inquiry, text };
    }),
  ),
});
export type Inbox = z.infer<typeof InboxSchema>;

/** Fictional reports for Shiomino City. */
const SAMPLES: ReadonlyArray<Inquiry> = [
  {
    id: 1,
    receivedAt: "08:42",
    channel: "phone",
    sender: "Bus driver",
    place: "Sakuramachi Station, east exit",
    text: sampleText.spreadingCrack,
    damage: "D00",
    kind: "worse",
    caseId: null,
    sample: true,
    referenceFile: null,
    photo: null,
  },
  {
    id: 2,
    receivedAt: "08:38",
    channel: "app",
    sender: "Local resident",
    place: "Sakuramachi Station, east exit",
    text: sampleText.followup,
    damage: "D00",
    kind: "followup",
    caseId: null,
    sample: true,
    referenceFile: null,
    photo: null,
  },
  {
    id: 3,
    receivedAt: "08:25",
    channel: "patrol",
    sender: "Road patrol",
    place: "Wakamatsu 1-chome intersection",
    text: sampleText.newPothole,
    damage: "D40",
    kind: "new",
    caseId: null,
    sample: true,
    referenceFile: null,
    photo: null,
  },
  {
    id: 4,
    receivedAt: "08:12",
    channel: "patrol",
    sender: "Road patrol",
    place: "Central Market, south street",
    text: sampleText.alligatorCrack,
    damage: "D20",
    kind: "new",
    caseId: null,
    sample: true,
    referenceFile: "Japan_000036.jpg",
    photo: null,
  },
];

/** runs/desk/ is ignored by git: the desk's working state, not shared data. */
const FILE = join(RUNS_DIR, "desk", "inbox.json");

function latestId(inquiries: ReadonlyArray<Inquiry>): number {
  return inquiries.reduce((latest, { id }) => Math.max(latest, id), 0);
}

/** The saved inbox, plus any sample added to the mock since it was saved. */
export function loadInbox(): Inbox {
  if (!existsSync(FILE)) {
    return { inquiries: [...SAMPLES] };
  }
  const { inquiries } = InboxSchema.parse(JSON.parse(readFileSync(FILE, "utf8")));
  let next = latestId(inquiries);
  const missing = SAMPLES.flatMap((sample) =>
    sample.referenceFile === null ||
    inquiries.some(({ referenceFile }) => referenceFile === sample.referenceFile)
      ? []
      : [{ ...sample, id: (next += 1) }],
  );
  return { inquiries: [...inquiries, ...missing] };
}

function saveFile(file: string, data: string | Uint8Array): void {
  mkdirSync(dirname(file), { recursive: true });
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temporary, data);
    renameSync(temporary, file);
  } finally {
    rmSync(temporary, { force: true });
  }
}

function prependInquiry(inbox: Inbox, inquiry: Inquiry): void {
  const updated = { inquiries: [inquiry, ...inbox.inquiries] };
  saveFile(FILE, `${JSON.stringify(updated, undefined, 2)}\n`);
}

/** After a triage: the inquiries it read are filed under their cases and leave 受付待ち. */
export function fileTriaged(cases: Parameters<typeof filedUnderCases>[1]): void {
  const { inquiries } = loadInbox();
  const updated = { inquiries: filedUnderCases(inquiries, cases) };
  saveFile(FILE, `${JSON.stringify(updated, undefined, 2)}\n`);
}

/** A phone call the staff typed in; it waits for intake at the top of the inbox. */
export function recordCall(call: Pick<Inquiry, "place" | "text">, now: Date): Inquiry {
  const inbox = loadInbox();
  const inquiry = createResidentInquiry({
    ...call,
    id: latestId(inbox.inquiries) + 1,
    now,
    source: { channel: "phone" },
  });
  prependInquiry(inbox, inquiry);
  return inquiry;
}

export function recordResidentReport({ place, text, photo }: ResidentReport, now: Date): Inquiry {
  const inbox = loadInbox();
  const id = latestId(inbox.inquiries) + 1;
  const photoFile = uploadedPhotoPath(id, photo.extension);
  const inquiry = createResidentInquiry({
    id,
    now,
    place,
    text,
    source: { channel: "app", photo: photo.extension },
  });

  saveFile(photoFile, photo.bytes);
  try {
    prependInquiry(inbox, inquiry);
  } catch (error) {
    rmSync(photoFile, { force: true });
    throw error;
  }
  return inquiry;
}
