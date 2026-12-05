import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { RUNS_DIR } from "@road-triage/cli";
import { damageClasses } from "@road-triage/domain";
import { z } from "zod";

export const channels = ["電話", "通報アプリ", "巡回"] as const;

const InquirySchema = z.object({
  id: z.number().int(),
  /** HH:MM, local time of the desk. */
  receivedAt: z.string(),
  channel: z.enum(channels),
  sender: z.string(),
  place: z.string(),
  text: z.string(),
  damage: z.enum(damageClasses),
  kind: z.enum(["new", "worse", "followup"]),
  /** The repair case it was filed under, or null while it waits for intake. */
  caseId: z.number().int().nullable(),
  /** Fictional examples the desk starts with. */
  sample: z.boolean(),
  /** The RDD2022 photo (data/rdd2022) a patrol example points at, if any. */
  referenceFile: z.string().nullable().default(null),
});
export type Inquiry = z.infer<typeof InquirySchema>;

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
  },
];

/** runs/desk/ is ignored by git: the desk's working state, not shared data. */
const FILE = join(RUNS_DIR, "desk", "inbox.json");

/** The saved inbox, plus any sample added to the mock since it was saved. */
export function loadInbox(): Inbox {
  if (!existsSync(FILE)) {
    return { inquiries: [...SAMPLES] };
  }
  const { inquiries } = InboxSchema.parse(JSON.parse(readFileSync(FILE, "utf8")));
  let next = Math.max(0, ...inquiries.map(({ id }) => id));
  const missing = SAMPLES.flatMap((sample) =>
    sample.referenceFile === null ||
    inquiries.some(({ referenceFile }) => referenceFile === sample.referenceFile)
      ? []
      : [{ ...sample, id: (next += 1) }],
  );
  return { inquiries: [...inquiries, ...missing] };
}

function saveInbox(inbox: Inbox): void {
  mkdirSync(join(RUNS_DIR, "desk"), { recursive: true });
  writeFileSync(FILE, `${JSON.stringify(inbox, undefined, 2)}\n`);
}

export const CallSchema = z.object({
  place: z.string().trim().min(1).max(80),
  text: z.string().trim().min(1).max(500),
});

/** A phone call the staff typed in; it waits for intake at the top of the inbox. */
export function recordCall(call: z.infer<typeof CallSchema>, now: Date): Inquiry {
  const inbox = loadInbox();
  const inquiry: Inquiry = {
    id: Math.max(0, ...inbox.inquiries.map(({ id }) => id)) + 1,
    receivedAt: now.toLocaleTimeString("ja-JP", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Asia/Tokyo",
    }),
    channel: "電話",
    sender: "住民",
    place: call.place,
    text: call.text,
    damage: "D00",
    kind: "new",
    caseId: null,
    sample: false,
    referenceFile: null,
  };
  saveInbox({ inquiries: [inquiry, ...inbox.inquiries] });
  return inquiry;
}
