import type { Rule } from "@road-triage/domain";
import type { RoundRecord } from "./adapters/store.ts";
import { describeShiftCounts, describeWhen, percent, yen } from "./format.ts";

export interface ReportMeta {
  readonly runId: string;
  readonly models: { readonly skill: string; readonly analyst: string };
  readonly improvementSeeds: ReadonlyArray<number>;
  readonly holdoutSeeds: ReadonlyArray<number>;
  readonly days: number;
}

export const escape = (text: string): string =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

interface Series {
  readonly title: string;
  readonly note: string;
  /** Already in display units (percent as 0..100, yen in millions). */
  readonly values: ReadonlyArray<number>;
  readonly prefix?: string;
  readonly suffix?: string;
}

const WIDTH = 340;
const HEIGHT = 170;
const PAD = { left: 60, right: 64, top: 16, bottom: 28 } as const;

function niceStep(rough: number): number {
  const power = 10 ** Math.floor(Math.log10(rough));
  const fraction = rough / power;
  return (fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10) * power;
}

interface Axis {
  readonly min: number;
  readonly max: number;
  readonly ticks: ReadonlyArray<number>;
  readonly decimals: number;
}

/** Round-number ticks spanning the data; never below zero for non-negative data. */
function axisOf(values: ReadonlyArray<number>): Axis {
  const low = Math.min(...values);
  const high = Math.max(...values);
  const step = niceStep(high > low ? (high - low) / 3 : Math.max(Math.abs(high) * 0.1, 1));
  const min = Math.max(low >= 0 ? 0 : -Infinity, Math.floor(low / step) * step);
  const max = Math.max(Math.ceil(high / step) * step, min + step);
  const count = Math.round((max - min) / step);
  return {
    min,
    max,
    ticks: Array.from({ length: count + 1 }, (_, index) => min + index * step),
    decimals: Math.max(0, -Math.floor(Math.log10(step))),
  };
}

/** One single-series line chart. Native <title> tooltips give hover values without scripts. */
function lineChart(series: Series): string {
  const { values } = series;
  const { min, max, ticks, decimals } = axisOf(values);
  const tickFormat = (value: number): string =>
    `${series.prefix ?? ""}${value.toFixed(decimals)}${series.suffix ?? ""}`;
  /** Data labels keep about three significant digits even when the ticks are coarse. */
  const format = (value: number): string => {
    const magnitude = Math.abs(value);
    const digits = magnitude >= 100 ? 0 : magnitude >= 10 ? 1 : magnitude >= 1 ? 2 : 3;
    return `${series.prefix ?? ""}${value.toFixed(Math.max(decimals, digits))}${series.suffix ?? ""}`;
  };
  const plotWidth = WIDTH - PAD.left - PAD.right;
  const plotHeight = HEIGHT - PAD.top - PAD.bottom;
  const x = (index: number): number =>
    PAD.left + (values.length === 1 ? plotWidth / 2 : (index / (values.length - 1)) * plotWidth);
  const y = (value: number): number => PAD.top + (1 - (value - min) / (max - min)) * plotHeight;
  const grid = ticks
    .map(
      (tick) =>
        `<line class="grid" x1="${PAD.left}" x2="${WIDTH - PAD.right}" y1="${y(tick)}" y2="${y(tick)}"/>` +
        `<text class="tick" x="${PAD.left - 6}" y="${y(tick) + 4}" text-anchor="end">${escape(tickFormat(tick))}</text>`,
    )
    .join("");
  const rounds = values
    .map(
      (_, index) =>
        `<text class="tick" x="${x(index)}" y="${HEIGHT - 8}" text-anchor="middle">R${index}</text>`,
    )
    .join("");
  const path = values
    .map((value, index) => `${index === 0 ? "M" : "L"}${x(index)},${y(value)}`)
    .join(" ");
  const points = values
    .map(
      (value, index) =>
        `<g class="point"><circle class="hit" cx="${x(index)}" cy="${y(value)}" r="12"/>` +
        `<circle class="dot" cx="${x(index)}" cy="${y(value)}" r="4.5"/>` +
        `<title>Round ${index}: ${escape(format(value))}</title></g>`,
    )
    .join("");
  const last = values.length - 1;
  const lastValue = values[last] ?? 0;
  const endLabel = `<text class="value" x="${x(last) + 8}" y="${y(lastValue) + 4}">${escape(format(lastValue))}</text>`;
  return `<figure class="chart">
<figcaption><strong>${escape(series.title)}</strong><span>${escape(series.note)}</span></figcaption>
<svg viewBox="0 0 ${WIDTH} ${HEIGHT}" role="img" aria-label="${escape(series.title)} by round">${grid}${rounds}<path class="line" d="${path}"/>${points}${endLabel}</svg>
</figure>`;
}

function tile(label: string, from: string, to: string, note: string): string {
  return `<div class="tile"><div class="tile-label">${escape(label)}</div><div class="tile-value">${escape(to)}</div><div class="tile-note">from ${escape(from)} · ${escape(note)}</div></div>`;
}

