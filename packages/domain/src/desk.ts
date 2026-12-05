import type { Decision } from "./decision.ts";
import type { DamageClass } from "./road.ts";
import type { CaseFacts } from "./rule.ts";

/** Where a crew visit left a case at the end of the day. */
export type CaseOutcome = "repaired" | "falsePositive" | "waiting";

/** A case first triaged that day, with what the crews did about it that day. */
export interface DeskCase {
  readonly facts: CaseFacts;
  readonly decision: Decision;
  readonly outcome: CaseOutcome;
}

/** One day of the crew plan as the staff desk lists it, under one rule set. */
export interface DeskDay {
  /** Zero-based day of the episode; people read it as day + 1. */
  readonly day: number;
  /** Detections reported that day, duplicates of known cases included. */
  readonly detections: number;
  /** Cases waiting for a crew before that day's visits. */
  readonly openCases: number;
  readonly visits: number;
  readonly repaired: number;
  /** Highest priority first, then the earliest deadline. */
  readonly cases: ReadonlyArray<DeskCase>;
}

/** A dataset photo of one damage class, with its annotated boxes in pixels. */
export interface ReferencePhoto {
  readonly damageClass: DamageClass;
  /** File name in data/rdd2022, shown in captions. */
  readonly file: string;
  readonly width: number;
  readonly height: number;
  readonly boxes: ReadonlyArray<{
    readonly xmin: number;
    readonly ymin: number;
    readonly xmax: number;
    readonly ymax: number;
  }>;
  readonly dataUri: string;
}
