import type { EpisodeConfig } from "./episode.ts";

/** What a section chief expects for a period, e.g. one crew and three times the damage in a thaw. */
export interface OperatingConditions {
  readonly crews: number;
  /** New damages per day, as a multiple of the usual. */
  readonly damageMultiplier: number;
  /** YYYY-MM-DD, both days included. */
  readonly from: string;
  readonly until: string;
  readonly note: string;
}

/** The episodes as they would run under the conditions: their crews, and the damage scaled. */
export function underConditions(
  episodes: ReadonlyArray<EpisodeConfig>,
  conditions: OperatingConditions,
): Array<EpisodeConfig> {
  return episodes.map((episode) => ({
    ...episode,
    crews: conditions.crews,
    world: {
      ...episode.world,
      newDamagesPerDay: Math.round(episode.world.newDamagesPerDay * conditions.damageMultiplier),
    },
  }));
}

/** The conditions as the analyst model reads them in its task. */
export function describeConditions(conditions: OperatingConditions): string {
  const note = conditions.note === "" ? "" : ` Note from the section chief: ${conditions.note}`;
  return `Plan for ${conditions.from} to ${conditions.until}: ${conditions.crews} crew(s) a day and ${conditions.damageMultiplier} times the usual new damage; the simulation already runs under these conditions.${note}`;
}
