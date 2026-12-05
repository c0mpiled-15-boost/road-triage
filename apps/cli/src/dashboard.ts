import type { CaseFacts, Decision, DamageClass, Rule, RuleWhen } from "@road-triage/domain";
import { isSooner } from "@road-triage/factory";
import type { DayTrace, RepairPoint, RepairShift, RepairShifts } from "@road-triage/factory";
import type { ReferenceImage, RoundRecord } from "./adapters/store.ts";
import { describeShift, describeShiftCounts, describeWhen as describeWhenEn } from "./format.ts";
import { escape } from "./report.ts";

export type Lang = "ja" | "en";

/** Picks the Japanese or the English wording; both are written side by side where the text is used. */
type Tr = (ja: string, en: string) => string;

const both = (t: Tr, [ja, en]: readonly [string, string]): string => t(ja, en);

export interface DashboardInput {
  readonly runId: string;
  readonly models: { readonly skill: string; readonly analyst: string };
  readonly records: ReadonlyArray<RoundRecord>;
  readonly images: ReadonlyArray<ReferenceImage>;
  /** Held-out seed the traced day comes from. */
  readonly seed: number;
  /** The same simulated day under the round-0 rules and under the final rules. */
  readonly before: DayTrace;
  readonly after: DayTrace;
  /** Episode length, the scale of the case study's timeline. */
  readonly days: number;
}

/** The dashboard file for each language; each page links to the other. */
export const DASHBOARD_FILES = { ja: "dashboard.html", en: "dashboard.en.html" } as const;

const CLASS = {
  D00: {
    name: ["縦ひび割れ", "Longitudinal crack"],
    note: [
      "車の進む向きに走るひび。放置すると広がり、ポットホールになることがある。",
      "A crack along the direction of travel. Left alone it spreads and can become a pothole.",
    ],
  },
  D10: {
    name: ["横ひび割れ", "Transverse crack"],
    note: [
      "進む向きを横切るひび。段差や騒音の苦情につながる。",
      "A crack across the direction of travel. It leads to bumps and noise complaints.",
    ],
  },
  D20: {
    name: ["亀甲状ひび割れ", "Alligator crack"],
    note: [
      "亀の甲羅のような網目のひび。舗装が疲れているしるしで、崩れやすい。",
      "A web of cracks like a turtle shell: the pavement is worn out and breaks up easily.",
    ],
  },
  D40: {
    name: ["ポットホール", "Pothole"],
    note: [
      "舗装がはがれた穴。事故につながりやすく、緊急路線上なら24時間以内に直す。",
      "A hole where the surface has come off. The likeliest to cause accidents; on an emergency route it is fixed within 24 hours.",
    ],
  },
} as const satisfies Record<
  DamageClass,
  { name: readonly [string, string]; note: readonly [string, string] }
>;

const ORIGIN = {
  guardrail: { label: ["ガードレール", "Guardrail"], slot: "s3" },
  rule: { label: ["採用ルール", "Adopted rule"], slot: "s2" },
  llm: { label: ["LLM スキル", "LLM skill"], slot: "s1" },
} as const satisfies Record<Decision["origin"], { label: readonly [string, string]; slot: string }>;
const ORIGIN_ORDER: ReadonlyArray<Decision["origin"]> = ["guardrail", "rule", "llm"];

function confidenceBand(t: Tr, confidence: number): string {
  return confidence < 0.5 ? t("低", "low") : confidence < 0.8 ? t("中", "mid") : t("高", "high");
}

function road(
  t: Tr,
  facts: Pick<CaseFacts, "emergencyRoute" | "nearSchool" | "trafficClass">,
): string {
  return [
    facts.emergencyRoute ? t("緊急路線", "emergency route") : undefined,
    facts.nearSchool ? t("通学路", "near a school") : undefined,
    t(`交通量${facts.trafficClass}`, `traffic ${facts.trafficClass}`),
  ]
    .filter((part) => part !== undefined)
    .join(t("・", ", "));
}

function describeWhenJa(when: RuleWhen): string {
  const parts = [
    when.damageClass === undefined
      ? "すべての損傷"
      : `${CLASS[when.damageClass].name[0]}（${when.damageClass}）`,
    when.emergencyRoute === undefined
      ? undefined
      : when.emergencyRoute
        ? "緊急路線"
        : "緊急路線以外",
    when.nearSchool === undefined ? undefined : when.nearSchool ? "通学路" : "通学路以外",
    when.minTrafficClass === undefined ? undefined : `交通量${when.minTrafficClass}以上`,
    when.minConfidence === undefined ? undefined : `確信度${when.minConfidence}以上`,
    when.maxConfidence === undefined ? undefined : `確信度${when.maxConfidence}未満`,
  ];
  return parts.filter((part) => part !== undefined).join("、");
}

const describeWhen = (t: Tr, when: RuleWhen): string =>
  t(describeWhenJa(when), describeWhenEn(when));

function badge(origin: Decision["origin"], text: string): string {
  return `<span class="badge"><i class="sw ${ORIGIN[origin].slot}"></i>${escape(text)}</span>`;
}

