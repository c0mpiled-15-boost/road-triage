import type { CaseFacts, Decision, Rule } from "@road-triage/domain";
import { planDay } from "./planner.ts";
import type { DamageReading, PhotoReaderPort, ReportPhoto, SkillPort } from "./ports.ts";
import { triage } from "./triage.ts";

/** A report from a resident or a patrol: where, what they wrote, and the photo if they sent one. */
export interface Report {
  readonly id: string;
  readonly place: string;
  readonly text: string;
  readonly photo: ReportPhoto;
}

/** What the road ledger says about the road at a place. */
export interface Road {
  readonly segmentId: string;
  readonly emergencyRoute: boolean;
  readonly nearSchool: boolean;
  readonly trafficClass: 1 | 2 | 3;
}

/** One damage at one place, built from every report that showed it. */
export interface IntakeCase {
  readonly place: string;
  readonly reportIds: ReadonlyArray<string>;
  /** The most confident reading among the reports. */
  readonly reading: DamageReading;
  readonly facts: CaseFacts;
  readonly decision: Decision;
  /** True when a crew is sent today; the rest wait in priority order. */
  readonly crewToday: boolean;
}

export type SkippedReason = "no-photo" | "photo-unusable" | "unknown-place" | "unreadable";

export interface IntakeResult {
  /** Highest priority first, then the earliest deadline. */
  readonly cases: ReadonlyArray<IntakeCase>;
  readonly skipped: ReadonlyArray<{ readonly reportId: string; readonly reason: SkippedReason }>;
}

export interface IntakeInput {
  readonly reports: ReadonlyArray<Report>;
  readonly roads: ReadonlyMap<string, Road>;
  readonly rules: ReadonlyArray<Rule>;
  readonly skill: SkillPort;
  readonly reader: PhotoReaderPort;
  readonly crews: number;
  /** Crew-days a repair of this class takes. */
  readonly crewDaysOf: (damageClass: CaseFacts["damageClass"]) => number;
}

interface Read {
  readonly report: Report;
  readonly road: Road;
  readonly reading: DamageReading;
}

/**
 * Reports to today's priorities: read each photo, place it on the road ledger, merge reports of the
 * same damage at the same place into one case, judge the cases with the rules in force, and send
 * the crews to the most urgent ones.
 */
export async function triageReports(input: IntakeInput): Promise<IntakeResult> {
  const skipped: Array<IntakeResult["skipped"][number]> = [];
  const read: Array<Read> = [];
  for (const report of input.reports) {
    const road = input.roads.get(report.place);
    if (report.photo.status !== "ok") {
      const reason = report.photo.status === "none" ? "no-photo" : "photo-unusable";
      skipped.push({ reportId: report.id, reason });
      continue;
    }
    if (road === undefined) {
      skipped.push({ reportId: report.id, reason: "unknown-place" });
      continue;
    }
    const reading = await input.reader.read(report.photo.photo);
    if (reading === undefined) {
      skipped.push({ reportId: report.id, reason: "unreadable" });
    } else {
      read.push({ report, road, reading });
    }
  }

  const groups = new Map<string, Array<Read>>();
  for (const item of read) {
    const caseId = `${item.road.segmentId}:${item.reading.damageClass}`;
    groups.set(caseId, [...(groups.get(caseId) ?? []), item]);
  }
  const merged = [...groups].map(([caseId, members]) => {
    const [first, ...rest] = members;
    if (first === undefined) {
      throw new Error(`empty case ${caseId}`);
    }
    const best = rest.reduce(
      (top, next) => (next.reading.confidence > top.reading.confidence ? next : top),
      first,
    );
    const facts: CaseFacts = {
      caseId,
      segmentId: first.road.segmentId,
      damageClass: best.reading.damageClass,
      emergencyRoute: first.road.emergencyRoute,
      nearSchool: first.road.nearSchool,
      trafficClass: first.road.trafficClass,
      confidence: best.reading.confidence,
      detectionCount: members.length,
    };
    return { place: first.report.place, members, reading: best.reading, facts };
  });

  const decisions = await triage(
    merged.map(({ facts }) => facts),
    input.rules,
    input.skill,
  );
  const decisionOf = new Map(decisions.map((decision) => [decision.caseId, decision]));
  const crewDays = new Map(
    merged.map(({ facts }) => [facts.caseId, input.crewDaysOf(facts.damageClass)]),
  );
  const today = new Set(
    planDay({
      decisions,
      crews: input.crews,
      crewDaysOf: (caseId) => {
        const days = crewDays.get(caseId);
        if (days === undefined) {
          throw new Error(`planDay asked about unknown case ${caseId}`);
        }
        return days;
      },
    }),
  );

  const cases = merged.map(({ place, members, reading, facts }) => {
    const decision = decisionOf.get(facts.caseId);
    if (decision === undefined) {
      throw new Error(`triage returned no decision for ${facts.caseId}`);
    }
    return {
      place,
      reportIds: members.map(({ report }) => report.id),
      reading,
      facts,
      decision,
      crewToday: today.has(facts.caseId),
    };
  });
  cases.sort(
    (a, b) =>
      b.decision.priority - a.decision.priority ||
      a.decision.deadlineHours - b.decision.deadlineHours,
  );
  return { cases, skipped };
}
