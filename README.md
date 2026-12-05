# road-triage

c0mpiled-15 (theme: Software Factory) entry. A triage system for road-damage detections that
compiles staff judgments and simulated outcomes into rules, then verifies each new rule by replay
before a person approves it.

## Architecture

Dependencies point inward. The single source of truth is `tools/lint/layers.ts`.

```
packages/domain   rules, decisions, metrics (pure TypeScript, no dependencies)
packages/sim      synthetic road network, deterioration, noisy detection stream (pure)
packages/triage   dedupe → guardrail → compiled rules → LLM skill port → crew plan (pure)
packages/factory  episode runner, replay gate, improvement loop, analyst/approval ports (pure)
apps/cli          adapters: LLM, files, report (planned)
apps/agent        Mastra adapter (optional)
```

- Pure layers import only inner workspace layers: no npm packages, no `node:` built-ins.
- `@mastra/*` and `openai` are confined to adapter directories.
- `architecture/layer-imports` (oxlint plugin in `tools/lint/architecture.ts`) enforces both in `vp check`.
- `tools/guards/languages.test.ts` fails if any non-TypeScript source file appears.

## Commands

```sh
pnpm install
pnpm exec vp check   # format, lint (including architecture), type check
pnpm exec vp test    # unit tests, lint-rule tests, language guard
```

All figures in the simulator are synthetic or taken from public sources cited in code comments.
Nothing here has been validated with a real municipality.
