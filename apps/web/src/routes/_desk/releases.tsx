import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { getReleases } from "../../desk/load.ts";
import { rollbackRelease } from "../../desk/rollback.ts";
import { ReleasesView } from "../../triage/TriageView.tsx";

export const Route = createFileRoute("/_desk/releases")({
  loader: () => getReleases(),
  staleTime: Number.POSITIVE_INFINITY,
  component: Releases,
});

function Releases() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const rollback = async (version: number) => {
    if (!window.confirm(`Release the rules from v${version} as a new version?`)) {
      return;
    }
    setBusy(true);
    const made = await rollbackRelease({ data: { version } });
    setNote(
      made === null
        ? `The rules from v${version} are already in use.`
        : `Restored the rules from v${version} in v${made}.`,
    );
    await router.invalidate();
    setBusy(false);
  };
  return (
    <section className="day">
      <header className="desk-head">
        <div>
          <h2>Release updates</h2>
          <span>Released rule versions and effective dates</span>
        </div>
      </header>
      {note === null ? null : <p className="review-progress">{note}</p>}
      <ReleasesView
        releases={Route.useLoaderData()}
        busy={busy}
        onRollback={(version) => void rollback(version)}
      />
    </section>
  );
}
