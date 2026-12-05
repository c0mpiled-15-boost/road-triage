# Right of Way (road-triage)

English | [日本語](README.ja.md)

**A Software Factory that helps Japanese city halls decide which road damage to fix first, and
turns every staff judgment into a better, verified rule for that town.**

Entry for c0mpiled-15 (theme: Software Factory).

## Why this exists

**Japan is shrinking, but its roads are not.** Rural towns are losing people, yet the roads stay,
and so do the potholes. In Japan, each municipality (about 1,700 city, town and village halls)
maintains its own local roads. When a road is damaged, residents call city hall, and city hall
must decide what to fix and explain when.

**Finding damage is being automated.** Residents report potholes from their phones, and cameras on
patrol cars detect cracks with AI. Reports now arrive faster than ever.

**Deciding is the bottleneck.** Someone still has to decide which report comes first, and those
people are disappearing:

- Municipal civil engineering staff fell from 123,761 in 1996 to 91,198 in 2024 (−26%).
- 440 municipalities, about one in four, have no technical staff at all.

Source: Ministry of Land, Infrastructure, Transport and Tourism (MLIT),
「人の群マネ」の推進について ("Promoting shared engineering staff across municipalities"),
Document 6 (June 2025), p.2. The government's answer is for neighbouring towns to share engineers.
Right of Way works on the other side: it makes each remaining engineer's judgment count for more.

**Deciding is also hard.** It is triage, like an emergency room: two repair crews a day cannot fix
everything. Every choice must be explained to residents who ask "when will my road be fixed?" And
the right rules differ by town: a snow-country city, a mountain village and a commuter suburb weigh
the same pothole differently.

## What we built

Right of Way does not ship one fixed ranking. It ships **rules that each town can grow**, and a
factory that improves them safely.

```
 every day                       when something goes wrong
 ─────────                       ─────────────────────────
 reports & detections            staff feedback  /  tickets raised by the app
        │                                   │
 safety guardrail (fixed)              sort the cause
        │                                   │
 approved rules ◀──────────┐       AI agent proposes a rule
        │                  │                │
 LLM judges the rest       │       replay the same month in code:
        │                  │       who gets fixed sooner, who waits longer
 today's crew plan         │                │
                           └──── section chief approves
```

1. **Triage every day.** A fixed safety guardrail comes first (potholes on emergency routes within
   24 hours). Then the rules the town has approved. An LLM judges only what no rule covers.
2. **Turn problems into tickets.** City staff can push back on a priority ("potholes in the north
   district always come last"), and the app raises tickets from data (a high-risk case waited too
   long, a deferred crack got worse). The factory first sorts the cause: missing input, wrong
   weighting, a delay outside the rules, or a rule that was fine. Only a weighting problem leads to
   a rule change. See [docs/requirements/factory-tickets.md](docs/requirements/factory-tickets.md)
   (Japanese).
3. **Test before anything changes.** An AI agent proposes a rule. Code, not a model, replays the
   same simulated month with and without it, and shows who gets fixed sooner and who waits longer.
   A rule that breaks the safety guardrail or fails to lower risk is rejected automatically.
4. **A person decides.** The section chief, the manager responsible for road maintenance, approves
   or rejects. Nothing reaches the street without approval, and every rule keeps its reason and
   evidence, so the town can explain each decision.

## What works today

