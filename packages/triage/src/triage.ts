import {
  GUARDRAIL_EMERGENCY_POTHOLE_HOURS,
  firstMatchingRule,
  ruleDecision,
} from "@road-triage/domain";
import type { CaseFacts, Decision, Rule } from "@road-triage/domain";
import type { SkillPort } from "./ports.ts";

/** Guardrail first, then compiled rules, and only the remainder goes to the LLM skill. */
export async function triage(
  facts: ReadonlyArray<CaseFacts>,
  rules: ReadonlyArray<Rule>,
  skill: SkillPort,
): Promise<ReadonlyArray<Decision>> {
  const decided: Array<Decision> = [];
  const undecided: Array<CaseFacts> = [];
  for (const fact of facts) {
    if (fact.emergencyRoute && fact.damageClass === "D40") {
      decided.push({
        caseId: fact.caseId,
        priority: 100,
        deadlineHours: GUARDRAIL_EMERGENCY_POTHOLE_HOURS,
        origin: "guardrail",
        ruleId: undefined,
      });
      continue;
    }
    const rule = firstMatchingRule(rules, fact);
    if (rule === undefined) {
      undecided.push(fact);
    } else {
      const { priority, deadlineHours } = ruleDecision(rule, fact);
      decided.push({
        caseId: fact.caseId,
        priority,
        deadlineHours,
        origin: "rule",
        ruleId: rule.id,
      });
    }
  }
  const judged = undecided.length > 0 ? await skill.judge(undecided) : [];
  return [...decided, ...judged];
}
