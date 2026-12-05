import { expect, test } from "vite-plus/test";
import { deskInput, loadReleaseSummaries } from "../src/desk/files.ts";

// The repository's own data/: the desk must read what the factory and the CLI write there.
const input = deskInput();

test("reads the released rule versions in order", () => {
  const versions = input.releases.map((r) => r.version);
  expect(versions.length).toBeGreaterThan(0);
  expect(versions).toEqual(versions.map((_, i) => i + 1));
});

test("lists release summaries newest first", () => {
  expect(loadReleaseSummaries().map(({ version, ruleCount }) => ({ version, ruleCount }))).toEqual(
    input.releases.map(({ version, rules }) => ({ version, ruleCount: rules.length })).reverse(),
  );
});

test("simulates the CLI dashboard's held-out seed with the configured world", () => {
  expect(input.episode.world.seed).toBe(901);
});

test("has one reference photo per damage class", () => {
  expect(input.references.map((p) => p.damageClass)).toEqual(["D00", "D10", "D20", "D40"]);
});

test("judges uncovered cases with the CLI's fallback until the desk calls an LLM", () => {
  expect(input.judgement).toEqual({ priority: 50, deadlineHours: 168 });
});
