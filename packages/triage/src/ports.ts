import type { CaseFacts, Decision } from "@road-triage/domain";

/** Driven port: the LLM skill that judges cases no rule covers. Implemented in apps. */
export interface SkillPort {
  judge(cases: ReadonlyArray<CaseFacts>): Promise<ReadonlyArray<Decision>>;
}
