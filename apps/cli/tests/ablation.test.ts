import { expect, test } from "vite-plus/test";
import { verdict } from "../src/ablation.ts";
import type { Condition, Replicate, Task } from "../src/ablation.ts";

const result = (
  condition: Condition,
  task: Task,
  cutPercent: number,
  violations = 0,
): Replicate => ({
  condition,
  task,
  replicate: 1,
  instructionsSha256: condition,
  instructionsBytes: 0,
  analystCalls: 1,
  analystCacheHits: 0,
  analystFailures: 0,
  skillCalls: 0,
  proposals: 1,
  adopted: 1,
  brokenCode: 0,
  violations,
  riskBefore: 10,
  riskAfter: 10,
  cutPercent,
});
const bytes = { A: 8000, B: 3600, C: 300, D: 6000 };
const runs = (condition: Condition, v1: ReadonlyArray<number>, scratch: ReadonlyArray<number>) => [
  ...v1.map((cut) => result(condition, "v1", cut)),
  ...scratch.map((cut) => result(condition, "scratch", cut)),
];

test("the smallest text within a point of the best score is kept", () => {
  const { scores, keep } = verdict(
    [
      ...runs("A", [6, 5, 0], [9, 8, 7]),
      ...runs("B", [5, 4, 3], [8, 7, 1]),
      ...runs("C", [0, 0, 1], [2, 3, 4]),
    ],
    bytes,
  );
  expect(scores.map(({ score }) => score)).toEqual([6.5, 5.5, 1.5]);
  expect(keep).toBe("B");
});

test("a larger text that beats the rest by more than a point is kept", () => {
  expect(
    verdict(
      [
        ...runs("A", [6, 6, 6], [8, 8, 8]),
        ...runs("B", [3, 3, 3], [5, 5, 5]),
        ...runs("C", [3, 3, 3], [5, 5, 5]),
      ],
      bytes,
    ).keep,
  ).toBe("A");
});

test("a condition with a guardrail violation is out, however well it scores", () => {
  expect(
    verdict(
      [
        ...runs("A", [9, 9, 9], [9, 9, 9]),
        result("A", "v1", 9, 1),
        ...runs("B", [1, 1, 1], [1, 1, 1]),
        ...runs("C", [0, 0, 0], [0, 0, 0]),
      ],
      bytes,
    ).keep,
  ).toBe("C");
});
