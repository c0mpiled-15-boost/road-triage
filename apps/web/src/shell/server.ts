import { createServerFn } from "@tanstack/react-start";
import { currentDesk } from "../desk/load.ts";
import { loadInbox } from "../inbox/store.ts";

import type { ShellCounts } from "./Shell.tsx";

const dateFormat = new Intl.DateTimeFormat("ja-JP", {
  year: "numeric",
  month: "long",
  day: "numeric",
  weekday: "short",
  timeZone: "Asia/Tokyo",
});

/** The counts beside the menu entries, and the date in the top bar. */
export const getShellCounts = createServerFn({ method: "GET" }).handler(
  async (): Promise<ShellCounts> => ({
    pending: loadInbox().inquiries.filter(({ caseId }) => caseId === null).length,
    notices: (await currentDesk()).releases.length,
    today: dateFormat.format(new Date()),
  }),
);
