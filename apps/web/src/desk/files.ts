import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  DATA_DIR,
  FALLBACK,
  episodesOf,
  loadConfig,
  loadReferenceImages,
  loadReleases,
} from "@road-triage/cli";
import type { DeskInput } from "./build.ts";

/** Changes when the config or a release does, so a computed desk can be reused until then. */
export function deskVersion(): string {
  return ["config.json", "releases.jsonl"]
    .map((name) => join(DATA_DIR, name))
    .map((file) => (existsSync(file) ? statSync(file).mtimeMs : 0))
    .join(":");
}

/**
 * The desk's inputs, read with the CLI's loaders so rule code is compiled and checked the same
 * way the factory runs it. The day comes from the held-out seed the CLI dashboard traces.
 */
export function deskInput(): DeskInput {
  const config = loadConfig();
  const [episode] = episodesOf(config, config.seeds.holdout);
  if (episode === undefined) {
    throw new Error("data/config.json has no holdout seed");
  }
  return {
    episode,
    releases: loadReleases(),
    references: loadReferenceImages().map(
      ({ damageClass, file, width, height, boxes, dataUri }) => ({
        damageClass,
        file,
        width,
        height,
        boxes: boxes.map(({ xmin, ymin, xmax, ymax }) => ({ xmin, ymin, xmax, ymax })),
        dataUri,
      }),
    ),
    judgement: { priority: FALLBACK.priority, deadlineHours: FALLBACK.deadlineHours },
  };
}
