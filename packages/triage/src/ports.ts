import type { CaseFacts, DamageClass, Decision } from "@road-triage/domain";

/** Driven port: the LLM skill that judges cases no rule covers. Implemented in apps. */
export interface SkillPort {
  judge(cases: ReadonlyArray<CaseFacts>): Promise<ReadonlyArray<Decision>>;
}

/** A photo as it arrived with a report. */
export interface Photo {
  readonly mime: "image/jpeg" | "image/png";
  readonly base64: string;
}

/** Whether a report came with a photo that can be read. */
export type ReportPhoto =
  | { readonly status: "none" }
  | { readonly status: "unusable"; readonly problem: string }
  | { readonly status: "ok"; readonly photo: Photo };

/** What a photo shows: the damage class, how sure the reader is, and why, in a few words. */
export interface DamageReading {
  readonly damageClass: DamageClass;
  readonly confidence: number;
  readonly note: string;
}

/** Driven port: reads the damage in a report's photo (a vision model in apps). */
export interface PhotoReaderPort {
  read(photo: Photo): Promise<DamageReading | undefined>;
}
