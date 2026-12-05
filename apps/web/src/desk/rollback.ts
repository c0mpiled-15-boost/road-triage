import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

/**
 * Puts an earlier release's rules back in force as a new release (history is never rewritten).
 * Returns the new version, or null when those rules are already in force.
 */
export const rollbackRelease = createServerFn({ method: "POST" })
  .validator(z.object({ version: z.number().int() }))
  .handler(async ({ data }) => {
    const { rollbackRules } = await import("@road-triage/cli");
    return rollbackRules(data.version)?.version ?? null;
  });
