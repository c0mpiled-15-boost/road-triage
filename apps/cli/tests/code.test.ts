import type { CaseFacts } from "@road-triage/domain";
import { expect, test } from "vite-plus/test";
import { CODE_TYPES, compileRuleCode } from "../src/adapters/code.ts";

const facts: CaseFacts = {
  caseId: "c1",
  segmentId: "s1",
  damageClass: "D20",
  emergencyRoute: false,
  nearSchool: true,
  trafficClass: 3,
  confidence: 0.85,
  detectionCount: 4,
};
const failureOf = (source: string): string => {
  try {
    compileRuleCode(source).decide(facts);
    return "no failure";
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
};

test("generated code is type-checked and runs on the facts", () => {
  const { decide } = compileRuleCode(`
function decide(facts: CaseFacts): RuleThen | undefined {
  if (facts.detectionCount < 2) return undefined;
  return { priority: Math.round(40 + 10 * facts.trafficClass + (facts.nearSchool ? 15 : 0)), deadlineHours: 72 };
}`);
  expect(decide(facts)).toEqual({ priority: 85, deadlineHours: 72 });
  expect(decide({ ...facts, detectionCount: 1 })).toBeUndefined();
});

test("a type error fails to compile with tsc's message", () => {
  expect(
    failureOf(`function decide(facts: CaseFacts): RuleThen | undefined {
  return { priority: facts.damageClass, deadlineHours: 72 };
}`),
  ).toMatch(/^does not compile: error TS2322: Type 'string' is not assignable to type 'number'/);
});

test("code may not use modules, host objects, clocks, randomness or loops", () => {
  expect(failureOf(`function decide(f: CaseFacts) { return process.exit(1); }`)).toBe(
    'does not compile: uses "process", which rule code may not',
  );
  expect(failureOf(`function decide(f: CaseFacts) { for (;;) {} return undefined; }`)).toMatch(
    /uses "for"/,
  );
  expect(failureOf(`const decide = 1;`)).toMatch(/defines no function decide/);
});

test("the sandbox has no clock or randomness, even when reached indirectly", () => {
  expect(
    failureOf(`function decide(f: CaseFacts): RuleThen {
  const m: any = Math;
  return { priority: m["ran" + "dom"]() * 100, deadlineHours: 72 };
}`),
  ).toMatch(/is not a function/);
});

test("the types code is checked against list every CaseFacts field", () => {
  for (const field of Object.keys(facts)) {
    expect(CODE_TYPES).toContain(`readonly ${field}:`);
  }
});
