import type { CaseFacts, CaseOutcome, DamageClass, Decision, RuleWhen } from "@road-triage/domain";

/** Japanese wording, as the Mock desk (mock/app.ts) and the CLI dashboard write it. */
export const damageName = {
  D00: "縦ひび割れ",
  D10: "横ひび割れ",
  D20: "亀甲状ひび割れ",
  D40: "ポットホール",
} as const satisfies Record<DamageClass, string>;

export const origin = {
  guardrail: { label: "ガードレール", reason: "緊急路線の固定基準" },
  rule: { label: "採用ルール", reason: "採用ルールが一致" },
  llm: { label: "LLM スキル", reason: "該当ルールなし" },
} as const satisfies Record<Decision["origin"], { label: string; reason: string }>;

export const outcome = {
  repaired: "✓ 修理",
  falsePositive: "✕ 誤検知",
  waiting: "待ち",
} as const satisfies Record<CaseOutcome, string>;

/** The rule id for a rule decision, otherwise who decided. */
export function sourceOf(decision: Decision): string {
  return decision.origin === "rule"
    ? (decision.ruleId ?? origin.rule.label)
    : origin[decision.origin].label;
}

export function roadOf(facts: CaseFacts): string {
  return [
    facts.emergencyRoute ? "緊急路線" : undefined,
    facts.nearSchool ? "通学路" : undefined,
    `交通量${facts.trafficClass}`,
  ]
    .filter((part) => part !== undefined)
    .join("・");
}

export const approver = {
  human: "係長が承認",
  auto: "自動承認",
} as const satisfies Record<"human" | "auto", string>;

/** A rule's conditions in a few words, as the mock's release feed names them. */
export function ruleLabel(when: RuleWhen): string {
  if (Object.keys(when).length === 0) {
    return "全案件に共通する条件";
  }
  const road = when.emergencyRoute
    ? "緊急路線"
    : (when.minTrafficClass ?? 0) >= 3
      ? "交通量の多い道路"
      : "一般の道路";
  return `${road} · ${when.damageClass === undefined ? "対応順の見直し" : damageName[when.damageClass]}`;
}

/** Every condition of a rule, as the review queue lists them. */
export function conditionsOf(when: RuleWhen): string {
  const parts = [
    when.damageClass === undefined ? undefined : damageName[when.damageClass],
    when.emergencyRoute === undefined
      ? undefined
      : when.emergencyRoute
        ? "緊急路線"
        : "緊急路線以外",
    when.nearSchool === undefined ? undefined : when.nearSchool ? "通学路" : "通学路以外",
    when.minTrafficClass === undefined ? undefined : `交通量${when.minTrafficClass}以上`,
    when.minConfidence === undefined ? undefined : `確信度${when.minConfidence}以上`,
    when.maxConfidence === undefined ? undefined : `確信度${when.maxConfidence}未満`,
  ].filter((part) => part !== undefined);
  return parts.length === 0 ? "ほかのルールに当たらないすべての案件" : parts.join("・");
}
