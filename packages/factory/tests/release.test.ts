import type { Rule } from "@road-triage/domain";
import { expect, test } from "vite-plus/test";
import { release, rollback } from "../src/index.ts";
import type { Release, ReleaseApproval } from "../src/index.ts";

const rule = (id: string, priority: number): Rule => ({
  id,
  when: { damageClass: "D40" },
  then: { priority, deadlineHours: 48 },
  origin: "loop",
  approvedBy: "human",
  rationale: "test",
});
const approval = (day: number): ReleaseApproval => ({
  releasedAt: `2026-12-0${day}T09:00:00.000Z`,
  effectiveFrom: `2026-12-0${day + 1}`,
  approvedBy: "human",
});

/** Releases a, then a+b, then b, as a section chief approving three changes would. */
function threeReleases(): Array<Release> {
  const history: Array<Release> = [];
  const steps = [[rule("R1", 80)], [rule("R1", 80), rule("R2", 60)], [rule("R2", 60)]];
  for (const [index, rules] of steps.entries()) {
    const next = release(history, rules, approval(index + 1));
    if (next !== undefined) {
      history.push(next);
    }
  }
  return history;
}

test("each release numbers itself after the last and lists what it adds and drops", () => {
  const history = threeReleases();
  expect(history.map(({ version, added, removed }) => ({ version, added, removed }))).toEqual([
    { version: 1, added: ["R1"], removed: [] },
    { version: 2, added: ["R2"], removed: [] },
    { version: 3, added: [], removed: ["R1"] },
  ]);
  expect(history[1]).toMatchObject({ effectiveFrom: "2026-12-03", approvedBy: "human" });
});

test("rules already in force make no new release", () => {
  const history = threeReleases();
  expect(release(history, [rule("R2", 60)], approval(4))).toBeUndefined();
});

test("the same rules with keys in another order, as read back from disk, are already in force", () => {
  const history = threeReleases();
  const { approvedBy, rationale, ...rest } = rule("R2", 60);
  expect(release(history, [{ approvedBy, ...rest, rationale }], approval(4))).toBeUndefined();
});

test("a changed rule under the same id is a new release", () => {
  const history = threeReleases();
  expect(release(history, [rule("R2", 70)], approval(4))).toMatchObject({
    version: 4,
    added: [],
    removed: [],
  });
});

test("a rollback is a new version carrying the earlier rules", () => {
  const history = threeReleases();
  const restored = rollback(history, 1, approval(4));
  expect(restored).toMatchObject({
    version: 4,
    rollbackTo: 1,
    added: ["R1"],
    removed: ["R2"],
    rules: history[0]?.rules,
  });
});

test("rolling back to the rules in force does nothing, to an unknown version fails", () => {
  const history = threeReleases();
  expect(rollback(history, 3, approval(4))).toBeUndefined();
  expect(() => rollback(history, 9, approval(4))).toThrow("no release v9");
});
