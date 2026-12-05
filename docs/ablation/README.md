# Which analyst instructions earn their place

The factory's agents read two texts: `data/analyst.md` (the analyst model) and `data/skill.md`
(the cheap judge). The repository has no AGENTS.md, CLAUDE.md, cursor rules or skill folders, and
no agent in the pipeline can open a file: what is in the instructions is everything it reads.
README and `docs/requirements/` are for people and are not loaded by any agent.

## 1. Inventory of `data/analyst.md` (9,981 B before this work)

| Claim                                                                                           | Kind                                       | Now                                                                                     |
| ----------------------------------------------------------------------------------------------- | ------------------------------------------ | --------------------------------------------------------------------------------------- |
| Acceptance bar (0.5%), guardrail, replay order                                                  | Enforced by the gate                       | Generated from config by `analystContract` (`apps/cli/src/adapters/analyst.ts`)         |
| Code shape, fact types, forbidden constructs, whole-number ranges, must beat the rule without it | Enforced by `code.ts` and `code-check.ts`  | Generated from `CODE_TYPES`, `FORBIDDEN_WORDS`, `CODE_LIMITS`; prose deleted            |
| `minConfidence` inclusive, `maxConfidence` exclusive, null = no condition                       | Typed API                                  | Output schema field descriptions; prose deleted                                         |
| How triage works, damage classes, the risk formula, what each input field means                 | Restates code the analyst cannot open      | Kept (condition B)                                                                      |
| Promote, demote, size budget, condition cautions                                                | Judgment                                   | Deleted: failed the prune rule in run 3 (2,134 B)                                       |
| Cut-off; scoring rule: one rule with no conditions whose code scores everything else            | Judgment                                   | Kept                                                                                    |
| Order demotions first, propose large moves, cite numbers in the rationale                      | Judgment                                   | Kept                                                                                    |

`data/skill.md` (956 B) was not ablated: since release v2 no daily case reaches the skill, and its
answers are cached. Two of its claims restate code and have drifted: "two crews can do roughly 20
jobs a day" (config and repair costs) and "emergency-route potholes never reach you" (the skill is
asked about all 144 situations, those included).

## 2. Pre-registered ablation

`apps/cli/src/ablation.ts`, committed before any replicate ran. One factory round, two tasks (from
release v1, and from no rules), three replicates per condition, each in its own process with a
fresh analyst cache; the skill's table comes from the shared cache, so conditions differ only in the
instructions. Graded by code only: the replay gate on ten improvement seeds decides adoption, and
the score is the cut in expected risk on five held-out seeds that never influence adoption.

Prune rule (`verdict`, tested in `apps/cli/tests/ablation.test.ts`): a condition's score is the mean
over tasks of the median held-out risk cut; any guardrail violation disqualifies it; the smallest
text within 1 point of the best is kept.

## 3. Scorecard

| Condition                  | Bytes | Run 1 | Run 2 | Run 3 |
| -------------------------- | ----- | ----- | ----- | ----- |
| A: full                    | 8,419 | 10.47 | 10.82 | 10.72 |
| B: domain only             | 3,612 | 4.18  | 3.38  |       |
| C: minimal                 | 325   | 2.71  | 0.46  |       |
| D: A without the heuristics | 6,285 |       |       | 11.05 |

Runs 1 and 2 keep A over B and C. Run 3 (A against D, pre-registered after run 2) keeps D, so
`data/analyst.md` is now D (`tools/ablation/analyst.scoring-only.md`): 9,981 B → 6,285 B, with the
contract generated from code on top.

Leak audit: every replicate made exactly one fresh analyst call (no cache hits) and no skill call,
and the instructions' SHA-256 matches its condition (`run-*.results.jsonl`). Guardrail violations
and broken code: none in any replicate.

## 4. What the text did

- The scoring-rule paragraph carries the result. In run 2, A proposed a scoring rule in all six
  replicates and every one was adopted; B and C never proposed one. From v1, B and C adopted none
  of their 24 proposals.
- Every rejection was a judgment the gate already catches: risk did not fall by 0.5%, or code did
  not beat the same rule without it. No mechanical failure (type errors, forbidden words, ranges,
  guardrail) occurred, so no new lint was added.
- The fixed-priority heuristics did not help: without them (D) the analyst still proposed the
  scoring rule in all six replicates, all adopted, and scored 0.33 above A.
- Not covered: later rounds, where a scoring rule is already in force. Each replicate is one round.
