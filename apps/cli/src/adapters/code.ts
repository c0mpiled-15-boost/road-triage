import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createContext, runInContext } from "node:vm";
import type { CaseFacts, RuleCode } from "@road-triage/domain";
import { z } from "zod";

/** The typescript package exports no bin path, so find tsc next to its package.json. */
const TSC = join(
  dirname(createRequire(import.meta.url).resolve("typescript/package.json")),
  "bin",
  "tsc",
);

/** What generated code is type-checked against: CaseFacts and RuleThen from @road-triage/domain. */
export const CODE_TYPES = `interface CaseFacts {
  readonly caseId: string;
  readonly segmentId: string;
  readonly damageClass: "D00" | "D10" | "D20" | "D40";
  readonly emergencyRoute: boolean;
  readonly nearSchool: boolean;
  readonly trafficClass: 1 | 2 | 3;
  readonly confidence: number;
  readonly detectionCount: number;
}
interface RuleThen {
  readonly priority: number;
  readonly deadlineHours: number;
}
`;

/** No modules, host objects, clocks, randomness, loops or classes: a decision is plain arithmetic. */
export const FORBIDDEN_WORDS = [
  "import",
  "export",
  "require",
  "process",
  "globalThis",
  "global",
  "eval",
  "Function",
  "constructor",
  "prototype",
  "__proto__",
  "this",
  "Date",
  "random",
  "fetch",
  "Reflect",
  "Proxy",
  "setTimeout",
  "setInterval",
  "Promise",
  "async",
  "await",
  "while",
  "for",
  "do",
  "class",
  "new",
] as const;
const FORBIDDEN = new RegExp(`\\b(${FORBIDDEN_WORDS.join("|")})\\b`);

/** tsc in strict mode, so a wrong type fails before the code ever runs. Returns the emitted JS. */
function typeCheck(source: string): string {
  const dir = mkdtempSync(join(tmpdir(), "road-triage-rule-"));
  try {
    writeFileSync(join(dir, "rule.ts"), `${CODE_TYPES}\n${source}\n`);
    writeFileSync(
      join(dir, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: {
          strict: true,
          target: "es2022",
          lib: ["es2022"],
          types: [],
          outDir: "out",
          noEmitOnError: true,
        },
        files: ["rule.ts"],
      }),
    );
    try {
      execFileSync(process.execPath, [TSC, "-p", dir], { encoding: "utf8", stdio: "pipe" });
    } catch (error) {
      const output = error instanceof Error && "stdout" in error ? String(error.stdout) : "";
      throw new Error(/error TS\d+: .*/.exec(output)?.[0] ?? String(error), { cause: error });
    }
    return readFileSync(join(dir, "out", "rule.js"), "utf8");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** decide wrapped inside the sandbox: its answer leaves as JSON text, never as a sandbox object. */
const isAnswering = (value: unknown): value is (facts: CaseFacts) => string =>
  typeof value === "function";

const AnswerSchema = z.object({ priority: z.number(), deadlineHours: z.number() }).nullable();

/** Runs the emitted JS in an empty context without Date or Math.random and returns its decide. */
function load(js: string): RuleCode["decide"] {
  const context = createContext({ __proto__: null });
  runInContext("delete globalThis.Date; Math.random = undefined;", context);
  const answer: unknown = runInContext(
    `${js}\n;typeof decide === "function"\n  ? (facts) => JSON.stringify(decide(facts) ?? null)\n  : undefined`,
    context,
    { timeout: 100 },
  );
  if (!isAnswering(answer)) {
    throw new Error("defines no function decide(facts)");
  }
  // The code only ever sees a frozen copy with no prototype, so it cannot reach host objects.
  return (facts) =>
    AnswerSchema.parse(JSON.parse(answer(Object.freeze({ __proto__: null, ...facts })))) ??
    undefined;
}

const compiled = new Map<string, RuleCode["decide"]>();

function compile(source: string): RuleCode["decide"] {
  try {
    const word = FORBIDDEN.exec(source.replaceAll(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ""))?.[1];
    if (word !== undefined) {
      throw new Error(`uses "${word}", which rule code may not`);
    }
    return load(typeCheck(source));
  } catch (error) {
    const reason = `does not compile: ${error instanceof Error ? error.message : String(error)}`;
    return () => {
      throw new Error(reason);
    };
  }
}

/**
 * Compiles a rule's generated TypeScript, which must define `function decide(facts: CaseFacts)`.
 * Code that fails to compile gets a decide that throws with the reason, so the gate's code tests
 * reject it with that reason. node:vm is not a security boundary on its own: the word check, the
 * gate's tests and the person who reads the code before approving it are.
 */
export function compileRuleCode(source: string): RuleCode {
  let decide = compiled.get(source);
  if (decide === undefined) {
    decide = compile(source);
    compiled.set(source, decide);
  }
  return { source, decide };
}
