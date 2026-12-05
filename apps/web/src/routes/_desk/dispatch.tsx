import { createFileRoute } from "@tanstack/react-router";
import { loadDesk } from "../../desk/load.ts";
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
    <section className="day">
      <header className="desk-head">
        <div>
          <h2>今日の対応</h2>
        </div>
      </header>
      <TriageRunPanel triage={triage} />
      <header className="desk-head sim-head">
        <div>
          <h2>シミュレーション（参考）</h2>
          <span>{releaseLine(view)}</span>
        </div>
      </header>
      <DailyView view={view} />
    </section>
  );
}
