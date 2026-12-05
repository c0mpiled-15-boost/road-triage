import type { Damage, DamageClass, Segment } from "@road-triage/domain";

/** Surface overlay vs. full reconstruction unit costs and daily crew output (MLIT figures in the spec). */
export const OVERLAY_YEN_PER_SQM = 5000;
export const OVERLAY_SQM_PER_CREW_DAY = 600;
export const RECONSTRUCTION_YEN_PER_SQM = 18_000;
export const RECONSTRUCTION_SQM_PER_CREW_DAY = 150;
/** Travel and setup per job, so a crew cannot fix hundreds of small patches a day (synthetic). */
export const JOB_OVERHEAD_CREW_DAYS = 0.1;

/** Assumed patch area per damage class (synthetic). */
export const AREA_SQM: Readonly<Record<DamageClass, number>> = { D00: 4, D10: 4, D20: 10, D40: 2 };

/** Relative daily risk weight per class: potholes are the most dangerous (synthetic). */
export const CLASS_RISK: Readonly<Record<DamageClass, number>> = {
  D00: 0.15,
  D10: 0.2,
  D20: 0.4,
  D40: 1,
};

/** Expected accidents + complaints per day from one open damage (synthetic). */
export function dailyRiskOf(damage: Damage, segment: Segment | undefined): number {
  const traffic = segment?.trafficClass ?? 1;
  const school = segment?.nearSchool === true ? 1.5 : 1;
  return 0.01 * damage.severity * CLASS_RISK[damage.damageClass] * traffic * school;
}

export function repairCost(
  damageClass: DamageClass,
  baseDamaged: boolean,
): { yen: number; crewDays: number } {
  const area = AREA_SQM[damageClass];
  return baseDamaged
    ? {
        yen: area * RECONSTRUCTION_YEN_PER_SQM,
        crewDays: JOB_OVERHEAD_CREW_DAYS + area / RECONSTRUCTION_SQM_PER_CREW_DAY,
      }
    : {
        yen: area * OVERLAY_YEN_PER_SQM,
        crewDays: JOB_OVERHEAD_CREW_DAYS + area / OVERLAY_SQM_PER_CREW_DAY,
      };
}
