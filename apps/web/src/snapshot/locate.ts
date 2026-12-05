import { existsSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

/** Written by apps/cli next to the dashboard (see SNAPSHOT_FILE there). */
const SNAPSHOT_FILE = "snapshot.json";

/** Points the desk at one run directory instead of the newest run under runs/. */
export const RUN_DIR_VARIABLE = "ROAD_TRIAGE_RUN_DIR";

/** The nearest directory above `start` with pnpm-workspace.yaml: where runs/ lives. */
function workspaceRoot(start: string): string {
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

function newestSnapshot(runsDir: string): string | undefined {
  if (!existsSync(runsDir)) {
    return undefined;
  }
  return readdirSync(runsDir)
    .map((name) => join(runsDir, name, SNAPSHOT_FILE))
    .filter((file) => existsSync(file))
    .map((file) => ({ file, modified: statSync(file).mtimeMs }))
    .sort((a, b) => b.modified - a.modified)[0]?.file;
}

/** The snapshot file to show, or undefined, and where it was looked for. */
export interface Located {
  readonly file: string | undefined;
  readonly searched: string;
}

/** `chosen` is ROAD_TRIAGE_RUN_DIR: absolute, or relative to the workspace root. */
export function locate(start: string, chosen: string | undefined): Located {
  const root = workspaceRoot(start);
  if (chosen !== undefined && chosen !== "") {
    const file = join(resolve(root, chosen), SNAPSHOT_FILE);
    return { file: existsSync(file) ? file : undefined, searched: file };
  }
  const runsDir = join(root, "runs");
  return { file: newestSnapshot(runsDir), searched: join(runsDir, "*", SNAPSHOT_FILE) };
}
