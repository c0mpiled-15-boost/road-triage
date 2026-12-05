import { situationKey, situationOf } from "@road-triage/domain";
import type { DeskDay, ReferencePhoto, Rule, RuleWhen } from "@road-triage/domain";
import { DESK_DAY, deskDay, releaseInForce, traceDay } from "@road-triage/factory";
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
  /** Period releases only: the last day, and the version the desk returns to after it. */
  readonly effectiveUntil?: string;
  readonly revertTo?: number | null;
  readonly ruleCount: number;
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

/** What the LLM skill answers for a situation the factory's skill cache has not judged. */
export interface Judgement {
  readonly priority: number;
  readonly deadlineHours: number;
}

/** Everything the desk shows: the day under the release in force and under the one before it. */
export interface DeskView {
  readonly seed: number;
  /** The release `today` is judged with, or null before the factory has released any. */
  readonly release: ReleaseSummary | null;
  readonly today: DeskDay;
  /** The same day under the previous release (null version: no rules at all). */
  readonly baseline: { readonly version: number | null; readonly day: DeskDay };
  readonly references: ReadonlyArray<ReferencePhoto>;
  readonly judgement: Judgement;
  /** True when cases no rule covers get the factory's cached LLM judgements, not the fixed one. */
  readonly skillCached: boolean;
}

export interface DeskInput {
  readonly episode: EpisodeConfig;
  readonly releases: ReadonlyArray<Release>;
  /** The desk's date (YYYY-MM-DD), which decides whether a period release is in force. */
  readonly date: string;
  readonly references: ReadonlyArray<ReferencePhoto>;
  readonly judgement: Judgement;
  /** The factory's LLM skill answers by situation key (empty before any factory run). */
  readonly judged: ReadonlyMap<string, Judgement>;
}

export function summarizeRelease({ rules, ...release }: Release): ReleaseSummary {
  return {
    ...release,
    ruleCount: rules.length,
    addedRules: rules
      .filter(({ id }) => release.added.includes(id))
      .map(({ id, when, code, then }) => ({ id, when, computed: code !== undefined, ...then })),
  };
}

/**
 * Cases no rule covers get what the factory's LLM skill answered for their situation, so the desk
 * shows the judgements the factory measured; the fixed judgement covers situations not yet asked.
 */
function cachedSkill(judged: ReadonlyMap<string, Judgement>, judgement: Judgement): SkillPort {
  return {
    judge: async (cases) =>
      cases.map((facts) => {
        const { priority, deadlineHours } =
          judged.get(situationKey(situationOf(facts))) ?? judgement;
        return { caseId: facts.caseId, priority, deadlineHours, origin: "llm", ruleId: undefined };
      }),
  };
}

export async function buildDesk(input: DeskInput): Promise<DeskView> {
  const skill = cachedSkill(input.judged, input.judgement);
  const latest = releaseInForce(input.releases, input.date);
  // The release that would be in force without it, e.g. the ordinary one under a period release.
  const previous =
    latest === undefined
      ? undefined
      : releaseInForce(input.releases.slice(0, input.releases.indexOf(latest)), input.date);
  const dayUnder = async (rules: ReadonlyArray<Rule>) =>
    deskDay(await traceDay(input.episode, rules, skill, DESK_DAY));
  return {
    seed: input.episode.world.seed,
    release: latest === undefined ? null : summarizeRelease(latest),
    today: await dayUnder(latest?.rules ?? []),
    baseline: {
      version: previous?.version ?? null,
      day: await dayUnder(previous?.rules ?? []),
    },
    references: input.references,
    judgement: input.judgement,
    skillCached: input.judged.size > 0,
  };
}
