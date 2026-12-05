import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  DATA_DIR,
  FALLBACK,
  RUNS_DIR,
  cachedJudgements,
  episodesOf,
  loadConfig,
  loadPrompt,
  loadReferenceImages,
  loadReleases,
} from "@road-triage/cli";
import type { ReferencePhoto } from "@road-triage/domain";
import { summarizeRelease } from "./build.ts";
import type { DeskInput, ReleaseSummary } from "./build.ts";

export function loadReferencePhotos(): ReadonlyArray<ReferencePhoto> {
  return loadReferenceImages().map(({ damageClass, file, width, height, boxes, dataUri }) => ({
    damageClass,
    file,
    width,
    height,
    boxes: boxes.map(({ xmin, ymin, xmax, ymax }) => ({ xmin, ymin, xmax, ymax })),
    dataUri,
  }));
}

/** The release feed, newest first. */
export function loadReleaseSummaries(): ReadonlyArray<ReleaseSummary> {
  return loadReleases().map(summarizeRelease).reverse();
}

/** The desk's date (Asia/Tokyo) as YYYY-MM-DD, like a release's effectiveFrom. */
const deskDate = (): string =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tokyo" }).format(new Date());

/**
 * Changes when the config, a release or the date does (a period release starts or ends), so a
 * computed desk can be reused until then.
 */
export function deskVersion(): string {
  return [
    ...["config.json", "releases.jsonl"]
      .map((name) => join(DATA_DIR, name))
      .map((file) => (existsSync(file) ? statSync(file).mtimeMs : 0)),
    deskDate(),
  ].join(":");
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
    date: deskDate(),
    references: loadReferencePhotos(),
    judgement: { priority: FALLBACK.priority, deadlineHours: FALLBACK.deadlineHours },
    judged: cachedJudgements({
      model: config.models.skill,
      instructions: loadPrompt("skill"),
      cacheDir: join(RUNS_DIR, "cache"),
    }),
  };
}
