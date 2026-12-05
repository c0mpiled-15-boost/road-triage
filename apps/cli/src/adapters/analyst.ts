import { damageClasses } from "@road-triage/domain";
import type { Rule, RuleWhen } from "@road-triage/domain";
import { CODE_LIMITS, verdicts } from "@road-triage/factory";
import type { AnalystAnswer, AnalystPort, RuleProposal } from "@road-triage/factory";
import { z } from "zod";
import { CODE_TYPES, FORBIDDEN_WORDS, compileRuleCode } from "./code.ts";
import type { Llm } from "./llm.ts";

type AnalystInput = Parameters<AnalystPort["propose"]>[0];

/** Structured-output schemas need every key present, so optional conditions arrive as null. */
const ProposalsSchema = z.object({
  rules: z.array(
    z.object({
      when: z
        .object({
          damageClass: z.enum(damageClasses).nullable(),
          emergencyRoute: z.boolean().nullable(),
          nearSchool: z.boolean().nullable(),
          minTrafficClass: z.number().nullable().describe("trafficClass >= value"),
          minConfidence: z.number().nullable().describe("confidence >= value (inclusive)"),
          maxConfidence: z.number().nullable().describe("confidence < value (exclusive)"),
        })
        .describe("Every non-null condition must hold; null means no condition."),
      then: z.object({
        priority: z.number().describe("0-100; crews repair higher priorities first"),
        deadlineHours: z.number().describe("orders cases that share a priority"),
      }),
      rationale: z.string(),
      code: z.string().nullable().describe("TypeScript defining function decide, or null"),
      tickets: z
        .array(z.number())
        .describe("Ids of the tickets judged B that this rule answers; [] if none"),
    }),
  ),
  verdicts: z
    .array(
      z.object({
        ticketId: z.number(),
        verdict: z
          .enum(verdicts)
          .describe(
            "A: a fact the decision needed is missing from the snapshot (e.g. heavy foot traffic). B: the snapshot had the facts and the rules weighed them wrongly; answer it with a rule. C: the delay came from outside triage (permits, orders, contractors). D: the decision was right under the rules and limits.",
          ),
        reason: z
          .string()
          .describe(
            "For the staff member who filed it, in English, one or two sentences citing the snapshot",
          ),
      }),
    )
    .describe("One verdict per ticket in `tickets`; [] when there are none"),
});

type ProposedWhen = z.output<typeof ProposalsSchema>["rules"][number]["when"];

/**
 * What the gate enforces, written from the code that enforces it so the prompt cannot drift from
 * the checks. Appended to the instructions.
 */
export function analystContract(minImprovement: number): string {
  const bar = `${(minImprovement * 100).toFixed(1)}%`;
  const { priority, deadlineHours } = CODE_LIMITS;
  return [
    "## Contract (generated from the code that enforces it)",
    "",
    `Proposals are replayed one at a time, in the order listed, on the same simulated months, each on top of the rules adopted so far. One is adopted only if \`riskExpected\` falls by at least ${bar} and the emergency-route guardrail is never violated; then a person approves it.`,
    "",
    "`code` is TypeScript, type-checked in strict mode against:",
    "",
    "```ts",
    `${CODE_TYPES}function decide(facts: CaseFacts): RuleThen | undefined;`,
    "```",
    "",
    `It defines only \`function decide\` and may not use: ${FORBIDDEN_WORDS.join(", ")}. Before any replay it runs on every kind of case the rule matches, and is rejected if it throws, answers the same facts differently, or returns a priority that is not a whole number ${priority.min}-${priority.max} or deadlineHours that is not a whole number ${deadlineHours.min}-${deadlineHours.max}. \`undefined\` falls back to \`then\`. New code must also cut \`riskExpected\` by ${bar} against the same rule without it. Rejections come back in \`history\` with the reason.`,
    "",
    "A ticket whose `hold` is not `none` (work stood still outside triage) is recorded as C whatever its verdict. A B verdict needs at least one rule citing the ticket in `tickets`, or it is recorded as D. A rule's `tickets` keeps only tickets judged B. A B ticket whose rules all fail the replay is recorded as D with the replay numbers; one whose rule a person adopts is answered by the next release.",
  ].join("\n");
}

const round2 = (value: number): number => Math.round(value * 100) / 100;

