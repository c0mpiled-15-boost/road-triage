import type { Mastra } from "@mastra/core/mastra";
/* oxlint-disable import/no-namespace -- Namespace imports make Mastra dev prebundle every export (named imports go stale on rebuild). */
import * as cli from "@road-triage/cli";
import * as factory from "@road-triage/factory";
/* oxlint-enable import/no-namespace */

const { loadConfig, loadScheduleMonth, openTickets, saveScheduleMonth } = cli;
const { needsFollowUp, scheduledRound, tokyoMonth } = factory;

/** How often the server checks whether this month's scheduled round is due. */
export const SCHEDULE_CHECK_MS = 10 * 60 * 1000;

/** Whether a round other than `except` is running or waiting for a person. */
async function roundInProgress(mastra: Mastra, except?: string): Promise<boolean> {
  const store = await mastra.getStorage()?.getStore("workflows");
  const runs = await Promise.all(
    (["running", "suspended"] as const).map(
      async (status) =>
        (await store?.listWorkflowRuns({ workflowName: "factory-round", status }))?.runs ?? [],
    ),
  );
  return runs.flat().some(({ runId }) => runId !== except);
}

/** Starts a round without waiting for it; the run's resourceId tells the desk why it started. */
async function startRound(mastra: Mastra, origin: factory.RoundOrigin): Promise<void> {
  const run = await mastra.getWorkflow("factoryRound").createRun({ resourceId: origin });
  run.start({ inputData: {} }).catch((error: unknown) => {
    mastra.getLogger().error(`The ${origin} round ${run.runId} did not start`, { error });
  });
}

/**
 * Called as round `runId` ends: starts the next round when tickets arrived that it never read
 * (filed while it ran or waited for a person), unless another round already runs or waits.
 */
export async function followUp(mastra: Mastra, runId: string, seen: ReadonlyArray<number>) {
  if (needsFollowUp(openTickets(), seen) && !(await roundInProgress(mastra, runId))) {
    await startRound(mastra, "follow-up");
  }
}

/**
 * The monthly review: on its first check the server only records the current month, so starting
 * it (say, during a demo) never runs a round; from next month a round starts on or after the
 * configured day, once no other round runs or waits.
 */
export async function checkSchedule(mastra: Mastra, now = new Date()): Promise<void> {
  const action = scheduledRound(now, loadConfig().review.dayOfMonth, loadScheduleMonth());
  if (action === "skip") {
    return;
  }
  if (action === "run") {
    if (await roundInProgress(mastra)) {
      return;
    }
    await startRound(mastra, "schedule");
  }
  saveScheduleMonth(tokyoMonth(now));
}