/** Generated code, folded under the rule's conditions, for rules that compute their answer. */
const codeOf = (rule: { readonly code?: { readonly source: string } }): string =>
  rule.code === undefined
    ? ""
    : `<details><summary>computed by code</summary><pre class="mono">${escape(rule.code.source.trim())}</pre></details>`;

function adoptedRuleRows(records: ReadonlyArray<RoundRecord>): string {
  return records
    .flatMap((record) =>
      record.proposals
        .filter((item) => item.adopted)
        .map(({ proposal, gate }) => {
          const final: Rule | undefined = record.rules.find((rule) => rule.id === proposal.id);
          const change = (1 - gate.candidateRisk / gate.baselineRisk) * 100;
          return `<tr><td>R${record.round}</td><td class="mono">${escape(proposal.id)}</td><td>${escape(describeWhen(proposal.when))}${codeOf(proposal)}</td><td class="num">${proposal.then.priority}</td><td class="num">${proposal.then.deadlineHours}h</td><td>${escape(proposal.rationale)}</td><td class="num">${gate.baselineRisk.toFixed(2)} → ${gate.candidateRisk.toFixed(2)}<br><span class="muted">−${change.toFixed(1)}%, ${gate.candidateViolations} violations<br>${escape(describeShiftCounts(gate.shifts))}</span></td><td>${escape(final?.approvedBy ?? "")}</td></tr>`;
        }),
    )
    .join("");
}

function rejectedRows(records: ReadonlyArray<RoundRecord>): string {
  return records
    .flatMap((record) =>
      record.proposals
        .filter((item) => !item.adopted)
        .map(
          ({ proposal, gate }) =>
            `<tr><td>R${record.round}</td><td class="mono">${escape(proposal.id)}</td><td>${escape(describeWhen(proposal.when))} → ${proposal.then.priority}, ${proposal.then.deadlineHours}h${codeOf(proposal)}</td><td>${escape(gate.passed ? "declined by reviewer" : gate.reasons.join(", "))}</td><td class="num">${gate.baselineRisk.toFixed(2)} → ${gate.candidateRisk.toFixed(2)}</td></tr>`,
        ),
    )
    .join("");
}

function roundRows(records: ReadonlyArray<RoundRecord>): string {
  return records
    .map(
      (record) =>
        `<tr><td>R${record.round}</td><td class="num">${record.holdout.riskExpected.toFixed(2)}</td><td class="num">${yen(record.holdout.repairCostYen)}</td><td class="num">${record.holdout.deadlineViolations}</td><td class="num">${percent(record.holdout.ruleDecidedRatio)}</td><td class="num">${record.holdout.llmJudgedCases.toFixed(0)}</td><td class="num">${record.holdout.wastedTrips.toFixed(0)}</td><td class="num">${record.rules.length}</td><td class="num">$${record.llm.costUsd.toFixed(4)}</td><td class="num">${record.llm.calls} / ${record.llm.cacheHits}</td></tr>`,
    )
    .join("");
}

