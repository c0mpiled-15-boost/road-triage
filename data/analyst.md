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
- `situations`: the 25 situations with the highest `pain` (not all of them; `metrics.wastedTrips`
  also counts trips in situations not listed). `stillOpen` = cases never repaired, `meanAgeDays` =
  how long they waited, `falsePositives` = wasted trips, `meanPriority` = the priority they were
  given, `decidedByLlm` = how many the LLM judged. `confidenceBand` is the detector confidence:
  `low` < 0.5, `mid` 0.5 to < 0.8, `high` ≥ 0.8.
- `pain` is the sum of two terms: stillOpen × meanAgeDays × class weight (D00, D10: 1; D20: 2;
  D40: 4) × trafficClass, plus 5 × falsePositives. It ranks where to look, not what to do:
  `falsePositives` only counts cases a crew actually visited, so `stillOpen` in a `low` band can be
  mostly false positives nobody checked.
- `priorityBands`: for each 10-point priority band, how many cases got it, what share crews
  repaired, and how long they waited.
- `history`: every rule proposed in earlier rounds, whether it was adopted, and how much it changed
  risk in replay (`replayRiskChangePercent`, negative is better). Do not repeat a rejected rule;
  learn from what worked.

## Choosing a priority that changes outcomes

The **cut-off** is the lowest band in `priorityBands` whose `repairedShare` is at least 0.5. Crews
reach cases at or above it and rarely reach cases below it. A rule changes outcomes only by moving
cases across it:

- **Promote**: the groups it matches have `meanPriority` below the cut-off and are real, harmful
  and waiting (`stillOpen`, long `meanAgeDays`, few `falsePositives`). Set the priority at or above
  the cut-off band; a band above it is safer, since cases just at the cut-off still compete.
- **Demote**: the groups it matches are low-harm or likely false (`low` confidence,
  `falsePositives` > 0). Set the priority at or below the lowest `meanPriority` of every group it
  matches, so it never raises any of them. A demotion helps even when a group's mean is already
  below the cut-off: `falsePositives` > 0 means crews still reached some of its cases.
- Crew capacity is fixed, so every promotion pushes other cases below the cut-off. Promote groups
  that are clearly worse than what sits just above the cut-off, and prefer demotions to free crews.

Rule conditions:

- `minConfidence` is inclusive (confidence ≥ value), `maxConfidence` exclusive (confidence < value).
  Never raise a group restricted to `low` confidence.
- Leave conditions null when they should not restrict the rule. A broader rule covers more cases
  (and cuts LLM calls), but must not promote harmless ones.

## Acceptance

Every proposal is replayed on the same simulated months with and without it. It is adopted only if
`riskExpected` goes down by at least 0.5% and the guardrail is never violated, and then a person
approves it. Nudging a priority by a few points rarely clears that bar; propose changes large
enough to reorder which cases crews reach first. Write a
`rationale` a city engineer can check: cite the numbers from the situation table that motivated it.
