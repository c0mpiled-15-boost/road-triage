import { createServerFn } from "@tanstack/react-start";
import { loadInbox } from "../inbox/store.ts";
import type { ShellData } from "./Shell.tsx";

const dateFormat = new Intl.DateTimeFormat("ja-JP", {
  year: "numeric",
  month: "long",
  day: "numeric",
  weekday: "short",
  timeZone: "Asia/Tokyo",
});

/** How many reports the sidebar lists under 最近の連絡. */
const RECENT = 5;

/** What the sidebar and top bar show on every page. */
export const getShellData = createServerFn({ method: "GET" }).handler(
  async (): Promise<ShellData> => {
    const { inquiries } = loadInbox();
    return {
      pending: inquiries.filter(({ caseId }) => caseId === null).length,
      // Filled once the factory hands proposals to the desk (factory-round over HTTP).
      review: 0,
      today: dateFormat.format(new Date()),
      recent: inquiries
        .slice(0, RECENT)
        .map(({ id, place, receivedAt }) => ({ id, place, receivedAt })),
    };
  },
);
