import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { Mastra } from "@mastra/core/mastra";
import { LibSQLStore } from "@mastra/libsql";
import { RUNS_DIR } from "@road-triage/cli";
import { factoryRound } from "./workflows/factory-round.ts";

// Rounds waiting for a person's decision live on disk, so they survive a restart of the server.
mkdirSync(RUNS_DIR, { recursive: true });

export const mastra = new Mastra({
  workflows: { factoryRound },
  storage: new LibSQLStore({ id: "factory", url: `file:${join(RUNS_DIR, "mastra.db")}` }),
});
