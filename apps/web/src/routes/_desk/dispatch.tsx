import { createFileRoute } from "@tanstack/react-router";
import { loadDesk } from "../../desk/load.ts";
import { FeedbackPanel } from "../../feedback/FeedbackPanel.tsx";
import { TriageRunPanel } from "../../triage-run/TriageRunView.tsx";
import { getTriage } from "../../triage-run/server.ts";
import { DailyView, releaseLine } from "../../triage/TriageView.tsx";

export const Route = createFileRoute("/_desk/dispatch")({
  loader: async () => {
    const [view, triage] = await Promise.all([loadDesk(), getTriage()]);
    return { view, triage };
  },
  // Reference photos ride along; reuse them until the page is reloaded.
  staleTime: Number.POSITIVE_INFINITY,
  component: Dispatch,
});

function Dispatch() {
  const { view, triage } = Route.useLoaderData();
  return (
    <section className="day dispatch" aria-labelledby="dispatch-title">
      <h1 id="dispatch-title" className="dispatch-title">
        Today’s dispatch
      </h1>
      <TriageRunPanel triage={triage} />
      <FeedbackPanel />
      <section className="dispatch-simulation" aria-labelledby="simulation-title">
        <header className="simulation-heading">
          <h2 id="simulation-title">Dispatch simulation</h2>
          <span>{releaseLine(view)}</span>
        </header>
        <DailyView view={view} />
      </section>
    </section>
  );
}
