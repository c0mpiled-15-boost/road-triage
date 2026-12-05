import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { currentDesk } from "../desk/load.ts";
import { CallSchema, loadInbox, recordCall } from "./store.ts";

export const getInbox = createServerFn({ method: "GET" }).handler(async () => loadInbox());

export const addCall = createServerFn({ method: "POST" })
  .validator(CallSchema)
  .handler(async ({ data }) => recordCall(data, new Date()));

/** One report, with the reference photo of its damage class for the mock's patrol examples. */
export const getInquiry = createServerFn({ method: "GET" })
  .validator(z.object({ id: z.number().int() }))
  .handler(async ({ data }) => {
    const inquiry = loadInbox().inquiries.find(({ id }) => id === data.id) ?? null;
    const photo =
      inquiry !== null && inquiry.sample && inquiry.channel === "巡回"
        ? ((await currentDesk()).references.find((p) => p.damageClass === inquiry.damage) ?? null)
        : null;
    return { inquiry, photo };
  });
