# road-triage

c0mpiled-15 (theme: Software Factory) entry. A triage system for road-damage detections that
compiles judgments into rules: an LLM judges what no rule covers, an analyst model proposes rules
from simulated outcomes, code replays each proposal on fixed seeds, and a person approves it.

## The loop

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
   code aggregates (outcomes per situation, repair rate per priority band, earlier proposals and their
   replay results) and proposes up to five `when → then` rules with a rationale.
3. **Gate** (code, not a model): replays the same ten improvement seeds with and without the rule.
   It passes only if expected risk drops by at least 0.5% and the emergency-route pothole guardrail
   (24 h) is never violated. It also compares the two replays damage by damage (the seed fixes
   which damage appears, whatever the rules) and counts the damage repaired sooner and later, with
   the moves that put the most risk at stake as examples.
4. **Approval**: `y/N` in the terminal, or `--auto-approve`. The reviewer sees the risk change and
   who gets fixed sooner and who waits longer, e.g.
   `later  transverse crack (D10), near a school, traffic class 2, appeared day 16 (seed 1): repaired day 17 → day 30, a pothole (D40) by then`.
5. **Report**: every figure is measured on five held-out seeds that never influence adoption.

## Run it

```sh
pnpm install
echo 'OPEN_AI_API_KEY=sk-...' > .env              # gitignored; OPEN_AI_SERVICE_ACCOUNT or OPENAI_API_KEY also work
pnpm factory --rounds 4                           # asks y/N for each rule that passes the gate
pnpm factory --rounds 4 --auto-approve --fresh    # start from no rules, approve automatically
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

The same round also runs as a Mastra workflow, `factory-round`: analyze → replay → approve → adopt.

```sh
pnpm --filter @road-triage/agent dev              # Mastra Studio at http://localhost:4111
```

The approve step suspends with the rules that passed the gate. Resume it in Studio with
`{"adopt": ["R010"]}` (or `[]`) to write the chosen rules to `data/rules.json`; the adopt step then
reports the change on the held-out seeds. Unlike the CLI, the workflow replays each proposal as if
every earlier passing proposal were adopted, and it does not carry rejected proposals between runs.

`data/rules.json` holds the rules in force. Every model call is logged to `runs/llm.jsonl` and
cached under `runs/cache/`. Models, seeds, simulator load and the gate margin are in
`data/config.json`; the skill and analyst prompts are `data/skill.md` and `data/analyst.md`.

## Architecture

Dependencies point inward. The single source of truth is `tools/lint/layers.ts`.

```
packages/domain   rules, decisions, metrics, situations (pure TypeScript, no dependencies)
packages/sim      synthetic road network, deterioration, noisy detection stream (pure)
packages/triage   dedupe → guardrail → compiled rules → LLM skill port → crew plan (pure)
packages/factory  episode runner, replay gate, improvement loop, analyst/approval ports (pure)
apps/cli          adapters: OpenAI skill and analyst, terminal approval, file store, HTML report
apps/agent        Mastra workflow for one factory round, reusing the CLI's adapters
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