| Part                                                                   | Status                                                                   | Where                                                                 |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| Daily triage and the factory loop (propose → replay → approve → adopt) | Working on a simulator: 200 road segments, 2 crews, 30 days              | `packages/`, `apps/cli`, `apps/agent` (Mastra)                        |
| Run report and dashboard                                               | Generated for every run; two sample runs are included                    | `docs/sample-run/`, `docs/sample-run-code/`                           |
| Rule versions: number, approver, effective date, rollback              | Working in the CLI, the Mastra workflow and the web desk                 | `data/releases.jsonl`                                                 |
| Rule code written by the analyst: word check, tsc, tests, replay       | Working; R009 (v2) scores what no rule covers, in place of the LLM skill | `apps/cli/src/adapters/code.ts`, `packages/factory/src/code-check.ts` |
| Staff feedback, per-town tickets and rule versions                     | Clickable mock (English / Japanese), not yet wired to the engine         | `mock/`                                                               |
| Feedback and app tickets as factory input                              | Designed, not yet implemented                                            | `docs/requirements/factory-tickets.md`                                |
| Pitch video                                                            | Prototype (Remotion)                                                     | `video/`                                                              |

In the sample run (4 rounds), expected risk on held-out scenarios fell from 13.10 to 11.68 (−11%)
with zero guardrail violations. In a second run on top of those rules, the analyst wrote rule code
that scores every case no rule covered, so the LLM skill was no longer asked: risk fell to 11.01
(−5.7%) and LLM-judged cases from 1,071 a month to 0. These are runs on a synthetic simulator, not
measured results.

## Try it

GitHub shows HTML files as source. Download them and open them in a browser.

- [docs/sample-run/dashboard.en.html](docs/sample-run/dashboard.en.html): one run, stage by stage,
  following a single damage from the LLM's decision to the rule that fixed it
- [docs/sample-run-code/dashboard.en.html](docs/sample-run-code/dashboard.en.html): the second
  run, where the rule that fixed it is code the analyst wrote
  ([report](docs/sample-run-code/report.html) shows the code)
- [mock/docs/index.html](mock/docs/index.html): what city staff and the section chief would click
- [docs/requirements/factory-loop.html](docs/requirements/factory-loop.html) (Japanese): how the app
  and the factory hand tickets, proposals and rule versions to each other, and what runs today
