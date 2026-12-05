import type { Rule } from "@road-triage/domain";
import { expect, test } from "vite-plus/test";
import { periodRelease, release, releaseInForce, rollback } from "../src/index.ts";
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

/** v1..v3 as above, then v4: v3's rules plus a thaw rule for 3/1..3/14. */
function withThaw(): Array<Release> {
  const history = threeReleases();
  const thaw = periodRelease(
    history,
    [rule("R2", 60), rule("S1", 90)],
    { releasedAt: "2027-02-27T09:00:00.000Z", effectiveFrom: "2027-03-01", approvedBy: "human" },
    "2027-03-14",
  );
  if (thaw !== undefined) {
    history.push(thaw);
  }
  return history;
}

test("a period release records its last day and the ordinary version it falls back to", () => {
  expect(withThaw()[3]).toMatchObject({
    version: 4,
    effectiveFrom: "2027-03-01",
    effectiveUntil: "2027-03-14",
    revertTo: 3,
    added: ["S1"],
    removed: [],
  });
});

test("a period release decides only inside its period, then the ordinary release returns", () => {
  const history = withThaw();
  expect(releaseInForce(history, "2027-02-28")?.version).toBe(3);
  expect(releaseInForce(history, "2027-03-01")?.version).toBe(4);
  expect(releaseInForce(history, "2027-03-14")?.version).toBe(4);
  expect(releaseInForce(history, "2027-03-15")?.version).toBe(3);
  expect(releaseInForce([], "2027-03-01")).toBeUndefined();
});

test("an ordinary release after a period release supersedes it, inside the period and after", () => {
  const history = withThaw();
  const later = release(history, [rule("R2", 60), rule("R5", 70)], {
    releasedAt: "2027-03-05T09:00:00.000Z",
    effectiveFrom: "2027-03-06",
    approvedBy: "human",
  });
  expect(later).toMatchObject({ version: 5, added: ["R5"], removed: ["S1"] });
  if (later !== undefined) {
    history.push(later);
  }
  expect(releaseInForce(history, "2027-03-07")?.version).toBe(5);
  expect(releaseInForce(history, "2027-03-20")?.version).toBe(5);
});

test("a release without the period fields, as older lines are stored, is ordinary", () => {
  const history = threeReleases();
  expect(history[2]).not.toHaveProperty("effectiveUntil");
  expect(releaseInForce(history, "2000-01-01")?.version).toBe(3);
});
