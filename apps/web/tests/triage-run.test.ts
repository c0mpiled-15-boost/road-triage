import { join } from "node:path";
import { RUNS_DIR } from "@road-triage/cli";
import { expect, test } from "vite-plus/test";
import type { Inquiry } from "../src/inbox/inquiry.ts";
import { failureOf, linesOf } from "../src/triage-run/outcome.ts";
import { openReports, runCommand } from "../src/triage-run/run.ts";

const inquiry: Inquiry = {
  id: 7,
  receivedAt: "09:10",
  channel: "app",
  sender: "Resident",
  place: "Wakamatsu 1-chome intersection",
  text: "There is a pothole.",
  damage: null,
  kind: null,
  caseId: null,
  sample: false,
  referenceFile: null,
  photo: "jpg",
};

test("hands over every inquiry, filed or not, so the ranking covers all open cases", () => {
  const upload = { ...inquiry, referenceFile: "Japan_000036.jpg" };
  const filed = { ...inquiry, id: 8, caseId: 3 };
  const patrol = { ...inquiry, id: 9, photo: null, referenceFile: "Japan_000036.jpg" };
  const call = { ...inquiry, id: 10, photo: null };
  expect(openReports([upload, filed, patrol, call], "/rdd")).toEqual([
    {
      id: "7",
      place: "Wakamatsu 1-chome intersection",
      text: "There is a pothole.",
      photoFile: join(RUNS_DIR, "desk", "photos", "7.jpg"),
    },
    {
      id: "8",
      place: "Wakamatsu 1-chome intersection",
      text: "There is a pothole.",
      photoFile: join(RUNS_DIR, "desk", "photos", "8.jpg"),
    },
    {
      id: "9",
      place: "Wakamatsu 1-chome intersection",
      text: "There is a pothole.",
      photoFile: "/rdd/Japan_000036.jpg",
    },
    {
      id: "10",
      place: "Wakamatsu 1-chome intersection",
      text: "There is a pothole.",
      photoFile: null,
    },
  ]);
});

test("a clean exit is no failure; otherwise the exit and the end of stderr are shown", () => {
  const stderr = Array.from({ length: 12 }, (_, i) => `line ${i + 1}`);
  expect(failureOf({ code: 0, signal: null, stdout: [], stderr })).toBeNull();
  expect(failureOf({ code: 1, signal: null, stdout: [], stderr })?.split("\n")).toEqual([
    "Triage exited with code 1.",
    ...stderr.slice(-8),
  ]);
  expect(failureOf({ code: null, signal: "SIGTERM", stdout: [], stderr: [] })).toBe(
    "Triage was stopped by SIGTERM. It may have timed out.",
  );
});

test("drops blank lines and carriage returns", () => {
  expect(linesOf("a\r\n\n  \nb\n")).toEqual(["a", "b"]);
});

test("keeps a failed command's output instead of rejecting", async () => {
  const script = "console.log('one'); console.log('two'); console.error('bad'); process.exit(3)";
  const finished = await runCommand(process.execPath, ["-e", script], {
    cwd: process.cwd(),
    timeoutMs: 10_000,
  });
  expect(finished).toEqual({ code: 3, signal: null, stdout: ["one", "two"], stderr: ["bad"] });
});
