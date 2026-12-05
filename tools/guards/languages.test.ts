import { readdirSync } from "node:fs";
import { extname, join, relative } from "node:path";
import { expect, test } from "vite-plus/test";

/**
 * The repository is TypeScript only. Data and docs formats the toolchain needs are allowed;
 * any other programming language (js, mjs, cjs, py, sh, ...) fails this test. CSS is allowed
 * only inside browser apps.
 */
const ALLOWED_EXTENSIONS = new Set([".ts", ".tsx", ".json", ".jsonl", ".yaml", ".md", ".jpg"]);
const ALLOWED_FILES = new Set([".gitignore", ".env", ".env.example"]);
/** Browser apps need stylesheets; nowhere else may hold them. */
const BROWSER_APP_DIRS = ["apps/web/"];
const BROWSER_EXTENSIONS = new Set([".css"]);
const SKIPPED_DIRS = new Set([
  "node_modules",
  ".git",
  "dist",
  "runs",
  ".mastra",
  "docs",
  ".claude",
]);
const ROOT = join(import.meta.dirname, "..", "..");

function* walk(dir: string): Generator<string> {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIPPED_DIRS.has(entry.name)) {
        yield* walk(join(dir, entry.name));
      }
    } else {
      yield join(dir, entry.name);
    }
  }
}

test("every source file is TypeScript or an allowed data format", () => {
  const offenders = [...walk(ROOT)].flatMap((absolute) => {
    const file = relative(ROOT, absolute);
    const allowed =
      ALLOWED_FILES.has(file) ||
      ALLOWED_EXTENSIONS.has(extname(file)) ||
      (BROWSER_EXTENSIONS.has(extname(file)) &&
        BROWSER_APP_DIRS.some((dir) => file.startsWith(dir))) ||
      file.endsWith(".DS_Store");
    return allowed ? [] : [file];
  });
  expect(offenders).toEqual([]);
});