/** Self-contained HTML: no scripts, no external assets, readable straight from runs/<runId>/. */
export function renderReport(records: ReadonlyArray<RoundRecord>, meta: ReportMeta): string {
  const first = records[0];
  const last = records.at(-1);
  if (first === undefined || last === undefined) {
    throw new Error("no rounds to report");
  }
  const pick = (read: (record: RoundRecord) => number): ReadonlyArray<number> => records.map(read);
  const riskChange = (1 - last.holdout.riskExpected / first.holdout.riskExpected) * 100;
  const charts = [
    {
      title: "Expected risk (north star)",
      note: "accidents + complaints, holdout mean, lower is better",
      values: pick((record) => record.holdout.riskExpected),
    },
    {
      title: "Decided by rules",
      note: "share of cases not sent to the LLM",
      values: pick((record) => record.holdout.ruleDecidedRatio * 100),
      suffix: "%",
    },
    {
      title: "Cases judged by the LLM",
      note: "per simulated month, holdout mean",
      values: pick((record) => record.holdout.llmJudgedCases),
    },
    {
      title: "Repair cost",
      note: "per simulated month, holdout mean",
      values: pick((record) => record.holdout.repairCostYen / 1_000_000),
      prefix: "¥",
      suffix: "M",
    },
    {
      title: "API spend (cumulative)",
      note: "this run, from token counts",
      values: pick((record) => record.llm.costUsd),
      prefix: "$",
    },
    {
      title: "Guardrail violations",
      note: "emergency-route potholes past 24h, must stay 0",
      values: pick((record) => record.holdout.deadlineViolations),
    },
  ];
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>road-triage factory report · ${escape(meta.runId)}</title>
<style>
.viz-root { color-scheme: light; --surface-1: #ffffff; --surface-2: #f6f6f4; --grid: #e4e4e2; --text-primary: #191919; --text-secondary: #666666; --series-1: #257de0; }
@media (prefers-color-scheme: dark) { .viz-root { color-scheme: dark; --surface-1: #191919; --surface-2: #222222; --grid: #383838; --text-primary: #efefef; --text-secondary: #9c9c9c; --series-1: #338ced; } }
* { box-sizing: border-box; }
body { margin: 0; }
.viz-root { background: var(--surface-1); color: var(--text-primary); font: 15px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; padding: 32px clamp(16px, 4vw, 48px) 64px; min-height: 100vh; }
h1 { font-size: 26px; margin: 0 0 4px; }
h2 { font-size: 18px; margin: 40px 0 12px; }
.muted, .sub { color: var(--text-secondary); }
.sub { margin: 0 0 24px; }
.tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px; }
.tile { background: var(--surface-2); border-radius: 10px; padding: 14px 16px; }
.tile-label { color: var(--text-secondary); font-size: 13px; }
.tile-value { font-size: 30px; font-weight: 650; font-variant-numeric: tabular-nums; }
.tile-note { color: var(--text-secondary); font-size: 13px; }
.charts { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 12px; }
.chart { margin: 0; background: var(--surface-2); border-radius: 10px; padding: 12px 12px 4px; }
.chart figcaption { display: flex; flex-direction: column; font-size: 14px; }
.chart figcaption span { color: var(--text-secondary); font-size: 12px; }
svg { width: 100%; height: auto; display: block; }
.grid { stroke: var(--grid); stroke-width: 1; }
.tick { fill: var(--text-secondary); font-size: 11px; font-variant-numeric: tabular-nums; }
.value { fill: var(--text-primary); font-size: 12px; font-weight: 600; }
.line { fill: none; stroke: var(--series-1); stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
.dot { fill: var(--series-1); stroke: var(--surface-2); stroke-width: 2; }
.hit { fill: transparent; }
.point:hover .dot { r: 6; }
table { width: 100%; border-collapse: collapse; font-size: 13px; }
th { text-align: left; color: var(--text-secondary); font-weight: 500; border-bottom: 1px solid var(--grid); padding: 6px 8px; }
td { border-bottom: 1px solid var(--grid); padding: 8px; vertical-align: top; }
.num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
.mono { font-family: ui-monospace, Menlo, monospace; }
pre.mono { white-space: pre-wrap; font-size: 12px; margin: 4px 0 0; }
.note { margin-top: 40px; color: var(--text-secondary); font-size: 13px; }
</style>
</head>
<body>
<main class="viz-root">
<h1>Road triage factory: ${records.length - 1} round${records.length === 2 ? "" : "s"}</h1>
<p class="sub">Run ${escape(meta.runId)} · skill ${escape(meta.models.skill)} (Decisions API), analyst ${escape(meta.models.analyst)} (Responses API) · ${meta.days}-day episodes, ~${Math.round(first.holdout.detectionsPerDay)} detections/day · rules adopted on improvement seeds [${meta.improvementSeeds.join(", ")}], all figures on held-out seeds [${meta.holdoutSeeds.join(", ")}]</p>
<section class="tiles">
${tile("Expected risk", first.holdout.riskExpected.toFixed(2), last.holdout.riskExpected.toFixed(2), `${riskChange >= 0 ? "−" : "+"}${Math.abs(riskChange).toFixed(1)}% on holdout`)}
${tile("Decided by rules", percent(first.holdout.ruleDecidedRatio), percent(last.holdout.ruleDecidedRatio), `${last.rules.length} rules in force`)}
${tile("Guardrail violations", String(first.holdout.deadlineViolations), String(last.holdout.deadlineViolations), "must stay 0")}
${tile("API spend", "$0", `$${last.llm.costUsd.toFixed(3)}`, `${last.llm.calls} calls, ${last.llm.cacheHits} cache hits`)}
</section>
<h2>By round</h2>
<section class="charts">
${charts.map(lineChart).join("\n")}
</section>
<h2>Adopted rules</h2>
<table>
<thead><tr><th>Round</th><th>Rule</th><th>When</th><th class="num">Priority</th><th class="num">Deadline</th><th>Rationale (analyst)</th><th class="num">Replay risk</th><th>Approved</th></tr></thead>
<tbody>${adoptedRuleRows(records) || '<tr><td colspan="8" class="muted">No rule adopted yet.</td></tr>'}</tbody>
</table>
<h2>Proposals not adopted</h2>
<table>
<thead><tr><th>Round</th><th>Rule</th><th>Proposal</th><th>Reason</th><th class="num">Replay risk</th></tr></thead>
<tbody>${rejectedRows(records) || '<tr><td colspan="5" class="muted">None.</td></tr>'}</tbody>
</table>
<h2>Round table</h2>
<table>
<thead><tr><th>Round</th><th class="num">Risk</th><th class="num">Repair cost</th><th class="num">Violations</th><th class="num">Rule-decided</th><th class="num">LLM-judged</th><th class="num">Wasted trips</th><th class="num">Rules</th><th class="num">API $ (cum.)</th><th class="num">Calls / cache hits</th></tr></thead>
<tbody>${roundRows(records)}</tbody>
</table>
<p class="note">All figures come from a synthetic simulator (detections, deterioration and outcomes are simulated; unit costs use the MLIT reference figures cited in packages/sim/src/costs.ts). Nothing here has been validated with a real municipality. Adoption is decided by code: a rule is kept only if replaying the same seeds lowers expected risk with zero guardrail violations, and then a person approves it.</p>
</main>
</body>
</html>
`;
}
