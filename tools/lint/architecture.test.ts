import { RuleTester } from "vite-plus/lint/plugins-dev";
import { describe, expect, it, test } from "vite-plus/test";
import plugin, { violationOf } from "./architecture.ts";

RuleTester.describe = describe;
RuleTester.it = it;

const rule = plugin.rules["layer-imports"];
if (rule === undefined) {
  throw new Error("layer-imports rule missing");
}

new RuleTester().run("architecture/layer-imports", rule, {
  valid: [
    { filename: "/repo/packages/factory/src/loop.ts", code: 'import { gate } from "./gate.ts";' },
    {
      filename: "/repo/apps/web/src/desk/build.ts",
      code: 'import { traceDay } from "@road-triage/factory";',
    },
    {
      filename: "/repo/packages/factory/src/loop.ts",
      code: 'import type { Rule } from "@road-triage/domain";',
    },
    {
      filename: "/repo/packages/sim/tests/world.test.ts",
      code: 'import { test } from "vite-plus/test";',
    },
    {
      filename: "/repo/apps/agent/src/mastra/index.ts",
      code: 'import { Mastra } from "@mastra/core/mastra";',
    },
    {
      filename: "/repo/apps/cli/src/adapters/skill.ts",
      code: 'import OpenAI from "openai";',
    },
  ],
  invalid: [
    {
      filename: "/repo/packages/domain/src/rule.ts",
      code: 'import { World } from "@road-triage/sim";',
      errors: [{ messageId: "violation" }],
    },
    {
      filename: "/repo/packages/triage/src/triage.ts",
      code: 'export { World } from "@road-triage/sim";',
      errors: [{ messageId: "violation" }],
    },
    {
      filename: "/repo/packages/sim/src/world.ts",
      code: 'import { readFileSync } from "node:fs";',
      errors: [{ messageId: "violation" }],
    },
    {
      filename: "/repo/packages/factory/src/loop.ts",
      code: 'import { z } from "zod";',
      errors: [{ messageId: "violation" }],
    },
    {
      filename: "/repo/packages/factory/src/loop.ts",
      code: 'import { dedupe } from "../../triage/src/dedupe.ts";',
      errors: [{ messageId: "violation" }],
    },
    {
      filename: "/repo/packages/factory/src/loop.ts",
      code: 'const sdk = await import("openai");',
      errors: [{ messageId: "violation" }],
    },
    {
      filename: "/repo/apps/cli/src/cli.ts",
      code: 'import { Mastra } from "@mastra/core/mastra";',
      errors: [{ messageId: "violation" }],
    },
    {
      filename: "/repo/apps/web/src/desk/load.ts",
      code: 'import { Mastra } from "@mastra/core/mastra";',
      errors: [{ messageId: "violation" }],
    },
  ],
});

test("the test runner is allowed only in test files of pure layers", () => {
  expect(violationOf("/repo/packages/domain/src/rule.ts", "vite-plus/test")).toBeDefined();
});
