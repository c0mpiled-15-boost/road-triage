import { join } from "node:path";
import { RUNS_DIR } from "@road-triage/cli";
import type { ReportPhotoExtension } from "./report.ts";

const PHOTOS_DIR = join(RUNS_DIR, "desk", "photos");

export function uploadedPhotoPath(id: number, extension: ReportPhotoExtension): string {
  return join(PHOTOS_DIR, `${id}.${extension}`);
}
