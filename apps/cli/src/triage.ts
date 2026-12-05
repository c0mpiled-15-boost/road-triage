import { join } from "node:path";
import { releaseInForce } from "@road-triage/factory";
import { repairCost } from "@road-triage/sim";
import { triageReports } from "@road-triage/triage";
import type { SkippedReason } from "@road-triage/triage";
import { REPORTS_FILE, TRIAGE_FILE, loadReports, loadRoads, saveTriage } from "./adapters/desk.ts";
import type { DeskTriage } from "./adapters/desk.ts";
import { Llm } from "./adapters/llm.ts";
import { LlmSkill } from "./adapters/skill.ts";
import { loadReleases, loadRules } from "./adapters/store.ts";
import { VisionReader } from "./adapters/vision.ts";
import { loadApiKey, loadConfig, loadPrompt } from "./config.ts";
import { RUNS_DIR } from "./paths.ts";

const SKIPPED = {
  "no-photo": "no photo",
  "photo-unusable": "photo file missing or of an unsupported type",
  "unknown-place": "place not in data/roads.json",
  unreadable: "the vision model could not read the photo",
} as const satisfies Record<SkippedReason, string>;

/**
 * The desk's triage button: read the photo of every report in `reportsFile` with a vision model,
 * judge the cases with the release in force today and write today's priorities to `outFile`.
 */
export async function triageDesk(
  options: { readonly reportsFile?: string; readonly outFile?: string },
  log: (line: string) => void,
): Promise<DeskTriage> {
  const config = loadConfig();
  const llm = new Llm({
    apiKey: loadApiKey(),
    runsDir: RUNS_DIR,
    prices: config.pricesUsdPerMillionTokens,
  });
  const reader = new VisionReader({ llm, model: config.models.vision ?? config.models.skill });
  const skill = new LlmSkill({
    llm,
    model: config.models.skill,
    instructions: loadPrompt("skill"),
    cacheDir: join(RUNS_DIR, "cache"),
  });
  // A period release (e.g. the thaw) decides only inside its period; YYYY-MM-DD in local time.
  const latest = releaseInForce(
    loadReleases(),
    new Intl.DateTimeFormat("sv-SE").format(new Date()),
  );
  const reports = loadReports(options.reportsFile ?? REPORTS_FILE);
  const rulesName = latest === undefined ? "data/rules.json" : `release v${latest.version}`;
  log(`triage ${reports.length} reports with ${rulesName}, photos read by ${reader.model}`);

  const result = await triageReports({
    reports,
    roads: loadRoads(),
    rules: latest?.rules ?? loadRules(),
    skill,
    reader,
    crews: config.episode.crews,
    crewDaysOf: (damageClass) => repairCost(damageClass, false).crewDays,
  });

  for (const [rank, item] of result.cases.entries()) {
    const { decision } = item;
    const source = decision.origin === "rule" ? (decision.ruleId ?? "rule") : decision.origin;
    const crew = item.crewToday ? " -> crew today" : "";
    const { damageClass, confidence, note } = item.reading;
    log(
      `${rank + 1}. priority ${decision.priority} ${decision.deadlineHours}h ${item.place} (${source}, reports ${item.reportIds.join(",")})${crew}`,
    );
    log(`   photo: ${damageClass} ${confidence.toFixed(2)} ${note}`);
  }
  for (const { reportId, reason } of result.skipped) {
    log(`  skipped report ${reportId}: ${SKIPPED[reason]}`);
  }
  const triage: DeskTriage = {
    ...result,
    ranAt: new Date().toISOString(),
    release: latest?.version ?? null,
    visionModel: reader.model,
  };
  const file = options.outFile ?? TRIAGE_FILE;
  saveTriage(triage, file);
  const { calls, cacheHits, costUsd } = llm.usage;
  log(`wrote ${file} (model calls ${calls}, cache hits ${cacheHits}, USD ${costUsd.toFixed(4)})`);
  return triage;
}
