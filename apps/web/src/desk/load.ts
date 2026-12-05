import { createServerFn } from "@tanstack/react-start";
import type { DeskView } from "./build.ts";

export const loadDesk = createServerFn({ method: "GET" }).handler(async (): Promise<DeskView> => {
  const { currentDesk } = await import("./current.ts");
  return currentDesk();
});

export const getReleases = createServerFn({ method: "GET" }).handler(async () => {
  const { loadReleaseSummaries } = await import("./files.ts");
  return loadReleaseSummaries();
});
