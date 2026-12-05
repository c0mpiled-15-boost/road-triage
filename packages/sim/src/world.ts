import type { Damage, DamageClass, Detection, Segment } from "@road-triage/domain";
import { dailyRiskOf, repairCost } from "./costs.ts";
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
  /** The damage as the crew found it; undefined for a false positive. */
  readonly damage: Damage | undefined;
}

const CLASSES: ReadonlyArray<DamageClass> = ["D00", "D10", "D20", "D40"];
const MATCH_TOLERANCE = 5;
const FALSE_POSITIVE_STREAM = 0x5e_ed;

/** Derives an independent stream seed, so streams never shift each other. */
const mix = (seed: number, salt: number): number =>
  Math.imul(seed ^ Math.imul(salt, 0x85_eb_ca_6b), 0x9e_37_79_b1) >>> 0;

/**
 * Ground-truth road network. Owns all randomness so a seed fully determines a replay.
 * Randomness is split into streams (new damage, false positives, one per damage), so two
 * policies replayed on the same seed face the same damage and the same detector noise even
 * after they repair different things (common random numbers). Differences are then the policy's.
 */
export class World {
  readonly segments: ReadonlyMap<string, Segment>;
  private readonly damages = new Map<string, Damage>();
  private readonly streams = new Map<string, () => number>();
  private readonly spawnRandom: () => number;
  private readonly noiseRandom: () => number;
  private readonly config: WorldConfig;
  private nextId = 0;

  constructor(config: WorldConfig) {
    this.config = config;
    this.spawnRandom = createRng(config.seed);
    this.noiseRandom = createRng(mix(config.seed, FALSE_POSITIVE_STREAM));
    const segments = new Map<string, Segment>();
    for (let index = 0; index < config.segments; index++) {
      const roll = this.spawnRandom();
      segments.set(`s${index}`, {
        id: `s${index}`,
        trafficClass: roll < 0.5 ? 1 : roll < 0.85 ? 2 : 3,
        emergencyRoute: this.spawnRandom() < 0.15,
        nearSchool: this.spawnRandom() < 0.2,
        x: this.spawnRandom() * 10,
        y: this.spawnRandom() * 10,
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
      const segment = this.pickSegment(this.spawnRandom);
      const index = this.nextId++;
      const id = `d${index}`;
      this.streams.set(id, createRng(mix(this.config.seed, index + 1)));
      this.damages.set(id, {
        id,
        segmentId: segment.id,
        pos: Math.floor(this.spawnRandom() * 100),
        damageClass: CLASSES[Math.floor(this.spawnRandom() * 3)] ?? "D00",
        severity: 0.1 + this.spawnRandom() * 0.3,
        baseDamaged: false,
        openedDay: day,
      });
    }
    for (const damage of this.damages.values()) {
      const random = this.streamOf(damage.id);
      const segment = this.segments.get(damage.segmentId);
      const traffic = segment?.trafficClass ?? 1;
      const severity = Math.min(1, damage.severity + 0.01 * traffic + random() * 0.01);
      const becomesPothole = damage.damageClass !== "D40" && random() < 0.02 * severity;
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
      risk += dailyRiskOf(damage, this.segments.get(damage.segmentId));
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
      const random = this.streamOf(damage.id);
      if (random() > this.config.detectionRate) {
        continue;
      }
      const confidence = Math.min(1, 0.4 + damage.severity * 0.5 + random() * 0.2);
      emit(damage.segmentId, damage.pos, damage.damageClass, confidence);
      while (random() < this.config.duplicateRate) {
        emit(
          damage.segmentId,
          damage.pos + Math.round(random() * 4 - 2),
          damage.damageClass,
          confidence,
        );
      }
    }
    for (let n = 0; n < this.config.falsePositivesPerDay; n++) {
      emit(
        this.pickSegment(this.noiseRandom).id,
        Math.floor(this.noiseRandom() * 100),
        CLASSES[Math.floor(this.noiseRandom() * 4)] ?? "D00",
        this.noiseRandom() * 0.6,
      );
    }
    return detections;
  }

  /** The real damage a report at this spot points to, if any. Ground truth: for scoring, not triage. */
  damageAt(segmentId: string, pos: number): Damage | undefined {
    for (const damage of this.damages.values()) {
      if (damage.segmentId === segmentId && Math.abs(damage.pos - pos) <= MATCH_TOLERANCE) {
        return damage;
      }
    }
    return undefined;
  }

  /** A crew goes to the reported spot. A false positive still costs the trip. */
  repairAt(segmentId: string, pos: number, damageClass: DamageClass): RepairOutcome {
    const damage = this.damageAt(segmentId, pos);
    if (damage !== undefined) {
      this.damages.delete(damage.id);
      this.streams.delete(damage.id);
      const cost = repairCost(damage.damageClass, damage.baseDamaged);
      return { repaired: true, costYen: cost.yen, crewDays: cost.crewDays, damage };
    }
    return {
      repaired: false,
      costYen: 0,
      crewDays: repairCost(damageClass, false).crewDays,
      damage: undefined,
    };
  }

  private streamOf(damageId: string): () => number {
    const stream = this.streams.get(damageId);
    if (stream === undefined) {
      throw new Error(`no random stream for ${damageId}`);
    }
    return stream;
  }

  private pickSegment(random: () => number): Segment {
    const index = Math.floor(random() * this.config.segments);
    const segment = this.segments.get(`s${index}`);
    if (segment === undefined) {
      throw new Error(`segment s${index} missing`);
    }
    return segment;
  }
}
