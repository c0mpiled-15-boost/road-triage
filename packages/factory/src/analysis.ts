import { situationKey, situationOf } from "@road-triage/domain";
import type { CaseFacts, Situation } from "@road-triage/domain";
import type { CaseRecord, DamageFate } from "./episode.ts";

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

/** How far crews reach down the priority scale: the cut-off a rule has to clear to matter. */
export interface PriorityBand {
  /** Lower bound of a 10-point band, e.g. 60 = priorities 60..69 (100 is folded into 90). */
  readonly from: number;
  readonly cases: number;
  readonly repairedShare: number;
  readonly meanAgeDays: number;
}

export function summarizeByPriority(
  records: ReadonlyArray<CaseRecord>,
): ReadonlyArray<PriorityBand> {
  const bands = new Map<number, { cases: number; repaired: number; ageSum: number }>();
  for (const record of records) {
    const from = Math.min(90, Math.floor(record.decision.priority / 10) * 10);
    const band = bands.get(from) ?? { cases: 0, repaired: 0, ageSum: 0 };
    band.cases += 1;
    band.repaired += record.outcome === "open" ? 0 : 1;
    band.ageSum += record.ageDays;
    bands.set(from, band);
  }
  return [...bands.entries()]
    .sort(([a], [b]) => b - a)
    .map(([from, band]) => ({
      from,
      cases: band.cases,
      repairedShare: band.repaired / band.cases,
      meanAgeDays: band.ageSum / band.cases,
    }));
}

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

/** What crews found, by detector confidence: how often a case is false, and how bad when real. */
export interface ConfidenceBand {
  /** Lower bound of a 0.1-wide confidence band, e.g. 0.6 = confidence 0.6 to < 0.7. */
  readonly from: number;
  /** Two or more detections were merged into the case on the day it was first seen. */
  readonly repeated: boolean;
  readonly cases: number;
  readonly visited: number;
  readonly falsePositives: number;
  /** Mean severity (0..1) of the real damage crews found; undefined when they repaired none. */
  readonly meanSeverityFound: number | undefined;
}

export function summarizeByConfidence(
  records: ReadonlyArray<CaseRecord>,
  fates: ReadonlyArray<DamageFate>,
): ReadonlyArray<ConfidenceBand> {
  const bands = new Map<
    string,
    { cases: number; visited: number; falsePositives: number; found: Array<number> }
  >();
  const band = (facts: CaseFacts) => {
    const key = `${Math.min(9, Math.floor(facts.confidence * 10))}/${facts.detectionCount >= 2}`;
    const entry = bands.get(key) ?? { cases: 0, visited: 0, falsePositives: 0, found: [] };
    bands.set(key, entry);
    return entry;
  };
  for (const record of records) {
    const entry = band(record.facts);
    entry.cases += 1;
    entry.visited += record.outcome === "open" ? 0 : 1;
    entry.falsePositives += record.outcome === "false_positive" ? 1 : 0;
  }
  for (const fate of fates) {
    if (fate.repairedDay !== undefined && fate.triage !== undefined) {
      band(fate.triage.facts).found.push(fate.damage.severity);
    }
  }
  return [...bands.entries()]
    .map(([key, entry]) => {
      const [tenths, repeated] = key.split("/");
      return {
        from: Number(tenths) / 10,
        repeated: repeated === "true",
        cases: entry.cases,
        visited: entry.visited,
        falsePositives: entry.falsePositives,
        meanSeverityFound:
          entry.found.length === 0
            ? undefined
            : entry.found.reduce((sum, value) => sum + value, 0) / entry.found.length,
      };
    })
    .sort((a, b) => a.from - b.from || Number(a.repeated) - Number(b.repeated));
}
