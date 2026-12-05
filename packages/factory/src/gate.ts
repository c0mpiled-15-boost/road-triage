import type { Rule } from "@road-triage/domain";
import type { SkillPort } from "@road-triage/triage";
import { runEpisode } from "./episode.ts";
import type { EpisodeConfig } from "./episode.ts";
import type { GateResult } from "./ports.ts";

/**
 * Replays the same detection streams (same seeds) with and without the candidate.
 * Pass = north star improves and the guardrail stays at zero. Decided by code, not by the model.
 */
export async function gate(
  configs: ReadonlyArray<EpisodeConfig>,
  baselineRules: ReadonlyArray<Rule>,
  candidateRules: ReadonlyArray<Rule>,
  skill: SkillPort,
): Promise<GateResult> {
  let baselineRisk = 0;
  let candidateRisk = 0;
  let candidateViolations = 0;
  for (const config of configs) {
    baselineRisk += (await runEpisode(config, baselineRules, skill)).metrics.riskExpected;
    const candidate = await runEpisode(config, candidateRules, skill);
    candidateRisk += candidate.metrics.riskExpected;
    candidateViolations += candidate.metrics.deadlineViolations;
  }
  const reasons: Array<string> = [];
  if (candidateRisk >= baselineRisk) {
    reasons.push("north star did not improve");
  }
  if (candidateViolations > 0) {
    reasons.push("guardrail violated");
  }
  return {
    passed: reasons.length === 0,
    reasons,
    baselineRisk,
    candidateRisk,
    candidateViolations,
  };
}
