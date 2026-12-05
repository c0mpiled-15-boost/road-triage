import { createFileRoute } from "@tanstack/react-router";
import { loadDesk } from "../desk/load.ts";
import { ReleasesView } from "../triage/TriageView.tsx";

export const Route = createFileRoute("/notices")({
  loader: () => loadDesk(),
  staleTime: Number.POSITIVE_INFINITY,
  component: Notices,
});

function Notices() {
  return (
    <section className="day">
      <header className="desk-head">
        <div>
          <h2>お知らせ</h2>
          <span>ファクトリーから届いたルールの版</span>
        </div>
      </header>
      <ReleasesView view={Route.useLoaderData()} />
    </section>
  );
}
