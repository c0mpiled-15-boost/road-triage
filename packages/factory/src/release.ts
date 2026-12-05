import type { Rule } from "@road-triage/domain";

/**
 * One published rule set. The app judges with the newest release in force (see releaseInForce): an
 * ordinary release from its approval on, a period release only between effectiveFrom and
 * effectiveUntil.
 */
export interface Release {
  readonly version: number;
  /** ISO timestamp of the approval. */
  readonly releasedAt: string;
  /** YYYY-MM-DD: the morning the app switches to this release. */
  readonly effectiveFrom: string;
  readonly approvedBy: "human" | "auto";
  /** Rule ids that this release adds and drops, compared with the release before it. */
  readonly added: ReadonlyArray<string>;
  readonly removed: ReadonlyArray<string>;
  /** The earlier version this release restores, or null. */
  readonly rollbackTo: number | null;
  /** YYYY-MM-DD, last day of a period release (e.g. a thaw with fewer crews); absent otherwise. */
  readonly effectiveUntil?: string;
  /** The ordinary version a period release was built on and falls back to (null: no rules). */
  readonly revertTo?: number | null;
  readonly rules: ReadonlyArray<Rule>;
}

export interface ReleaseApproval {
  readonly releasedAt: string;
  readonly effectiveFrom: string;
  readonly approvedBy: "human" | "auto";
}

/** JSON with object keys sorted, so a rule read back from disk equals the same rule in memory. */
const canonical = (rules: ReadonlyArray<Rule>): string =>
  JSON.stringify(rules, (_key, value: unknown) =>
    value !== null && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).toSorted(([a], [b]) => a.localeCompare(b)))
      : value,
  );

const idsOf = (rules: ReadonlyArray<Rule>): Set<string> => new Set(rules.map(({ id }) => id));

function next(
  history: ReadonlyArray<Release>,
  rules: ReadonlyArray<Rule>,
  approval: ReleaseApproval,
  rollbackTo: number | null,
  period?: Pick<Release, "effectiveUntil" | "revertTo">,
): Release | undefined {
  const latest = history.at(-1);
  const before = latest?.rules ?? [];
  if (canonical(before) === canonical(rules)) {
    return undefined;
  }
  const had = idsOf(before);
  const has = idsOf(rules);
  return {
    version: (latest?.version ?? 0) + 1,
    ...approval,
    added: [...has].filter((id) => !had.has(id)),
    removed: [...had].filter((id) => !has.has(id)),
    rollbackTo,
    ...period,
    rules,
  };
}

/** The release that puts `rules` in force, or undefined when they are already in force. */
export function release(
  history: ReadonlyArray<Release>,
  rules: ReadonlyArray<Rule>,
  approval: ReleaseApproval,
): Release | undefined {
  return next(history, rules, approval, null);
}

/**
 * A new release with the rules of an earlier version. History is never rewritten, so the rollback
 * itself is a version with its own approver. Undefined when those rules are already in force.
 */
export function rollback(
  history: ReadonlyArray<Release>,
  version: number,
  approval: ReleaseApproval,
): Release | undefined {
  const target = history.find((entry) => entry.version === version);
  if (target === undefined) {
    throw new Error(`no release v${version}`);
  }
  return next(history, target.rules, approval, version);
}

const isPeriod = (entry: Release): boolean => entry.effectiveUntil !== undefined;

/**
 * A release of `rules` for a limited period: effectiveFrom..effectiveUntil (YYYY-MM-DD, both
 * included). Outside it the ordinary releases apply again; revertTo names the newest of them now.
 */
export function periodRelease(
  history: ReadonlyArray<Release>,
  rules: ReadonlyArray<Rule>,
  approval: ReleaseApproval,
  effectiveUntil: string,
): Release | undefined {
  const revertTo = history.findLast((entry) => !isPeriod(entry))?.version ?? null;
  return next(history, rules, approval, null, { effectiveUntil, revertTo });
}

/**
 * The release that decides on `date` (YYYY-MM-DD): the newest one that applies then. An ordinary
 * release applies from its approval on (the desk previews it before its effectiveFrom morning); a
 * period release only inside its period. So a period release gives way when it ends, and a later
 * ordinary release (or rollback) supersedes it.
 */
export function releaseInForce(
  releases: ReadonlyArray<Release>,
  date: string,
): Release | undefined {
  return releases.findLast(
    (entry) =>
      entry.effectiveUntil === undefined ||
      (entry.effectiveFrom <= date && date <= entry.effectiveUntil),
  );
}
