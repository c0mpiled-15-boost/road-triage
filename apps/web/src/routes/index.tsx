import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { loadDesk } from "../desk/load.ts";
import { TriageView } from "../triage/TriageView.tsx";
import type { TriageTab } from "../triage/TriageView.tsx";

/** An unknown or missing tab opens the daily view rather than an error. */
const SearchSchema = z.object({
  tab: z
    .string()
    .optional()
    .transform((value): TriageTab => (value === "factory" ? "factory" : "daily")),
});

export const Route = createFileRoute("/")({
  validateSearch: SearchSchema,
  loader: () => loadDesk(),
  // The tab lives in the search params; switching it must not re-send the reference photos.
  staleTime: Number.POSITIVE_INFINITY,
  component: Home,
});

function Home() {
  const view = Route.useLoaderData();
  const { tab } = Route.useSearch();
  return (
    <main className="desk">
      <TriageView view={view} tab={tab} />
    </main>
  );
}
