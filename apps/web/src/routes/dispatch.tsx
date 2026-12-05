import { createFileRoute } from "@tanstack/react-router";
import { loadDesk } from "../desk/load.ts";
import { DailyView, releaseLine } from "../triage/TriageView.tsx";

export const Route = createFileRoute("/dispatch")({
  loader: () => loadDesk(),
  // Reference photos ride along; reuse them until the page is reloaded.
  staleTime: Number.POSITIVE_INFINITY,
  component: Dispatch,
});

function Dispatch() {
  const view = Route.useLoaderData();
  return (
    <section className="day">
      <header className="desk-head">
        <div>
          <h2>今日の配班</h2>
          <span>{releaseLine(view)}</span>
        </div>
      </header>
      <DailyView view={view} />
    </section>
  );
}
