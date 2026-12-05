import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { loadSnapshot } from "../snapshot/load.ts";
import type { SnapshotResult } from "../snapshot/load.ts";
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
  loader: () => loadSnapshot(),
  // The tab lives in the search params; switching it must not re-send the snapshot's photos.
  staleTime: Number.POSITIVE_INFINITY,
  component: Home,
});

function Home() {
  const result = Route.useLoaderData();
  const { tab } = Route.useSearch();
  return (
    <main className="desk">
      {result.kind === "ready" ? (
        <TriageView snapshot={result.snapshot} tab={tab} />
      ) : (
        <Unavailable result={result} />
      )}
    </main>
  );
}

function Unavailable({ result }: { result: Exclude<SnapshotResult, { kind: "ready" }> }) {
  return (
    <section className="day empty">
      <h2>道路トリアージ</h2>
      {result.kind === "missing" ? (
        <>
          <p>表示できる実行結果がありません。次の場所に snapshot.json が見つかりませんでした。</p>
          <code>{result.searched}</code>
        </>
      ) : (
        <>
          <p>snapshot.json を読み込めませんでした。書き込み中か、形式が古い可能性があります。</p>
          <code>{result.file}</code>
          <pre className="problem">{result.problem}</pre>
        </>
      )}
      <p>
        <code>pnpm factory</code> で実行するか、
        <code>node apps/cli/src/cli.ts dashboard &lt;run-id&gt;</code>{" "}
        で既存の実行から作り直してください。別の場所を表示するときは{" "}
        <code>ROAD_TRIAGE_RUN_DIR</code> に実行ディレクトリを指定します。
      </p>
    </section>
  );
}
