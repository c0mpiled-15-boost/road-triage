import type {
  CaseFacts,
  Damage,
  Decision,
  Detection,
  PeriodMetrics,
  Rule,
  Segment,
} from "@road-triage/domain";
import { World, repairCost } from "@road-triage/sim";
import type { WorldConfig } from "@road-triage/sim";
import { dedupe, planDay, triage } from "@road-triage/triage";
import type { SkillPort, TriageCase } from "@road-triage/triage";

export interface EpisodeConfig {
  readonly world: WorldConfig;
  readonly days: number;
  readonly crews: number;
}

/** What happened to one case, so the analyst can see what should have been done differently. */
export interface CaseRecord {
  readonly facts: CaseFacts;
  readonly decision: Decision;
  readonly outcome: "repaired" | "false_positive" | "open";
  readonly ageDays: number;
}

/** When one real damage was repaired, so two rule sets can be compared damage by damage. */
export interface DamageFate {
  /** As the crew found it, or as it was left when the episode ended. */
  readonly damage: Damage;
  readonly segment: Segment;
  /** undefined: still open when the episode ended. */
  readonly repairedDay: number | undefined;
  /** How triage first judged the case that reported it; undefined if it was never reported. */
  readonly triage: { readonly facts: CaseFacts; readonly decision: Decision } | undefined;
}

export interface EpisodeResult {
  readonly metrics: PeriodMetrics;
  readonly records: ReadonlyArray<CaseRecord>;
  /** Every damage that appeared, detected or not. Damage ids are the same under any rule set. */
  readonly fates: ReadonlyArray<DamageFate>;
}

/** One simulated day as the pipeline saw it, so a dashboard can show each stage. */
export interface DayTrace {
  readonly day: number;
  /** Detections reported today, duplicates of known cases included. */
  readonly detections: number;
  /** Cases seen for the first time today, with the decision triage made. */
  readonly triaged: ReadonlyArray<{ readonly facts: CaseFacts; readonly decision: Decision }>;
  /** Cases waiting for a crew before today's visits. */
  readonly openCases: number;
  /** Where crews went today and whether there was real damage. */
  readonly visits: ReadonlyArray<{
    readonly facts: CaseFacts;
    readonly decision: Decision;
    readonly repaired: boolean;
  }>;
}

