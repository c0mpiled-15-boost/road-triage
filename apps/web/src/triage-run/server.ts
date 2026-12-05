import { createServerFn } from "@tanstack/react-start";
import type { DeskTriage } from "@road-triage/cli";
import type { TriageRun } from "./outcome.ts";

export const runTriage = createServerFn({ method: "POST" }).handler(
  async (): Promise<TriageRun> => {
    const { triagePending } = await import("./run.ts");
    return triagePending();
  },
);

export const getTriage = createServerFn({ method: "GET" }).handler(
  async (): Promise<DeskTriage | null> => {
    const { lastTriage } = await import("./run.ts");
    return lastTriage();
  },
);
