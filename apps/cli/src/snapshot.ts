import type { CaseOutcome, RunSnapshot, SnapshotDay } from "@road-triage/domain";
import type { DayTrace } from "@road-triage/factory";
import type { DashboardInput } from "./dashboard.ts";

/** The file apps/web reads from a run directory. */
export const SNAPSHOT_FILE = "snapshot.json";

function dayOf(trace: DayTrace): SnapshotDay {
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

/** The same facts the dashboard shows, as data rather than HTML. */
export function snapshotOf(input: DashboardInput): RunSnapshot {
  return {
    version: 1,
    runId: input.runId,
    models: input.models,
    seed: input.seed,
    before: dayOf(input.before),
    after: dayOf(input.after),
    rounds: input.records.map((record) => ({
      round: record.round,
      riskExpected: record.holdout.riskExpected,
      deadlineViolations: record.holdout.deadlineViolations,
      rules: record.rules.length,
      proposals: record.proposals.map((outcome) => ({
        id: outcome.proposal.id,
        passed: outcome.gate.passed,
        adopted: outcome.adopted,
        baselineRisk: outcome.gate.baselineRisk,
        candidateRisk: outcome.gate.candidateRisk,
      })),
    })),
    references: input.images.map(({ damageClass, width, height, boxes, dataUri }) => ({
      damageClass,
      width,
      height,
      boxes: boxes.map(({ xmin, ymin, xmax, ymax }) => ({ xmin, ymin, xmax, ymax })),
      dataUri,
    })),
  };
}
