import { join } from "node:path";
import { createStep, createWorkflow } from "@mastra/core/workflows";
/* oxlint-disable import/no-namespace -- Namespace imports make Mastra dev prebundle every export (named imports go stale on rebuild). */
import * as cli from "@road-triage/cli";
import * as domain from "@road-triage/domain";
import * as factory from "@road-triage/factory";
/* oxlint-enable import/no-namespace */
import { z } from "zod";
import { followUp } from "../rounds.ts";

const {
  ConditionsSchema,
  GateResultSchema,
  Llm,
  LlmAnalyst,
  LlmSkill,
  RUNS_DIR,
  RuleSchema,
  TicketUpdateSchema,
  describeRule,
  describeShifts,
  episodesOf,
  loadApiKey,
  loadConfig,
  loadPrompt,
  loadReleases,
  loadRules,
  openTickets,
  releasePeriodRules,
  releaseRules,
  updateTickets,
  withCode,
} = cli;
const { allSituations } = domain;
const { afterDecision, afterReplay, evaluate, propose, review, verdicts } = factory;
const { describeConditions, underConditions } = factory;

interface Factory {
  readonly config: cli.Config;
  readonly llm: cli.Llm;
  readonly skill: cli.LlmSkill;
}

let factorySession: Promise<Factory> | undefined;

/** One model client and skill per process; the skill judges every situation once (cached on disk). */
function getFactory(): Promise<Factory> {
  factorySession ??= (async () => {
    const config = loadConfig();
    const llm = new Llm({
      apiKey: loadApiKey(),
      runsDir: RUNS_DIR,
      prices: config.pricesUsdPerMillionTokens,
    });
    const skill = new LlmSkill({
      llm,
      model: config.models.skill,
      instructions: loadPrompt("skill"),
      cacheDir: join(RUNS_DIR, "cache"),
    });
    await skill.prepare(allSituations());
    return { config, llm, skill };
  })();
  return factorySession;
}

/** A round starts with no input, or with the operating conditions a section chief entered. */
const RoundInputSchema = z.object({ conditions: ConditionsSchema.optional() });

/** The seeds' episodes, under the round's operating conditions when it has some. */
function episodesUnder(
  config: cli.Config,
  seeds: ReadonlyArray<number>,
  conditions: factory.OperatingConditions | undefined,
) {
  const episodes = episodesOf(config, seeds);
  return conditions === undefined ? episodes : underConditions(episodes, conditions);
}

const ProposalSchema = RuleSchema.omit({ approvedBy: true });
const ReviewSchema = z.object({ proposal: ProposalSchema, gate: GateResultSchema });
const VerdictSchema = z.object({
  ticketId: z.number(),
  verdict: z.enum(verdicts),
  reason: z.string(),
});

/** Step data is plain JSON: copy the readonly ticket ids a rule cites. */
function citing<T extends { readonly tickets?: ReadonlyArray<number> }>({ tickets, ...rest }: T) {
  return tickets === undefined ? rest : { ...rest, tickets: [...tickets] };
}

const plainUpdate = (update: factory.TicketUpdate) => ({ ...update, ruleIds: [...update.ruleIds] });

const analyze = createStep({
  id: "analyze",
  description:
    "Simulate a month under the rules in data/rules.json (and the operating conditions, if any), raise the app's own tickets from it (long waits, cracks that became potholes); the analyst model proposes new rules and classifies the open tickets (A–D).",
  inputSchema: RoundInputSchema,
  outputSchema: z.object({
    rules: z.array(RuleSchema),
    proposals: z.array(ProposalSchema),
    verdicts: z.array(VerdictSchema),
    seen: z.array(z.number()).describe("Ids of the open tickets this round read"),
  }),
  execute: async ({ inputData }) => {
    const { config, llm, skill } = await getFactory();
    const rules = loadRules();
    const analyst = new LlmAnalyst({
      llm,
      model: config.models.analyst,
      instructions: loadPrompt("analyst"),
      maxProposals: config.maxProposalsPerRound,
      minImprovement: config.minRiskImprovement,
      existingRules: [...rules, ...loadReleases().flatMap((entry) => entry.rules)],
      conditions: inputData.conditions && describeConditions(inputData.conditions),
    });
    const answer = await propose(
      {
        rules,
        history: [],
        tickets: openTickets(),
        improvement: episodesUnder(config, config.seeds.improvement, inputData.conditions),
      },
      // The app raises its own tickets (long waits, cracks that became potholes) from the month.
      { skill, analyst, appTickets: cli.appTicketStore() },
    );
    return {
      rules: rules.map(citing),
      proposals: answer.proposals.map(citing),
      verdicts: [...answer.verdicts],
      // The open tickets read plus the app's tickets raised this round.
      seen: [...answer.seen],
    };
  },
});

