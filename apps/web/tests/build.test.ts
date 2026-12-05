import { situationKey, situationOf } from "@road-triage/domain";
import type { Rule } from "@road-triage/domain";
import type { EpisodeConfig, Release } from "@road-triage/factory";
import { expect, test } from "vite-plus/test";
import { buildDesk } from "../src/desk/build.ts";

const episode: EpisodeConfig = {
  days: 30,
  crews: 1,
  world: {
    seed: 7,
    segments: 50,
    newDamagesPerDay: 40,
    detectionRate: 0.5,
    duplicateRate: 0.3,
    falsePositivesPerDay: 3,
  },
};

const potholesFirst: Rule = {
  id: "R001",
  when: { damageClass: "D40" },
  then: { priority: 90, deadlineHours: 48 },
  origin: "loop",
  approvedBy: "human",
  rationale: "test",
};

function releaseOf(version: number, rules: ReadonlyArray<Rule>): Release {
  return {
    version,
    releasedAt: `2026-12-0${version}T09:00:00.000Z`,
    effectiveFrom: `2026-12-0${version + 1}`,
    approvedBy: "human",
    added: rules.map(({ id }) => id),
    removed: [],
    rollbackTo: null,
    rules,
  };
}

const judgement = { priority: 50, deadlineHours: 168 };

test("judges the day with the newest release and compares it with the one before", async () => {
  const view = await buildDesk({
    episode,
    releases: [releaseOf(1, []), releaseOf(2, [potholesFirst])],
    date: "2026-12-05",
    references: [],
    judgement,
    judged: new Map(),
  });
  expect(view.release).toMatchObject({ version: 2, ruleCount: 1 });
  expect(view.baseline.version).toBe(1);
  const ruled = view.today.cases.filter((c) => c.decision.origin === "rule");
  expect(ruled.length).toBeGreaterThan(0);
  expect(ruled.every((c) => c.facts.damageClass === "D40" && c.decision.ruleId === "R001")).toBe(
    true,
  );
  expect(view.baseline.day.cases.some((c) => c.decision.origin === "rule")).toBe(false);
});

test("a period release judges the day only inside its period", async () => {
  const thaw: Release = {
    ...releaseOf(2, [potholesFirst]),
    effectiveFrom: "2026-12-03",
    effectiveUntil: "2026-12-10",
    revertTo: 1,
  };
  const deskOn = (date: string) =>
    buildDesk({
      episode,
      releases: [releaseOf(1, []), thaw],
      date,
      references: [],
      judgement,
      judged: new Map(),
    });
  const inside = await deskOn("2026-12-05");
  expect(inside.release).toMatchObject({ version: 2, effectiveUntil: "2026-12-10", revertTo: 1 });
  expect(inside.baseline.version).toBe(1);
  const after = await deskOn("2026-12-11");
  expect(after.release?.version).toBe(1);
  expect(after.baseline.version).toBeNull();
});

test("before any release, every case the guardrail skips gets the fixed judgement", async () => {
  const view = await buildDesk({
    episode,
    releases: [],
    date: "2026-12-05",
    references: [],
    judgement,
    judged: new Map(),
  });
  expect(view.release).toBeNull();
  expect(view.skillCached).toBe(false);
  expect(view.baseline.version).toBeNull();
  const others = view.today.cases.filter((c) => c.decision.origin !== "guardrail");
  expect(others.length).toBeGreaterThan(0);
  expect(others.every((c) => c.decision.priority === 50 && c.decision.deadlineHours === 168)).toBe(
    true,
  );
});

test("cases no rule covers get the factory's cached LLM answer for their situation", async () => {
  const empty = await buildDesk({
    episode,
    releases: [],
    date: "2026-12-05",
    references: [],
    judgement,
    judged: new Map(),
  });
  const first = empty.today.cases.find((c) => c.decision.origin === "llm");
  expect(first).toBeDefined();
  const key = situationKey(situationOf(first!.facts));
  const view = await buildDesk({
    episode,
    releases: [],
    date: "2026-12-05",
    references: [],
    judgement,
    judged: new Map([[key, { priority: 77, deadlineHours: 36 }]]),
  });
  expect(view.skillCached).toBe(true);
  const same = view.today.cases.filter(
    (c) => c.decision.origin === "llm" && situationKey(situationOf(c.facts)) === key,
  );
  expect(same.length).toBeGreaterThan(0);
  expect(same.every((c) => c.decision.priority === 77 && c.decision.deadlineHours === 36)).toBe(
    true,
  );
});
