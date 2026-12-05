import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { damageClasses } from "@road-triage/domain";
import type { IntakeResult, Photo, Report, ReportPhoto, Road } from "@road-triage/triage";
import { z } from "zod";
import { DATA_DIR, RUNS_DIR } from "../paths.ts";
import { DamageReadingSchema } from "./vision.ts";

/** The staff desk's working files: reports handed to `triage` and the priorities it writes back. */
export const DESK_DIR = join(RUNS_DIR, "desk");
export const REPORTS_FILE = join(DESK_DIR, "reports.json");
export const TRIAGE_FILE = join(DESK_DIR, "triage.json");

/** A report as the desk hands it over: the photo is a file path, relative to the reports file. */
export const DeskReportSchema = z.object({
  id: z.string(),
  place: z.string(),
  text: z.string(),
  photoFile: z.string().nullable(),
});
export type DeskReport = z.infer<typeof DeskReportSchema>;

function mimeOf(file: string): Photo["mime"] | undefined {
  switch (file.slice(file.lastIndexOf(".")).toLowerCase()) {
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".png":
      return "image/png";
    default:
      return undefined;
  }
}

function photoOf(file: string): ReportPhoto {
  const mime = mimeOf(file);
  if (mime === undefined) {
    return { status: "unusable", problem: `unsupported photo type: ${file}` };
  }
  if (!existsSync(file)) {
    return { status: "unusable", problem: `photo not found: ${file}` };
  }
  const photo: Photo = { mime, base64: readFileSync(file).toString("base64") };
  return { status: "ok", photo };
}

export function saveReports(reports: ReadonlyArray<DeskReport>, file = REPORTS_FILE): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(reports, undefined, 2)}\n`);
}

export function loadReports(file = REPORTS_FILE): ReadonlyArray<Report> {
  return z
    .array(DeskReportSchema)
    .parse(JSON.parse(readFileSync(file, "utf8")))
    .map(({ photoFile, ...report }) => ({
      ...report,
      photo: photoFile === null ? { status: "none" } : photoOf(resolve(dirname(file), photoFile)),
    }));
}

const RoadsSchema = z.array(
  z.object({
    place: z.string(),
    segmentId: z.string(),
    emergencyRoute: z.boolean(),
    nearSchool: z.boolean(),
    trafficClass: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  }),
);

/** data/roads.json: the fictional city's road ledger, by the place names reports use. */
export function loadRoads(): ReadonlyMap<string, Road> {
  const roads = RoadsSchema.parse(JSON.parse(readFileSync(join(DATA_DIR, "roads.json"), "utf8")));
  return new Map(roads.map(({ place, ...road }) => [place, road]));
}

const TriageSchema = z.object({
  ranAt: z.string(),
  /** The release whose rules judged the cases, or null when none has been released. */
  release: z.number().nullable(),
  visionModel: z.string(),
  cases: z.array(
    z.object({
      place: z.string(),
      reportIds: z.array(z.string()),
      reading: DamageReadingSchema,
      facts: z.object({
        caseId: z.string(),
        segmentId: z.string(),
        damageClass: z.enum(damageClasses),
        emergencyRoute: z.boolean(),
        nearSchool: z.boolean(),
        trafficClass: z.union([z.literal(1), z.literal(2), z.literal(3)]),
        confidence: z.number(),
        detectionCount: z.number(),
      }),
      decision: z
        .object({
          caseId: z.string(),
          priority: z.number(),
          deadlineHours: z.number(),
          origin: z.enum(["rule", "llm", "guardrail"]),
          ruleId: z.string().optional(),
        })
        .transform(({ ruleId, ...decision }) => ({ ...decision, ruleId })),
      crewToday: z.boolean(),
    }),
  ),
  skipped: z.array(
    z.object({
      reportId: z.string(),
      reason: z.enum(["no-photo", "photo-unusable", "unknown-place", "unreadable"]),
    }),
  ),
}) satisfies z.ZodType<DeskTriage, unknown>;

/** What `triage` writes: the priorities and the run that produced them. */
export type DeskTriage = IntakeResult & {
  readonly ranAt: string;
  readonly release: number | null;
  readonly visionModel: string;
};

export function saveTriage(triage: DeskTriage, file = TRIAGE_FILE): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(triage, undefined, 2)}\n`);
}

/** The last triage run, or undefined before the first one. */
export function loadTriage(file = TRIAGE_FILE): DeskTriage | undefined {
  return existsSync(file) ? TriageSchema.parse(JSON.parse(readFileSync(file, "utf8"))) : undefined;
}
