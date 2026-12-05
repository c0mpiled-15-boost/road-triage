import { existsSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { allSituations } from "@road-triage/domain";
import type { PeriodMetrics, Rule } from "@road-triage/domain";
import { evaluate, runRound } from "@road-triage/factory";
import type { EpisodeConfig } from "@road-triage/factory";
import { LlmAnalyst } from "./adapters/analyst.ts";
import { TerminalApproval } from "./adapters/approval.ts";
import { Llm } from "./adapters/llm.ts";
import { LlmSkill } from "./adapters/skill.ts";
import { RunStore, loadRules, saveRules } from "./adapters/store.ts";
import type { RoundRecord } from "./adapters/store.ts";
import { loadConfig, loadPrompt } from "./config.ts";
import { describeRule, percent, yen } from "./format.ts";
import { ROOT, RUNS_DIR } from "./paths.ts";
import { renderReport } from "./report.ts";

/** First one set wins: a service-account key, then a regular API key under either common name. */
const API_KEY_VARIABLES = ["OPEN_AI_SERVICE_ACCOUNT", "OPEN_AI_API_KEY", "OPENAI_API_KEY"] as const;

const USAGE = "usage: node apps/cli/src/cli.ts run [--rounds 3] [--auto-approve] [--fresh]\n";

function summary(round: number, metrics: PeriodMetrics, rules: number, llm: Llm): string {
  return [
    `round ${round}`,
    `risk ${metrics.riskExpected.toFixed(2)}`,
    `cost ${yen(metrics.repairCostYen)}`,
    `violations ${metrics.deadlineViolations}`,
    `rule-decided ${percent(metrics.ruleDecidedRatio)}`,
    `LLM-judged ${metrics.llmJudgedCases.toFixed(0)}`,
    `rules ${rules}`,
    `API $${llm.usage.costUsd.toFixed(4)} (${llm.usage.calls} calls, ${llm.usage.cacheHits} cached)`,
  ].join(" | ");
}

async function run(options: {
  rounds: number;
  autoApprove: boolean;
  fresh: boolean;
}): Promise<void> {
  const envFile = join(ROOT, ".env");
  if (existsSync(envFile)) {
    process.loadEnvFile(envFile);
  }
  const apiKey = API_KEY_VARIABLES.map((name) => process.env[name]).find(
    (value) => value !== undefined && value !== "",
  );
  if (apiKey === undefined) {
    throw new Error(
      `Set one of ${API_KEY_VARIABLES.join(", ")} (in the environment or .env at the repository root)`,
    );
  }

  const config = loadConfig();
  const episodes = (seeds: ReadonlyArray<number>): ReadonlyArray<EpisodeConfig> =>
    seeds.map((seed) => ({
      world: { ...config.world, seed },
      days: config.episode.days,
      crews: config.episode.crews,
    }));
  const improvement = episodes(config.seeds.improvement);
  const holdout = episodes(config.seeds.holdout);

  const llm = new Llm({ apiKey, runsDir: RUNS_DIR, prices: config.pricesUsdPerMillionTokens });
  const skill = new LlmSkill({
    llm,
    model: config.models.skill,
    instructions: loadPrompt("skill"),
    cacheDir: join(RUNS_DIR, "cache"),
  });
  let rules: ReadonlyArray<Rule> = options.fresh ? [] : loadRules();
  const analyst = new LlmAnalyst({
    llm,
    model: config.models.analyst,
    instructions: loadPrompt("analyst"),
    maxProposals: config.maxProposalsPerRound,
    existingRules: rules,
  });
  const approval = new TerminalApproval(options.autoApprove);
  const runId = new Date().toISOString().replaceAll(/[:.]/g, "-");
  const store = new RunStore(runId);
  const records: Array<RoundRecord> = [];
  const record = (entry: Omit<RoundRecord, "llm" | "skillFallbacks">): void => {
    const full: RoundRecord = { ...entry, llm: { ...llm.usage }, skillFallbacks: skill.fallbacks };
    records.push(full);
    store.saveRound(full);
    process.stdout.write(`${summary(entry.round, entry.holdout, entry.rules.length, llm)}\n`);
  };

  process.stdout.write(`run ${store.dir}\n`);
  await skill.prepare(allSituations());
  record({ round: 0, rules, holdout: await evaluate(holdout, rules, skill), proposals: [] });
  for (let round = 1; round <= options.rounds; round++) {
    const report = await runRound(
      {
        round,
        rules,
        history: records.flatMap((entry) => entry.proposals),
        improvement,
        holdout,
        minImprovement: config.minRiskImprovement,
      },
      { skill, analyst, approval },
    );
    for (const { proposal, gate, adopted } of report.proposals) {
      if (!gate.passed) {
        process.stdout.write(`  rejected ${describeRule(proposal)} — ${gate.reasons.join(", ")}\n`);
      } else if (!adopted) {
        process.stdout.write(`  declined ${describeRule(proposal)} — by reviewer\n`);
      }
    }
    rules = report.rules;
    saveRules(rules);
    record(report);
  }
  if (skill.fallbacks > 0) {
    process.stdout.write(`warning: ${skill.fallbacks} situations used the fallback judgement\n`);
  }
  const reportFile = store.write(
    "report.html",
    renderReport(records, {
      runId,
      models: config.models,
      improvementSeeds: config.seeds.improvement,
      holdoutSeeds: config.seeds.holdout,
      days: config.episode.days,
    }),
  );
  process.stdout.write(`report ${reportFile}\n`);
  approval.dispose();
}

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      rounds: { type: "string", default: "3" },
      "auto-approve": { type: "boolean", default: false },
      fresh: { type: "boolean", default: false },
    },
  });
  if (positionals[0] !== "run") {
    process.stdout.write(USAGE);
    return;
  }
  await run({
    rounds: Number(values.rounds),
    autoApprove: values["auto-approve"],
    fresh: values.fresh,
  });
}

await main();