const replay = createStep({
  id: "replay",
  description:
    "Replay each proposal on the improvement seeds, on top of the earlier ones that passed; keep only those that cut risk and never break the guardrail. A B ticket whose rules all fail becomes D.",
  inputSchema: analyze.outputSchema,
  outputSchema: z.object({
    rules: z.array(RuleSchema),
    reviews: z.array(ReviewSchema),
    tickets: z.array(TicketUpdateSchema),
  }),
  execute: async ({ inputData, ...step }) => {
    const { config, skill } = await getFactory();
    const { conditions } = RoundInputSchema.parse(step.getInitData());
    const { outcomes } = await review(
      {
        round: 1,
        // Step outputs are data: compile generated code again from its source.
        rules: inputData.rules.map(withCode),
        proposals: inputData.proposals.map(withCode),
        improvement: episodesUnder(config, config.seeds.improvement, conditions),
        minImprovement: config.minRiskImprovement,
      },
      { skill, approval: { approve: async () => "auto" } },
    );
    // The staff see the verdicts as soon as the replay has checked them.
    const tickets = afterReplay(inputData.verdicts, outcomes);
    updateTickets(tickets);
    return {
      rules: inputData.rules,
      tickets: tickets.map(plainUpdate),
      reviews: outcomes.map(({ proposal, gate }) => ({
        proposal: citing(proposal),
        gate: {
          ...gate,
          reasons: [...gate.reasons],
          shifts: { ...gate.shifts, examples: [...gate.shifts.examples] },
        },
      })),
    };
  },
});

const approve = createStep({
  id: "approve",
  description: "A person adopts or declines each rule that passed the replay gate.",
  inputSchema: replay.outputSchema,
  outputSchema: z.object({
    rules: z.array(RuleSchema),
    approved: z.array(ProposalSchema),
    tickets: z.array(TicketUpdateSchema),
  }),
  suspendSchema: z.object({
    tickets: z
      .array(TicketUpdateSchema)
      .describe("The round's ticket verdicts; B tickets name the candidates answering them"),
    candidates: z.array(
      z.object({
        id: z.string(),
        rule: z.string(),
        rationale: z.string(),
        code: z
          .string()
          .nullable()
          .describe("Generated TypeScript, when the rule computes its answer"),
        replay: z.string(),
        moves: z.array(z.string()).describe("Who gets fixed sooner and who waits longer"),
        when: ProposalSchema.shape.when,
        then: ProposalSchema.shape.then,
        tickets: z.array(z.number()).describe("Ids of the staff tickets this rule answers"),
        evidence: z
          .object({
            riskBefore: z.number(),
            riskAfter: z.number(),
            violations: z.number(),
            sooner: z.number(),
            later: z.number(),
          })
          .describe("The replay on the improvement seeds, as numbers for a desk to word"),
      }),
    ),
  }),
  resumeSchema: z.object({
    adopt: z
      .array(z.string())
      .describe('Ids of the rules to adopt, e.g. ["R010"]; [] declines all'),
  }),
  execute: async ({ inputData, resumeData, suspend }) => {
    const passed = inputData.reviews.filter((entry) => entry.gate.passed);
    if (passed.length === 0) {
      return { rules: inputData.rules, approved: [], tickets: inputData.tickets };
    }
    if (resumeData === undefined) {
      return suspend({
        tickets: inputData.tickets,
        candidates: passed.map(({ proposal, gate }) => ({
          id: proposal.id,
          rule: describeRule(proposal),
          rationale: proposal.rationale,
          code: proposal.code?.source ?? null,
          replay: `risk ${gate.baselineRisk.toFixed(2)} → ${gate.candidateRisk.toFixed(2)} (${((gate.candidateRisk / gate.baselineRisk - 1) * 100).toFixed(1)}%), guardrail violations ${gate.candidateViolations}`,
          moves: describeShifts(gate.shifts),
          when: proposal.when,
          then: proposal.then,
          tickets: proposal.tickets ?? [],
          evidence: {
            riskBefore: gate.baselineRisk,
            riskAfter: gate.candidateRisk,
            violations: gate.candidateViolations,
            sooner: gate.shifts.sooner,
            later: gate.shifts.later,
          },
        })),
      });
    }
    const chosen = new Set(resumeData.adopt);
    return {
      rules: inputData.rules,
      approved: passed.map((entry) => entry.proposal).filter(({ id }) => chosen.has(id)),
      tickets: inputData.tickets,
    };
  },
});

