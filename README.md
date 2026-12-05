# Right of Way (road-triage)

English | [日本語](README.ja.md)

**Right of Way helps municipal road crews in Japan decide which repair comes first.** Staff can flag a priority that looks wrong and explain what they saw. The software factory tests a rule change, then shows a supervisor which repairs would happen sooner and which would take longer.

**[Watch the demo video on YouTube](https://youtu.be/SiAPm8_lKYo)**

## Why this exists

A bus driver and a resident report the same widening crack near the station. A patrol crew spots a pothole elsewhere. The road office has three reports, two repair sites, and one decision about where to send a crew first.

Japan has about 1,700 municipalities responsible for local roads. From 1996 to 2024, staffing in municipal civil engineering departments fell by 26%, from 123,761 to 91,198. In 2024, 440 municipalities had no civil or architectural engineers on staff. [Ministry staffing survey, p. 2 (PDF)](https://www.mlit.go.jp/sogoseisaku/maintenance/_pdf/gunmane_kentou_keikaku07_06.pdf#page=2)

A mountain village and a commuter suburb may have good reasons to rank the same pothole differently. Right of Way tests those local judgments against a month of simulated repairs. We built it for the c0mpiled-15 Software Factory challenge, answering Y Combinator’s Request for Startups **AI for Local Governments**. The factory touches all eight lifecycle stages the theme lists: five run on their own, code review ends with a supervisor’s approval, and operations and maintenance are partly covered. [The eight stages](#how-the-factory-covers-the-eight-lifecycle-stages)

## Try it

For a quick tour, open the [demo site](https://c0mpiled-15-boost.github.io/road-triage/) on GitHub Pages. The [desk sandbox](https://c0mpiled-15-boost.github.io/road-triage/docs/sandbox/) is a read-only snapshot of the current app, and the [English sample dashboard](https://c0mpiled-15-boost.github.io/road-triage/docs/sample-run/dashboard.en.html) walks through a factory run. Pick a repair to see how its scheduled date changes under a proposed rule.

To run the staff desk locally, use Node.js 24 or later and pnpm. From the repository root, run the following commands. Live model calls require an OpenAI API key.

```sh
pnpm install
pnpm run dev
```

| To try this              | Start here                                                                                                                                      |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Read a resident’s report | Open the [staff desk](http://localhost:3000/) and select the **08:42 call from the bus driver**.                                                |
| Submit a road photo      | Open the [resident form](http://localhost:3000/report), select a location, and describe the damage.                                             |
| Triage the reports       | Open **Today’s dispatch** and select **Triage**. A vision model reads each photo, groups reports of the same damage into cases, and ranks them. |
| Question a priority      | On **Today’s dispatch**, select **Dispute this decision** on a case and explain why its priority should change.                                 |
| Follow up on a ticket    | Open **Tickets** to read the factory’s decision and its reasoning.                                                                              |
| Review a rule change     | Open **Factory review** to see which cases move and choose which changes to approve.                                                            |
| Roll back a release      | Open **Release updates** and select **Restore these rules** on an earlier version.                                                              |
| Plan for a hard month    | Open **Operating conditions**, enter crews, damage rate, and dates, then select **Save and run a factory round**.                               |

The [bilingual design mock](https://c0mpiled-15-boost.github.io/road-triage/mock/docs/index.html), from before tickets and operating conditions, lets you explore the staff and supervisor roles in English or Japanese. The [demo video](https://youtu.be/SiAPm8_lKYo) shows the workflow; its source is in [video/](video/) (Remotion).

## How staff feedback changes the repair plan

### 1. Rank today’s repairs

The simulator groups duplicate detections into cases. A fixed safety rule gives potholes on emergency routes a 24-hour deadline. Other cases go through the approved rules, then to the model for a priority and deadline if no rule matches.

### 2. Investigate a ticket

Staff can question a priority or report what a crew found. The ticket records the original decision, rule version, and facts available at the time. These include road damage, traffic, school proximity, and detection confidence.

Filing a ticket starts a review if the factory is online and idle. Otherwise, the ticket stays available for a later round. The analyst gives staff a reason for each verdict.

| Verdict                   | What it means for the case                                          |
| ------------------------- | ------------------------------------------------------------------- |
| A · Missing information   | The original report lacked facts needed to set a priority.          |
| B · Scoring problem       | The analyst proposes a rule and links it to this ticket.            |
| C · Outside delay         | Something outside the scoring rules held up the repair.             |
| D · Keep the current rule | The original priority stands, or no proposed change passed testing. |

A ticket that records why work stood still (an inquiry to another office, an order, or a contractor) is C by code. A B ticket becomes D if no proposal cites it or if every linked proposal fails replay. Staff can see the replay figures when a proposal fails. If a supervisor adopts a linked rule, the ticket records its release version. [Eight tickets from live rounds](docs/sample-tickets/)

Each factory round also files its own tickets from the simulated month: high-risk cases that waited past their deadline or among the longest, and cracks that became potholes while waiting. A round that ends with unread tickets starts another, and a monthly review starts one on a set day. Tickets about one district repeatedly waiting longer remain part of the proposed design, since the simulator has no districts. [Ticket design (Japanese)](docs/requirements/factory-tickets.md) · [Workflow (Japanese)](docs/requirements/factory-loop.html)

### 3. Test the change

The factory runs the same simulated month twice, once with the current rules and once with the proposed change. It repeats the comparison across ten scenarios. A proposal must reduce expected risk by at least 0.5% and meet the 24-hour safety deadline.

### 4. Review who waits longer

In one replay, a crack appeared near a school on day 16. The proposed change moved its repair from day 17 to day 30. By then, the crack had become a pothole.

The supervisor sees cases like this alongside the overall risk estimate. They can approve or decline each passing proposal while the desk continues using the current rules.

### 5. Release the approved rules

A new version takes effect the next morning. The release records who approved it and which rules changed. The desk can preview the effect immediately.

The factory evaluates the result on five scenarios held back from rule selection. If the team needs to roll back, it reissues the earlier rules as a new version. A supervisor can also enter operating conditions for a period, such as one crew and three times the usual damage during a thaw. The factory plans a round under them, and a rule adopted from it applies only for that period. [Release history](data/releases.jsonl) · [Latest rules](data/rules.json)

## How the factory covers the eight lifecycle stages

The c0mpiled-15 theme lists eight stages of the software development lifecycle. This factory produces triage rules, not app code. Each rule is a `when → then` pair, with a TypeScript `decide(facts)` function when one fixed answer is not enough.

| Stage                        | Who                                                 | What happens                                                                                                                                                                                                                                                                                                                             | Where                                                                                                    |
| ---------------------------- | --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Specification & Requirements | Automatic, with input from staff and the supervisor | Staff file tickets, and each round raises its own for long waits and for cracks that became potholes. The analyst sorts each ticket into A–D. Code makes a ticket with a recorded hold C, and a B ticket without a citing proposal D. A supervisor can set operating conditions for a period.                                            | `apps/web/src/tickets/`, `packages/factory/src/auto-tickets.ts`, `packages/factory/src/tickets.ts`       |
| Architecture & Design        | Automatic                                           | The analyst reads summary tables that code computes from the simulated month. It proposes `when → then` rules and cites the tickets behind them. The fixed safety rule always comes first, approved rules next, and the model judges the rest.                                                                                           | `data/analyst.md`, `apps/cli/src/adapters/analyst.ts`                                                    |
| Code Generation & AI Agents  | Automatic                                           | The analyst writes `decide(facts)` for rules that one fixed answer cannot cover. A Mastra workflow runs each round: analyze, replay, approve, adopt.                                                                                                                                                                                     | `apps/cli/src/adapters/code.ts`, `apps/agent/src/mastra/workflows/factory-round.ts`                      |
| Testing & QA                 | Automatic                                           | `tsc` checks each function against `CaseFacts`, and up to 2,160 inputs test it for errors, repeatability, and valid output. Ten replayed months must show at least 0.5% less expected risk and no missed 24-hour safety deadlines. New code must also beat the same rule without it.                                                     | `packages/factory/src/code-check.ts`, `packages/factory/src/gate.ts`                                     |
| Code Review & Security       | Code, then a person                                 | Generated code may not use modules, host objects, clocks, randomness, or loops. It runs in an empty `node:vm` context that sees only a frozen copy of the facts. The supervisor reads the code and the repairs that would move earlier or wait longer, then adopts or declines.                                                          | `apps/cli/src/adapters/code.ts`, `apps/web/src/routes/_desk/review.tsx`                                  |
| Deployment & Infrastructure  | Automatic after approval                            | Each adoption becomes a version in an append-only log, with its approver and an effective date of the next morning. A period release ends on its own. Pending approvals survive a restart in LibSQL. The app and factory run locally, with no cloud deployment. GitHub Actions runs the checks and tests on every push and pull request. | `data/releases.jsonl`, `packages/factory/src/release.ts`, `apps/agent/src/mastra/index.ts`               |
| Operations & Monitoring      | Partly                                              | The desk reads report photos and ranks cases with the release in force. Each round raises tickets for long waits and worsening cracks. Five held-out scenarios score each adoption, and every model call is logged with its cost. Not built: district-bias tickets and real repair outcomes (the factory learns from simulation only).   | `apps/web/src/triage-run/`, `packages/factory/src/auto-tickets.ts`, `runs/llm.jsonl`                     |
| Maintenance & Migration      | Partly                                              | Follow-up and monthly rounds revisit the rules. A rollback reissues earlier rules as a new version. Tickets filed before a field existed are read with its default. Not built: separate versions per municipality (mock only) and automatic doc updates.                                                                                 | `apps/agent/src/mastra/rounds.ts`, `packages/factory/src/release.ts`, `apps/cli/src/adapters/tickets.ts` |

## Simulation results

The simulator follows **two crews repairing 200 road segments over 30 days**. Expected risk is the predicted number of accidents plus complaints. The figures below come from the five held-out scenarios.

| Rule set                       | Expected risk | Cases ranked by rules without model judgment |
| ------------------------------ | ------------: | -------------------------------------------: |
| Baseline                       |         13.10 |                                         2.3% |
| After four rounds of proposals |         11.68 |                                        16.4% |
| After adding scoring rule R009 |         11.01 |                                         100% |

In the first run, expected risk fell 11%, with zero safety deadline violations. Across the ten replay scenarios, each adopted rule brought 166–610 repairs forward and delayed 450–1,006 others. The repairs moved forward by 8.6–11.4 days on average, while delays averaged 3.0–5.9 days. [First run](docs/sample-run/)

In the second run, R009 cut held-out risk by another 5.7%. Monthly cases needing model judgment fell from 1,071 to zero. R009 shipped in version 2, and the next two rounds produced no further adoptions. [Second run](docs/sample-run-code/) · [English dashboard](docs/sample-run-code/dashboard.en.html) · [Generated rule and replay results](docs/sample-run-code/report.html)

These results come from simulation and still need validation with a municipality. The model uses reference repair costs from Japan’s infrastructure ministry. [Cost assumptions](packages/sim/src/costs.ts) · [Simulation settings](data/config.json)

## Run the factory

Set `OPEN_AI_API_KEY` in your environment or the repository’s gitignored `.env` file. The CLI also accepts `OPEN_AI_SERVICE_ACCOUNT` or `OPENAI_API_KEY`.

```sh
pnpm factory --rounds 4                          # Review passing rules in the terminal
pnpm factory --rounds 4 --auto-approve --fresh   # Start fresh and approve automatically
node apps/cli/src/cli.ts releases                # List released versions
node apps/cli/src/cli.ts rollback 1              # Reissue version 1
```

Each run saves an HTML report, bilingual dashboards, and a round log in `runs/<run-id>/`. The same directory holds snapshots of the rules, metrics, and skill prompt. To rebuild a saved dashboard, run `node apps/cli/src/cli.ts dashboard <run-id>`.

<details>
<summary>Running the desk and Mastra Studio separately</summary>

Run these commands in separate terminals. The desk connects to the factory at `http://localhost:4111` by default. Set `ROAD_TRIAGE_FACTORY_URL` to change the address.

```sh
pnpm --filter @road-triage/web dev
pnpm --filter @road-triage/agent dev
```

In [Mastra Studio](http://localhost:4111/), open `factory-round` to follow a proposal from analysis through approval. At the approval step, resume with the IDs you want to adopt, such as `{"adopt":["R010"]}`. Use `{"adopt":[]}` to decline all proposals.

Pending decisions survive a restart in `runs/mastra.db`. Within a round, replay assumes earlier passing proposals will be adopted. The CLI also carries rejected proposals forward between rounds.

</details>

<details>
<summary>How the model scores cases and how the factory checks generated code</summary>

The triage skill asks `gpt-6-luna` to assess 144 combinations in one Decisions API request. Inputs cover damage type, emergency routes, school proximity, traffic, and detection confidence. Across five urgency levels, the expected urgency sets priority and the most likely level sets the deadline. [Triage skill](data/skill.md)

The analyst uses `gpt-6.2-sol` through the Responses API to review repair rates, field outcomes, and previous proposals. It can propose up to five rules with reasons, and Zod validates the response. A general scoring rule can implement `decide(facts)` in TypeScript for cases that specific rules miss. [Analyst instructions](data/analyst.md) · [Study of which instructions helped](docs/ablation/README.md)

The checker type-checks each generated function against `CaseFacts` and tests up to 2,160 matching inputs for errors, repeatability, and valid output. It runs the function with frozen inputs and restricts loops, clocks, randomness, modules, and host objects. The code must also reduce risk by at least 0.5% compared with the same rule without its function. [Code checks](packages/factory/src/code-check.ts) · [CLI adapter](apps/cli/src/adapters/code.ts)

The desk’s simulation view compares day 15 under the release in force and the one before it. It reuses cached model judgments for cases outside the rules. A missing answer defaults to priority 50 and a 168-hour deadline.

Model calls are logged in `runs/llm.jsonl`, and responses are cached in `runs/cache/`. The first run’s model calls cost an estimated $0.10 or less. Rebuilding the report from the cache incurred no additional model charges.

</details>

## Architecture

| Directory          | Responsibility                                                                                             |
| ------------------ | ---------------------------------------------------------------------------------------------------------- |
| `packages/domain`  | Case types, rules, decisions, and metrics                                                                  |
| `packages/sim`     | Road network, deterioration, and detection noise                                                           |
| `packages/triage`  | Duplicate reports, safety checks, rule matching, and crew planning                                         |
| `packages/factory` | Simulation, replay, rule approval, ticket verdicts, app-raised tickets, releases, and operating conditions |
| `apps/cli`         | Model adapters (triage skill, analyst, photo reading), terminal review, storage, and reports               |
| `apps/agent`       | Mastra workflow for a factory round, plus follow-up and monthly rounds                                     |
| `apps/web`         | Resident form and municipal staff desk, built with TanStack Start                                          |

The core packages use TypeScript. Repository checks enforce import boundaries and source languages. [Layer definitions](tools/lint/layers.ts) · [Import checks](tools/lint/architecture.ts) · [Language guard](tools/guards/languages.test.ts)

Each road defect has its own random stream, so replay can hold damage and detection noise constant across rule changes. Four road photos from Japan’s RDD2022 dataset illustrate the damage types. [Image credits and license](data/rdd2022/README.md)

```sh
pnpm exec vp check   # Format, lint, architecture, and type checks
pnpm exec vp test    # Unit tests and repository checks
```

GitHub Actions runs both on every push to `main` and every pull request. [Workflow](.github/workflows/ci.yaml)

## License

MIT. [License](LICENSE.md)

The four RDD2022 road photos and their annotations in `data/rdd2022/`, including the copies embedded in generated dashboards, are CC BY-SA 4.0 instead. [Attribution](data/rdd2022/README.md)
