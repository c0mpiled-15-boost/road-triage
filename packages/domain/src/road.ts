/** Road segment managed by the city. Attributes are known before any detection arrives. */
export interface Segment {
  readonly id: string;
  /** 1 = light traffic, 3 = heavy trucks. Drives deterioration speed and risk. */
  readonly trafficClass: 1 | 2 | 3;
  readonly emergencyRoute: boolean;
  readonly nearSchool: boolean;
  readonly x: number;
  readonly y: number;
}

/** RDD2022 damage classes: longitudinal, transverse, alligator crack, pothole. */
export const damageClasses = ["D00", "D10", "D20", "D40"] as const;
export type DamageClass = (typeof damageClasses)[number];

/** Ground truth inside the simulator. Triage never sees this directly. */
export interface Damage {
  readonly id: string;
  readonly segmentId: string;
  readonly pos: number;
  readonly damageClass: DamageClass;
  /** 0..1. Grows every day it is left unrepaired. */
  readonly severity: number;
  /** Once the base course is damaged, repair switches from overlay to full reconstruction. */
  readonly baseDamaged: boolean;
  readonly openedDay: number;
}

/** What the AI detector reports. Includes duplicates, false positives and noisy confidence. */
export interface Detection {
  readonly id: string;
  readonly day: number;
  readonly segmentId: string;
  readonly pos: number;
  readonly damageClass: DamageClass;
  readonly confidence: number;
}
