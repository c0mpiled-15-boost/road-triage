import { createServerFn } from "@tanstack/react-start";
import { buildDesk } from "./build.ts";
import type { DeskView } from "./build.ts";
import { deskInput, deskVersion } from "./files.ts";

/** Simulating the day twice takes a moment; recompute only when the config or a release changes. */
let cached: { readonly version: string; readonly view: Promise<DeskView> } | undefined;

/** Server only: the desk for the current data files. */
export function currentDesk(): Promise<DeskView> {
  const version = deskVersion();
  if (cached?.version !== version) {
    const view = buildDesk(deskInput());
    cached = { version, view };
    view.catch(() => {
      cached = undefined;
    });
  }
  return cached.view;
}

export const loadDesk = createServerFn({ method: "GET" }).handler(async (): Promise<DeskView> =>
  currentDesk(),
);
