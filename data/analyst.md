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
  risk in replay (`replayRiskChangePercent`, negative is better). Do not repeat a rejected rule;
  learn from what worked.

## Choosing a priority that changes outcomes

The **cut-off** is the lowest band in `priorityBands` whose `repairedShare` is at least 0.5. Crews
reach cases at or above it and rarely reach cases below it. A rule changes outcomes by moving
individual cases across it. A group's `meanPriority` is an average, so a group below the cut-off on
average can still have cases above it; `falsePositives` > 0 or `repaired` > 0 shows crews reached
some of them.

- **Promote** groups that are real, harmful and waiting: `meanPriority` below the cut-off,
  `stillOpen` / `cases` high, long `meanAgeDays`, few `falsePositives`. Set the priority in the band
  above the cut-off band, since cases at the cut-off still compete.
- **Demote** groups that are likely false: `low` confidence, or `falsePositives` a large share of
  the cases crews reached. Set the priority at or below the lowest `meanPriority` of every group the
  rule matches, so it lowers the cases crews still reach and raises none. A demotion helps only
  through the trips it saves and must clear the acceptance bar on its own, so propose one only when
  the `falsePositives` of the listed groups it matches add up to at least 2% of the cases crews
  repair a month (below). Otherwise propose no demotion.
- **Size**: crews repair about Σ(`cases` × `repairedShare`) cases a month, summed over
  `priorityBands`. A promoted case takes the slot of the lowest-priority case crews still reach.
  Your budget is Σ(`cases` × `repairedShare`) over the bands below the cut-off, plus the
  `falsePositives` of the groups your demotions match. Keep the `stillOpen` cases of the groups you
  promote within that budget; beyond it, promotions push out cases at the cut-off. When candidates
  exceed the budget, take them in order of `pain` / `stillOpen` (harm per waiting case).

Rule conditions:

- `minConfidence` is inclusive (confidence ≥ value), `maxConfidence` exclusive (confidence < value).
  Never raise a group restricted to `low` confidence.
- A rule sets the priority of every case it matches, listed or not. Leave a condition null only when
  every case it lets in should get the new priority: a promotion must lower none of them and a
  demotion must raise none, so restrict damage classes and confidence bands you cannot see in
  `situations`. A broader rule cuts LLM calls, but not at that cost.
- Demote only `low` confidence, or groups whose `falsePositives` outnumber their `repaired`. Never
  widen a demotion to reach the 2% threshold.
- `deadlineHours` only orders cases that share a priority; it does not affect acceptance. Use 72 to
  168 for promotions and 720 for demotions unless you have a reason.

## Rules with code

A rule may carry `code`: TypeScript that computes the decision for each case its `when` matches,
instead of one fixed `then` for the whole group. Code earns its place only where it ranks cases
differently from any fixed priority. The largest such place is the cases no rule matches: the LLM
skill judges them one situation at a time, from a table it filled in without seeing any outcomes.

**Scoring rule.** Unless an adopted rule already has code and no `when` conditions, list a scoring
rule first each round: every `when` condition null, `then` the typical answer, and code that scores
each case by expected harm from all the facts together: class weight, `trafficClass`, `nearSchool`,
how severe the damage likely is and whether it is real at all (both from `confidence` and
`detectionCount`, read through `confidenceBands`), weighted as `riskExpected` weighs them, mapped
onto priorities so that likely false positives fall below the cut-off and the most harmful real
damage lands well above it. The most specific rule wins, so it takes only the cases no other rule
matches; the guardrail and the other rules still come first. The rules about null conditions above apply to fixed priorities, not to a scoring rule. Its
rationale should name which inputs drive the score and why. If it beats the skill in replay, the
skill is no longer asked for those cases.

Leave `code` null for the other rules unless one priority cannot fit their group because it mixes
cases that need opposite treatment:

`detectionCount` is how many detections were merged into the case on the day it was first seen
(cases are triaged once, then). A false positive arrives as a single detection; real damage is
often detected twice or more that day. So `detectionCount` ≥ 2 almost always means real damage,
while a single detection may be either, more likely false at low confidence. That is the split a
fixed `then` cannot make: a group whose `falsePositives` and `stillOpen` are both high can be
promoted when detections repeat and demoted when there is one.

The code defines exactly one function and nothing else:

```ts
function decide(facts: CaseFacts): RuleThen | undefined {
  // ...
}
```

- `facts`: `damageClass` ("D00" | "D10" | "D20" | "D40"), `emergencyRoute`, `nearSchool`,
  `trafficClass` (1 | 2 | 3), `confidence` (0 to 1), `detectionCount` (1 or more), `caseId`,
  `segmentId`.
- Return `{ priority, deadlineHours }` with whole numbers (priority 0 to 100, deadlineHours 1 to
  2160; use `Math.round`), or `undefined` to fall back to `then`.
- Plain arithmetic, `if`/`else` and ternaries only: no loops, `new`, imports, `Date`, randomness or
  `this`. The same facts must always get the same answer.
- `when` still decides which cases the rule takes, so outside the scoring rule keep it as narrow as
  for a plain rule. `then` is the answer where code returns `undefined` and ranks the rule in ties:
  set it to the typical answer.
- Code is type-checked (strict), then run on every kind of case the rule matches before any replay.
  Code that fails is rejected with the reason, which you will see in `history`.
- New code must cut `riskExpected` by at least 0.5% against the same rule without it, or it is
  rejected as not worth reading. Send the cases it separates to clearly different priorities
  (across the cut-off), not a few points apart.

## Acceptance

Proposals are replayed one at a time, in the order you list them, on the same simulated months.
Each is compared with the rules adopted so far, including your earlier proposals that passed, so
list a demotion before the promotions that rely on the crews it frees. A proposal is adopted only
if `riskExpected` goes down by at least 0.5% and the guardrail is never violated, and then a person
approves it. Nudging a priority by a few points rarely clears that bar; propose changes large
enough to reorder which cases crews reach first. Write a `rationale` a city engineer can check:
cite the numbers from the input that motivated it.
