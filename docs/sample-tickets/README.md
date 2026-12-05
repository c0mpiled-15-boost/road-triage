# Sample tickets from live factory rounds

These eight tickets come from live rounds run on 2026-12-05 with the real models. [`tickets.json`](tickets.json) is the ticket store exactly as the rounds left it. [`conditions.json`](conditions.json) holds the operating conditions behind the last round.

## How they were made

- **#1 and #2** were filed by a staff member from the desk. Filing #1 started a round, and #2 arrived while that round ran. When the round ended, it started a follow-up round on its own to read #2. Both were classified before the desk switched to English, so their verdict reasons are in Japanese.
- **#3 to #8** were raised by the app itself. A supervisor saved operating conditions for 2026-12-05 to 2026-12-18 (one crew instead of two, three times the usual new damage), which started a round under them. At the start of that round, the app read the simulated month and filed tickets for high-risk cases that waited too long and cracks that became potholes. It filed at most three per kind. The same round classified them.

## What the factory decided

| Ticket | Raised by | Kind              | Verdict | Why                                                                                                                                                    |
| ------ | --------- | ----------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| #1     | Staff     | Opinion           | C       | The staff member recorded that the repair was waiting for an asphalt order. Code makes any ticket with a recorded hold C: the delay is outside triage. |
| #2     | Staff     | Opinion           | D       | The analyst found that priority 61 sits in a band where every case was repaired, and this one was too.                                                |
| #3     | App       | Long wait         | D       | A single detection at 0.025 confidence; deferring it behind better-supported hazards was reasonable.                                                   |
| #4     | App       | Long wait         | D       | A single detection at 0.180 confidence, not near a school or on an emergency route.                                                                    |
| #5     | App       | Long wait         | D       | Judged B, and the analyst proposed R011 for it. Replay gave risk 974.11 → 973.84 (−0.0%), short of the 0.5% bar, so code turned it into D.           |
| #6     | App       | Crack → pothole   | D       | R008 had already raised this crack near a school; the later pothole alone did not justify ranking it higher.                                           |
| #7     | App       | Crack → pothole   | D       | Judged B; the proposed R013 replayed at 974.11 → 974.10 (−0.0%), so code turned it into D.                                                            |
| #8     | App       | Crack → pothole   | D       | Judged B; the proposed R010 replayed at 974.11 → 974.27 (+0.0%), so code turned it into D.                                                             |

No proposal passed the replay gate in the round under operating conditions, so no release was made and `data/releases.jsonl` is unchanged. Risk figures are higher than in the sample runs because that month had one crew and three times the damage.

Verdicts A to D are defined in [the ticket design (Japanese)](../requirements/factory-tickets.md). The code that enforces C for a hold and D for a failed replay is [`packages/factory/src/tickets.ts`](../../packages/factory/src/tickets.ts).
