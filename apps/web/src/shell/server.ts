import { createServerFn } from "@tanstack/react-start";
import { loadInbox } from "../inbox/store.ts";
import { reviewState } from "../review/factory.ts";
import type { ShellData } from "./Shell.tsx";

const dateFormat = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  month: "short",
  day: "numeric",
  weekday: "short",
  timeZone: "Asia/Tokyo",
});

/** How many reports the sidebar lists under Recent reports. */
const RECENT = 5;

/** What the sidebar and top bar show on every page. */
export const getShellData = createServerFn({ method: "GET" }).handler(
  async (): Promise<ShellData> => {
    const { inquiries } = loadInbox();
    const review = await reviewState();
    const { openTickets } = await import("@road-triage/cli");
    return {
      tickets: openTickets().length,
      pending: inquiries.filter(({ caseId }) => caseId === null).length,
      // Rules that passed the replay gate and wait for a person (0 while the factory is offline).
      review: review.connected
        ? review.runs.reduce((sum, run) => sum + run.candidates.length, 0)
        : 0,
      today: dateFormat.format(new Date()),
      recent: inquiries
        .slice(0, RECENT)
        .map(({ id, place, receivedAt }) => ({ id, place, receivedAt })),
    };
  },
);
