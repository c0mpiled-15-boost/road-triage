import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { RUNS_DIR } from "@road-triage/cli";
import { z } from "zod";
import { InquirySchema, createResidentInquiry, filedUnderCases } from "./inquiry.ts";
import type { Inquiry } from "./inquiry.ts";
import { uploadedPhotoPath } from "./photo-path.server.ts";
import type { ResidentReport } from "./report.ts";

const InboxSchema = z.object({ inquiries: z.array(InquirySchema) });
export type Inbox = z.infer<typeof InboxSchema>;

/** The Mock desk's three fictional calls for 潮見野市 (mock/inquiries.ts). */
const SAMPLES: ReadonlyArray<Inquiry> = [
  {
    id: 1,
    receivedAt: "08:42",
    channel: "電話",
    sender: "路線バスの運転手",
    place: "桜町駅 東口通り",
    text: "昨日のひびが広がっています。バスの左車輪が通る位置です。",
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
    channel: "通報アプリ",
    sender: "近隣の住民",
    place: "桜町駅 東口通り",
    text: "同じ場所を昨日通報しました。確認の予定はありますか。",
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
    channel: "巡回",
    sender: "道路巡回班",
    place: "若松一丁目 交差点",
    text: "交差点を曲がった先で、路面に新しい穴を確認しました。",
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
    channel: "巡回",
    sender: "道路巡回班",
    place: "中央市場 南通り",
    text: "亀甲状ひび割れ · RDD2022 Japan · Japan_000036.jpg",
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
    source: { channel: "電話" },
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
    source: { channel: "通報アプリ", photo: photo.extension },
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
