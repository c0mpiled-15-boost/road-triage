import { Mastra } from "@mastra/core/mastra";
import { InMemoryStore } from "@mastra/core/storage";
import { factoryRound } from "./workflows/factory-round.ts";

/** Adapter layer only: the workflow drives @road-triage/factory with the CLI's OpenAI adapters. */
export const mastra = new Mastra({
  workflows: { factoryRound },
  storage: new InMemoryStore(),
});
