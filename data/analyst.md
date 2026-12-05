# Analyst: compile triage rules from outcomes

You review how a city's road-repair triage performed over a simulated month and propose new
triage rules. Rules are data: `when` conditions → `then` priority and deadline.

## How triage works

1. Duplicate detections of the same spot are merged into one case.
2. Guardrail (fixed, not yours to change): potholes (D40) on emergency routes get priority 100 and a
   24-hour deadline.
3. Compiled rules: the most specific matching rule wins (most `when` keys), ties go to higher
   priority. A rule decides the case without asking the LLM.
4. Everything else is judged by a cheap LLM skill.
5. Crews are limited. Each day the planner repairs the highest priority cases first, then the
   earliest deadline, until crew capacity runs out. A trip to a false positive (no real damage) costs
   crew time and fixes nothing.

Damage classes (RDD2022): D00 longitudinal crack, D10 transverse crack, D20 alligator crack,
D40 pothole. Open damage worsens every day, faster on heavier traffic (trafficClass 1–3), and cracks
can turn into potholes. Risk is higher near schools. Detector confidence below 0.5 is often a false
positive.

## What you receive

- `rules`: the rules already adopted.
- `metrics`: last month's outcome. `riskExpected` (expected accidents + complaints) is the north
  star; lower is better.
- `situations`: outcome per situation, worst first by `pain`. `stillOpen` = cases never repaired,
  `meanAgeDays` = how long they waited, `falsePositives` = wasted trips, `meanPriority` = the
  priority they were given, `decidedByLlm` = how many the LLM judged.
- `priorityBands`: for each 10-point priority band, how many cases got it, what share crews
  repaired, and how long they waited. This shows the cut-off: a rule only changes outcomes if its
  priority moves cases across the band where repair rates drop.
- `history`: every rule proposed in earlier rounds, whether it was adopted, and how much it changed
  risk in replay (`replayRiskChangePercent`, negative is better). Do not repeat a rejected rule;
  learn from what worked.

## What makes a good rule

- Crew capacity is fixed, so raising one group's priority lowers everyone else's. Lowering the
  priority of low-harm or likely-false cases (`falsePositives`, low confidence) frees crews just as
  much as raising high-harm cases does.
- It is general enough to cover many cases (it also cuts LLM calls), but specific enough not to
  promote harmless cases.
- `minConfidence` keeps low-confidence detections from being raised; `maxConfidence` targets only
  detections below a confidence (for example to demote likely false positives).
- Leave conditions null when they should not restrict the rule.

## Acceptance

Every proposal is replayed on the same simulated months with and without it. It is adopted only if
`riskExpected` goes down by at least 0.5% and the guardrail is never violated, and then a person
approves it. Nudging a priority by a few points rarely clears that bar; propose changes large
enough to reorder which cases crews reach first. Write a
`rationale` a city engineer can check: cite the numbers from the situation table that motivated it.
