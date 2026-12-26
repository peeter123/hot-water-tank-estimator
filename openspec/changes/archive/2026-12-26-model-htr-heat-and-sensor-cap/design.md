# Design

## Context

See proposal.md for the evidence. The model state is two temperatures, T_avg (energy) and T_ch (the hot layer), and
everything the user sees (tank water litres, shower litres, charge level) comes from the cold fraction
`f = (T_ch - T_avg) / (T_ch - T_cold)`. A single number therefore carries both the energy and the hot water. That
works while every joule above the cold water is hot water at T_ch, which a charge establishes and a draw from the top
keeps. It fails for heat that enters low in the tank below T_ch: HTR, and the mixing that widens the thermocline
between charges.

Current behaviour that matters here:
- With the option on, heat outside a run raises T_avg, so f falls and the litres rise.
- The sensor bounds act on T_avg. The thermocline cap lowers T_avg in one step once the reading is more than the
  tolerance below T_ch. The closure (calibration) compares the bounded T_avg at the run start with the true start
  average, while learning uses the plain balance without the bounds.
- Quiet windows already end at heat outside a run, and open 1 hour after it, when the option is on.

Symbols as in `docs/model.md`; new: L (heat below the hot layer, K of tank), `T_hot = T_avg - L`, D (draw capacity,
K), q (cap share in the band, 0-1).

## Goals / Non-Goals

**Goals:**
- Keep the HTR energy in the model, so the next closure is not 0.8 K too cold per K of HTR heat.
- Keep the hot water litres honest while HTR or drift mixes the layer at the sensor.
- No step of tens of litres for a 0.1 K step in the sensor reading.
- A loss coefficient learned from windows close enough to a charge that the sensor follows the standing loss
  (decision 4).

**Non-Goals:**
- A temperature for the water below the hot layer, or a second zone. L is energy only.
- Learning what share of the counted HTR energy reaches the tank (about 0.82 on the development installation).
- Short runs: their heat still raises the hot layer directly, as now.
- New options or entities. The new constants are fixed and documented.

## Decisions

### 1. A scalar "heat below the hot layer" L, in kelvin of the whole tank

T_avg keeps meaning the energy (`V * 1.163 * T_avg` Wh above 0 C). L is the part of it that is not hot water at T_ch,
and the litres use `T_hot = T_avg - L`. Bounds: `0 <= L <= T_avg - T_cold`. Decision 7 says what happens when T_avg
reaches T_ch.

How each event treats L (spec: tank-model):

| Event | T_avg | L |
|---|---|---|
| Heat outside a run, dE kWh | `+ dE * 1000 / (1.163 * V)` | the same rise |
| Draw (mixed or other) | drops as now | unchanged (water leaves from the top), then clamped |
| Standing loss, dt h | `- k * (T_avg - T_amb) * dt` as now | `- k * L * dt` |
| Charge | charged temperature | 0 |
| Lower bound raises T_hot by x | `+ max(0, x - L)` | `- min(x, L)` |
| Sensor above T_ch, step x | `+ max(0, x - L - credit)` | `- min(x, L)` |
| Cap lowers T_hot by x | `- min(x, D)` | `+ (x - min(x, D))` |

- **Why a scalar and not a zone.** No sensor measures the water below the hot layer, so its temperature cannot be
  checked. A second zone needs that measurement and more parameters; it stays with the backlog item
  `add-second-heat-source`.
- **Why the option stays on.** Turning it off drops real heat. Over the 10 closures from 2026-11-25, the charge error
  falls by 0.82 K per K of counted HTR heat (option off), so most of that heat reaches the tank.
- **Why L moves first when the sensor shows hot water.** Heat of cooling dumped at the coil for hours can heat the
  tank above the coil to T_ch. The lower bound (sensor still at T_ch) and the raise rule (sensor above T_ch) then show
  that the heat is hot water, and taking it from L avoids counting it twice. The existing "uncredited heat" of short
  runs and of runs without a charged temperature stays, but heat outside a run no longer goes into it, because it is
  now in L.
