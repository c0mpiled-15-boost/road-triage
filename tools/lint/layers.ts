/**
 * Single source of truth for the architecture. Dependencies point inward:
 *   domain ← sim, triage ← factory ← apps
 * Pure layers may not import any npm package or Node built-in, so they stay
 * runnable in tests, batch replays, the CLI and the browser alike (ports and adapters).
 */
export type LayerName = "domain" | "sim" | "triage" | "factory" | "cli" | "agent" | "web";

export interface Layer {
  readonly dir: `packages/${string}` | `apps/${string}`;
  readonly mayImport: ReadonlyArray<LayerName>;
  /** True when the layer may only import other workspace layers (no npm, no node:). */
  readonly pure: boolean;
}

export const layers: Readonly<Record<LayerName, Layer>> = {
  domain: { dir: "packages/domain", mayImport: [], pure: true },
  sim: { dir: "packages/sim", mayImport: ["domain"], pure: true },
  triage: { dir: "packages/triage", mayImport: ["domain"], pure: true },
  factory: { dir: "packages/factory", mayImport: ["domain", "sim", "triage"], pure: true },
  cli: { dir: "apps/cli", mayImport: ["domain", "sim", "triage", "factory"], pure: false },
  agent: {
    dir: "apps/agent",
    mayImport: ["domain", "sim", "triage", "factory", "cli"],
    pure: false,
  },
  web: {
    dir: "apps/web",
    mayImport: ["domain", "sim", "triage", "factory", "cli"],
    pure: false,
  },
};

export const WORKSPACE_SCOPE = "@road-triage/";

/** Test files inside pure layers may also use the test runner. */
export const TEST_ONLY_MODULES: ReadonlyArray<string> = ["vite-plus/test"];

/**
 * Framework and vendor SDKs live only in adapter code, so swapping them never touches the core.
 * Key = module prefix, value = path fragments where importing it is allowed.
 */
export const confinedModules = {
  "@mastra/": ["apps/agent/"],
  "@tanstack/": ["apps/web/"],
  openai: ["apps/cli/src/adapters/", "apps/agent/src/"],
} as const satisfies Readonly<Record<string, ReadonlyArray<string>>>;