/** Runs the simulator and the triage pipeline together for `days` under a fixed rule set. */
export async function runEpisode(
  config: EpisodeConfig,
  rules: ReadonlyArray<Rule>,
  skill: SkillPort,
  observe?: (trace: DayTrace) => void,
): Promise<EpisodeResult> {
  const world = new World(config.world);
  let pending: Array<Detection> = [];
  const firstSeen = new Map<string, number>();
  const decisions = new Map<string, Decision>();
  const factsOf = new Map<string, CaseFacts>();
  const closed: Array<CaseRecord> = [];
  const fates: Array<DamageFate> = [];
  const triageOf = new Map<string, NonNullable<DamageFate["triage"]>>();
  const fateOf = (damage: Damage, repairedDay: number | undefined): DamageFate => {
    const segment = world.segments.get(damage.segmentId);
    if (segment === undefined) {
      throw new Error(`damage ${damage.id} is on unknown segment ${damage.segmentId}`);
    }
    return { damage, segment, repairedDay, triage: triageOf.get(damage.id) };
  };
  let risk = 0;
  let cost = 0;
  let violations = 0;
  let wasted = 0;
  let detected = 0;

  for (let day = 0; day < config.days; day++) {
    world.advance(day);
    const today = world.detect(day);
    detected += today.length;
    pending.push(...today);
    const cases = dedupe(pending);
    const byId = new Map<string, TriageCase>(cases.map((item) => [item.id, item]));
    const fresh: Array<CaseFacts> = [];
    for (const item of cases) {
      if (!firstSeen.has(item.id)) {
        firstSeen.set(item.id, day);
      }
      const segment = world.segments.get(item.segmentId);
      if (segment === undefined) {
        continue;
      }
      const facts: CaseFacts = {
        caseId: item.id,
        segmentId: item.segmentId,
        damageClass: item.damageClass,
        emergencyRoute: segment.emergencyRoute,
        nearSchool: segment.nearSchool,
        trafficClass: segment.trafficClass,
        confidence: item.confidence,
        detectionCount: item.detectionIds.length,
      };
      // A case is triaged once, when first seen; records keep the facts that decision was made on.
      if (!factsOf.has(item.id)) {
        factsOf.set(item.id, facts);
        fresh.push(facts);
      }
    }
    const triaged = await triage(fresh, rules, skill);
    for (const decision of triaged) {
      decisions.set(decision.caseId, decision);
      const item = byId.get(decision.caseId);
      const facts = factsOf.get(decision.caseId);
      const damage = item === undefined ? undefined : world.damageAt(item.segmentId, item.pos);
      if (damage !== undefined && facts !== undefined && !triageOf.has(damage.id)) {
        triageOf.set(damage.id, { facts, decision });
      }
    }

    const open = cases.flatMap((item) => {
      const decision = decisions.get(item.id);
      return decision === undefined ? [] : [decision];
    });
    const chosen = planDay({
      decisions: open,
      crews: config.crews,
      crewDaysOf: (caseId) => repairCost(byId.get(caseId)?.damageClass ?? "D00", false).crewDays,
    });
    const repairedDetections = new Set<string>();
    const visits: Array<DayTrace["visits"][number]> = [];
    for (const caseId of chosen) {
      const item = byId.get(caseId);
      const decision = decisions.get(caseId);
      const facts = factsOf.get(caseId);
      if (item === undefined || decision === undefined || facts === undefined) {
        continue;
      }
      const outcome = world.repairAt(item.segmentId, item.pos, item.damageClass);
      cost += outcome.costYen;
      if (outcome.damage === undefined) {
        wasted += 1;
      } else {
        fates.push(fateOf(outcome.damage, day));
      }
      for (const id of item.detectionIds) {
        repairedDetections.add(id);
      }
      visits.push({ facts, decision, repaired: outcome.repaired });
      closed.push({
        facts,
        decision,
        outcome: outcome.repaired ? "repaired" : "false_positive",
        ageDays: day - (firstSeen.get(caseId) ?? day),
      });
    }
    pending = pending.filter((detection) => !repairedDetections.has(detection.id));
    observe?.({
      day,
      detections: today.length,
      triaged: triaged.flatMap((decision) => {
        const facts = factsOf.get(decision.caseId);
        return facts === undefined ? [] : [{ facts, decision }];
      }),
      openCases: open.length,
      visits,
    });

    for (const item of cases) {
      const decision = decisions.get(item.id);
      const age = day - (firstSeen.get(item.id) ?? day);
      if (decision?.origin === "guardrail" && !chosen.includes(item.id) && age >= 1) {
        violations += 1;
      }
    }
    risk += world.dailyRisk();
  }

  const stillOpen: Array<CaseRecord> = [];
  for (const item of dedupe(pending)) {
    const decision = decisions.get(item.id);
    const facts = factsOf.get(item.id);
    if (decision === undefined || facts === undefined) {
      continue;
    }
    stillOpen.push({
      facts,
      decision,
      outcome: "open",
      ageDays: config.days - (firstSeen.get(item.id) ?? 0),
    });
  }
  const all = [...decisions.values()];
  const byRule = all.filter((decision) => decision.origin !== "llm").length;
  return {
    metrics: {
      riskExpected: risk,
      repairCostYen: cost,
      deadlineViolations: violations,
      ruleDecidedRatio: all.length === 0 ? 0 : byRule / all.length,
      llmJudgedCases: all.length - byRule,
      wastedTrips: wasted,
      detectionsPerDay: detected / config.days,
    },
    records: [...closed, ...stillOpen],
    fates: [...fates, ...world.openDamages().map((damage) => fateOf(damage, undefined))],
  };
}
