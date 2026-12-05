import type { DamageClass, Detection } from "@road-triage/domain";

/** Detections merged into one case: same segment, same class, positions within tolerance. */
export interface TriageCase {
  readonly id: string;
  readonly segmentId: string;
  readonly pos: number;
  readonly damageClass: DamageClass;
  readonly confidence: number;
  readonly detectionIds: ReadonlyArray<string>;
}

const POSITION_TOLERANCE = 5;

/** Mechanical dedupe: no model involved, so its accuracy can be measured against ground truth. */
export function dedupe(detections: ReadonlyArray<Detection>): ReadonlyArray<TriageCase> {
  const cases: Array<TriageCase> = [];
  for (const detection of detections) {
    const index = cases.findIndex(
      (existing) =>
        existing.segmentId === detection.segmentId &&
        existing.damageClass === detection.damageClass &&
        Math.abs(existing.pos - detection.pos) <= POSITION_TOLERANCE,
    );
    const existing = cases[index];
    if (existing === undefined) {
      cases.push({
        id: `k-${detection.id}`,
        segmentId: detection.segmentId,
        pos: detection.pos,
        damageClass: detection.damageClass,
        confidence: detection.confidence,
        detectionIds: [detection.id],
      });
    } else {
      cases[index] = {
        ...existing,
        confidence: Math.max(existing.confidence, detection.confidence),
        detectionIds: [...existing.detectionIds, detection.id],
      };
    }
  }
  return cases;
}
