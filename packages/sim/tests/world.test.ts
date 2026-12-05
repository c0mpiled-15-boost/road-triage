import { expect, test } from "vite-plus/test";
import { World } from "../src/index.ts";
import type { WorldConfig } from "../src/index.ts";

const config: WorldConfig = {
  seed: 42,
  segments: 200,
  newDamagesPerDay: 40,
  detectionRate: 0.4,
  duplicateRate: 0.3,
  falsePositivesPerDay: 10,
};

function replay(): ReadonlyArray<number> {
  const world = new World(config);
  const counts: Array<number> = [];
  for (let day = 0; day < 5; day++) {
    world.advance(day);
    counts.push(world.detect(day).length);
  }
  return counts;
}

test("the same seed replays the same detection stream", () => {
  expect(replay()).toEqual(replay());
});

test("a crew sent to a false positive repairs nothing and spends nothing", () => {
  const world = new World(config);
  const outcome = world.repairAt("s0", 999, "D40");
  expect(outcome.repaired).toBe(false);
  expect(outcome.costYen).toBe(0);
});

test("repairing one damage does not change what happens to any other (common random numbers)", () => {
  const untouched = new World(config);
  const repaired = new World(config);
  untouched.advance(0);
  repaired.advance(0);
  const [target] = repaired.openDamages();
  if (target === undefined) {
    throw new Error("expected damage on day 0");
  }
  repaired.repairAt(target.segmentId, target.pos, target.damageClass);
  for (let day = 1; day < 5; day++) {
    untouched.advance(day);
    repaired.advance(day);
  }
  const removed = new Set(
    untouched
      .openDamages()
      .filter((damage) => !repaired.openDamages().some((other) => other.id === damage.id))
      .map((damage) => damage.id),
  );
  expect(removed.has(target.id)).toBe(true);
  expect(repaired.openDamages()).toEqual(
    untouched.openDamages().filter((damage) => !removed.has(damage.id)),
  );
});
