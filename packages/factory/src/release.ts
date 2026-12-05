import type { Rule } from "@road-triage/domain";

/** One published rule set. The app judges with the newest release whose effectiveFrom has come. */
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
