# Right of Way (road-triage)

English | [日本語](README.ja.md)

**Right of Way helps municipal road crews in Japan decide which repairs to tackle first.** Its software factory tests proposed changes to the dispatch rules and shows the road maintenance supervisor which repairs would happen sooner and which would have to wait. The supervisor decides whether to adopt the change.

Built for the Software Factory challenge at c0mpiled-15.

## Why this exists

A bus driver calls to say a crack near the station has widened. A resident follows up about the same spot. A patrol crew finds a pothole at another intersection. The road maintenance office has three reports, two locations, and a decision to make about where to send a crew. When the resident calls back, someone needs to explain the plan.

Japan has about 1,700 municipalities responsible for local roads. As rural populations decline, towns still have roads to maintain. Municipal civil engineering departments had 91,198 staff in 2024, down 26% from 123,761 in 1996. In the same 2024 survey, 440 municipalities had no civil or architectural engineers on staff. Japan’s infrastructure ministry has proposed sharing engineering expertise across municipalities. [MLIT staffing figures and proposal, June 2025, PDF p. 2](https://www.mlit.go.jp/sogoseisaku/maintenance/_pdf/gunmane_kentou_keikaku07_06.pdf#page=2)

Phone reports, resident apps, and patrol cameras can help staff find damage. The harder question is which repair can wait. A mountain village and a commuter suburb may have good reasons to rank the same pothole differently.

## What we built

The **staff desk** handles reports and shows the day’s repair priorities. The **factory** works in the background when a review round runs. It proposes a change, replays the same month under both sets of rules, and sends passing proposals to the supervisor for review. The desk can keep using the current rules while a proposal awaits a decision.

```text
Resident reports and patrol detections
                  ↓
          Municipal staff desk
        Which repair comes first?
                  ↓
       Current rules → crew plan

Factory review round
  → Analyst proposes a rule
  → Replay compares repair dates and risk
  → Supervisor reviews the trade-offs
  → Approved rules become a new version for the desk
```

## What works today

| Where                | What you can do                                                                                                                                                      |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Resident report form | Submit a road photo, select a location, and describe the damage.                                                                                                     |
| Staff desk           | Record calls, read incoming reports, run photo triage, and see the repair order. A separate simulation view compares two rule versions on the same day.              |
| Factory review       | Start a Mastra workflow, inspect proposals that pass replay, and choose which rules to release. Pending decisions survive a server restart.                          |
| Release updates      | See what changed, who approved it, and when it takes effect. Restore an earlier rule set by issuing a new version.                                                   |
| Tickets              | Flag a case on 今日の対応 (「この判断は違う」) or report what a crew found. Filing a ticket starts a factory round, and the verdict comes back on the チケット page. |
| Bilingual mock       | Try the proposed workflow for linking calls to cases, assigning crews, and turning staff feedback into a municipality-specific improvement ticket.                   |

Tickets connect the desk to the factory. A ticket keeps the facts triage had when it decided: damage, road, school proximity, traffic, detection confidence, the decision, and the rule version. The analyst sorts each ticket into missing information (A), a problem with the scoring rules (B), a delay outside those rules (C), or a decision that still makes sense (D), and writes the reason for the staff member. Only a scoring problem leads to a rule change. Code enforces the rest. A B verdict that no proposed rule cites becomes D. If every rule citing a ticket fails replay, the ticket becomes D with the replay figures. When a supervisor adopts a citing rule, the ticket records the version that answered it. Tickets the app raises on its own, such as long waits or a district left behind, are still a design. A round also starts from the desk, the CLI, or Mastra Studio. [Ticket design (Japanese)](docs/requirements/factory-tickets.md) · [App and factory workflow (Japanese)](docs/requirements/factory-loop.html)

## Try it

Use Node.js 24 or later and pnpm. Run these commands from the repository root.

```sh
pnpm install
pnpm run dev
```

Open the staff desk at [localhost:3000](http://localhost:3000/). Select the **08:42 call from the bus driver** to see the original report. Residents can submit a photo at [/report](http://localhost:3000/report). To inspect a proposed rule change, open **改善案レビュー (Factory review)** in the sidebar. The same workflow is available in [Mastra Studio](http://localhost:4111/). Live model calls require an OpenAI API key.

To explore a completed run without starting a server, download the HTML files and open them in a browser.

- Follow one repair from its initial priority to its revised repair date in the [first simulation dashboard](docs/sample-run/dashboard.en.html).
- Inspect the rule the analyst wrote and its replay results in the [second dashboard](docs/sample-run-code/dashboard.en.html) and [code report](docs/sample-run-code/report.html).
- Try the staff and supervisor roles in the [English/Japanese mock](mock/docs/index.html). The [pitch video prototype](video/) uses Remotion.

## The loop

1. **Rank the cases.** The simulator merges duplicate detections. A fixed safety rule gives potholes on emergency routes a 24-hour deadline. Approved rules handle matching cases. For the rest, the triage skill uses `gpt-6-luna` through the OpenAI Decisions API. In one request, the model assesses 144 combinations of damage type, emergency-route status, school proximity, traffic, and detection confidence. It returns probabilities for five urgency levels. The expected urgency determines priority, and the most likely level determines the deadline. Caching these answers makes replays repeatable.
2. **Propose a change.** The analyst (`gpt-6.2-sol`) reviews repair rates, field outcomes by detection confidence, and the results of previous proposals. It uses the Responses API to propose up to five rules per round, each with a rationale. Zod validates the structured output. Until a general scoring rule is in place, the analyst is asked to propose one that implements `decide(facts)` in TypeScript for cases left over after more specific rules run. Other rules can use a fixed priority and deadline. The analyst instructions incorporate the criteria enforced by the code and the findings of a [preregistered study of which instructions helped](docs/ablation/README.md).
3. **Check the code and replay the month.** The code checker restricts access to modules, host objects, clocks, randomness, and loops. It type-checks generated code against `CaseFacts` in strict mode and tests up to 2,160 matching inputs for exceptions, repeatability, and valid outputs. It runs the code in a `node:vm` context with a frozen copy of the case facts. The replay then compares the proposed rule with the current rules across the same ten simulation seeds. A proposal must lower expected risk by at least 0.5% and preserve the 24-hour safety deadline. Generated code must also beat the same rule with its code removed by at least 0.5%. [Code checks](packages/factory/src/code-check.ts) · [CLI adapter](apps/cli/src/adapters/code.ts)
4. **Review the trade-offs.** The supervisor sees the change in risk, the number of repairs brought forward or delayed, and examples of the individual cases. In one replay, a crack near a school appeared on day 16. Changing the rule pushed its repair from day 17 to day 30, by which time it had become a pothole. The reviewer can adopt a proposal or decline it. The CLI also supports automatic approval for experiments.
5. **Release and evaluate.** Each approved version records the approver, release time, effective date, and rule IDs added or removed. Its effective date is the next morning. The staff desk’s simulation preview can already show its effect on the day’s plan. A rollback issues an earlier rule set under a new version number, preserving the history. Five separate, held-out seeds measure the result after selection. [Release history](data/releases.jsonl) · [Latest rule set](data/rules.json)

## Simulation results

The simulator models **200 road segments, two crews, and 30 days**. Expected risk is the modeled number of accidents plus complaints. The following figures come from held-out scenarios.

| Rule set                                      | Expected risk | Cases handled by the safety rule or approved rules |
| --------------------------------------------- | ------------: | -------------------------------------------------: |
| Baseline                                      |         13.10 |                                               2.3% |
| After four rounds of rule proposals           |         11.68 |                                              16.4% |
| After adding the generated scoring rule, R009 |         11.01 |                                               100% |

In the first run, expected risk fell by 11%, with zero safety deadline violations. On the ten seeds used for replay, each adopted rule brought 166–610 repairs forward by an average of 8.6–11.4 days. It also delayed 450–1,006 repairs by an average of 3.0–5.9 days. Those delays are part of the evidence the supervisor sees. The original model calls cost an estimated $0.10 or less. Regenerating the report from the cache incurred no additional model charges. [First run](docs/sample-run/)

In the second run, the analyst wrote R009 to score the remaining cases using detection confidence, repeated detections, damage type, traffic, and school proximity. On the improvement seeds, expected risk fell from 115.81 to 108.95. On the held-out seeds it fell a further 5.7%, and the number of cases requiring the LLM skill dropped from 1,071 per month to zero. R009 shipped in version 2. The next two rounds produced no further adoptions. [Second run](docs/sample-run-code/)

## Run it

For live model calls, set `OPEN_AI_API_KEY` in your environment or the repository’s gitignored `.env` file. The CLI also accepts `OPEN_AI_SERVICE_ACCOUNT` or `OPENAI_API_KEY`.

```sh
pnpm factory --rounds 4                          # Review each passing rule in the terminal
pnpm factory --rounds 4 --auto-approve --fresh   # Start with no rules and approve automatically
node apps/cli/src/cli.ts releases                # List released versions
node apps/cli/src/cli.ts rollback 1              # Reissue version 1 as a new version
```

Each run writes an HTML report, English and Japanese dashboards, a `rounds.jsonl` log, and per-round snapshots of the rules, metrics, and skill prompt to `runs/<run-id>/`. To rebuild the dashboards for a saved run, use `node apps/cli/src/cli.ts dashboard <run-id>`. Model calls are logged in `runs/llm.jsonl`, and cached responses live in `runs/cache/`. The simulator’s four Japanese road photos come from RDD2022 and illustrate the damage classes. [Image credits and license](data/rdd2022/README.md)

The staff desk compares day 15 of a held-out scenario under the latest and previous releases. For cases outside the rules, it looks up the factory’s cached skill judgments. If an answer is missing, it uses priority 50 and a 168-hour deadline. You can open this comparison without running a new factory round.

To run the services separately, use `pnpm --filter @road-triage/web dev` for the desk and `pnpm --filter @road-triage/agent dev` for Studio. The desk connects to the factory over HTTP. Set `ROAD_TRIAGE_FACTORY_URL` to override its default of `http://localhost:4111`.

In Studio, the `factory-round` workflow runs **analyze → replay → approve → adopt**. At approval, resume with the selected rule IDs, for example `{"adopt":["R010"]}`, or use `{"adopt":[]}` to decline all proposals. Pending rounds are stored in `runs/mastra.db`. Within a round, the workflow tests each proposal assuming earlier passing proposals will be adopted. The CLI also carries rejected proposals forward between rounds.

## Architecture

| Directory          | Responsibility                                                                  |
| ------------------ | ------------------------------------------------------------------------------- |
| `packages/domain`  | Rules, decisions, metrics, and case types                                       |
| `packages/sim`     | Road network, deterioration, and noisy detections                               |
| `packages/triage`  | Deduplication, safety checks, rule matching, skill judgments, and crew planning |
| `packages/factory` | Simulation episodes, replay checks, and the proposal and approval loop          |
| `apps/cli`         | Model adapters, terminal approval, file storage, and reports                    |
| `apps/agent`       | Mastra workflow for one factory round, using the CLI adapters                   |
| `apps/web`         | Resident reporting and the municipal staff desk, built with TanStack Start      |

The core packages use TypeScript and depend only on inner workspace layers. The architecture lint rule checks import boundaries, including where Mastra and OpenAI can be imported. A separate guard checks source languages. The simulator gives each road defect its own random stream so the same seed produces the same damage and detection noise under different rules. [Layer definitions](tools/lint/layers.ts) · [Import checks](tools/lint/architecture.ts) · [Language guard](tools/guards/languages.test.ts)

```sh
pnpm exec vp check   # Format, lint, architecture, and type checks
pnpm exec vp test    # Unit tests and repository checks
```

## Caveats

The team has yet to validate these results with a municipality. The simulator uses reference repair costs from Japan’s infrastructure ministry and models deterioration, detection noise, and risk. The analyst can propose different rules on each run. API costs in reports are estimates based on the token prices in the project configuration. [Cost assumptions](packages/sim/src/costs.ts) · [Model and simulation settings](data/config.json) · [Skill prompt](data/skill.md) · [Analyst prompt](data/analyst.md)
