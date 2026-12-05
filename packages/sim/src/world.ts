import type { Damage, DamageClass, Detection, Segment } from "@road-triage/domain";
import { CLASS_RISK, repairCost } from "./costs.ts";
import { createRng } from "./rng.ts";

export interface WorldConfig {
  readonly seed: number;
  readonly segments: number;
  readonly newDamagesPerDay: number;
  readonly detectionRate: number;
  readonly duplicateRate: number;
  readonly falsePositivesPerDay: number;
}

export interface RepairOutcome {
  readonly repaired: boolean;
  readonly costYen: number;
  readonly crewDays: number;
}

const CLASSES: ReadonlyArray<DamageClass> = ["D00", "D10", "D20", "D40"];
const MATCH_TOLERANCE = 5;

/** Ground-truth road network. Owns all randomness so a seed fully determines a replay. */
export class World {
  readonly segments: ReadonlyMap<string, Segment>;
  private readonly damages = new Map<string, Damage>();
  private readonly random: () => number;
  private readonly config: WorldConfig;
  private nextId = 0;

  constructor(config: WorldConfig) {
    this.config = config;
    this.random = createRng(config.seed);
    const segments = new Map<string, Segment>();
    for (let index = 0; index < config.segments; index++) {
      const roll = this.random();
      segments.set(`s${index}`, {
        id: `s${index}`,
        trafficClass: roll < 0.5 ? 1 : roll < 0.85 ? 2 : 3,
        emergencyRoute: this.random() < 0.15,
        nearSchool: this.random() < 0.2,
        x: this.random() * 10,
        y: this.random() * 10,
      });
    }
    this.segments = segments;
  }

  openDamages(): ReadonlyArray<Damage> {
    return [...this.damages.values()];
  }

  /** New damage appears and existing damage worsens; heavy traffic accelerates both. */
  advance(day: number): void {
    for (let n = 0; n < this.config.newDamagesPerDay; n++) {
      const segment = this.pickSegment();
      const id = `d${this.nextId++}`;
      this.damages.set(id, {
        id,
        segmentId: segment.id,
        pos: Math.floor(this.random() * 100),
        damageClass: CLASSES[Math.floor(this.random() * 3)] ?? "D00",
        severity: 0.1 + this.random() * 0.3,
        baseDamaged: false,
        openedDay: day,
      });
    }
    for (const damage of this.damages.values()) {
      const segment = this.segments.get(damage.segmentId);
      const traffic = segment?.trafficClass ?? 1;
      const severity = Math.min(1, damage.severity + 0.01 * traffic + this.random() * 0.01);
      const becomesPothole = damage.damageClass !== "D40" && this.random() < 0.02 * severity;
      this.damages.set(damage.id, {
        ...damage,
        severity,
        damageClass: becomesPothole ? "D40" : damage.damageClass,
        baseDamaged: damage.baseDamaged || severity > 0.8,
      });
    }
  }

  /** Expected accidents + complaints for one day from everything still open. */
  dailyRisk(): number {
    let risk = 0;
    for (const damage of this.damages.values()) {
      const segment = this.segments.get(damage.segmentId);
      const traffic = segment?.trafficClass ?? 1;
      const school = segment?.nearSchool === true ? 1.5 : 1;
      risk += 0.01 * damage.severity * CLASS_RISK[damage.damageClass] * traffic * school;
    }
    return risk;
  }

  /** The detector's view: missed damage, duplicates, false positives and noisy confidence. */
  detect(day: number): ReadonlyArray<Detection> {
    const detections: Array<Detection> = [];
    const emit = (
      segmentId: string,
      pos: number,
      damageClass: DamageClass,
      confidence: number,
    ): void => {
      detections.push({
        id: `x${day}-${detections.length}`,
        day,
        segmentId,
        pos,
        damageClass,
        confidence,
      });
    };
    for (const damage of this.damages.values()) {
      if (this.random() > this.config.detectionRate) {
        continue;
      }
      const confidence = Math.min(1, 0.4 + damage.severity * 0.5 + this.random() * 0.2);
      emit(damage.segmentId, damage.pos, damage.damageClass, confidence);
      while (this.random() < this.config.duplicateRate) {
        emit(
          damage.segmentId,
          damage.pos + Math.round(this.random() * 4 - 2),
          damage.damageClass,
          confidence,
        );
      }
    }
    for (let n = 0; n < this.config.falsePositivesPerDay; n++) {
      emit(
        this.pickSegment().id,
        Math.floor(this.random() * 100),
        CLASSES[Math.floor(this.random() * 4)] ?? "D00",
        this.random() * 0.6,
      );
    }
    return detections;
  }

  /** A crew goes to the reported spot. A false positive still costs the trip. */
  repairAt(segmentId: string, pos: number, damageClass: DamageClass): RepairOutcome {
    for (const damage of this.damages.values()) {
      if (damage.segmentId === segmentId && Math.abs(damage.pos - pos) <= MATCH_TOLERANCE) {
        this.damages.delete(damage.id);
        const cost = repairCost(damage.damageClass, damage.baseDamaged);
        return { repaired: true, costYen: cost.yen, crewDays: cost.crewDays };
      }
    }
    return { repaired: false, costYen: 0, crewDays: repairCost(damageClass, false).crewDays };
  }

  private pickSegment(): Segment {
    const index = Math.floor(this.random() * this.config.segments);
    const segment = this.segments.get(`s${index}`);
    if (segment === undefined) {
      throw new Error(`segment s${index} missing`);
    }
    return segment;
  }
}