const adopt = createStep({
  id: "adopt",
  description:
    "Release the approved rules as the next version (data/releases.jsonl, data/rules.json), tell the B tickets whether a release answers them, and measure the change on held-out seeds.",
  inputSchema: approve.outputSchema,
  outputSchema: z.object({
    adopted: z.array(z.string()),
    version: z.number().nullable().describe("The new release, or null when nothing was adopted"),
    effectiveFrom: z.string().nullable(),
    rulesInForce: z.number(),
    holdout: z.object({
      riskBefore: z.number(),
      riskAfter: z.number(),
      ruleDecidedBefore: z.number(),
      ruleDecidedAfter: z.number(),
    }),
    tickets: z.array(TicketUpdateSchema),
  }),
  execute: async (params) => {
    const { inputData, mastra, runId } = params;
    const { config, skill } = await getFactory();
    const { conditions } = RoundInputSchema.parse(params.getInitData());
    const holdout = episodesUnder(config, config.seeds.holdout, conditions);
    const inForce = inputData.rules.map(withCode);
    const rules: ReadonlyArray<domain.Rule> = [
      ...inForce,
      ...inputData.approved.map((proposal) =>
        withCode({ ...proposal, approvedBy: "human" as const }),
      ),
    ];
    const released =
      inputData.approved.length === 0
        ? undefined
        : conditions === undefined
          ? releaseRules(rules, "human")
          : releasePeriodRules(rules, conditions);
    const tickets = afterDecision(
      inputData.tickets,
      inputData.approved.map(({ id }) => id),
      released?.version ?? null,
    );
    updateTickets(tickets);
    const before = await evaluate(holdout, inForce, skill);
    const after = await evaluate(holdout, rules, skill);
    // Every round that does not fail ends here (approve passes straight through without candidates).
    const { seen } = await params.getStepResultAsync(analyze);
    followUp(mastra, runId, seen).catch((error: unknown) => {
      mastra.getLogger().error("The follow-up round did not start", { error });
    });
    return {
      adopted: inputData.approved.map(({ id }) => id),
      version: released?.version ?? null,
      effectiveFrom: released?.effectiveFrom ?? null,
      rulesInForce: rules.length,
      holdout: {
        riskBefore: before.riskExpected,
        riskAfter: after.riskExpected,
        ruleDecidedBefore: before.ruleDecidedRatio,
        ruleDecidedAfter: after.ruleDecidedRatio,
      },
      tickets: tickets.map(plainUpdate),
    };
  },
});

/** One factory round: propose → replay gate → a person approves (suspends) → adopt and report. */
// oxlint-disable-next-line unicorn/prefer-top-level-await -- Mastra's step builder, not a promise chain
export const factoryRound = createWorkflow({
  id: "factory-round",
  description:
    "Compile triage judgements into rules: the analyst proposes, the replay gate filters, a person approves, the approved rules are released as a new version.",
  inputSchema: RoundInputSchema,
  outputSchema: adopt.outputSchema,
})
  .then(analyze)
  .then(replay)
  .then(approve)
  .then(adopt)
  .commit();