- **Loss on L.** `k * L * dt` gives L its share of the loss, so T_hot carries only its own. It is small (0.02 K/h at
  L = 5 K) and keeps L from outliving the energy it stands for.
- **Alternatives considered.** Suspending the cap while heat comes in outside a run: rejected, because the litres
  would still rise with HTR heat that is not hot water, and the cap would stop correcting real draws for hours.
  Learning a drift rate for the sensor: rejected by the analysis, because the excess fall ranges from 0.02 to 0.3 K/h
  per interval and depends on HTR and draws.

### 2. A cap step removes energy only as far as recent water can explain it

D is the sum over the water drawn in the 30 minutes before the step of `dV * (T_ch - T_cold) / V` (the most a litre
can take: hot water at T_ch out, cold water in), less the drop the model already applied for that water, less what
earlier cap steps used. The rest of the step goes to L.

- **Why.** The house water meter sees every litre that leaves the tank. When the sensor falls with no water drawn,
  no energy left the tank apart from the standing loss, which the model already applies. The sensor saw mixing. The
  cap still lowers T_hot, because the hot water above the sensor really shrank.
- **Why 30 minutes.** The sensor follows a draw within minutes. On 2026-11-19 a 12 L draw ended at 15:38 and the
  crossing came at 15:42. In the shower of 2026-10-29 the sensor fell from 54.0 to 50.0 C within 12 minutes of the
  start. 30 minutes covers a long shower and the sensor's lag. Group 3 backtests 15, 30 and 60 minutes, and the user
  picks.
- **Alternatives considered.** Capacity since the last charge: rejected, because other draws leave 0.8 of each
  litre's capacity (share 0.2), so about 12 K a day accumulates and nothing is ever mixing. A rule of "no water since
  the last step": rejected, because the 12 L draw of 2026-11-19 would then license a 10 K removal.

### 3. The thermocline cap grows over one tolerance below the tolerance

`q = ((T_ch - tolerance) - T_sensor) / tolerance`, limited to 0-1, and the cap on T_hot is
`T_ch - q * (T_ch - (T_s_avg + margin))`.

- **Why.** It is continuous: at q = 0 the cap is T_ch, which never binds, and at q = 1 it is the existing linear cap.
  The reading of 2026-11-19 (52.4 C, 1.54 K below T_ch 53.94 C) now gives q = 0.03 and a cap 0.4 K below T_ch,
  which does not bind at T_avg 50.2 C, instead of lowering T_avg by 10 K.
  A 0.1 K step anywhere in the band moves the cap by `0.1 / tolerance * (T_ch - linear cap)`, under 1 K for the
  development installation's numbers.
- **Why one tolerance wide.** The tolerance is already the user's statement of how far the sensor may sit below T_ch
  without meaning anything. Using it again adds no new setting, and a user who widens it widens the band. During a
  shower the sensor falls about 0.3 K/min (2026-10-29), so the band delays the full cap by about 5 minutes. The
  shower itself is counted as a mixed draw meanwhile.
- **Alternatives considered.** Limiting how far one update may lower T_avg: rejected, because it only spreads the
  same wrong energy loss over time. Requiring the reading to stay below the tolerance for some minutes: rejected,
  because it delays every correction and still steps afterwards.

### 4. No quiet window opens more than 12 hours after the last charge

Amended 2026-12-10 at task 4.2 (user decision). The first plan was no quiet window after heat outside a run until the
next charge. Task 4.1 showed that it removes none of the 37 windows of both exports: the calibrator forgets heat
outside a run at each charge, and a charge always came between that heat and the next window.

- **Rule.** A quiet window opens only within `QUIET_MAX_HOURS_AFTER_CHARGE = 12` hours after the last charge (the end
  of a heating run that charged the tank). A window that opened in time runs on until its usual end. The existing
  rules stay: no window opens within 1 hour after a run end, and with the option on, heat outside a run ends a window
  and none opens within 1 hour after it. With no charge known (a fresh calibrator, or a store without the time), no
  window opens until the next charge.
