import type { Decision } from "./decision.ts";
import type { DamageClass } from "./road.ts";
import type { CaseFacts } from "./rule.ts";

/** Where a crew visit left a case at the end of the traced day. */
export type CaseOutcome = "repaired" | "falsePositive" | "waiting";

/** A case first triaged on the traced day, with what the crews did about it that day. */
export interface SnapshotCase {
  readonly facts: CaseFacts;
  readonly decision: Decision;
  readonly outcome: CaseOutcome;
}

/** One simulated day under one rule set. */
export interface SnapshotDay {
  /** Zero-based day of the episode; people read it as day + 1. */
  readonly day: number;
  /** Detections reported that day, duplicates of known cases included. */
  readonly detections: number;
  /** Cases waiting for a crew before that day's visits. */
  readonly openCases: number;
  readonly visits: number;
  readonly repaired: number;
  /** Highest priority first, then the earliest deadline. */
  readonly cases: ReadonlyArray<SnapshotCase>;
}

export interface SnapshotProposal {
  readonly id: string;
  readonly passed: boolean;
  readonly adopted: boolean;
  /** Expected risk the gate replayed without and with the proposed rule. */
  readonly baselineRisk: number;
  readonly candidateRisk: number;
}

export interface SnapshotRound {
  readonly round: number;
  /** Expected risk on the held-out seeds under the rules adopted by the end of the round. */
  readonly riskExpected: number;
  readonly deadlineViolations: number;
  readonly rules: number;
  readonly proposals: ReadonlyArray<SnapshotProposal>;
}

/** A dataset photo of one damage class, with its annotated boxes in pixels. */
export interface SnapshotReference {
  readonly damageClass: DamageClass;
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

/**
 * What one run publishes for the staff desk (apps/web): the traced day under the first and the
 * final rules, and every factory round. apps/cli writes it as runs/<run-id>/snapshot.json.
 */
export interface RunSnapshot {
  readonly version: 1;
  readonly runId: string;
  readonly models: { readonly skill: string; readonly analyst: string };
  /** Held-out seed the traced day comes from. */
  readonly seed: number;
  readonly before: SnapshotDay;
  readonly after: SnapshotDay;
  readonly rounds: ReadonlyArray<SnapshotRound>;
  readonly references: ReadonlyArray<SnapshotReference>;
}