/** Null means "no condition", so the key is left out of the rule. */
function toWhen(when: ProposedWhen): RuleWhen {
  const result: { -readonly [Key in keyof RuleWhen]: RuleWhen[Key] } = {};
  if (when.damageClass !== null) {
    result.damageClass = when.damageClass;
  }
  if (when.emergencyRoute !== null) {
    result.emergencyRoute = when.emergencyRoute;
  }
  if (when.nearSchool !== null) {
    result.nearSchool = when.nearSchool;
  }
  if (when.minTrafficClass !== null) {
    const traffic = Math.round(when.minTrafficClass);
    result.minTrafficClass = traffic <= 1 ? 1 : traffic >= 3 ? 3 : 2;
  }
  if (when.minConfidence !== null) {
    result.minConfidence = Math.min(1, Math.max(0, round2(when.minConfidence)));
  }
  if (when.maxConfidence !== null) {
    result.maxConfidence = Math.min(1, Math.max(0, round2(when.maxConfidence)));
  }
  return result;
}

function ruleNumber(rule: Rule): number {
  const match = /^R(\d+)$/.exec(rule.id);
  return match?.[1] === undefined ? 0 : Number(match[1]);
}

/** Reads the code-aggregated situation table and proposes rules. Never decides adoption. */
export class LlmAnalyst implements AnalystPort {
  private readonly llm: Llm;
  private readonly model: string;
  private readonly instructions: string;
  private readonly maxProposals: number;
  private readonly conditions: string;
  private nextNumber: number;

  constructor(options: {
    llm: Llm;
    model: string;
    instructions: string;
    maxProposals: number;
    minImprovement: number;
    existingRules: ReadonlyArray<Rule>;
    /** Operating conditions the round plans for, stated in the task (see describeConditions). */
    conditions?: string;
  }) {
    this.llm = options.llm;
    this.model = options.model;
    this.instructions = `${options.instructions}\n\n${analystContract(options.minImprovement)}\n`;
    this.maxProposals = options.maxProposals;
    this.conditions = options.conditions === undefined ? "" : ` ${options.conditions}`;
    this.nextNumber = Math.max(0, ...options.existingRules.map(ruleNumber)) + 1;
  }

  async propose(input: AnalystInput): Promise<AnalystAnswer> {
    const answer = await this.llm.structured({
      role: "analyst",
      model: this.model,
      instructions: this.instructions,
      name: "rule_proposals",
      schema: ProposalsSchema,
      input: JSON.stringify({
        task:
          (input.tickets.length === 0
            ? `Propose at most ${this.maxProposals} new rules.`
            : `Propose at most ${this.maxProposals} new rules, and classify every ticket.`) +
          this.conditions,
        rules: input.rules.map(({ id, when, then, rationale, code }) => ({
          id,
          when,
          then,
          rationale,
          code: code?.source ?? null,
        })),
        metrics: input.metrics,
        situations: input.situations.map(({ key, pain, meanAgeDays, meanPriority, ...rest }) => ({
          ...rest,
          key,
          pain: round2(pain),
          meanAgeDays: round2(meanAgeDays),
          meanPriority: round2(meanPriority),
        })),
        priorityBands: input.priorityBands.map(({ from, cases, repairedShare, meanAgeDays }) => ({
          priorities: `${from}-${from === 90 ? 100 : from + 9}`,
          cases,
          repairedShare: round2(repairedShare),
          meanAgeDays: round2(meanAgeDays),
        })),
        confidenceBands: input.confidenceBands.map(({ from, meanSeverityFound, ...rest }) => ({
          confidence: `${from.toFixed(1)}-${(from + 0.1).toFixed(1)}`,
          ...rest,
          meanSeverityFound: meanSeverityFound === undefined ? null : round2(meanSeverityFound),
        })),
        history: input.history.map(({ round, proposal, gate, adopted }) => ({
          round,
          id: proposal.id,
          when: proposal.when,
          then: proposal.then,
          code: proposal.code?.source ?? null,
          adopted,
          replayRiskChangePercent: round2((gate.candidateRisk / gate.baselineRisk - 1) * 100),
          rejectedBecause: gate.reasons,
        })),
        tickets: input.tickets.map(({ id, source, kind, expectation, reason, hold, snapshot }) => ({
          id,
          source,
          kind,
          expectation,
          reason,
          hold,
          snapshot,
        })),
      }),
    });
    const proposals = (answer?.rules ?? [])
      .slice(0, this.maxProposals)
      .map((rule): RuleProposal => {
        const proposal: RuleProposal = {
          id: `R${String(this.nextNumber++).padStart(3, "0")}`,
          when: toWhen(rule.when),
          then: {
            priority: Math.min(100, Math.max(0, Math.round(rule.then.priority))),
            deadlineHours: Math.min(24 * 90, Math.max(1, Math.round(rule.then.deadlineHours))),
          },
          origin: "loop",
          rationale: rule.rationale,
          // settleVerdicts keeps only citations of B tickets, and drops an empty list.
          tickets: rule.tickets,
        };
        // Code is compiled here but only tested by the gate, which rejects it with the reason.
        return rule.code === null ? proposal : { ...proposal, code: compileRuleCode(rule.code) };
      });
    return { proposals, verdicts: answer?.verdicts ?? [] };
  }
}