- **Why.** In the December export, the 6 windows that opened 1 to 9 hours after a charge gave 0.0034-0.0047 per hour,
  inside the October range, and 5 of the 6 that opened 13 to 41 hours after it gave 0.0061-0.0077 (mean 0.0065). In
  October the late windows ran 0.0007 higher and stayed in range. HTR before or during a window, the ambient
  temperature and cap steps showed no pattern. A likely mechanism is the thermocline creeping up towards the sensor as
  the tank ages after a charge, so the sensor falls faster than the tank loses heat; the data shows the timing, not
  the mechanism.
- **Why 12 hours.** 10 and 12 hours remove the same windows in both exports. The threshold is tight: a December window
  at 13.0 hours gave 0.0077, an October one at 12.4 hours 0.0037. Evening windows after a midday charge open 6 to 9
  hours after it, so the usual nightly window stays.
- **Cost.** It removes 14 of 37 windows (8 of 25 in October), and leaves 0.0027-0.0063 per hour (mean 0.0039). Two
  October estimates stay above 0.0051 (0.0057 and 0.0063), so no rule brings every estimate into that range. The rule
  rests on one heating-season export; group 5 and later exports check it.
- **Storage.** The calibration state saves the time of the last charge (default none). A store without it loads with
  none; a store with it loads in 0.2.0, which ignores the key.
- **Alternatives considered (task 4.1).** No window within 24 or 48 hours after any heat outside a run: rejected, the
  high windows sit 35 to 58 hours after such heat, with a charge in between, and it removes in-range windows. No
  window while the sensor is more than 0.5 K below T_ch: rejected, it leaves a December estimate at 0.0062 and
  truncates windows, which changes their estimates.

### 5. Visibility and storage

- The model's stored state gains `heat_below_hot_layer` (K); a store without it loads with 0, and 0.2.0 ignores it.
- "Tank average temperature" gets the attribute `heat_below_hot_layer` in kWh (`L * 1.163 * V / 1000`, 2 decimals),
  through the description's `attributes_fn`. The diagnostics state shows L.
- Events: heat outside a run records `below_hot_layer` (K added to L), and `released` (K of L moved into the hot
  layer) when the heat lifts T_avg to T_ch. A sensor-bound event records `removed` and `mixed` (K) for a cap step,
  and `from_below` (K taken from L) for the lower bound and the raise.
- Manual changes (settled 2026-12-10, group 2 review): the `set_tank_state` action states the whole tank, so it sets
  L to 0, like a charge. The "Hot water ran out" press and its undo shift T_avg by their drop and keep L, so the
  outputs still reach 0 after an accepted press and undo returns only the drop.
- `scripts/backtest.py` reports per closure the heat outside runs (K) and the cap steps of its interval (count, K
  removed, K mixed), and a list of quiet windows (start, hours, estimate, hours since heat outside a run, or none).

### 6. Acceptance by backtest

Baseline: the backtests of 2026-12-09 at the 0.2.0 code, volume 285 L, sensor height 0.58, tolerance 1.5 K, option
on (`private/analysis/backtest_2026-12-09_tol1.5_*.txt`). Mean absolute charge error, given and fitted: October
4.06 / 1.51 K, 2026-11-25 to 2026-12-09 3.59 / 3.53 K. The closures after HTR, given: 2026-11-27 -1.47, 2026-11-29
09:29 -1.68, 2026-12-04 -6.64, 2026-12-05 -1.23 K.

After groups 2 and 3, the closures after HTR are expected to move towards 0, and somewhat above it, because about
18 % of the counted HTR energy did not reach the tank. The December mean error is expected to fall and October's not
to rise by more than 0.1 K. October has no HTR, so only the band and the split act there. A result outside these is
a user decision before the group is committed.