- To run the factory yourself, see [Run it](#run-it) (needs an OpenAI API key)

## The loop

A triage system for road-damage detections that compiles judgments into rules: an LLM judges what
no rule covers, an analyst model proposes rules from simulated outcomes, code replays each proposal
on fixed seeds, and a person approves it.

```
detections ──dedupe──▶ guardrail ──▶ compiled rules ──▶ LLM skill (the rest) ──▶ crew plan
                                          ▲
        analyst proposes rules ──▶ replay gate (code) ──▶ person approves ──┘
```

1. **Skill** (`gpt-6-luna`, OpenAI Decisions API): judges every situation (damage class × emergency
   route × school × traffic × confidence band, 144 in total) in one request. Each answer is a
   probability over five urgency levels; priority is the expected level and the deadline is the most
   likely level. Answers are cached, so replays are deterministic.
2. **Analyst** (`gpt-6.2-sol`, Responses API structured outputs, zod-validated): reads tables the
   code aggregates (outcomes per situation, repair rate per priority band, what crews found per
   detector confidence band, earlier proposals and their replay results) and proposes up to five
   `when → then` rules with a rationale. Until one is in force, the first is a scoring rule: no
   conditions, so it takes every case no other rule matches, and a TypeScript
   `function decide(facts)` that computes the priority and deadline case by case from class,
   traffic, school, confidence and detection count. Other rules carry code only where one fixed
   `then` cannot fit their group. What the gate enforces is appended to its instructions,
   generated from the code that enforces it; the rest of `data/analyst.md` is what survived a
   pre-registered ablation ([docs/ablation/](docs/ablation/README.md)).
3. **Gate** (code, not a model): checks generated code before it ever runs in a replay. The source
   may not use modules, host objects, clocks, randomness or loops; `tsc` type-checks it in strict
   mode against `CaseFacts`; then it runs on every kind of case its rule matches (up to 2,160) and
   must not throw, must give the same answer twice and must stay in range. It runs in an empty
   `node:vm` context that sees only a frozen copy of the facts and answers as JSON. Code that fails
   is rejected with the reason (`apps/cli/src/adapters/code.ts`,
   `packages/factory/src/code-check.ts`). The gate then replays the same ten improvement seeds
   with and without the rule, and for new code also with the same rule minus its code.
   It passes only if expected risk drops by at least 0.5% (and, for new code, by 0.5% against the
   rule without it, so code has to earn its place) and the emergency-route pothole guardrail
   (24 h) is never violated. It also compares the two replays damage by damage (the seed fixes
   which damage appears, whatever the rules) and counts the damage repaired sooner and later, with
   the moves that put the most risk at stake as examples.
4. **Approval**: `y/N` in the terminal, or `--auto-approve`. The reviewer reads the code, if any,
   and sees the risk change and
   who gets fixed sooner and who waits longer, e.g.
   `later  transverse crack (D10), near a school, traffic class 2, appeared day 16 (seed 1): repaired day 17 → day 30, a pothole (D40) by then`.
5. **Release**: the rules in force after an approval become the next version in
   `data/releases.jsonl`, with the approver, the release time, the date it takes effect (the next
   morning, so the day's crew plan stands) and the rule ids it adds and drops. `data/rules.json` is
   written from the latest version. A rollback releases an earlier version's rules as a new
   version; history is never rewritten.
6. **Report**: every figure is measured on five held-out seeds that never influence adoption.

## Run it

```sh
pnpm install
echo 'OPEN_AI_API_KEY=sk-...' > .env              # gitignored; OPEN_AI_SERVICE_ACCOUNT or OPENAI_API_KEY also work
pnpm factory --rounds 4                           # asks y/N for each rule that passes the gate
pnpm factory --rounds 4 --auto-approve --fresh    # start from no rules, approve automatically
node apps/cli/src/cli.ts releases                 # v1 ... +R002 ... (6 rules) / v2 ... +R009 (7 rules)
node apps/cli/src/cli.ts rollback 1               # put v1's rules back in force as the next version
```

Each run writes `runs/<run-id>/`:

- `report.html`: charts by round, adopted rules with rationale and replay evidence, rejected proposals
- `dashboard.html` (Japanese) and `dashboard.en.html` (English): the pipeline as a diagram; one damage followed from the LLM skill's
  decision, through the rule that fixed it, to the re-test on the same seed; what a road-damage
  detector reports for each damage class (with dataset photos), one simulated day under no rules and under the final
  rules with the reason for every decision, and each round's proposals with their replay results
- `rounds.jsonl` and `round-N/` snapshots (`rules.json`, `metrics.json`, `skill.md`)

`node apps/cli/src/cli.ts dashboard <run-id>` rebuilds both dashboards for an earlier run from its
`rounds.jsonl`; skill answers come from `runs/cache/`. The photos are four images from RDD2022
(Japan), CC BY-SA 4.0; see `data/rdd2022/README.md`. road-triage does not process them: the detector
is simulated.

A sample run (4 rounds, `--auto-approve --fresh`) is in `docs/sample-run/`. On its held-out seeds,
expected risk fell every round, from 13.10 to 11.68 (−11%), and the share of cases decided by rules
rose from 2.3% to 16.4%, with zero guardrail violations. The model calls cost under $0.10 when they
were first made; the sample was regenerated from the cache, so its report shows $0. Over the ten
improvement seeds, each adopted rule moved 166–610 repairs earlier, by 8.6–11.4 days on average,
and 450–1,006 later, by 3.0–5.9 days. One run on the simulator, not a measured result.

A second sample (3 rounds from those rules, `--auto-approve`) is in `docs/sample-run-code/`. In
round 1 the analyst read how often each detector confidence band turned out false and how severe
the real damage was, and wrote R009: no conditions, and code that scores each remaining case by
probability of real damage × severity × class risk × traffic × school. It beat the same rule
without code and the LLM skill in replay (115.81 → 108.95 on the improvement seeds). On held-out
seeds risk fell from 11.68 to 11.01 (−5.7%), cases decided by rules rose from 16.4% to 100%, and
the LLM skill judged none. It is release v2 in `data/releases.jsonl`. Rounds 2 and 3 adopted
nothing.

The staff desk in `apps/web` shows the road triage screen from the mock. Its server judges the
simulated day (day 15, the dashboard's seed) with the newest release in `data/releases.jsonl` and
compares it with the release before; no factory run is needed. Until the desk calls an LLM, cases
no rule covers get the CLI's fallback judgement (priority 50, 168 h).

Its review page (改善案レビュー) drives the Mastra workflow below over HTTP
(`ROAD_TRIAGE_FACTORY_URL`, default `http://localhost:4111`): it starts a round, shows the rules
that passed the replay gate with their evidence and generated code, and a person adopts or declines
them. An adoption is released as the next version, and the desk judges the day with it at once.
Rounds waiting for a decision are stored in `runs/mastra.db`, so they survive a restart of the
factory. The notices page (更新通知) puts an earlier version's rules back in force as a new version,
the same rollback as the CLI's.

```sh
pnpm --filter @road-triage/agent dev   # the factory, http://localhost:4111
pnpm --filter @road-triage/web dev     # http://localhost:3000
```

The same round also runs as a Mastra workflow, `factory-round`: analyze → replay → approve → adopt.

```sh
pnpm --filter @road-triage/agent dev              # Mastra Studio at http://localhost:4111
```

The approve step suspends with the rules that passed the gate. Resume it in Studio with
`{"adopt": ["R010"]}` (or `[]`) to release the chosen rules as the next version; the adopt step then
reports the version, the date it takes effect and the change on the held-out seeds. Unlike the CLI,
the workflow replays each proposal as if every earlier passing proposal were adopted, and it does
not carry rejected proposals between runs.

`data/rules.json` holds the rules in force, written from the latest version in
`data/releases.jsonl`. Every model call is logged to `runs/llm.jsonl` and cached under
`runs/cache/`. Models, seeds, simulator load and the gate margin are in `data/config.json`; the
skill and analyst prompts are `data/skill.md` and `data/analyst.md`.

## Architecture

Dependencies point inward. The single source of truth is `tools/lint/layers.ts`.

```
packages/domain   rules, decisions, metrics, situations (pure TypeScript, no dependencies)
packages/sim      synthetic road network, deterioration, noisy detection stream (pure)
packages/triage   dedupe → guardrail → compiled rules → LLM skill port → crew plan (pure)
packages/factory  episode runner, replay gate, improvement loop, analyst/approval ports (pure)
apps/cli          adapters: OpenAI skill and analyst, terminal approval, file store, HTML report
apps/agent        Mastra workflow for one factory round, reusing the CLI's adapters
apps/web          staff desk (TanStack Start): the day's crew plan under the newest release
```

- Pure layers import only inner workspace layers: no npm packages, no `node:` built-ins.
- `@mastra/*` and `openai` are confined to adapter directories.
- `architecture/layer-imports` (oxlint plugin in `tools/lint/architecture.ts`) enforces both in `vp check`.
- `tools/guards/languages.test.ts` fails if any non-TypeScript source file appears.
- The simulator splits randomness into per-damage streams, so two rule sets replayed on one seed
  face the same damage and detector noise (common random numbers).

```sh
pnpm exec vp check   # format, lint (including architecture), type check
pnpm exec vp test    # unit tests, lint-rule tests, language guard
```

## Caveats

- Everything runs on a synthetic simulator. Unit repair costs use the MLIT reference figures cited in
  `packages/sim/src/costs.ts`; damage, deterioration, detection noise and risk are modelled, not
  measured. Nothing here has been validated with a real municipality.
- Analyst output differs between runs, so the rules adopted and the size of the improvement vary.
- Token prices in `data/config.json` are reference values from third-party pricing pages, used only
  to estimate API spend in the report.
