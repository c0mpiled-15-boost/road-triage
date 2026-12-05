import type { CaseOutcome, DeskDay, Rule } from "@road-triage/domain";
import type { SkillPort } from "@road-triage/triage";
import { runEpisode } from "./episode.ts";
import type { DayTrace, EpisodeConfig } from "./episode.ts";

/** The simulated day the desk and the dashboard show: mid-month, once a queue has built up. */
export const DESK_DAY = 14;

/** One day of an episode under fixed rules; the episode stops there. */
export async function traceDay(
  config: EpisodeConfig,
  rules: ReadonlyArray<Rule>,
  skill: SkillPort,
  day: number,
): Promise<DayTrace> {
  const days: Array<DayTrace> = [];
  await runEpisode({ ...config, days: day + 1 }, rules, skill, (trace) => days.push(trace));
  const trace = days[day];
  if (trace === undefined) {
    throw new Error(`episode has no day ${day}`);
  }
  return trace;
}

/** The day as the staff desk lists it: new cases by priority, with what the crews did. */
export function deskDay(trace: DayTrace): DeskDay {
  const visited = new Map(trace.visits.map((visit) => [visit.facts.caseId, visit.repaired]));
  const outcome = (caseId: string): CaseOutcome => {
    const repaired = visited.get(caseId);
    return repaired === undefined ? "waiting" : repaired ? "repaired" : "falsePositive";
  };
  return {
    day: trace.day,
    detections: trace.detections,
    openCases: trace.openCases,
    visits: trace.visits.length,
    repaired: trace.visits.filter((visit) => visit.repaired).length,
    cases: [...trace.triaged]
      .sort(
        (a, b) =>
          b.decision.priority - a.decision.priority ||
          a.decision.deadlineHours - b.decision.deadlineHours,
      )
      .map(({ facts, decision }) => ({ facts, decision, outcome: outcome(facts.caseId) })),
  };
}