Note from the group 2 review (2026-12-10): the "given" column carries a bias of about +4 K that has nothing to do with
HTR. In October, without heat outside runs, 22 of 23 given errors are positive, with a mean signed error of +4.06 K,
and the December closures without HTR are at +4.55 and +7.24 K. Moving the closures after HTR from negative to near
that bias raises the December given mean, so task 3.6 also judges them against the signed errors of the closures
without HTR and in the fitted column. The user chose on 2026-12-10 to judge the overshoot of group 2 (+1.7 to +4.0 K
given) on the combined table of group 3.

Amended 2026-12-10, after the group 3 review (user decision): the "given" column replays with the default start-up
energy of 0, so every given error carries about +S/C (+5 K on the development installation), and a change that makes
T_avg at the run start more accurate looks worse there. From group 3 on, the acceptance judges the given column with
the parameters the live installation uses (its learned start-up energy, other-draws hot share, loss coefficient,
thermocline width and usable fraction, read from its entities), at the code of the group before and of the group
under review. On that basis the closures after HTR should move towards 0, the December mean should not rise, and the
October mean should not rise by more than 0.1 K. The fitted column keeps its October guard of 0.1 K. The December
fitted error is judged again after group 4, because its fit is held by the drifted loss coefficient that group 4
addresses.

### 7. Heat outside a run does not fill the tank against the sensor

Added 2026-12-26, from the whole-change review (user decision: fix before the archive).

- **Problem.** L was set to 0 whenever T_avg reached T_ch, and T_ch rose with T_avg. On a nearly full tank with little
  water use, HTR heat reached T_ch while the sensor fell. The tank then read 100 % and every cap step was lost. In a
  simulated night (3.66 kWh over 12 h, sensor from 49.9 to 45.1 C, T_ch 50 C, 285 L), a start 1.1 to 8 K below T_ch
  ended at 242 L, against 131 to 133 L with 0.2.0. It also contradicted the cap: T_hot has to stay at or below it.
- **Rule.** When outside heat would lift T_avg above T_ch and the last sensor reading is below `T_ch - tolerance`, T_avg
  stops at T_ch, L takes the same rise, and the rest is dropped. Otherwise T_ch rises with T_avg, and the heat beyond
  the old T_ch also moves L into the hot layer, K for K. A cap step may leave L above 0 at T_avg = T_ch.
- **Why K for K.** Clearing L at once made the litres jump by about 100 L when the sensor crossed the edge of the
  tolerance by 0.1 K and the counter rose by 0.01 kWh (group 6 review). Now a small step of heat moves a small amount.
- **Why drop the rest.** T_avg above T_ch would mean a tank hotter than its hot layer, while the sensor reads colder.
  The counter overstates this heat by about 18 %, so an overcount is the likely explanation. The plain balance and the
  closure's heat still count it, so learning does not change.
- **Why the last reading.** The sensor can drop out for seconds, and one counter step in that time would otherwise clear
  L for good. The reading of an unavailable sensor is forgotten at the end of a run of at least 15 minutes and at a
  manual tank state, so a sensor that stays away does not hold the heat back for longer than one interval. The "Hot
  water ran out" press and its undo keep it, as they keep L.
- **A tank that was just charged stays full.** The user settled on 2026-12-10 (task 3.6) that a cap step keeps no mixing
  on a tank at T_ch with no water drawn since. That stays, as long as no heat outside a run was counted and no
  short run ended since the charge, and no drawn water has capacity left (with a hot share of 0, a draw can leave T_avg
  at T_ch). A step that changes nothing records no event, so it does not push others out of the log. The first draw,
  heat outside a run or short run (even one with little heat) after the charge lets the cap act in full: with a sensor
  far below T_ch the litres then drop in one step, as with a draw before.
- **Storage.** The last reading is stored as `last_tank_reading`, so a restart while the sensor is unavailable keeps it.
  A store without the key uses the stored sensor reading, and 0.2.0 ignores it.
