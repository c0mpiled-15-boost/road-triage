import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { Mastra } from "@mastra/core/mastra";
import { LibSQLStore } from "@mastra/libsql";
import { RUNS_DIR } from "@road-triage/cli";
import { SCHEDULE_CHECK_MS, checkSchedule } from "./rounds.ts";
import { factoryRound } from "./workflows/factory-round.ts";

// Rounds waiting for a person's decision live on disk, so they survive a restart of the server.
mkdirSync(RUNS_DIR, { recursive: true });

export const mastra = new Mastra({
  workflows: { factoryRound },
  storage: new LibSQLStore({ id: "factory", url: `file:${join(RUNS_DIR, "mastra.db")}` }),
});

declare global {
  var roadTriageMastra: Mastra | undefined;
}

// One schedule timer per process: `mastra dev` may load this module again, and the timer then
// uses the newest instance.
if (globalThis.roadTriageMastra === undefined) {
  const check = () => {
    const current = globalThis.roadTriageMastra ?? mastra;
    checkSchedule(current).catch((error: unknown) => {
      current.getLogger().error("The monthly review check failed", { error });
    });
  };
  setInterval(check, SCHEDULE_CHECK_MS).unref();
  setTimeout(check, 0).unref();
}
globalThis.roadTriageMastra = mastra;
