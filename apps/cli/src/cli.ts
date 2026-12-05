import { join } from "node:path";
import { parseArgs } from "node:util";
import { allSituations } from "@road-triage/domain";
import type { PeriodMetrics, Rule } from "@road-triage/domain";
import { DESK_DAY, afterDecision, evaluate, runRound, traceDay } from "@road-triage/factory";
import { LlmAnalyst } from "./adapters/analyst.ts";
import { TerminalApproval } from "./adapters/approval.ts";
import { Llm } from "./adapters/llm.ts";
import { LlmSkill } from "./adapters/skill.ts";
import {
  RunStore,
  loadReferenceImages,
  loadReleases,
  loadRules,
  releaseRules,
  rollbackRules,
} from "./adapters/store.ts";
import type { RoundRecord } from "./adapters/store.ts";
import { appTicketStore, openTickets, updateTickets } from "./adapters/tickets.ts";
import { episodesOf, loadApiKey, loadConfig, loadPrompt } from "./config.ts";
import { DASHBOARD_FILES, renderDashboard } from "./dashboard.ts";
import { describeRelease, describeRule, percent, yen } from "./format.ts";
import { RUNS_DIR } from "./paths.ts";
import { renderReport } from "./report.ts";
import { triageDesk } from "./triage.ts";

const USAGE = [
  "usage: node apps/cli/src/cli.ts run [--rounds 3] [--auto-approve] [--fresh]",
  "       node apps/cli/src/cli.ts dashboard <run-id>   rebuild runs/<run-id>/dashboard{,.en}.html",
  "       node apps/cli/src/cli.ts releases             list the versions in data/releases.jsonl",
  "       node apps/cli/src/cli.ts rollback <version>   put an earlier version back in force",
  "       node apps/cli/src/cli.ts triage [--reports <file>] [--out <file>]",
  "                                                     read report photos, write today's priorities",
  "",
].join("\n");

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
  const apiKey = loadApiKey();
  const config = loadConfig();
  const improvement = episodesOf(config, config.seeds.improvement);
  const holdout = episodesOf(config, config.seeds.holdout);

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
    minImprovement: config.minRiskImprovement,
    // Ids stay unique across every release, even when a --fresh run starts from no rules.
    existingRules: [...rules, ...loadReleases().flatMap((entry) => entry.rules)],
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
        // The same open tickets the desk's factory round would classify.
        tickets: openTickets(),
        improvement,
        holdout,
        minImprovement: config.minRiskImprovement,
      },
      { skill, analyst, approval, appTickets: appTicketStore() },
    );
    for (const { proposal, gate, adopted } of report.proposals) {
      if (!gate.passed) {
        process.stdout.write(`  rejected ${describeRule(proposal)} — ${gate.reasons.join(", ")}\n`);
      } else if (!adopted) {
        process.stdout.write(`  declined ${describeRule(proposal)} — by reviewer\n`);
      }
    }
    rules = report.rules;
    const released = releaseRules(rules, options.autoApprove ? "auto" : "human");
    if (released !== undefined) {
      process.stdout.write(`  released ${describeRelease(released)}\n`);
    }
    const adopted = report.proposals.filter((entry) => entry.adopted).map((e) => e.proposal.id);
    const tickets = afterDecision(report.tickets, adopted, released?.version ?? null);
    updateTickets(tickets);
    for (const ticket of tickets) {
      process.stdout.write(`  ticket #${ticket.ticketId} ${ticket.verdict} ${ticket.status}\n`);
    }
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
  for (const file of await writeDashboard(store, records, skill)) {
    process.stdout.write(`dashboard ${file}\n`);
  }
  approval.dispose();
}

/** Writes the Japanese and the English dashboard; returns their paths. */
async function writeDashboard(
  store: RunStore,
  records: ReadonlyArray<RoundRecord>,
  skill: LlmSkill,
): Promise<Array<string>> {
  const config = loadConfig();
  const [seed] = config.seeds.holdout;
  const [episode] = episodesOf(config, config.seeds.holdout);
  const first = records[0];
  const last = records.at(-1);
  if (seed === undefined || episode === undefined || first === undefined || last === undefined) {
    throw new Error("the dashboard needs a holdout seed and at least one round");
  }
  const input = {
    runId: store.runId,
    models: config.models,
    records,
    images: loadReferenceImages(),
    seed,
    before: await traceDay(episode, first.rules, skill, DESK_DAY),
    after: await traceDay(episode, last.rules, skill, DESK_DAY),
    days: config.episode.days,
  };
  return (["ja", "en"] as const).map((lang) =>
    store.write(DASHBOARD_FILES[lang], renderDashboard(input, lang)),
  );
}

/** Rebuilds dashboard.html for an earlier run from its rounds.jsonl (skill answers come from the cache). */
async function dashboardOf(runId: string): Promise<void> {
  const config = loadConfig();
  const store = new RunStore(runId);
  const skill = new LlmSkill({
    llm: new Llm({
      apiKey: loadApiKey(),
      runsDir: RUNS_DIR,
      prices: config.pricesUsdPerMillionTokens,
    }),
    model: config.models.skill,
    instructions: loadPrompt("skill"),
    cacheDir: join(RUNS_DIR, "cache"),
  });
  await skill.prepare(allSituations());
  for (const file of await writeDashboard(store, store.readRounds(), skill)) {
    process.stdout.write(`dashboard ${file}\n`);
  }
}

function printLine(line: string): void {
  process.stdout.write(`${line}\n`);
}

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      rounds: { type: "string", default: "3" },
      "auto-approve": { type: "boolean", default: false },
      fresh: { type: "boolean", default: false },
      reports: { type: "string" },
      out: { type: "string" },
    },
  });
  const [command, argument] = positionals;
  if (command === "dashboard" && argument !== undefined) {
    await dashboardOf(argument);
    return;
  }
  if (command === "triage") {
    await triageDesk({ reportsFile: values.reports, outFile: values.out }, printLine);
    return;
  }
  if (command === "releases") {
    for (const entry of loadReleases()) {
      process.stdout.write(`${describeRelease(entry)}\n`);
    }
    return;
  }
  if (command === "rollback" && argument !== undefined) {
    const restored = rollbackRules(Number(argument));
    process.stdout.write(
      restored === undefined
        ? `v${argument}'s rules are already in force\n`
        : `released ${describeRelease(restored)}\n`,
    );
    return;
  }
  if (command !== "run") {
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
