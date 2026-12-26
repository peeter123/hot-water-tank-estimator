# Proposal

## Why

The model treats heat that reaches the tank outside a heating run as if it made hot water at the charged temperature.
That holds for a reheat at the top of the tank, but not for heat recovery from a heat pump that heats the house. That
heat recovery (HTR on some heat pumps) feeds the tank coil with a few hundred watts to about 1.5 kW for hours, with
the DHW demand off. The heat enters low in the tank, and convection mixes the warmed bottom water upward into the
layer at the tank sensor.

On the development installation, from 2026-11-25 to 2026-12-09 (evidence in `private/installation.md`, sections of
2026-12-09):
- **Hours of HTR.** The DHW energy counter rose 14 kWh outside DHW runs, on 10 of 14 days. October had none.
- **The sensor falls while HTR runs.** In hours without water, the tank sensor fell faster than the charged
  temperature by a median of 0.88 K/h during HTR, against 0.009 K/h without it. One night of 3.66 kWh took the sensor
  from 49.9 to 45.1 C with no water drawn.
- **The thermocline cap then throws the heat away.** Once the sensor reads more than the tolerance (1.5 K) below the
  charged temperature, the cap lowers T_avg in one step, as if water had been drawn. One step of 0.1 K in the reading
  took T_avg down 10 K (3.3 kWh, 68 L) on 2026-11-19, with no water drawn.
- **The model ends too cold.** The charge error after an interval with HTR falls by about 0.82 K per K of HTR heat
  (fit over 10 closures), down to -6.9 K after the 3.66 kWh night. Raising the tolerance does not help: at 2.0 and 2.5
  K the mean absolute error rose in both the October and the December exports.
- **The learned parameters drift.** The loss coefficient is learned from quiet windows on the tank sensor. Its
  estimates rose from 0.0033-0.0051 (October) to 0.0034-0.0077 per hour. The fit then held k at 0.0053 and pushed
  the start-up energy to its bound of 0 and the hot share to 0.41 (October: 1.70 kWh and 0.19).

This replaces the backlog items "Soften the step at the sensor tolerance" and "Tank sensor cools faster than the
charged temperature" (both 2026-11-19). The analysis of 2026-12-09 showed that HTR causes most of both, and that a
fixed drift rate cannot be learned: it ranges from 0.02 to 0.3 K/h per interval.

## What Changes

- **Heat below the hot layer.** The model keeps a third quantity: the part of T_avg, in kelvin, that is heat in the
  tank but not hot water at the charged temperature. Heat outside a heating run adds to it. It counts in T_avg, in the
  heat loss output and in the charge closure, but not in the tank water litres, the shower litres or the charge level.
  A charge clears it, because the run mixes the tank. When the tank sensor later shows hot water that the model does
  not have (the lower bound, or a reading above the charged temperature), that heat moves into the hot layer first,
  before any new heat is assumed.
- **The cap keeps heat that no draw can explain.** When the thermocline cap or the cold cap lowers the hot water, it
  removes energy only up to what the water drawn in the 30 minutes before could have carried out, beyond what the
  model already took for that water. The rest of its step is mixing. That part keeps the energy as heat below the hot
  layer, while the litres still follow the sensor.
- **The cap is continuous at the tolerance.** Just below `T_ch - tolerance` the cap acts a little, and it reaches
  the full linear-thermocline cap one tolerance lower (`T_ch - 2 * tolerance`). A 0.1 K step in the reading no longer
  moves the estimate by tens of litres.
- **Heat outside a run does not fill the tank against the sensor** (added 2026-12-26 after the whole-change review).
  While the sensor reads more than the tolerance below the charged temperature, such heat raises T_avg to T_ch at most,
  and the litres keep following the sensor. Before, a nearly full tank could read 100 % while the sensor fell.
- **A reclassified draw does not take the same energy twice** (added 2026-12-26). When the shower detection turns other
  draws into a shower after a cap step, the extra drop leaves out what the cap step already took for that water.
- **Quiet windows stay close to a charge.** No quiet window opens more than 12 hours after the last charge, because
  windows that open later gave loss estimates far above the rest (amended 2026-12-10 after task 4.1; the first plan,
  no window after heat outside a run until the next charge, removed no window).
- **Visible state.** The heat below the hot layer is in the diagnostics and is an attribute of "Tank average
  temperature" in kWh. Each sensor-bound event records how much of a cap step was removed and how much was mixing.
- **Backtest.** `scripts/backtest.py` reports the heat outside runs per closure, the cap steps split into removed and
  mixed, and the quiet windows with their estimates. This is the evidence for the defaults.
- **Docs.** `docs/model.md` (two layers, heat input, the tank sensor as a measurement, learning), the README option
  text of "Count heat outside heating runs" (heat recovery while heating the house, besides the heat of cooling),
  the new attribute and the backtest description in `docs/development.md`.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `tank-model`: the model state gains the heat below the hot layer, and the cold fraction uses the hot-layer average.
  Heat outside a run adds to it, a charge clears it, the standing loss cools it, and the sensor bounds move it. The
  thermocline cap and the cold cap split each step into removed energy and mixing, and the thermocline cap becomes
  continuous at the tolerance.
- `calibration`: a quiet window does not open more than 12 hours after the last charge.

## Impact

- **Code.** `model.py` (state, heat outside a run, sensor bounds, loss, charge, persistence, outputs),
  `calibration.py` (quiet windows), `const.py` (the 30-minute draw window), `diagnostics.py` and `sensor.py` (the
  attribute), `scripts/backtest.py`. No new option and no new entity.
- **Stored state.** The model state gains one field. A store without it loads with 0. A store written by the new code
  also loads in 0.2.0, which ignores the field.
- **Users without HTR.** With "Count heat outside heating runs" off, no heat goes below the hot layer, except mixing
  from cap steps without a draw. With it on and heat of cooling only, the heat moves to the hot layer as soon as the
  sensor confirms it.
- **Live Home Assistant changes** (each needs the user's explicit authorization):
  - Deploy the integration with the config workspace's deploy script, and restart Home Assistant. Verified by the
    diagnostics (the integration loads and the state carries the new field), then over the next interval with HTR
    heat, day or night (the heat below the hot layer grows, the tank water litres do not rise with it, and the cap
    steps log mixing). Rolled back by deploying the 0.2.0 release with the same script, and restarting.
  - No config entry, option, dashboard or automation changes. The live entry already has "Count heat outside
    heating runs" on.

## Out of scope

- **The error when a shower runs into the run start.** Large positive charge errors (+6 to +8 K) follow a run that
  starts during or just after a shower, in October as well. The mechanism is not known. New backlog item "Closure
  error when a shower runs into the run start".
- **Legionella runs.** The weekly 60 C runs show no supply overshoot (profiles of 2026-11-29 and 2026-12-06). Their
  remaining effect cannot be separated with four cases. Watching more Sundays is part of that backlog item.
- **A second heat zone.** A model with two zones stays with the backlog item `add-second-heat-source`. The heat below
  the hot layer here is a scalar, not a zone with its own temperature.
- **Heat of cooling in summer.** The live check "heat outside a heating run" in the backlog stays for the cooling
  season, rewritten for this change.
