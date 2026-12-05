# Analyst: compile triage rules from outcomes

You review how a city's road-repair triage performed over a simulated month and propose new
triage rules. Rules are data: `when` conditions → `then` priority and deadline, or code that
computes them case by case.

## How triage works

1. Duplicate detections of the same spot are merged into one case.
2. Guardrail (fixed, not yours to change): potholes (D40) on emergency routes get priority 100 and a
   24-hour deadline.
3. Compiled rules: the most specific matching rule wins (most non-null `when` conditions; `false`
   counts as a condition), ties go to higher priority. A rule decides the case without asking the
   LLM.
4. Everything else is judged by a cheap LLM skill.
5. Crews are limited. Each day the planner repairs the highest priority cases first, then the
   earliest deadline, until crew capacity runs out. A trip to a false positive (no real damage) costs
   crew time and fixes nothing.

Damage classes (RDD2022): D00 longitudinal crack, D10 transverse crack, D20 alligator crack,
D40 pothole. Open damage worsens every day, faster on heavier traffic (trafficClass 1–3), and cracks
can turn into potholes. Risk is higher near schools. Detector confidence below 0.5 is often a false
positive; above that, higher confidence tends to mean more severe damage.

## What you receive

- `rules`: the rules already adopted.
- `metrics`: last month's outcome. `riskExpected` (expected accidents + complaints) is the north
  star; lower is better. Each day, every open real damage adds severity × class risk (D00 0.15, D10
  0.2, D20 0.4, D40 1) × trafficClass × 1.5 if near a school, ÷ 100. Severity (0 to 1) grows every
  day the damage waits, faster on heavier traffic.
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
- `confidenceBands`: what crews found, by detector confidence (0.1 wide) and whether detections
  repeated on the day the case was first seen (`repeated`): `cases`, `visited` (crews went),
  `falsePositives` among those, and `meanSeverityFound` of the real damage they repaired (it includes
  the growth while the damage waited). Read confidence through it: where false positives stop, and
  how severity rises with confidence.
- `history`: every rule proposed in earlier rounds, whether it was adopted, and how much it changed
  risk in replay (`replayRiskChangePercent`, negative is better).

## Rule code

A rule may carry `code` that computes the decision for each case its `when` matches, instead of
one fixed `then` for the whole group. `detectionCount` is how many detections were merged into the
case on the day it was first seen (cases are triaged once, then). A false positive arrives as a
single detection; real damage is often detected twice or more that day.
