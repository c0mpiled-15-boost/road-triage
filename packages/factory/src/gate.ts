import type { Rule } from "@road-triage/domain";
import { dailyRiskOf } from "@road-triage/sim";
import type { SkillPort } from "@road-triage/triage";
import { codeProblems } from "./code-check.ts";
import { runEpisode } from "./episode.ts";
import type { DamageFate, EpisodeConfig } from "./episode.ts";
import type { GateResult, RepairPoint, RepairShift } from "./ports.ts";

const EXAMPLES_EACH_WAY = 3;

interface RankedShift {
  readonly shift: RepairShift;
  readonly days: number;
  /** Days moved × the daily risk of the damage as it stood where it waited longer. */
  readonly stake: number;
}

const withoutCode = ({ code: _code, ...rule }: Rule): Rule => rule;

const pointOf = ({ repairedDay, damage, triage }: DamageFate): RepairPoint => ({
  day: repairedDay ?? null,
  damageClass: damage.damageClass,
  triage:
    triage === undefined
      ? null
      : {
          confidence: triage.facts.confidence,
          origin: triage.decision.origin,
          ruleId: triage.decision.ruleId ?? null,
          priority: triage.decision.priority,
          deadlineHours: triage.decision.deadlineHours,
        },
});

/** Damage by damage, where the candidate changed the repair day. Ids match because the seed fixes them. */
function shiftsOf(
  config: EpisodeConfig,
  baseline: ReadonlyArray<DamageFate>,
  candidate: ReadonlyArray<DamageFate>,
): Array<RankedShift> {
  const before = new Map(baseline.map((fate) => [fate.damage.id, fate]));
  return candidate.flatMap((after) => {
    const was = before.get(after.damage.id);
    if (was === undefined || was.repairedDay === after.repairedDay) {
      return [];
    }
    const moved = (after.repairedDay ?? config.days) - (was.repairedDay ?? config.days);
    const waited = moved > 0 ? after : was;
    return [
      {
        shift: {
          seed: config.world.seed,
          damageId: after.damage.id,
          emergencyRoute: after.segment.emergencyRoute,
          nearSchool: after.segment.nearSchool,
          trafficClass: after.segment.trafficClass,
          openedDay: after.damage.openedDay,
          before: pointOf(was),
          after: pointOf(after),
        },
        days: Math.abs(moved),
        stake: Math.abs(moved) * dailyRiskOf(waited.damage, waited.segment),
      },
    ];
  });
}

/** True when the candidate repairs the damage earlier (or at all, where the rules in force never did). */
export const isSooner = ({ before, after }: RepairShift): boolean =>
  after.day !== null && (before.day === null || after.day < before.day);

const totalDays = (shifts: ReadonlyArray<RankedShift>): number =>
  shifts.reduce((sum, { days }) => sum + days, 0);

const largest = (shifts: ReadonlyArray<RankedShift>): Array<RepairShift> =>
  [...shifts]
    .sort((a, b) => b.stake - a.stake)
    .slice(0, EXAMPLES_EACH_WAY)
    .map(({ shift }) => shift);

/**
 * Replays the same detection streams (same seeds) with and without the candidate.
 * Generated code is tested first (codeProblems) and is not replayed if it fails; new code must
 * also cut risk by `minImprovement` against the same rule without it.
 * Pass = north star improves by at least `minImprovement` (a fraction, so noise-level changes are
 * not adopted) and the guardrail stays at zero. Decided by code, not by the model.
 */
export async function gate(
  configs: ReadonlyArray<EpisodeConfig>,
  baselineRules: ReadonlyArray<Rule>,
  candidateRules: ReadonlyArray<Rule>,
  skill: SkillPort,
  minImprovement: number,
): Promise<GateResult> {
  let baselineRisk = 0;
  let candidateRisk = 0;
  let candidateViolations = 0;
  const shifts: Array<RankedShift> = [];
  const broken = candidateRules.flatMap((rule) =>
    codeProblems(rule).map((problem) => `${rule.id}: ${problem}`),
  );
  // New code must also beat the same rule without it, or a fixed `then` would do.
  const newCode = candidateRules.filter(
    (rule) => rule.code !== undefined && !baselineRules.includes(rule),
  );
  const plainRules = candidateRules.map((rule) =>
    newCode.includes(rule) ? withoutCode(rule) : rule,
  );
  let plainRisk = 0;
  for (const config of configs) {
    const baseline = await runEpisode(config, baselineRules, skill);
    // Code that failed its tests never runs in a replay: the candidate stands still and fails.
    const candidate =
      broken.length > 0 ? baseline : await runEpisode(config, candidateRules, skill);
    baselineRisk += baseline.metrics.riskExpected;
    candidateRisk += candidate.metrics.riskExpected;
    candidateViolations += candidate.metrics.deadlineViolations;
    if (broken.length === 0 && newCode.length > 0) {
      plainRisk += (await runEpisode(config, plainRules, skill)).metrics.riskExpected;
    }
    shifts.push(...shiftsOf(config, baseline.fates, candidate.fates));
  }
  const reasons: Array<string> = [...broken];
  if (candidateRisk > baselineRisk * (1 - minImprovement)) {
    reasons.push(`north star did not improve by ${(minImprovement * 100).toFixed(1)}%`);
  }
  if (candidateViolations > 0) {
    reasons.push("guardrail violated");
  }
  if (
    broken.length === 0 &&
    newCode.length > 0 &&
    candidateRisk > plainRisk * (1 - minImprovement)
  ) {
    reasons.push(
      `code did not beat the same rule without it by ${(minImprovement * 100).toFixed(1)}% (${plainRisk.toFixed(2)} without, ${candidateRisk.toFixed(2)} with)`,
    );
  }
  const sooner = shifts.filter(({ shift }) => isSooner(shift));
  const later = shifts.filter(({ shift }) => !isSooner(shift));
  return {
    passed: reasons.length === 0,
    reasons,
    baselineRisk,
    candidateRisk,
    candidateViolations,
    shifts: {
      sooner: sooner.length,
      later: later.length,
      soonerDays: totalDays(sooner),
      laterDays: totalDays(later),
      examples: [...largest(sooner), ...largest(later)],
    },
  };
}
