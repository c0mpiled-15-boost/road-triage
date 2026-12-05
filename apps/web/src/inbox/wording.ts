import type { Inquiry } from "./inquiry.ts";

export const channelLabel = {
  phone: "Phone",
  app: "Resident app",
  patrol: "Patrol",
} satisfies Record<Inquiry["channel"], string>;

const timeFormat = new Intl.DateTimeFormat("en-US", {
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Tokyo",
});

/** Inbox times are stored as Tokyo wall time without a date. */
export function formatReceivedAt(receivedAt: string): string {
  const time = new Date(`2000-01-01T${receivedAt}:00+09:00`);
  return Number.isNaN(time.getTime()) ? receivedAt : timeFormat.format(time);
}
