import { existsSync } from "node:fs";
import { dirname, join } from "node:path";

/** The nearest directory above `start` with pnpm-workspace.yaml, so paths survive bundling (mastra dev). */
function findRoot(start: string): string {
  let dir = start;
  while (!existsSync(join(dir, "pnpm-workspace.yaml"))) {
    const parent = dirname(dir);
    if (parent === dir) {
      throw new Error(`no pnpm-workspace.yaml above ${start}`);
    }
    dir = parent;
  }
  return dir;
}

export const ROOT = findRoot(import.meta.dirname);
export const DATA_DIR = join(ROOT, "data");
export const RUNS_DIR = join(ROOT, "runs");