- **L can last on a tank that is full, accepted.** When the sensor stays at the old T_ch while heat keeps coming, T_ch
  stops one tolerance above the reading, and further heat is dropped. From L 15 K at 55 C the tank then reads 72 % after
  8 kWh. The sensor shows only that the water above it is hot, so the model stays on the low side until the next charge.
  When the sensor rises with T_ch, about 5 kWh brings the same tank to 96 %.
- **Known gap, accepted.** A press resets the count of heat outside a run. If its undo brings T_avg back to T_ch with L
  at 0, caps do nothing until the next draw or heat. It needs a press and an undo on a tank that such heat had filled.
  A run of at least 15 minutes that ends without a charged temperature resets the count too. That needs the tank sensor
  and the flow and return readings to be unavailable at the run end.
- **Alternatives considered.** Letting T_ch rise and keeping L: rejected, a rising T_ch raises the cap and the shower
  litres while the sensor falls. Suspending outside heat while the sensor is below the band: rejected, that is where
  most HTR heat arrives, and it brings back the 0.8 K per K error of the closure.

### 8. A reclassified draw does not take energy that a cap step already took

Added 2026-12-26, from the same review.

- **Problem.** A draw counted as other gives capacity to a cap step. When the shower detection then reclassified it as
  mixed, its extra drop came on top. In a simulation 32 L took 6.38 K where hot water at T_ch can carry 4.60 K. The
  exports have no such case: twice a cap step came before a reclassification, and enough capacity was left.
- **Rule.** Each draw keeps what is left of its capacity and what cap steps took from it, for the same 30 minutes. The
  extra drop first uses what is left, then leaves out at most what was taken, and applies the remainder. Capacity that
  expired or was lost at a restart was not taken by a cap, so its part is still applied.
- **Learning.** The plain balance and the interval sums take the whole extra drop, because they have no cap steps.

## Risks / Trade-offs

- [The counter overstates the HTR heat by about 18 %] → The model ends a little warm after HTR nights (about +2 K
  after the 3.66 kWh night), against -6.6 K now. Learning that share is a non-goal and a possible follow-up.
- [The litres drop while HTR runs, as the sensor falls] → That is the hot water above the sensor shrinking. The
  lower bound returns the heat from L if the sensor recovers, and the next charge resets it. The live check watches
  one interval with HTR heat.
- [A real undetected loss of energy with no water metered, such as a leak past the meter] → It is counted as mixing.
  A leak is outside what the model can see in any case.
- [Fewer loss estimates] → The 12-hour rule removes about a third of the windows. k keeps the mean of the stored
  estimates. A recalibration (setup fit) replays the same rule.
- [The 12-hour threshold rests on one heating-season export] → The live check and the next exports list the windows
  with their hours since the charge.
- [Users without HTR] → Cap steps with no water drawn now keep the energy. In the drift analysis 2 of 20 crossings
  had no water in the hour. Their closures are expected to improve, and the October backtest guards this.
- [The band delays the full cap] → By about 5 minutes in a shower, while the mixed draw is counted anyway.

- [Outside heat dropped at T_ch may have been real] → Only while the sensor reads more than the tolerance below T_ch,
  and the next charge resets the state. The backtests of group 6 show how often it happens.

## Migration Plan

1. Deploy with the config workspace's deploy script and restart Home Assistant (user authorization). The stored
   state loads with L = 0. The next HTR heat fills it.
2. Verify with the diagnostics right after the restart, then over the next interval with HTR heat and the closures
   of the following days (group 5).
3. Rollback: deploy the 0.2.0 release and restart. 0.2.0 ignores the new state field, and L's energy stays in T_avg,
   which is what 0.2.0 does anyway. One small gap: heat outside a run no longer enters the uncredited heat, so until
   the next charge 0.2.0 may count up to L twice when the sensor reads above T_ch.

## Open Questions

- Whether the share of counted HTR heat that reaches the tank is stable enough to learn. More HTR intervals answer it,
  without changing this design.
