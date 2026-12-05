import { damageClasses } from "@road-triage/domain";
import type { PeriodMetrics, Rule, RuleWhen } from "@road-triage/domain";
import type { AnalystPort, RuleProposal, SituationStats } from "@road-triage/factory";
import { z } from "zod";
import type { Llm } from "./llm.ts";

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
      }),
      then: z.object({ priority: z.number(), deadlineHours: z.number() }),
      rationale: z.string(),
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
  private readonly proposed: Array<RuleProposal> = [];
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

  async propose(input: {
    readonly rules: ReadonlyArray<Rule>;
    readonly metrics: PeriodMetrics;
    readonly situations: ReadonlyArray<SituationStats>;
  }): Promise<ReadonlyArray<RuleProposal>> {
    const adoptedIds = new Set(input.rules.map((rule) => rule.id));
    const answer = await this.llm.structured({
      role: "analyst",
      model: this.model,
      instructions: this.instructions,
      name: "rule_proposals",
      schema: ProposalsSchema,
      input: JSON.stringify({
        task: `Propose at most ${this.maxProposals} new rules.`,
        rules: input.rules.map(({ id, when, then, rationale }) => ({ id, when, then, rationale })),
        metrics: input.metrics,
        situations: input.situations.map(({ key, pain, meanAgeDays, meanPriority, ...rest }) => ({
          ...rest,
          key,
          pain: round2(pain),
          meanAgeDays: round2(meanAgeDays),
          meanPriority: round2(meanPriority),
        })),
        previousProposals: this.proposed
          .filter((proposal) => !adoptedIds.has(proposal.id))
          .map(({ when, then }) => ({ when, then })),
      }),
    });
    const proposals = (answer?.rules ?? [])
      .slice(0, this.maxProposals)
      .map((rule): RuleProposal => ({
        id: `R${String(this.nextNumber++).padStart(3, "0")}`,
        when: toWhen(rule.when),
        then: {
          priority: Math.min(100, Math.max(0, Math.round(rule.then.priority))),
          deadlineHours: Math.min(24 * 90, Math.max(1, Math.round(rule.then.deadlineHours))),
        },
        origin: "loop",
        rationale: rule.rationale,
      }));
    this.proposed.push(...proposals);
    return proposals;
  }
}
