import type { DeskDay, ReferencePhoto, Rule, RuleWhen } from "@road-triage/domain";
import { DESK_DAY, deskDay, traceDay } from "@road-triage/factory";
import type { EpisodeConfig, Release } from "@road-triage/factory";
import type { SkillPort } from "@road-triage/triage";

/** A release as the desk lists it; the rules themselves stay with the factory. */
export interface ReleaseSummary {
  readonly version: number;
  readonly releasedAt: string;
  readonly effectiveFrom: string;
  readonly approvedBy: "human" | "auto";
  readonly added: ReadonlyArray<string>;
  readonly removed: ReadonlyArray<string>;
  readonly rollbackTo: number | null;
  readonly rules: number;
  /** The rules this release adds, as the feed describes them. */
  readonly addedRules: ReadonlyArray<AddedRule>;
}

export interface AddedRule {
  readonly id: string;
  readonly when: RuleWhen;
  /** True when generated code computes the decision from the case's facts. */
  readonly computed: boolean;
  readonly priority: number;
  readonly deadlineHours: number;
}

/** What the LLM skill is replaced with while the desk has no LLM connection. */
export interface Judgement {
  readonly priority: number;
  readonly deadlineHours: number;
}

/** Everything the desk shows: the day under the newest release and under the one before it. */
export interface DeskView {
  readonly seed: number;
  /** The release `today` is judged with, or null before the factory has released any. */
  readonly release: ReleaseSummary | null;
  readonly today: DeskDay;
  /** The same day under the previous release (null version: no rules at all). */
  readonly baseline: { readonly version: number | null; readonly day: DeskDay };
  /** Newest first. */
  readonly releases: ReadonlyArray<ReleaseSummary>;
  readonly references: ReadonlyArray<ReferencePhoto>;
  readonly judgement: Judgement;
}

export interface DeskInput {
  readonly episode: EpisodeConfig;
  readonly releases: ReadonlyArray<Release>;
  readonly references: ReadonlyArray<ReferencePhoto>;
  readonly judgement: Judgement;
}

function summary({ rules, ...release }: Release): ReleaseSummary {
  return {
    ...release,
    rules: rules.length,
    addedRules: rules
      .filter(({ id }) => release.added.includes(id))
      .map(({ id, when, code, then }) => ({ id, when, computed: code !== undefined, ...then })),
  };
}

/** Cases no rule covers get the same fixed judgement, the CLI's fallback when the LLM fails. */
function fixedSkill(judgement: Judgement): SkillPort {
  return {
    judge: async (cases) =>
      cases.map(({ caseId }) => ({ caseId, ...judgement, origin: "llm", ruleId: undefined })),
  };
}

export async function buildDesk(input: DeskInput): Promise<DeskView> {
  const skill = fixedSkill(input.judgement);
  const latest = input.releases.at(-1);
  const previous = input.releases.at(-2);
  const dayUnder = async (rules: ReadonlyArray<Rule>) =>
    deskDay(await traceDay(input.episode, rules, skill, DESK_DAY));
  return {
    seed: input.episode.world.seed,
    release: latest === undefined ? null : summary(latest),
    today: await dayUnder(latest?.rules ?? []),
    baseline: {
      version: latest === undefined ? null : (previous?.version ?? null),
      day: await dayUnder(previous?.rules ?? []),
    },
    releases: input.releases.map(summary).reverse(),
    references: input.references,
    judgement: input.judgement,
  };
}
