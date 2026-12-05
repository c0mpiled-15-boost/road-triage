import { createServerFn } from "@tanstack/react-start";
import { RoundConditionsSchema, startRound } from "../review/factory.ts";

/** YYYY-MM-DD in Asia/Tokyo, `days` after today. */
const dayAfter = (days: number): string =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tokyo" }).format(
    new Date(Date.now() + days * 86_400_000),
  );

/** The conditions saved so far (newest first), and a two-week period from today for the form. */
export const getConditions = createServerFn({ method: "GET" }).handler(async () => {
  const { loadConditions } = await import("@road-triage/cli");
  return { saved: [...loadConditions()].reverse(), from: dayAfter(0), until: dayAfter(13) };
});

/**
 * Saves the conditions to runs/desk/conditions.json and starts a factory round under them.
 * Returns why the round could not start (the factory is offline), or null.
 */
export const saveConditionsAndStart = createServerFn({ method: "POST" })
  .validator(RoundConditionsSchema)
  .handler(async ({ data }): Promise<string | null> => {
    const { saveConditions } = await import("@road-triage/cli");
    saveConditions(data);
    try {
      await startRound(data);
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  });
