import { expect, test } from "vite-plus/test";
import { describeConditions, underConditions } from "../src/index.ts";
import type { EpisodeConfig, OperatingConditions } from "../src/index.ts";

const episode = (seed: number): EpisodeConfig => ({
  world: {
    seed,
    segments: 40,
    newDamagesPerDay: 2,
    detectionRate: 0.8,
    duplicateRate: 0.2,
    falsePositivesPerDay: 1,
  },
  days: 30,
  crews: 2,
});

const thaw: OperatingConditions = {
  crews: 1,
  damageMultiplier: 3,
  from: "2027-03-01",
  until: "2027-03-14",
  note: "融雪期",
};

test("conditions set the crews and scale new damage, keeping each seed and the rest", () => {
  const episodes = [episode(1), episode(2)];
  expect(underConditions(episodes, thaw)).toEqual([
    { ...episode(1), crews: 1, world: { ...episode(1).world, newDamagesPerDay: 6 } },
    { ...episode(2), crews: 1, world: { ...episode(2).world, newDamagesPerDay: 6 } },
  ]);
  expect(episodes[0]).toEqual(episode(1));
});

test("a fractional multiplier rounds to whole damages per day", () => {
  const [scaled] = underConditions([episode(1)], { ...thaw, damageMultiplier: 1.5 });
  expect(scaled?.world.newDamagesPerDay).toBe(3);
});

test("the analyst reads the period, crews, multiplier and note", () => {
  expect(describeConditions(thaw)).toBe(
    "Plan for 2027-03-01 to 2027-03-14: 1 crew(s) a day and 3 times the usual new damage; the simulation already runs under these conditions. Note from the section chief: 融雪期",
  );
});
