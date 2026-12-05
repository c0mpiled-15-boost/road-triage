import { situationKey, situationOf } from "@road-triage/domain";
import type { Situation } from "@road-triage/domain";
import type { CaseRecord } from "./episode.ts";

/** Outcome counts per situation: the table the analyst reads instead of raw logs. */
export interface SituationStats {
  readonly key: string;
  readonly situation: Situation;
  readonly cases: number;
  readonly decidedByLlm: number;
  readonly repaired: number;
  readonly falsePositives: number;
  readonly stillOpen: number;
  readonly meanAgeDays: number;
  readonly meanPriority: number;
  /** Higher = more harm left on the road or more wasted trips. Ranks what to look at first. */
  readonly pain: number;
}

interface Accumulator {
  situation: Situation;
  cases: number;
  decidedByLlm: number;
  repaired: number;
  falsePositives: number;
  stillOpen: number;
  ageSum: number;
  prioritySum: number;
}

const CLASS_WEIGHT = { D00: 1, D10: 1, D20: 2, D40: 4 } as const;

export function summarizeBySituation(
  records: ReadonlyArray<CaseRecord>,
): ReadonlyArray<SituationStats> {
  const groups = new Map<string, Accumulator>();
  for (const record of records) {
    const situation = situationOf(record.facts);
    const key = situationKey(situation);
    const group = groups.get(key) ?? {
      situation,
      cases: 0,
      decidedByLlm: 0,
      repaired: 0,
      falsePositives: 0,
      stillOpen: 0,
      ageSum: 0,
      prioritySum: 0,
    };
    group.cases += 1;
    group.decidedByLlm += record.decision.origin === "llm" ? 1 : 0;
    group.repaired += record.outcome === "repaired" ? 1 : 0;
    group.falsePositives += record.outcome === "false_positive" ? 1 : 0;
    group.stillOpen += record.outcome === "open" ? 1 : 0;
    group.ageSum += record.ageDays;
    group.prioritySum += record.decision.priority;
    groups.set(key, group);
  }
  return [...groups.entries()]
    .map(([key, group]) => {
      const meanAgeDays = group.ageSum / group.cases;
      const harm =
        group.stillOpen *
        meanAgeDays *
        CLASS_WEIGHT[group.situation.damageClass] *
        group.situation.trafficClass;
      return {
        key,
        situation: group.situation,
        cases: group.cases,
        decidedByLlm: group.decidedByLlm,
        repaired: group.repaired,
        falsePositives: group.falsePositives,
        stillOpen: group.stillOpen,
        meanAgeDays,
        meanPriority: group.prioritySum / group.cases,
        pain: harm + group.falsePositives * 5,
      };
    })
    .sort((a, b) => b.pain - a.pain);
}
