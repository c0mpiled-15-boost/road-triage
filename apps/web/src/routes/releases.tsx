import { createFileRoute } from "@tanstack/react-router";
import { getReleases } from "../desk/load.ts";
import { ReleasesView } from "../triage/TriageView.tsx";

export const Route = createFileRoute("/releases")({
  loader: () => getReleases(),
  staleTime: Number.POSITIVE_INFINITY,
  component: Releases,
});

function Releases() {
  return (
    <section className="day">
      <header className="desk-head">
        <div>
          <h2>更新通知</h2>
          <span>公開されたルールの版と、適用日</span>
        </div>
      </header>
      <ReleasesView releases={Route.useLoaderData()} />
    </section>
  );
}
