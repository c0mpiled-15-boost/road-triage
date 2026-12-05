import { createServerFn } from "@tanstack/react-start";
import { CallSchema, loadInbox, recordCall } from "./store.ts";

export const getInbox = createServerFn({ method: "GET" }).handler(async () => loadInbox());

export const addCall = createServerFn({ method: "POST" })
  .validator(CallSchema)
  .handler(async ({ data }) => recordCall(data, new Date()));
