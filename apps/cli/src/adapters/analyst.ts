import { damageClasses } from "@road-triage/domain";
import type { Rule, RuleWhen } from "@road-triage/domain";
import type { AnalystPort, RuleProposal } from "@road-triage/factory";
import { z } from "zod";
import { compileRuleCode } from "./code.ts";
import type { Llm } from "./llm.ts";

type AnalystInput = Parameters<AnalystPort["propose"]>[0];

/** Structured-output schemas need every key present, so optional conditions arrive as null. */
const ProposalsSchema = z.object({
  rules: z.array(
    z.object({
      when: z.object({
        damageClass: z.enum(damageClasses).nullable(),
        emergencyRoute: z.boolean().nullable(),
        nearSchool: z.boolean().nullable(),
        minTrafficClass: z.number().nullable(),
        minConfidence: z.number().nullable(),
        maxConfidence: z.number().nullable(),
      }),
      then: z.object({ priority: z.number(), deadlineHours: z.number() }),
      rationale: z.string(),
      code: z.string().nullable(),
    }),
  ),
});

type ProposedWhen = z.output<typeof ProposalsSchema>["rules"][number]["when"];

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
  private nextNumber: number;

  constructor(options: {
    llm: Llm;
    model: string;
    instructions: string;
    maxProposals: number;
    existingRules: ReadonlyArray<Rule>;
  }) {
    this.llm = options.llm;
    this.model = options.model;
    this.instructions = options.instructions;
    this.maxProposals = options.maxProposals;
    this.nextNumber = Math.max(0, ...options.existingRules.map(ruleNumber)) + 1;
  }

  async propose(input: AnalystInput): Promise<ReadonlyArray<RuleProposal>> {
    const answer = await this.llm.structured({
      role: "analyst",
      model: this.model,
      instructions: this.instructions,
      name: "rule_proposals",
      schema: ProposalsSchema,
      input: JSON.stringify({
        task: `Propose at most ${this.maxProposals} new rules.`,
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
      }),
    });
    return (answer?.rules ?? []).slice(0, this.maxProposals).map((rule): RuleProposal => {
      const proposal: RuleProposal = {
        id: `R${String(this.nextNumber++).padStart(3, "0")}`,
        when: toWhen(rule.when),
        then: {
          priority: Math.min(100, Math.max(0, Math.round(rule.then.priority))),
          deadlineHours: Math.min(24 * 90, Math.max(1, Math.round(rule.then.deadlineHours))),
        },
        origin: "loop",
        rationale: rule.rationale,
      };
      // Code is compiled here but only tested by the gate, which rejects it with the reason.
      return rule.code === null ? proposal : { ...proposal, code: compileRuleCode(rule.code) };
    });
  }
}