/** The image with the dataset's own bounding boxes drawn over it. */
function figure(t: Tr, image: ReferenceImage): string {
  const rects = image.boxes
    .map(
      (box) =>
        `<rect class="box" x="${box.xmin}" y="${box.ymin}" width="${box.xmax - box.xmin}" height="${box.ymax - box.ymin}"/><text class="box-label" x="${box.xmin + 6}" y="${Math.max(box.ymin - 8, 22)}">${box.damageClass}</text>`,
    )
    .join("");
  const name = both(t, CLASS[image.damageClass].name);
  return `<figure class="card">
<svg viewBox="0 0 ${image.width} ${image.height}" role="img" aria-label="${escape(t(`${name}の参考画像。枠はデータセットの注記`, `Reference photo of a ${name.toLowerCase()}; the box is the dataset's annotation`))}"><image href="${image.dataUri}" width="${image.width}" height="${image.height}"/>${rects}</svg>
<figcaption><strong>${image.damageClass} ${escape(name)}</strong><span>${escape(both(t, CLASS[image.damageClass].note))}</span><span class="muted small">${escape(t(`参考画像 RDD2022 ${image.file}`, `Reference photo: RDD2022 ${image.file}`))}</span></figcaption>
</figure>`;
}

function arrow(x1: number, y1: number, x2: number, y2: number): string {
  return `<line class="edge" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" marker-end="url(#arrow)"/>`;
}

/** The loop runs right to left under the day: crews (column 6) feed the analyst, approved rules go up into column 4. */
function loopColumn(i: number): number {
  return 6 - i;
}

function flow(t: Tr, after: DayTrace, records: ReadonlyArray<RoundRecord>): string {
  const count = (origin: Decision["origin"]): number =>
    after.triaged.filter(({ decision }) => decision.origin === origin).length;
  const cases = (n: number): string => t(`${n}件`, `${n}`);
  const proposals = records.flatMap((record) => record.proposals);
  const repaired = after.visits.filter((visit) => visit.repaired).length;
  const passed = proposals.filter((p) => p.gate.passed).length;
  const adopted = proposals.filter((p) => p.adopted).length;
  const top = [
    { title: t("道路画像", "Road image"), detail: t("車載カメラ", "Vehicle camera"), sim: true },
    {
      title: t("検出器", "Detector"),
      detail: t("損傷クラス・確信度", "Class + confidence"),
      sim: true,
    },
    {
      title: t("重複統合", "Dedupe"),
      detail: t(
        `${after.detections}件 → 新規${after.triaged.length}件`,
        `${after.detections} → ${after.triaged.length} new`,
      ),
    },
    { title: both(t, ORIGIN.guardrail.label), detail: cases(count("guardrail")), slot: "s3" },
    { title: t("採用ルール", "Adopted rules"), detail: cases(count("rule")), slot: "s2" },
    { title: both(t, ORIGIN.llm.label), detail: cases(count("llm")), slot: "s1" },
    {
      title: t("配班", "Crews"),
      detail: t(
        `${after.visits.length}件出動・修理${repaired}`,
        `${after.visits.length} trips · ${repaired} fixed`,
      ),
    },
  ];
  const bottom = [
    {
      title: t("分析モデル", "Analyst model"),
      detail: t(`提案${proposals.length}件`, `${proposals.length} proposed`),
    },
    { title: t("replay ゲート", "Replay gate"), detail: t(`通過${passed}件`, `${passed} passed`) },
    { title: t("人が承認", "Human approval"), detail: t(`採用${adopted}件`, `${adopted} adopted`) },
  ];
  const W = 150;
  const GAP = 22;
  const box = (
    item: { title: string; detail: string; sim?: boolean; slot?: string },
    x: number,
    y: number,
  ): string =>
    `<g transform="translate(${x},${y})"><rect class="node${item.sim === true ? " sim" : ""}" width="${W}" height="64" rx="10"/>${item.slot === undefined ? "" : `<rect class="${item.slot}" x="0" y="0" width="6" height="64" rx="3"/>`}<text class="node-title" x="16" y="27">${escape(item.title)}</text><text class="node-detail" x="16" y="48">${escape(item.detail)}</text></g>`;
  const step = W + GAP;
  const centre = (column: number): number => column * step + W / 2;
  return `<svg class="flow" viewBox="0 0 ${7 * step} 262" role="img" aria-label="${escape(t("毎日のトリアージと改善ループの流れ", "Daily triage and the improvement loop"))}">
<defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="arrowhead"/></marker></defs>
<text class="lane" x="0" y="14">${escape(t("毎日のトリアージ（下の「ある1日の流れ」の日）", "Daily triage (the day shown in section 4)"))}</text>
${top.map((item, i) => box(item, i * step, 24)).join("")}
${top
  .slice(1)
  .map((_, i) => arrow(i * step + W, 56, (i + 1) * step - 2, 56))
  .join("")}
<text class="lane" x="${4 * step}" y="252">${escape(t("改善ループ（ラウンドごと、この run の合計）", "Improvement loop (per round, totals for this run)"))}</text>
${bottom.map((item, i) => box(item, loopColumn(i) * step, 160)).join("")}
${bottom
  .slice(1)
  .map((_, i) => arrow(loopColumn(i) * step, 192, loopColumn(i + 1) * step + W + 2, 192))
  .join("")}
${arrow(centre(6), 90, centre(6), 158)}
<text class="edge-label" text-anchor="end" x="${centre(6) - 8}" y="128">${escape(t("1か月の結果", "A month's outcomes"))}</text>
${arrow(centre(4), 160, centre(4), 92)}
<text class="edge-label" x="${centre(4) + 8}" y="128">${escape(t("承認したルール", "Approved rules"))}</text>
</svg>`;
}

function originBar(t: Tr, trace: DayTrace, label: string): string {
  const total = trace.triaged.length;
  const segments = ORIGIN_ORDER.flatMap((origin) => {
    const n = trace.triaged.filter(({ decision }) => decision.origin === origin).length;
    return n > 0 ? [{ origin, name: both(t, ORIGIN[origin].label), n }] : [];
  });
  const cells = segments
    .map(
      ({ origin, name, n }) =>
        `<span class="seg ${ORIGIN[origin].slot}" style="flex:${n}" title="${escape(t(`${name} ${n}件`, `${name}: ${n}`))}"></span>`,
    )
    .join("");
  const legend = segments.map(({ origin, name, n }) => badge(origin, `${name} ${n}`)).join("");
  const repaired = trace.visits.filter((visit) => visit.repaired).length;
  const wasted = trace.visits.length - repaired;
  return `<div class="bar-row"><div class="bar-label">${escape(label)}</div><div class="bar">${cells}</div><div class="bar-legend">${legend}</div><div class="muted small">${t(
    `新規${total}件を判定 · 待ち${trace.openCases}件から${trace.visits.length}件に出動 → 修理${repaired}・誤検知${wasted}`,
    `${total} new cases triaged · ${trace.visits.length} trips from ${trace.openCases} open cases → ${repaired} repaired, ${wasted} false positives`,
  )}</div></div>`;
}

const averageJa = (days: number, count: number): string =>
  count === 0 ? "" : `（平均${(days / count).toFixed(1)}日）`;

function moves(t: Tr, shifts: RepairShifts): string {
  return t(
    `早まる${shifts.sooner}件${averageJa(shifts.soonerDays, shifts.sooner)}・遅れる${shifts.later}件${averageJa(shifts.laterDays, shifts.later)}`,
    describeShiftCounts(shifts),
  );
}

function why(
  t: Tr,
  decision: Decision,
  facts: CaseFacts,
  rules: ReadonlyMap<string, Rule>,
  adoptedIn: ReadonlyMap<string, RoundRecord["proposals"][number]>,
  skillModel: string,
): string {
  if (decision.origin === "guardrail") {
    return t(
      "緊急路線上のポットホールなので、学習の対象外の固定ルール（ガードレール）が優先度100・24時間以内を割り当てた。ルールも LLM も上書きできない。",
      "A pothole on an emergency route, so the fixed rule the loop never learns or changes (the guardrail) set priority 100, within 24 hours. Neither rules nor the LLM can override it.",
    );
  }
  if (decision.origin === "rule" && decision.ruleId !== undefined) {
    const rule = rules.get(decision.ruleId);
    const outcome = adoptedIn.get(decision.ruleId);
    const replay =
      outcome === undefined
        ? ""
        : (() => {
            const { gate } = outcome;
            const before = gate.baselineRisk.toFixed(2);
            const after = gate.candidateRisk.toFixed(2);
            const change = ((gate.candidateRisk / gate.baselineRisk - 1) * 100).toFixed(1);
            return t(
              `第${outcome.round}ラウンドで提案され、replay でリスク ${before} → ${after}（${change}%）、ガードレール違反${gate.candidateViolations}件で採用。補修日は${moves(t, gate.shifts)}。`,
              `Proposed in round ${outcome.round} and adopted after replay: risk ${before} → ${after} (${change}%), ${gate.candidateViolations} guardrail violations; ${moves(t, gate.shifts)}.`,
            );
          })();
    if (rule === undefined) {
      return t(
        `ルール ${escape(decision.ruleId)} に当たった。`,
        `Matched rule ${escape(decision.ruleId)}.`,
      );
    }
    const when = escape(describeWhen(t, rule.when));
    return `${t(
      `ルール <b>${escape(rule.id)}</b>「${when}」に当たったので、LLM に聞かずに${rule.code === undefined ? "" : "ルールのコードが"}優先度${decision.priority}・${decision.deadlineHours}時間とした。`,
      `Matched rule <b>${escape(rule.id)}</b> (${when}), so ${rule.code === undefined ? "it got" : "its code gave it"} priority ${decision.priority}, within ${decision.deadlineHours} hours, without asking the LLM. `,
    )}${escape(replay)}<br><span class="muted">${t("分析モデルの根拠", "The analyst's rationale")}: ${escape(rule.rationale)}</span>`;
  }
  const situation = escape(
    t(
      `${facts.damageClass}・${road(t, facts)}・確信度${confidenceBand(t, facts.confidence)}`,
      `${facts.damageClass}, ${road(t, facts)}, ${confidenceBand(t, facts.confidence)} confidence`,
    ),
  );
  return t(
    `どの採用ルールにも当たらないので、LLM スキル（${escape(skillModel)}、Decisions API）が「${situation}」という状況の緊急度を5段階の確率で答え、その期待値から優先度${decision.priority}、最も確からしい段階から期限${decision.deadlineHours}時間とした。状況ごとに1回だけ聞いてキャッシュしている。`,
    `No adopted rule matched, so the LLM skill (${escape(skillModel)}, Decisions API) gave probabilities over five urgency levels for the situation "${situation}". Priority ${decision.priority} is the expected level; the deadline, ${decision.deadlineHours} hours, comes from the most likely one. Each situation is asked once and cached.`,
  );
}

function caseRows(
  t: Tr,
  trace: DayTrace,
  rules: ReadonlyArray<Rule>,
  records: ReadonlyArray<RoundRecord>,
  skillModel: string,
): string {
  const ruleById = new Map(rules.map((rule) => [rule.id, rule]));
  const adoptedIn = new Map(
    records.flatMap((record) =>
      record.proposals.flatMap((outcome) =>
        outcome.adopted ? [[outcome.proposal.id, outcome] as const] : [],
      ),
    ),
  );
  const visited = new Map(trace.visits.map((visit) => [visit.facts.caseId, visit.repaired]));
  return [...trace.triaged]
    .sort(
      (a, b) =>
        b.decision.priority - a.decision.priority ||
        a.decision.deadlineHours - b.decision.deadlineHours,
    )
    .map(({ facts, decision }) => {
      const visit = visited.get(facts.caseId);
      const crew =
        visit === undefined
          ? `<span class="muted">${t("待ち", "waiting")}</span>`
          : visit
            ? t("✓ 修理", "✓ repaired")
            : t("✕ 誤検知", "✕ false positive");
      const source =
        decision.origin === "rule"
          ? (decision.ruleId ?? t("ルール", "Rule"))
          : both(t, ORIGIN[decision.origin].label);
      return `<details class="case"><summary><span><b>${facts.damageClass}</b> ${escape(both(t, CLASS[facts.damageClass].name))}</span><span>${escape(road(t, facts))}</span><span class="num">${facts.confidence.toFixed(2)}</span><span>${badge(decision.origin, source)}</span><span class="num">${decision.priority}</span><span class="num">${decision.deadlineHours}h</span><span>${crew}</span></summary><p>${why(t, decision, facts, ruleById, adoptedIn, skillModel)}</p></details>`;
    })
    .join("\n");
}

/** The gate's reasons are written in English; this is their Japanese wording. */
function reasonJa(reason: string): string {
  const margin = /^north star did not improve by (.+)$/.exec(reason)?.[1];
  if (margin !== undefined) {
    return `リスクの改善が${margin}に届かない`;
  }
  return reason === "guardrail violated" ? "ガードレール違反" : reason;
}

const japanese: Tr = (ja) => ja;

/** Named as it was where it got repaired first; the other side says what it had become by then. */
function shiftJa(shift: RepairShift): string {
  const first = isSooner(shift) ? shift.after : shift.before;
  const point = ({ day, damageClass }: RepairPoint): string =>
    `${day === null ? "月末まで未補修" : `${day + 1}日目`}${damageClass === first.damageClass ? "" : `（${CLASS[damageClass].name[0]}に悪化）`}`;
  return `${CLASS[first.damageClass].name[0]}（${first.damageClass}）・${road(japanese, shift)}、${shift.openedDay + 1}日目に発生（seed ${shift.seed}）: ${point(shift.before)} → ${point(shift.after)}`;
}

/** One damage whose repair day the proposal moved, labelled in words as well as colour. */
function shiftItem(t: Tr, shift: RepairShift): string {
  const label = isSooner(shift)
    ? `<span class="ok">${t("↑ 早まる", "↑ sooner")}</span>`
    : `<span class="ng">${t("↓ 遅れる", "↓ later")}</span>`;
  return `<li>${label} ${escape(t(shiftJa(shift), describeShift(shift)))}</li>`;
}

function roundCards(t: Tr, records: ReadonlyArray<RoundRecord>): string {
  return records
    .slice(1)
    .map((record, i) => {
      const before = (records[i]?.holdout.riskExpected ?? record.holdout.riskExpected).toFixed(2);
      const after = record.holdout.riskExpected.toFixed(2);
      const proposals = record.proposals
        .map(({ proposal, gate, adopted }) => {
          const change = (gate.candidateRisk / gate.baselineRisk - 1) * 100;
          const verdict = adopted
            ? `<span class="ok">${t("✓ 採用", "✓ adopted")}</span>`
            : gate.passed
              ? `<span class="muted">${t("承認されず", "declined by the reviewer")}</span>`
              : `<span class="ng">✕ ${escape(t(gate.reasons.map(reasonJa).join("、"), gate.reasons.join(", ")))}</span>`;
          return `<li><details><summary><span class="mono">${escape(proposal.id)}</span> ${escape(describeWhen(t, proposal.when))} → ${t(`優先度${proposal.then.priority}`, `priority ${proposal.then.priority}`)} <span class="num">${change >= 0 ? "+" : ""}${change.toFixed(1)}%</span> <span class="muted">${moves(t, gate.shifts)}</span> ${verdict}</summary><ul class="shifts">${gate.shifts.examples.map((shift) => shiftItem(t, shift)).join("")}</ul><p class="muted">${escape(proposal.rationale)}</p></details></li>`;
        })
        .join("");
      return `<article class="round"><h3>${t(`第${record.round}ラウンド`, `Round ${record.round}`)} <span class="muted">${t(`holdout リスク ${before} → ${after}、ルール${record.rules.length}本`, `holdout risk ${before} → ${after}, ${record.rules.length} rules`)}</span></h3><ol>${proposals || `<li class="muted">${t("提案なし", "no proposals")}</li>`}</ol></article>`;
    })
    .join("\n");
}

type Outcome = RoundRecord["proposals"][number];

/** One damage the LLM skill judged, that an adopted rule then got repaired sooner on the same seed. */
interface Story {
  readonly round: number;
  readonly outcome: Outcome;
  readonly approvedBy: string | undefined;
  readonly fixed: RepairShift;
  /** A damage the same rule made wait longer, for the trade-off. */
  readonly waited: RepairShift | undefined;
}

/** Prefers a crack that turned into something worse while it waited. */
function findStory(records: ReadonlyArray<RoundRecord>): Story | undefined {
  const stories = records.flatMap((record) =>
    record.proposals
      .filter((outcome) => outcome.adopted)
      .flatMap((outcome) =>
        outcome.gate.shifts.examples
          .filter(
            (shift) =>
              isSooner(shift) &&
              shift.before.triage?.origin === "llm" &&
              shift.after.triage?.ruleId === outcome.proposal.id,
          )
          .map((fixed) => ({
            round: record.round,
            outcome,
            approvedBy: record.rules.find((rule) => rule.id === outcome.proposal.id)?.approvedBy,
            fixed,
            waited: outcome.gate.shifts.examples.find((shift) => !isSooner(shift)),
          })),
      ),
  );
  return (
    stories.find(({ fixed }) => fixed.before.damageClass !== fixed.after.damageClass) ?? stories[0]
  );
}

function timelineRow(
  t: Tr,
  label: string,
  shift: RepairShift,
  point: RepairPoint,
  days: number,
): string {
  const end = point.day ?? days;
  const pct = (day: number): string => `${((day / days) * 100).toFixed(2)}%`;
  const name = both(t, CLASS[point.damageClass].name);
  const repaired =
    point.day === null
      ? t("月末まで未補修", "still open at the end of the month")
      : t(`${point.day + 1}日目に補修`, `repaired on day ${point.day + 1}`);
  const state =
    point.damageClass === shift.after.damageClass
      ? ""
      : t(`・その時点で${name}`, `, a ${name.toLowerCase()} by then`);
  const tone = point === shift.after ? "ok" : "ng";
  return `<div class="tl-row"><span class="tl-label">${escape(label)}</span><div class="tl-track"><span class="tl-wait" style="left:${pct(shift.openedDay)};width:${pct(end - shift.openedDay)}"></span><span class="tl-dot ${tone}" style="left:${pct(end)}"></span></div><span class="tl-note">${escape(repaired + state)}</span></div>`;
}

/** What the agent got wrong, how the factory fixed it, and the re-test on the same seed. */
function storySection(t: Tr, story: Story, skillModel: string, days: number): string {
  const { fixed, outcome, waited } = story;
  const { proposal, gate } = outcome;
  const judged = fixed.before.triage;
  const ruled = fixed.after.triage;
  if (judged === null || ruled === null || fixed.after.day === null) {
    return "";
  }
  const name = both(t, CLASS[fixed.after.damageClass].name);
  const where = road(t, fixed);
  const worse = fixed.before.damageClass !== fixed.after.damageClass;
  const worseName = both(t, CLASS[fixed.before.damageClass].name);
  const waitedTill =
    fixed.before.day === null
      ? t("月末まで補修されず", "It was still open at the end of the month")
      : t(
          `${fixed.before.day + 1}日目まで補修されず`,
          `It waited until day ${fixed.before.day + 1}`,
        );
  const change = ((gate.candidateRisk / gate.baselineRisk - 1) * 100).toFixed(1);
  const approval =
    story.approvedBy === "human"
      ? t("人が承認した。", "A person approved it.")
      : t(
          "（このサンプルは --auto-approve で承認）",
          "(This sample approved it with --auto-approve.)",
        );
  const earlier =
    fixed.before.day === null
      ? t("月末まで残っていた損傷が直った", "fixed instead of left open")
      : t(
          `${fixed.before.day - fixed.after.day}日早い`,
          `${fixed.before.day - fixed.after.day} days sooner`,
        );
  const steps = [
    {
      title: t("① エージェントの判断", "① What the agent decided"),
      body: t(
        `${fixed.openedDay + 1}日目に発生した${name}（${where}、確信度${judged.confidence.toFixed(2)}）。採用ルールに当たらないので、LLM スキル（${skillModel}）が優先度${judged.priority}・期限${judged.deadlineHours}時間と判定した。優先度が低く、${waitedTill}、${worse ? `その間に${worseName}に悪化した。` : "待たされた。"}`,
        `A ${name.toLowerCase()} appeared on day ${fixed.openedDay + 1} (${where}, confidence ${judged.confidence.toFixed(2)}). No adopted rule matched, so the LLM skill (${skillModel}) gave it priority ${judged.priority}, deadline ${judged.deadlineHours} hours. At that priority crews did not get to it: ${waitedTill.toLowerCase()}${worse ? `, and it became a ${worseName.toLowerCase()} meanwhile.` : "."}`,
      ),
    },
    {
      title: t("② ファクトリーの修正", "② How the factory fixed it"),
      body: t(
        `第${story.round}ラウンドで分析モデルが1か月の結果を読み、ルール ${proposal.id}「${describeWhen(t, proposal.when)} → 優先度${proposal.then.priority}・${proposal.then.deadlineHours}時間${proposal.code === undefined ? "" : "（コードで案件ごとに計算）"}」を提案した。replay ゲート（改善用10シード）でリスク ${gate.baselineRisk.toFixed(2)} → ${gate.candidateRisk.toFixed(2)}（${change}%）、ガードレール違反${gate.candidateViolations}件で合格。${approval}`,
        `In round ${story.round} the analyst model read the month's outcomes and proposed rule ${proposal.id}: ${describeWhen(t, proposal.when)} → priority ${proposal.then.priority}, within ${proposal.then.deadlineHours} hours${proposal.code === undefined ? "" : " (computed case by case by its code)"}. The replay gate (ten improvement seeds) passed it: risk ${gate.baselineRisk.toFixed(2)} → ${gate.candidateRisk.toFixed(2)} (${change}%), ${gate.candidateViolations} guardrail violations. ${approval}`,
      ),
      quote: proposal.rationale,
    },
    {
      title: t("③ 同じ条件で再テスト", "③ The re-test on the same seed"),
      body: t(
        `同じシード ${fixed.seed}・同じ損傷を再生すると、ルール ${proposal.id} が優先度${ruled.priority}を付け、${fixed.after.day + 1}日目に${name}のまま補修された（${earlier}）。`,
        `Replaying seed ${fixed.seed} with the same damage, rule ${proposal.id} gave it priority ${ruled.priority} and crews repaired it on day ${fixed.after.day + 1}, still a ${name.toLowerCase()} (${earlier}).`,
      ),
    },
  ];
  const tradeOff = t(
    `代わりに待たされる損傷も出る。このルールで補修日が${moves(t, gate.shifts)}（10シードの合計）。`,
    `Others wait longer in exchange. With this rule: ${moves(t, gate.shifts)}.`,
  );
  return `<p class="lead">${t(
    `エージェントの判断が直るまでを1件で追う。改善用シード ${fixed.seed} の同じ1か月を、ルール ${proposal.id} の採用前と後で再生した。損傷の発生と検出は乱数が固定されていて、変わるのは判定と配班だけ。`,
    `One damage, followed from the agent's decision to the fix. The same month on improvement seed ${fixed.seed}, replayed before and after rule ${proposal.id}. Damage and detections come from fixed random numbers; only the decisions and the crews' choices change.`,
  )}</p>
<div class="timeline">
${timelineRow(t, t(`採用前（LLM 優先度${judged.priority}）`, `Before (LLM, priority ${judged.priority})`), fixed, fixed.before, days)}
${timelineRow(t, t(`採用後（${proposal.id} 優先度${ruled.priority}）`, `After (${proposal.id}, priority ${ruled.priority})`), fixed, fixed.after, days)}
<div class="tl-row tl-axis"><span></span><div class="tl-scale"><span>${t("1日目", "day 1")}</span><span>${t(`${days}日目`, `day ${days}`)}</span></div><span></span></div>
</div>
<ol class="story">
${steps.map((step) => `<li><h3>${escape(step.title)}</h3><p>${escape(step.body)}</p>${step.quote === undefined ? "" : `<p class="muted small">${t("分析モデルの根拠", "The analyst's rationale")}: ${escape(step.quote)}</p>`}</li>`).join("\n")}
</ol>
<p class="muted small">${escape(tradeOff)}${waited === undefined ? "" : ` ${t("遅れた例", "One that waited longer")}: ${escape(t(shiftJa(waited), describeShift(waited)))}`}</p>`;
}

/** Self-contained HTML (images inlined, no scripts) that walks through each stage of one run. */
export function renderDashboard(input: DashboardInput, lang: Lang): string {
  const t: Tr = (ja, en) => (lang === "ja" ? ja : en);
  const first = input.records[0];
  const last = input.records.at(-1);
  if (first === undefined || last === undefined) {
    throw new Error("no rounds to show");
  }
  const before =
    first.rules.length === 0
      ? t("ルールなし（第0ラウンド）", "No rules (round 0)")
      : t(
          `第0ラウンドのルール（${first.rules.length}本）`,
          `Round-0 rules (${first.rules.length})`,
        );
  const final = t(`最後のルール（${last.rules.length}本）`, `Final rules (${last.rules.length})`);
  const day = input.after.day + 1;
  const story = findStory(input.records);
  const sample = [...input.after.triaged].sort(
    (a, b) => b.decision.priority - a.decision.priority,
  )[0];
  const otherLanguage = t(
    `<a href="${DASHBOARD_FILES.en}" hreflang="en">English</a>`,
    `<a href="${DASHBOARD_FILES.ja}" hreflang="ja">日本語</a>`,
  );
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${t("road-triage ダッシュボード", "road-triage dashboard")} · ${escape(input.runId)}</title>
<style>
.viz-root { color-scheme: light; --surface-1: #ffffff; --surface-2: #f6f6f4; --grid: #e4e4e2; --text-primary: #191919; --text-secondary: #666666; --s1: #257de0; --s2: #f47230; --s3: #00b894; --good: #0aac23; --critical: #dc3c3d; }
@media (prefers-color-scheme: dark) { .viz-root { color-scheme: dark; --surface-1: #191919; --surface-2: #222222; --grid: #383838; --text-primary: #efefef; --text-secondary: #9c9c9c; --s1: #338ced; --s2: #e76624; --s3: #00a888; } }
* { box-sizing: border-box; }
body { margin: 0; }
.viz-root { background: var(--surface-1); color: var(--text-primary); font: 15px/1.6 system-ui, -apple-system, "Hiragino Sans", "Segoe UI", sans-serif; padding: 32px clamp(16px, 4vw, 48px) 64px; min-height: 100vh; }
h1 { font-size: 26px; margin: 0 0 4px; }
h2 { font-size: 19px; margin: 44px 0 6px; }
h3 { font-size: 15px; margin: 0 0 8px; }
.lead { margin: 0 0 16px; max-width: 70em; }
.muted { color: var(--text-secondary); }
.small { font-size: 12px; }
.num { font-variant-numeric: tabular-nums; text-align: right; white-space: nowrap; }
.mono { font-family: ui-monospace, Menlo, monospace; }
svg { display: block; width: 100%; height: auto; }
.flow .node { fill: var(--surface-2); stroke: var(--grid); }
.flow .node.sim { stroke-dasharray: 5 4; stroke: var(--text-secondary); }
.flow .node-title { fill: var(--text-primary); font-size: 14px; font-weight: 600; }
.flow .node-detail, .flow .lane, .flow .edge-label { fill: var(--text-secondary); font-size: 12px; }
.flow .edge { stroke: var(--text-secondary); stroke-width: 1.5; }
.flow .arrowhead { fill: var(--text-secondary); }
rect.s1, .sw.s1, .seg.s1 { fill: var(--s1); background: var(--s1); }
rect.s2, .sw.s2, .seg.s2 { fill: var(--s2); background: var(--s2); }
rect.s3, .sw.s3, .seg.s3 { fill: var(--s3); background: var(--s3); }
.cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 14px; }
.card { margin: 0; background: var(--surface-2); border-radius: 10px; overflow: hidden; }
.card figcaption { display: flex; flex-direction: column; gap: 4px; padding: 10px 12px 12px; font-size: 13px; }
.box { fill: none; stroke: #ffd400; stroke-width: 5; paint-order: stroke; }
.box-label { fill: #ffd400; font: 700 26px system-ui, sans-serif; stroke: #000; stroke-width: 4px; paint-order: stroke; }
.detector { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 8px; background: var(--surface-2); border-radius: 10px; padding: 12px 14px; margin-top: 14px; font-size: 13px; }
.detector div b { display: block; font-size: 16px; }
.bar-row { display: grid; gap: 6px; margin: 14px 0; }
.bar-label { font-weight: 600; }
.bar { display: flex; gap: 2px; height: 22px; }
.seg { border-radius: 4px; min-width: 4px; }
.bar-legend { display: flex; flex-wrap: wrap; gap: 12px; font-size: 13px; }
.badge { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
.sw { display: inline-block; width: 10px; height: 10px; border-radius: 2px; }
.case summary, .case-head { display: grid; grid-template-columns: 1.4fr 1.6fr 0.6fr 1.2fr 0.5fr 0.6fr 0.8fr; gap: 8px; padding: 7px 8px; border-bottom: 1px solid var(--grid); font-size: 13px; cursor: pointer; }
.case-head { color: var(--text-secondary); cursor: default; }
.case summary::marker { content: ""; }
.case[open] summary { background: var(--surface-2); }
.case p { margin: 0; padding: 10px 12px 14px; background: var(--surface-2); font-size: 13px; border-bottom: 1px solid var(--grid); }
.rounds { display: grid; gap: 14px; }
.round { background: var(--surface-2); border-radius: 10px; padding: 12px 16px; }
.round ol { margin: 0; padding-left: 20px; font-size: 13px; }
.round li { margin: 4px 0; }
.round summary { cursor: pointer; }
.round p { margin: 4px 0 8px; }
.ok { color: var(--good); font-weight: 600; }
.ng { color: var(--critical); }
.shifts { margin: 6px 0; padding-left: 4px; list-style: none; }
.timeline { display: grid; gap: 10px; margin: 8px 0 18px; max-width: 70em; }
.tl-row { display: grid; grid-template-columns: 15em 1fr 18em; gap: 12px; align-items: center; font-size: 13px; }
.tl-track { position: relative; height: 14px; border-radius: 7px; background: var(--surface-2); }
.tl-wait { position: absolute; top: 4px; height: 6px; border-radius: 3px; background: var(--text-secondary); opacity: 0.5; }
.tl-dot { position: absolute; top: 0; width: 14px; height: 14px; margin-left: -7px; border-radius: 50%; border: 2px solid var(--surface-1); }
.tl-dot.ok { background: var(--good); }
.tl-dot.ng { background: var(--critical); }
.tl-scale { display: flex; justify-content: space-between; color: var(--text-secondary); font-size: 12px; }
.story { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 14px; margin: 0 0 10px; padding: 0; list-style: none; }
.story li { background: var(--surface-2); border-radius: 10px; padding: 12px 16px; }
.story p { margin: 0 0 6px; font-size: 14px; }
.note { margin-top: 40px; color: var(--text-secondary); font-size: 12px; max-width: 70em; }
</style>
</head>
<body>
<main class="viz-root">
<h1>${t("road-triage ダッシュボード", "road-triage dashboard")}</h1>
<p class="lead muted">run ${escape(input.runId)} · ${t(`スキル ${escape(input.models.skill)}、分析モデル ${escape(input.models.analyst)} · 数値はすべてシミュレーター上のもの。グラフは <a href="report.html">report.html</a>`, `skill ${escape(input.models.skill)}, analyst ${escape(input.models.analyst)} · every figure comes from the simulator. Charts: <a href="report.html">report.html</a>`)} · ${otherLanguage}</p>

<h2>${t("1. 全体の流れ", "1. How it works")}</h2>
<p class="lead">${t(
    "上の段は毎日の判定。道路から上がってきた損傷の検出を重複統合し、固定のガードレール、採用済みのルール、残りを LLM スキルの順に判定して、優先度の高い順に作業班を出す。下の段は改善ループ。1か月の結果から分析モデルがルールを提案し、replay ゲート（同じ乱数で再シミュレーション）を通ったものだけを人が承認して、上の段の「採用ルール」に加える。点線の2つはシミュレーターが代わりに出している部分。",
    "The top row is the daily triage. Detections from the road are deduplicated, then judged in order: the fixed guardrail, the adopted rules, and the LLM skill for everything else; crews go to the highest priorities first. The bottom row is the improvement loop. From a month's outcomes the analyst model proposes rules; only those that pass the replay gate (the same month simulated again with the same random numbers) go to a person, and the approved ones join the adopted rules above. The simulator stands in for the two dashed boxes.",
  )}</p>
${flow(t, input.after, input.records)}
${
  story === undefined
    ? ""
    : `
<h2>${t("2. エージェントの判断が直るまで（1件の例）", "2. One mistake, fixed")}</h2>
${storySection(t, story, input.models.skill, input.days)}`
}

<h2>${t("3. 検出器が画像から判定するもの", "3. What a detector reads from a road image")}</h2>
<p class="lead">${t(
    "道路の画像から、どこに・どの種類の損傷があるかを見つけ、確信度を付ける。黄色の枠はデータセットに付いている正解の注記で、検出器が当てにいく対象。",
    "It finds where the damage is and what kind, with a confidence. The yellow boxes are the dataset's ground-truth annotations: what a detector tries to find.",
  )}</p>
<section class="cards">
${input.images.map((image) => figure(t, image)).join("\n")}
</section>
${
  sample === undefined
    ? ""
    : `<div class="detector"><div><span class="muted">${t("損傷クラス", "Damage class")}</span><b>${sample.facts.damageClass} ${escape(both(t, CLASS[sample.facts.damageClass].name))}</b></div><div><span class="muted">${t("確信度", "Confidence")}</span><b>${sample.facts.confidence.toFixed(2)}${t(`（${confidenceBand(t, sample.facts.confidence)}）`, ` (${confidenceBand(t, sample.facts.confidence)})`)}</b></div><div><span class="muted">${t("場所", "Location")}</span><b>${t("区間", "segment")} ${escape(sample.facts.segmentId)}</b></div><div><span class="muted">${t("道路台帳から付く属性", "From the road register")}</span><b>${escape(road(t, sample.facts))}</b></div><div><span class="muted">${t("同じ場所の検出", "Detections at the spot")}</span><b>${t(`${sample.facts.detectionCount}件を統合`, `${sample.facts.detectionCount} merged`)}</b></div></div>
<p class="muted small">${t(
        `↑ ${day}日目に届いた検出の1件。road-triage が受け取るのはこの形で、確信度0.5未満には誤検知が多い。`,
        `↑ One detection from day ${day}. This is all road-triage receives; below 0.5 confidence, many are false positives.`,
      )}</p>`
}
<p class="muted small">${t(
    `参考画像: RDD2022 (Arya, Maeda, Sekimoto et al., 2022, <a href="https://doi.org/10.6084/m9.figshare.21431547.v1">doi:10.6084/m9.figshare.21431547.v1</a>) の日本の画像。CC BY-SA 4.0、無加工、枠はデータセットの注記。road-triage がこれらの画像を処理したわけではなく、デモの検出器はシミュレーターが代わりに出している。`,
    `Reference photos: images from Japan in RDD2022 (Arya, Maeda, Sekimoto et al., 2022, <a href="https://doi.org/10.6084/m9.figshare.21431547.v1">doi:10.6084/m9.figshare.21431547.v1</a>), CC BY-SA 4.0, unmodified; the boxes are the dataset's annotations. road-triage does not process these images: in this demo the simulator stands in for the detector.`,
  )}</p>

<h2>${t(`4. ある1日の流れ（${day}日目、holdout seed ${input.seed}）`, `4. One day (day ${day}, holdout seed ${input.seed})`)}</h2>
<p class="lead">${t(
    `同じ日・同じ道路を、${before}と最後のルール（${last.rules.length}本）で比べた。ルールが増えるほど LLM に聞く件数が減り、出動先の顔ぶれが変わる。`,
    `The same day on the same roads, before the loop (round 0, ${first.rules.length} rules) and with the final ${last.rules.length} rules. The more rules, the fewer cases go to the LLM, and the crews' list changes.`,
  )}</p>
${originBar(t, input.before, before)}
${originBar(t, input.after, final)}
<h3 style="margin-top:20px">${t(
    `最後のルールで、その日に新しく判定した${input.after.triaged.length}件（行を押すと理由）`,
    `The ${input.after.triaged.length} cases first triaged that day under the final rules (click a row for the reason)`,
  )}</h3>
<div class="case-head"><span>${t("損傷", "Damage")}</span><span>${t("道路", "Road")}</span><span class="num">${t("確信度", "Confidence")}</span><span>${t("判定元", "Decided by")}</span><span class="num">${t("優先度", "Priority")}</span><span class="num">${t("期限", "Deadline")}</span><span>${t("その日の出動", "Crew that day")}</span></div>
${caseRows(t, input.after, last.rules, input.records, input.models.skill)}

<h2>${t("5. 改善ループの各ラウンド", "5. Each round of the improvement loop")}</h2>
<p class="lead">${t(
    "分析モデルの提案ごとに、改善用の10シードで replay したリスクの変化（マイナスほど良い）と結果。採用の条件は 0.5% 以上の改善とガードレール違反0件で、そのうえで人が承認する。「早まる・遅れる」は、同じシードを提案ありとなしで走らせ、実在する損傷の補修日が動いた件数（10シードの合計）。リスクが下がっても、待たされる損傷は出る。行を押すと、賭かっているリスク（動いた日数×その損傷の1日のリスク）が大きい例を、早まる側と遅れる側から3件ずつ出す。holdout リスクは採用に使っていない5シードで測った値。",
    "For each proposal from the analyst model: the change in risk when replayed on the ten improvement seeds (negative is better), and what happened to it. Adoption needs at least 0.5% less risk and zero guardrail violations, and then a person's approval. Sooner and later count the real damage whose repair day moved when the same seeds ran with and without the proposal (summed over the ten seeds): even when risk falls, some damage waits longer. Click a row for the moves with the most risk at stake (days moved × that damage's daily risk), three each way. Holdout risk is measured on five seeds never used for adoption.",
  )}</p>
<section class="rounds">
${roundCards(t, input.records)}
</section>
<p class="note">${t(
    "すべて合成シミュレーター上の結果で、実在の自治体のデータでは検証していない。単価は packages/sim/src/costs.ts に出典を書いた国交省の参考値。参考画像は CC BY-SA 4.0 で、このリポジトリの他の部分とはライセンスが別。",
    "All results come from a synthetic simulator and have not been checked against any real municipality's data. Unit costs are the MLIT reference values cited in packages/sim/src/costs.ts. The reference photos are CC BY-SA 4.0, a different license from the rest of this repository.",
  )}</p>
</main>
</body>
</html>
`;
}
