# Meeting notes, week 49

## Sprint planning 2026-11-30

- Sprint 25 goal: bulk export ready for GA.
- Decision: the CSV importer rewrite moves to sprint 26.
- [ ] @tomas to split the export job into chunks of 10k rows by Wednesday
- [ ] @aiko to finish the empty states for the export screen
- [x] Backlog groomed before the meeting

## Product weekly sync 2026-11-30

- Sales: two renewals at risk over the export feature.
- Support: ticket volume up 12% after the billing outage.
- Marketing: spring campaign brief in progress.
- Research: pricing readout shared last week.
- Data: activation funnel dashboard is live.

## Pricing decision 2026-12-01

Context: 14 pricing interviews, readout from last week.

### Decisions
- Annual plans get a 15% discount, not 20%.
- Starter tier stays at $12 per seat.

### Actions
- [ ] @omar to update the pricing page copy by Friday
- [ ] @ben to add plan mix to the revenue dashboard

## Customer call: Brightpath 2026-12-01

- Dana confirmed the renewal depends on bulk export.
- Action: Omar will send the export beta invite by Wednesday

## Design crit 2026-12-02

- Walked through checkout flows 3 and 4.
- Lots of discussion about the address form.
- Should we drop the coupon field? Not decided.

## Q1 planning offsite prep 2026-12-02

- Went through every team's wish list.
- Long discussion about platform investment vs new bets.
- Agenda for the offsite is still open.
- Need to decide the offsite format next week.

## Hiring debrief: senior PM 2026-12-02

- Agreed to make an offer to the final-round candidate.
- [ ] @elena to send the offer by Friday

## Analytics deep dive 2026-12-03

- The step 3 drop is mostly mobile Safari.
- We decided to ship the autofill fix before the redesign.
- [ ] fix the Safari autofill bug

## Launch go / no-go: bulk export 2026-12-03

- Final call: go for GA on 8 Dec.
- Rollback plan reviewed and approved.
- [ ] @lena to turn on the flag for 10% of accounts on Monday
- [ ] @felix to publish the launch post on Tuesday

## Roadmap review 2026-12-03

- Reviewed the 9 Q1 candidates.
- Top three are still open; leadership wants more data.

## Sprint review 2026-12-04

- Demoed the export job and the new empty states.
- Velocity 31 points.

## Daily standup 2026-12-02

- Export job blocked on the queue limit; Tomas pairing with Sam.
- Priya on the importer spike.

## Pricing research readout 2026-11-24

- 9 of 14 interviewees compare us to per-seat tools.
- Agreed to run a pricing decision meeting next week.
- [ ] @ruth to share the raw interview notes

## Incident review: billing outage 2026-11-25

- Root cause: retry storm after the payment provider timeout.
- Decision: add a circuit breaker before the next billing run.
- [ ] @lena to add the circuit breaker by 2 Dec
- [ ] @nina to send the customer follow-up email

## Sprint planning 2026-11-16

- Sprint 24 goal: billing reliability.
- [ ] @jonah to confirm on-call cover for the holidays
