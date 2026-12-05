import { mkdirSync, mkdtempSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vite-plus/test";
import { locate } from "../src/snapshot/locate.ts";

/** A workspace with runs/<name>/snapshot.json for each name, modified `age` seconds ago. */
function workspace(runs: ReadonlyArray<readonly [name: string, age: number]>): string {
  const root = mkdtempSync(join(tmpdir(), "road-triage-web-"));
  writeFileSync(join(root, "pnpm-workspace.yaml"), "packages: []\n");
  const now = Date.now() / 1000;
  for (const [name, age] of runs) {
    mkdirSync(join(root, "runs", name), { recursive: true });
    const file = join(root, "runs", name, "snapshot.json");
    writeFileSync(file, "{}");
    utimesSync(file, now - age, now - age);
  }
  mkdirSync(join(root, "apps", "web"), { recursive: true });
  return root;
}

test("shows the most recently written run from inside the app directory", () => {
  const root = workspace([
    ["older", 60],
    ["newest", 1],
  ]);
  expect(locate(join(root, "apps", "web"), undefined).file).toBe(
    join(root, "runs", "newest", "snapshot.json"),
  );
});

test("ROAD_TRIAGE_RUN_DIR picks a run, relative to the workspace root", () => {
  const root = workspace([
    ["older", 60],
    ["newest", 1],
  ]);
  expect(locate(join(root, "apps", "web"), "runs/older").file).toBe(
    join(root, "runs", "older", "snapshot.json"),
  );
});

test("says where it looked when no run has a snapshot", () => {
  const root = workspace([]);
  expect(locate(root, undefined)).toEqual({
    file: undefined,
    searched: join(root, "runs", "*", "snapshot.json"),
  });
  expect(locate(root, "elsewhere")).toEqual({
    file: undefined,
    searched: join(root, "elsewhere", "snapshot.json"),
  });
});
