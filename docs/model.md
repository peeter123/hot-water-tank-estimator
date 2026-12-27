# The tank model

How the integration estimates the hot water left in a domestic hot water tank without a flow meter on the tank. The
code is `custom_components/hot_water_tank_estimator/model.py` (the tank) and `classification.py` (which litres are
shower water). Both are pure Python and use the symbols below. The defaults are in `const.py`.

## Symbols and units

| Symbol | Meaning | Unit |
|---|---|---|
| `t_avg` | Tank average temperature | C |
| `t_ch` | Charged temperature: the temperature of the hot layer | C |
| `L` | Heat below the hot layer: the part of `t_avg` that is heat in the tank but not hot water at `t_ch` (`heat_below` in code) | K of the whole tank |
| `t_hot` | Average of the hot layer, `t_avg - L` | C |
| `t_cold` | Cold water temperature | C |
| `t_mix` | Mix temperature of the shower | C |
| `t_max` | Maximum tank temperature | C |
| `t_ambient` | Ambient temperature in use: the temperature around the tank | C |
| `V` | Tank volume | L |
| `f` | Cold fraction | 0-1 |
| `h` | Tank sensor height, from the bottom | fraction of the tank |
| `w` | Thermocline width | fraction of the tank |
| `u` | Usable fraction | 0-1 |
| `k` | Standing loss coefficient | per hour |
| `share` | Other-draws hot share | 0-1 |
| `S` | Start-up energy of a heating run | kWh |
| `delta` | Sensor tolerance | K |
| `m` | Sensor margin | K |
| `t_s` | Tank sensor reading | C |
| `s` | Normalised sensor reading, `(t_s - t_cold) / (t_ch - t_cold)` | 0-1 |
| `f_lo`, `f_hi` | `h - w / 2` and `h + w / 2`, each limited to 0-1 | 0-1 |
| `f_s` | Cold fraction the sensor reading implies | 0-1 |
| `t_s_avg` | Tank average the sensor reading implies | C |
| `dV` | Litres drawn in one reading (`dv` in code) | L |
| `dE` | Energy of one heat step (`de` in code) | kWh |

The volumetric heat capacity of water is taken as 1.163 Wh/(L*K), which holds near 20-60 C. The real value is about
1.5 % lower at 60 C, which is well inside the other uncertainties.

## Two layers: `t_avg` and `t_ch`

A charged tank is all at `t_ch`. Every draw replaces tank water with cold water from below, and a sharp thermocline
keeps the two apart, so the tank is a hot layer at `t_ch` above a cold layer at `t_cold`. The cold fraction is

```text
t_hot = t_avg - L
f     = (t_ch - t_hot) / (t_ch - t_cold)      limited to 0-1, and 0 if t_ch <= t_cold
```

Keeping `t_avg` (its energy is `V * 1.163 * t_avg` Wh above 0 C) and `t_ch` gives three things: the energy balance
works on `t_avg` alone, the height of the tank sensor can be compared with `f`, and the outputs can say how much tank
water is still hot instead of how much energy is left. A sharply stratified tank is what a single sensor sees: it
reacts only once the cold layer reaches it.

`L` is the energy that is in the tank but is not hot water at `t_ch`: heat that came in low in the tank, below the
hot layer, and warmed the cold water there a little. It counts in `t_avg`, so the energy balance and the charge
closure see it, but not in `t_hot`, so the outputs do not show it as hot water. It is 0 after a charge. Two things
fill it: heat outside a run (see "Heat input"; only with the option on) and the mixing of a cap step that no drawn
water explains (see "The tank sensor as a measurement"), the only source without that heat. A draw leaves `L` alone,
because water leaves from the top, but it can never exceed what the tank holds above the cold water. The sensor rules
move `L` into the hot layer when the sensor shows that the heat is hot water (see "The tank sensor as a
measurement"). `L` is in K of the whole tank in the diagnostics state (`heat_below_hot_layer`) and in kWh as the
attribute of the tank average sensor (`L * 1.163 * V / 1000`). `L` has no temperature of its own: no sensor measures
the water below the hot layer, so a second zone could not be checked.

Both temperatures cool with standing loss. `t_ch` changes only through loss, charging, heating (where `t_ch >= t_avg`)
and a sensor reading above it. After every update the model keeps `t_cold <= t_avg <= t_ch <= t_max` and
`0 <= L <= t_avg - t_cold`. `L` can be above 0 at `t_avg = t_ch`: the counted heat then says that the tank is full, but
the tank sensor has not shown it as hot water, so the outputs stay below full.

## Draws are energy

A mixed draw is water through a thermostatic mixer. The house meter counts the hot and the cold litres together, so a
mixed litre takes `(t_mix - t_cold)` of energy from the tank. With `dV` litres drawn:

```text
mixed draw:   dt_avg = -dV * (min(t_mix, t_ch) - t_cold) / V          K
other draw:   dt_avg = -share * dV * (t_ch - t_cold) / V              K
```

- When `t_ch <= t_mix` the mixer draws only tank water, which is the `min`.
- The tank water that leaves in a mixed draw is `dV * (t_mix - t_cold) / (t_ch - t_cold)`, about 56 % of the litres at
  57 C, 38 C and 14 C.
- An other draw is any litre outside a shower: hot taps for hands and the kitchen among toilet flushes and
  appliances. A share of the litres leaves the tank at `t_ch`, the rest is cold water that bypasses it. The default
  share 0.2 is a fit on one installation, so it is learned per tank by calibration.

## Heat input

Energy counter: each increase of `dE` kWh during a heating run raises the average

```text
dt_avg = dE * 1000 / (1.163 * V)      K
```

and `t_ch = max(t_ch, t_avg)`, because a heating run mixes the tank above the heat source.

Power sensor: `dE = P * dt` with `P` in W and `dt` in hours (a left Riemann sum: the previous reading holds until the
next one), applied with the same rule. A gap where the power was unavailable counts as no energy. If both a counter and
a power sensor are configured, the counter is the energy and the power only helps to detect the run.

**Start-up energy.** The first `S` kWh of each run are not applied. The counter reports energy that the circuit and
the heat exchanger keep while they warm up, and the amount depends on the plumbing. A charge at the end of a run
resets the estimate, so it matters during a run and after a short run, which does not charge and keeps the heat left
after the start-up energy (for example a run cut off by a demand for heating the house). The default is 0, because the
value is per tank. Calibration learns it.

**Heating detection**, from the first configured source:

1. A heating-active binary sensor gives exact run edges.
2. Otherwise, heat power above the threshold (default 100 W, above standby readings and below any heating power).
3. Otherwise, 10 minutes after the last counter increase. Counters update at least every few minutes while heating.
   The timeout only finds the end: the run ends at the last increase, because after it the heater may circulate
   space heating water or stand still, and its flow and return no longer show the tank.

The first configured source decides. Sources go unavailable for seconds around restarts and reloads, so an unavailable
source holds the heating state instead of handing over at once, which would end or start a run and charge the tank to
a wrong temperature. After 15 minutes unavailable, the next configured source decides until it returns.

**Heat outside a run.** The option "Count heat outside heating runs" (`outside_heat`, default off) turns this on. Off,
heat outside a run is dropped (power in the 10 minutes after a run end is the run's tail and counts whatever the
option), because a total counter or power sensor that also measures space heating would push the estimate up; so with
the option on, the counter and the power must measure only the heat for heating the tank, and a counter that also
counts other heat (a heat pump's total counter) needs it off. With the option on and an energy counter, an increase of
`dE` kWh while no run is active, and more than 10 minutes after the last run ended, raises `t_avg` and `L` by the same
`dE * 1000 / (1.163 * V)` K (up to `t_ch`), so the heat counts as energy and not as hot water. The heat enters low in
the tank: the heat of cooling is dumped at the coil, and heat recovery while the heat pump heats the house warms the
water around the coil. The litres rise only when the sensor or a charge shows the heat as hot water, or when the heat
itself lifts `t_avg` past `t_ch` and the sensor does not contradict it (see "Heat that reaches `t_ch`" below). There is
no start-up energy, because nothing warms up: the circuit already runs, for example when a heat pump dumps the heat of
cooling into the tank while the demand for hot water is off. There is no charge and no reset, so the interval goes on,
and the rise is added to the interval's `heat` sum (K). Without an energy counter, heat power above the power threshold
counts the same way, integrated as above and only over the intervals whose reading is above the threshold, because
standby readings would add up over a day (10 W for 20 hours is 0.2 kWh, 0.6 K on 285 L). The power since its last
reading is counted before any other input changes the model (a sensor reading, a run start), so a power reading that
comes late does not leave heat out of `L`. Power above the threshold in the 10 minutes after a run end follows the
counter lag, whether or not the option is on: after a charged run it counts towards that run's `E_run` for the closure
only, after a short run it raises `t_avg` as run heat, because a power sensor reports the end of a run late, as a
counter does. Only the power beyond that lag is heat outside a run, and counts only with the option on. A heat event
outside a run clears the calibrator's first-drop state, as any run does, because the heat changes the layers the width
estimate assumes, and it sets the quiet-window settle time like a run end does. Only a heating-active binary sensor
makes this reachable: with counter-only detection any increase starts a run, and with power-only detection power above
the threshold is a run. Then the heat of cooling is a run, and a run of 15 minutes or more charges the tank. The
evidence is from June, on the development installation: the counter rose 2.57 kWh in three hours on one day and 8.10
kWh between 06:00 and 13:00 on the next, hourly means of 1.2-1.7 kW, about 24 K on 285 L. Left out, the model would not
know that heat. The exports from 2026-10-01 to 2026-11-05 hold no counter increase outside a run beyond the counter
lag, so the backtests do not change.

**Heat that reaches `t_ch`.** When heat outside a run would lift `t_avg` above `t_ch`, the part up to the old `t_ch`
goes to `t_avg` and `L`, and the last tank sensor reading decides about the rest:
- **At least `t_ch - delta`, or no reading:** the heat is hot water. `t_ch` rises with `t_avg`, and each K beyond the
  old `t_ch` also moves 1 K of `L` into the hot layer, down to 0. Example: `t_avg` 54 C, `t_ch` 55 C, `L` 0 K and 1.0
  kWh (3.02 K) on 285 L: 1.0 K goes to `L`, the 2.02 K beyond moves it out again, and `t_avg` and `t_ch` are 57.0 C
  with `L` 0. With `t_avg = t_ch` 55 C and `L` 15 K, a step of 0.01 kWh gives 55.03 C and `L` 14.97 K. Clearing `L` at
  once would move the litres by about 100 L when a sensor at the edge of the tolerance changes by 0.1 K. When the
  sensor stays at the old `t_ch` while heat keeps coming, `t_ch` stops one tolerance above the reading and further heat
  is dropped, so `L` can last on a tank that is really full. The estimate is then on the low side until the next
  charge, because the sensor shows only that the water above it is hot.
- **Below `t_ch - delta`:** the sensor shows that the tank is not at `t_ch`. `t_avg` stops at `t_ch`, `t_ch` stays, and
  the rest of the heat is dropped. Without this rule a nearly full tank would read 100 % while the sensor falls, and a
  rising `t_ch` would lift the cap and the shower litres. A counter that overstates this heat is the likely explanation
  of the rest. Example: `t_avg` 54 C, `t_ch` 55 C, `L` 14 K, the sensor at 50 C and 1.0 kWh (3.02 K) on 285 L: `t_avg`
  55 C, `L` 15 K, and 2.02 K is dropped.

An unavailable sensor counts with its last reading, because it can drop out for seconds, and one counter step in that
time would otherwise count as hot water. The end of a run of 15 minutes or more and the set_tank_state action forget
the reading of a sensor that is unavailable then, so a sensor that stays away holds the heat back for one interval at
most. The "Hot water ran out" press and its undo keep it, as they keep `L`. It is stored as `last_tank_reading`, so a
restart while the sensor is unavailable keeps it (a store without the key uses the stored sensor reading). Heat of a
run in progress and of a short run that lifts `t_avg` to `t_ch` sets `L` to 0, whatever the sensor reads; the caps act
after the run.

The event is a `heat` event marked `outside_run`. It records `t_avg_rise`, `below_hot_layer` (the K added to `L`, up to
`t_ch`), `released` (the K of `L` moved into the hot layer, so `L_after = L_before + below_hot_layer - released`) and
`dropped` (K). The plain balance and the interval's `heat` sum always count the whole rise, so learning does not depend
on the sensor.

**Binary sensor only.** Without an energy counter or power sensor, `t_avg` and `t_ch` rise to the tank sensor whenever
heating is active and the sensor is higher, because a heating tank's sensor eventually rises.

## Charging at the end of a run

At the end of a heating run the tank above the heat source is evenly mixed, whether or not the run reached the
setpoint. An external circuit circulates the tank and its return is tank-bottom water. A coil low in the tank mixes
the tank above it by convection, and its return is the coil's outlet. The model counts the whole tank at `t_charge`
by convention:

```text
t_avg = t_ch = t_charge
```

- `t_charge` is the highest mean of the heater's flow and return temperature over the 2 minutes before the run ended
  (for a run ended by the counter timeout, before its last counter increase).
  With an external circuit the return is water taken from the tank bottom, so it shows the whole tank; with a coil
  it is the coil's outlet. Flow and return start falling up to 40 seconds before a demand sensor turns off, which is
  why the highest mean is used and not the last reading.
- Without flow and return sensors, or when their readings are unavailable, `t_charge` is the tank sensor reading. It
  agreed with the flow and return mean within 1.3 K on the development installation, but the heater's own
  temperatures do not depend on where the sensor sits.
- When neither is available, the modelled values stay, `L` included.
- `L` is 0 after a charge, because the run has mixed the tank above the heat source, and the colder water below a low
  coil is carried by the start-up energy and the usable fraction. A short run does not charge, so `L` stays.
- **Short runs.** A run shorter than 15 minutes (`t_end - run_start`, with `t_end` the run end used for the charge, so
  the last counter increase for a counter timeout) does not mix the tank, so there is no layer at a known temperature
  to set. It adds its heat as any run does, after the start-up energy, and counter increases in the 10 minutes after
  it add theirs too, because no charge absorbed them. `t_avg`, `t_ch`, the last reset, the interval sums and the
  previous charged temperature stay, so the next closure still knows its start. The model emits a `short_run` event
  (run start, end, energy and start-up energy used) and counts the short runs since the last charge, which the next
  charge carries as `short_runs`. The first-drop state of the calibrator is cleared by any run, a short one too, and
  only a charge arms it again, so a short run between a charge and the first sensor drop loses that width estimate:
  the short run's heat changes the layers the estimate assumes. With a heating-active binary sensor and no heat input,
  `t_avg` and `t_ch` still rise to the tank sensor during a short run, as during any run, because it is the only heat
  signal. A counter increase in the lag after a short run raises `t_avg` also after a manual state set in that lag,
  because the heat came after the state the user set. With counter-only detection the run length runs from the first
  to the last increase, so it is short by up to one counter step. A partial charge was rejected: nothing tells at
  which temperature the mixed part sits. The evidence: the 31 runs of 2026-10-01 to 2026-11-05 on the development
  installation lasted at least 43.5 minutes, so no run of the backtests changes.
- The charge makes errors in the heat input (counter overhead, losses during the run) irrelevant at every charge.

## Standing loss

At least every 5 minutes, and before every input is applied:

```text
t -= k * (t - t_ambient) * dt          for t_avg and t_ch, dt in hours
```

There is no loss below `t_ambient`. `L` loses its share, `L -= k * L * dt`, so `t_hot` carries only its own loss
and `L` does not outlive the energy it stands for (0.02 K per hour at `L = 5` K). The default `k = 0.004` per hour is
the median of quiet windows (5-10 hours with no draw and no heating, where the tank sensor fell 0.08-0.24 K/h). Higher
values follow evenings with draws, when the cold layer was already near the sensor.

### Ambient temperature in use

`t_ambient` is not a fixed value when an ambient temperature sensor is configured. The model's
`ambient_temperature(now)` returns:
- the sensor's reading, while it is available;
- its last reading, for `ambient_fallback` hours after the sensor became unavailable (default 3, range 0-24);
- the `ambient_temperature` option otherwise, which is also the value without a sensor, and the value before the first
  reading of a history that starts late.

The loss step, the loss sums of the calibration intervals, the quiet-window estimate and the heat loss output all call
it, so they cannot disagree about the room. The loss of a step uses the value in force during the step (the reading
before a change arrives).

Why 3 hours. Over a month, an air sensor next to a tank in a basement read within a 2.5 K span (18.7-21.25 C), moved at
most 1.3 K within one day, and its daily mean drifted 1.5 K over the month. A reading 3 hours old is therefore within
about 1 K of the true room temperature, which against a tank-to-room difference near 38 K is under 3 % of the loss
rate. That covers the short radio or battery outages of wireless sensors. After a longer outage the reading may belong
to another part of the day, so the configured value is the better guess. 0 turns the hold off and 24 holds a day.

A removed cold water or ambient sensor has no say: its last reading is dropped, so the seasonal curve, or the
`ambient_temperature` option, applies at once.

Changing the ambient source recalibrates, because `k` fitted against a fixed 20 C and `k` fitted against a sensor are
different parameters: the loss coefficient is defined against `t_ambient`, so keeping the old value would bias it.

### Heat loss output

```text
heat_loss_w = k * C * max(0, t_avg - t_ambient) * 1000        C = 1.163 * V / 1000 in kWh per K
```

`k` per hour times `C` in kWh per K times the excess in K is kW; `* 1000` gives W. It uses `t_avg`, not `t_ch`, because
the loss acts on the whole tank and the loss step applies the same rate to `t_avg`. For a 285 L tank with `k = 0.0039`
per hour at 58 C in a 19.5 C room it is `0.0039 * 0.331 * 38.5 * 1000 = 50` W. It is a main sensor rather than a
diagnostic one, because it answers what keeping the tank hot costs. On the development installation it reads about
50 W, against a rated 58 W at that temperature difference: the learned `k` sits a little below the rated value.

## The tank sensor as a measurement

The "Tank sensor temperature" diagnostic sensor shows `t_s` as the model receives it, in C after any unit conversion.
It is unavailable while the tank sensor is. The model does not hold the last reading then (only heat outside a run that
reaches `t_ch` is still compared with it, see "Heat input"): the sensor bounds and the rise to the sensor while heating
pause, and the estimate runs on from the meter and the heat input.

The sensor sits at height `h` (configurable 20-80 %, default 50 %), because outside that range it would see only one
layer for most of the cycle. `h` is the share of the water volume below the sensor, not of the outer height of the
tank: the water column starts above the floor (base, bottom insulation, dished bottom). On a tank whose sensor sleeve
is at 1020 mm of 1660 mm outer height (0.61), `h` is about 0.58 of the water. A wrong height shows as a bias in the
charge errors: on the development installation 0.50 instead of 0.58 raised the fitted error from 1.5 to 1.9 K. The
thermocline is `w` wide (default 0.35). While heating is not active, with
`delta = 1.5 K` and `m = 2 K`, and `h - w / 2` and `h + w / 2` limited to 0-1:

| Sensor reading `t_s` | Meaning | Rule |
|---|---|---|
| `t_s >= t_ch - delta` | The cold layer is still below the sensor: `f <= h - w / 2` | Lower bound: `t_hot >= t_ch - (h - w / 2) * (t_ch - t_cold)` |
| `t_ch - 2 * delta < t_s < t_ch - delta` | The thermocline is coming to the sensor | Cap: `t_hot <= t_ch - q * (t_ch - (t_s_avg + m))`, a band, below |
| `t_cold + delta < t_s <= t_ch - 2 * delta` | The thermocline is at the sensor | Cap: `t_hot <= t_s_avg + m`, below |
| `t_s <= t_cold + delta` | The cold layer has passed the sensor: `f >= h + w / 2` | Cap: `t_hot <= t_ch - (h + w / 2) * (t_ch - t_cold)` |
| `t_s > t_ch + delta` | Heat the model did not see | `t_ch = t_s`, and `t_hot` rises by the same step, from `L` first, then the credit below |

Raising `t_hot` with `t_ch` keeps `t_ch - t_hot`, so the outputs do not fall when heat arrives. The rules after it
use the new `t_ch`. With `f_lo = h - w / 2` and `f_hi = h + w / 2`, the lower bound is
`t_hot >= t_ch - f_lo * (t_ch - t_cold)` and the cold cap is `t_hot <= t_ch - f_hi * (t_ch - t_cold)`. A cap lowers
`t_hot` and is split between `t_avg` and `L`, as "A cap removes only what draws explain" below says. For the reading
in between, the linear model of the thermocline gives

```text
s       = (t_s - t_cold) / (t_ch - t_cold)
f_s     = f_hi - s * (f_hi - f_lo)
t_s_avg = t_ch - f_s * (t_ch - t_cold)
```

`f_lo` and `f_hi` are limited to 0-1 before use, so the in-between reading spans the limited range and meets the two
other rules at its ends. When neither is limited, `f_s = h + w / 2 - s * w`.

The cap grows over one tolerance below `t_ch - delta`, with

```text
q   = ((t_ch - delta) - t_s) / delta, limited to 0-1
cap = t_ch - q * (t_ch - (t_s_avg + m))
```

so it is `t_ch` (it never binds) at `t_s = t_ch - delta`, and the linear cap `t_s_avg + m` from
`t_s = t_ch - 2 * delta` down (with `delta = 0` the band has no width and `q` is 1). Example: `t_ch` 57 C,
`t_cold` 14 C, `h` 0.5, `w` 0.35, `m` 2 K and `delta` 1.5 K, the sensor at 54.75 C:
`q` is 0.5, the linear cap is 44.2 C and the cap 57 - 0.5 * 12.8 = 50.6 C.
A reading 0.1 K lower moves the cap by 0.1 / `delta` of the distance from `t_ch` to the linear cap, under 1 K here
(49.7 C at 54.65 C), not by the whole 12.8 K.

- **A cap removes only what draws explain.** The sensor falls with the mixing in the tank as well as with water drawn,
  but only drawn water takes energy out. A cap step lowers `t_hot` by `x`. The model keeps the water drawn in the last
  30 minutes (`CAP_DRAW_MINUTES`), each draw with its remaining capacity: `dv * (t_ch - t_cold) / V`, the most the
  litres can take (hot water at `t_ch` out, cold water in), less the drop the model applied for them (a mixed draw
  leaves `dv * (t_ch - t_mix) / V`, other draws the share `1 - s`). `D` is their sum. `t_avg` falls by `min(x, D)`,
  that capacity is taken off the draws, oldest first, and the rest `x - min(x, D)` goes to `L`: the hot layer shrank,
  the energy stayed in the tank. The sensor-bound event records `removed` and `mixed` (K). Example: `t_ch` 57 C,
  `t_avg` 41 C, `L` 0 K and a cap of 39.1 C on a 285 L tank. With no water drawn, `t_avg` stays 41 C and `L` becomes
  1.9 K (0 K removed, 1.9 K mixed). After 12 L of other draws at a share of 0.2, `D` is 12 * 0.8 * 43 / 285 = 1.45 K,
  `t_avg` becomes 39.6 C and `L` 0.5 K. A further 1 K step with no new water then goes wholly to `L`, because those 12
  L are used up. A charge or a manual set of the tank clears the list. The list is not saved: after a restart it is
  empty, so a cap in the first 30 minutes puts the whole step in `L`. A tank that was just charged stays full: with
  `t_avg` at `t_ch`, `L` 0, no heat outside a run counted and no short run ended since the charge or the manual state,
  and no drawn water left to explain a step, a cap changes nothing, and the first draw, heat outside a run or short run
  after that lets it act. Once heat outside a run was counted or a short run ended, a cap also acts at `t_avg = t_ch`:
  `t_avg` 57 C, `L` 0 K and a cap of 39.1 C give `L` 17.9 K. A cap step that changes nothing records no event, so it
  does not push others out of the log.
- **A reclassified draw does not take the same energy twice.** When a shower is detected, its earlier litres become
  mixed draws and take an extra drop (see "Draw classification"). A cap step may have taken that energy already. Each
  draw therefore also keeps what cap steps took from it, for the same 30 minutes. The extra drop first uses the
  capacity that is left, newest draw first, then leaves out at most what cap steps took, and `t_avg` falls by the
  remainder, so the water never takes more than hot water at `t_ch` could carry. The event records the K left out as
  `left_out`. Example: 32 L of other draws at a share of 0.2 on 285 L, `t_ch` 57 C and `t_cold` 14 C, have a capacity
  of 3.86 K, and as mixed draws at 38 C they take 1.73 K extra. After a cap step that took all 3.86 K, `t_avg` does not
  fall further; after one that took 3.0 K it falls by the 0.86 K that is left. Capacity that expired or was lost at a
  restart was not taken by a cap, so the extra drop applies in full. The plain balance has no cap steps and always
  takes the whole extra drop.
- **Why 30 minutes.** The sensor follows a draw within minutes: in recorded history a 12 L draw ended 4 minutes before
  the sensor crossed the cap, and in a shower the sensor fell 4 K within 12 minutes of the start. 30 minutes covers a
  long shower and the sensor's lag. On two history exports, windows of 15, 30 and 60 minutes changed the mean charge
  error by at most about 0.1 K, so the window is chosen by the sensor's lag after a draw, not by the backtest. Capacity
  kept since the last charge was rejected: other draws leave 0.8 of each litre's capacity, so about 12 K a day would
  pile up and no fall of the sensor would ever count as mixing. A rule of "no water since the last step" was rejected
  as well: a single small draw would then license a removal of 10 K.

- **The heat below the hot layer.** Heat outside a run can warm the water above the coil to `t_ch` over hours, so the
  sensor then reads at `t_ch` (lower bound) or above `t_ch + delta` (raise). That shows that the heat in `L` is hot
  water, and the rise of `t_hot` comes first from `L`: `L` falls by the part taken and `t_avg` stays for that part, so
  the heat is not counted twice. Only the rest raises `t_avg`. The sensor-bound event records the K taken from `L` as
  `from_below`. Example: `t_ch` 57 C, `t_avg` 42 C, `L` 4 K and the sensor at 57 C: the floor of `t_hot` is 43.0 C, so
  `t_hot` rises 5.0 K from 38 C, 4 K from `L` and 1.0 K new heat: `L` 0 K and `t_avg` 43.0 C.
- **The credit.** The heat of a short run warms the top of a partly drawn tank, so the sensor can rise above
  `t_ch + delta` for heat the counter has added to `t_avg` already. The same holds for runs that ended without a
  charged temperature. The model keeps `heat_uncredited` (K): the `t_avg` rise of short runs and of runs that ended
  without a charged temperature (after their start-up energy) since the last charge or manual reset that a raise has
  not used yet. Heat outside a run is not in it, because it is in `L`. The raise rule does not apply during a run, so
  adding the heat of every run and clearing it at a
  charge is the same as crediting only these. A raise by `step = t_s - t_ch` then takes `x = min(step, L)` from `L`,
  then raises `t_avg` by `step - x - c`, with `c = min(step - x, heat_uncredited)`, and `heat_uncredited` falls by
  `c`. Example: `t_ch` 50 C, `t_avg` 45 C, heat outside a run adds 3 K (`t_avg` 48 C, `L` 3 K), the sensor reads
  55 C: `t_ch` 55 C, `L` 0 K and `t_avg` 50 C. Unmetered heat with nothing in `L` or uncredited raises `t_avg` by the
  whole step. A charge, the set_tank_state
  action and the "Hot water ran out" press set the credit to 0, and so does the undo of the press, but only when it
  raises `t_avg` (when the press lowered it). The set_tank_state action also sets `L` to 0, because it states the whole
  tank by hand, as a charge does. The press and its undo shift `t_avg` by their drop and keep `L` (within its bounds),
  so the litres reach 0 after an accepted press and the undo returns only the drop. Rejected: no raise while heat
  outside a run came in recently, which needs an arbitrary window and hides unmetered heat that comes at the same time.
  When metered and unmetered heat come at once, the raise adds less than the unmetered heat; the sensor bounds correct
  it at the next draw.
- **The band and the split soften the tolerance.** Without them a reading just below `t_ch - delta` capped `t_hot`
  near the top of the thermocline (about 12.5 K below `t_ch` with the defaults) and took that energy out of the
  tank. A sensor that reads a little more than `delta` below the charge right after a run, or that cools faster than
  the tank, now moves the cap by about 0.1 / `delta` of that distance per 0.1 K, and with no water drawn the energy
  stays in `L`. A tank sensor that sits well below the charged temperature after every run still keeps the hot water
  low, so check the sensor height and raise the tolerance until the sensor reads within it right after a run.

- **The lower bound** corrects overcounted small draws and keeps the model from emptying while the sensor still reads
  hot. A 141 L shower at a cold fraction of about 0.31 left the sensor unchanged, which is within `h - w / 2 = 0.325`.
  A possible weakness: the sensor lags a long draw, so the bound can raise `t_avg` during and after a shower, seen
  clearly in two showers of a later history export. A replay without the bound closed those intervals lower, but
  removing a raise lowers `t_avg` in any case, the same export closed warm in intervals without such raises too, and
  earlier exports gave mixed results. The cause of the warm closures is not settled, and the rule stays.
- **The in-between reading is only an upper cap, never a raise.** In a long drain the linear reading fits the start
  and then reads too warm, because the thermocline widens during a long draw. Raising the model towards it would show
  water that is not there. As a cap it pulls the hot layer down when draws went uncounted, such as a shower that was
  not detected, and when the water drawn explains the step it takes the energy out of `t_avg` too.
- **The margin** lets the energy balance smooth sensor noise and steps of 0.1 K. 2 K is about the sensor's change for
  20 L of shower in the thermocline.
- **The default `w = 0.35`** is a generic starting value, and the setup fit replaces it. The evidence of the
  development installation is two drains. A 141 L shower at a cold fraction of about 0.31 did not move the sensor,
  and in a long drain the sensor reached 50 C (`s = 0.89`) at a cold fraction of about 0.35 and 40 C at about 0.46.
  Together they give `h - w / 2` of about 0.31-0.35. With that tank's measured height of about 0.58,
  `w = 2 * (h - f)` is about 0.46-0.54, and the full thermocline rule applied to the 50 C point gives about 0.59. Its
  setup fit gives 0.44. At mid height the same drains read as `w` of about 0.35, which is why the
  default stays. The tolerance of 1.5 K covers the slow loss of the top layer between charges.
- The rules are re-evaluated on every sensor reading, every 5-minute tick and after every draw, so the bounds hold
  through a long shower.

## Outputs

| Output | Formula | Unit |
|---|---|---|
| Tank water (shown as hot water remaining) | `max(0, V * (u - f))` | L, whole litres |
| Shower water | tank water `* (t_ch - t_cold) / (t_mix - t_cold)`; equal to tank water when `t_ch <= t_mix` | L, whole litres |
| Percent charged (shown as charge level) | `(u - f) / u * 100`, limited to 0-100 | %, whole percent |
| Shower minutes | shower water / flow, see "Shower flow" | min, whole minutes |

- `u` is the usable fraction: the cold fraction at which the outlet runs cold. It covers the thermocline and the
  outlet position. The default 0.85 is just above a drain that was still warm at about 0.78, and below 1, the limit
  of an ideal tank. A tank with a worse thermocline runs cold earlier, so the "Hot water ran out" button lowers `u`
  after hot water ran out early.
  A fast draw also mixes more cold inflow into the tank, so a high-flow shower can run cold a little earlier than
  its litres suggest; the model counts litres, not flow, and does not represent that.
- Right after a charge `f` is 0, so tank water is `V * u`, less than the tank volume `V`. The unusable `1 - u`
  covers the lukewarm layer that cold inflow mixes at the bottom during draws and, for a coil low in the tank, the
  colder water below the coil, which cannot be drawn hot. The energy that this colder water lacks is not in `u`: the
  start-up energy that the closures learn carries it.
- Shower water is the energy identity of the mixed draw read backwards. It uses the unrounded tank water, and shower
  minutes use the unrounded shower water.
- Percent charged is 100 % right after any charge. Charged is by convention whatever the heater reached, so percent
  compares with the last charge, not with the setpoint. The litres show the absolute amount.
- A coil low in the tank is supported: the colder water below it is carried as litres by `u` and as energy by the
  start-up energy. A coil or element high up in the tank, or a second heat source such as an electric element, is not
  supported yet: the charged state assumes that the run heats the whole tank from one heater.
- The default shower flow 7.5 L/min is a round value near the median flow of single showers (about 7.3 L/min;
  6.2-10.0 L/min for single showers). It applies until the first shower is learned (see "Shower flow"). The default
  mix temperature 38 C is a common thermostatic setting.

## Drawing the tank

The tank card draws the layers and the heat use. The model gives both as read-only figures (`TankModel.layers` and
`TankModel.heat_use`), so the card calculates nothing of its own and the estimate, the events and the stored state do
not change. The values the card gets are those of the subscription in `websocket.py`.

### Layers

Heights are fractions of the tank from the bottom (0 to 1). `1 - u` of the tank is never drawn hot, such as the water
below a low coil, so the drawing puts that share at the bottom as cold water and lets the boundary rise from there:

```text
c       = 1 - u                                        the share that is not usable
f_d     = min(1, c + f)                                height of the boundary
a       = min(w / 2, f_d - c + 0.05, f_d, 1 - f_d)     half the thermocline's height, at least 0
bottom  = f_d - a                                      below it: t_cold
top     = f_d + a                                      above it: t_ch
t0(y)   = t_cold + (t_ch - t_cold) * (y - bottom) / (top - bottom)      C, between bottom and top
```

- The share above the boundary is the hot water remaining: `V * (1 - f_d) = V * (u - f)` litres. The ramp is
  symmetric around `f_d`, so the thermocline does not change that share. At 0 L the boundary is at the top and the
  whole tank is cold.
- `c` follows the usable fraction in use, also when it is learned.
- Right after a charge the boundary is sharp, because the charge mixes the water above the heater: `a` is 0.05, a
  chosen value that keeps it visible as a transition, and it grows to `w / 2` as water is drawn. `f_d` and `1 - f_d`
  keep the ramp inside the tank; with `a = 0` there is a step.
- The sensor rules compare the sensor's height with `f` without `c`, so the drawn boundary passes the sensor
  `c * V` litres before the model expects the sensor to fall.

### Heat below the hot layer

`L` is drawn as a mixed zone of one temperature. Heat that comes in slowly at the heater rises until it meets water of
its own temperature, so it mixes the water between the heater and the thermocline, while the hotter water above stays:

```text
r(y)    = (y - c + 0.05) / 0.10, limited to 0-1        0 below the heater, 1 above it
t(y)    = max(t0(y), t_cold + x * r(y))                C
x       such that the mean over y of t(y) - t0(y) = L  K, at most t_ch - t_cold
```

- `x` is found by bisection (25 steps, so to less than 0.00001 K), because the mean rises steadily with `x`.
  The mean is exact, as both profiles are straight lines between their breakpoints, so the drawing holds the energy of
  `L`. At the limit all water above the heater is at `t_ch`.
- The mixing is an assumption of the drawing: the model gives this heat no temperature, and the litres leave it out.
- The profile that is sent has `t(y)` at 81 even heights.

### During a heating run

The heat of the run comes in at the same place, so it is drawn in the mixed zone and not in the hot layer, although
the model counts it as hot water at once:

```text
H       = (E_run - S_used) * 1000 / (1.163 * V)              K, the heat of this run that reached the tank
f_run   = min(1, (t_ch - t_hot + H) / (t_ch - t_cold))       used for f in f_d, at least 0
L_run   = L + H                                              used for L in the mixed zone
```

`E_run` is the energy of the run so far and `S_used` the start-up energy taken from it, both in kWh. `H` comes from the
run's energy and not from the change of `t_hot`, so a shower during the run still takes its water from the hot layer.
The figures stay those of the outputs, so during a run the drawn hot part is smaller than the hot water remaining. A
charge at the end of the run makes all water above the heater the hot layer. Without an energy counter or a power
sensor `H` is 0.

A run can heat past the old charged temperature. `t_ch` then rises with the run, and so does `f_run`, but this does
not show: at that moment `x` reaches its limit, and all water above the heater is drawn at `t_ch`. From then on the
drawn water above the heater is all hot, so the hot part is no longer smaller than the hot water remaining. All eight
runs of a recorded week did this. A draw after it leaves a slightly warmer layer at the top; the energy stays right.

### Heat use since the last charge

From the balance sums since the last charge, with `C = 1.163 * V / 1000` kWh/K:

```text
showers = C * mixed                                            kWh
other   = C * share * other                                    kWh
loss    = C * k * loss                                         kWh, with loss in K*h
left    = tank litres * 1.163 * (t_ch - t_cold) / 1000         kWh
```

- `left` is the heat of the hot water that can still be drawn, above cold water. It uses the unrounded litres and
  reaches 0 together with the hot water remaining. Heat below the hot layer is not in it, and all stored energy is not
  the measure, because that does not reach 0 when the showers run cold.
- The sums are the plain energy balance that calibration uses. They leave out the corrections of the sensor bounds, so
  they do not add up exactly to the fall in stored energy. A newly learned `share` or `k` changes the figures of the
  whole interval.
- The sums restart at a charge, at "Hot water ran out" and its undo, and at `set_tank_state`. Their start time is the
  model's time minus their hours.

### Activity

- Water of a detected shower counts as flowing until its draw session expires. The time is given, not a flag, because
  the model notices the end of a draw only at its next input or tick.
- Heat recovery, heat coming into the tank outside a run, lasts until 15 minutes after the last such heat step, or
  until a run starts. 15 minutes is one step of a 0.1 kWh counter at 0.4 kW. The time comes from the event log, so
  after a restart it starts at the next step.

## Cold water temperature

A sensor when configured and available, otherwise a seasonal curve:

```text
t_cold = mean - amplitude * cos(2 * pi * (day_of_year - coldest_day) / 365)
```

The defaults are mean 12.5 C, amplitude 5 K and coldest day 46 (mid February). They follow published Dutch
drinking-water temperatures (about 7-8 C in February, 17-18 C in August), where ground temperature lags the air by
about six weeks. Other regions set their own values or give a sensor. A 2 K error in `t_cold` changes the shower
litres by about 8 %, and every charge absorbs it.

## Draw classification

Litres come from a whole-house water meter that also counts toilet flushes, cold taps and appliances. A litre is a
mixed draw while a shower or bath is in progress, and an other draw otherwise.

- **Meter deltas.** The litres drawn are the increase between two readings, converted from the meter unit (m3, L, gal
  or ft3). A decrease is a meter reset: no draw, and that reading is the new starting point. A non-numeric or
  unavailable reading is no draw, and the last valid reading stays the starting point, so a meter that was offline
  applies the change since that reading when it returns.
- **Implausible jumps.** An increase above the maximum per reading (default 100 L) is ignored, becomes the new starting
  point and logs a warning. No household draws that much in 5-15 seconds, so such a jump is a meter catching up after
  being offline.
- **Sessions.** Increases no more than 60 s apart belong to one session. At 1 L resolution and the lowest realistic
  shower flow (about 2.5 L/min), increases are at most 24 s apart. A session starts at its first increase.
- **Humid bathroom.** Each humidity sensor is compared with its own lowest value of the last 60 minutes (the value
  in force during the window counts). The bathroom counts as humid from when any sensor reads at least the rise
  (default 6 points) above that minimum, until every sensor that reached the rise is below its minimum plus half the
  rise. A sensor that never reached the rise does not hold it. Shower rises are 13-40 points while other draws stay
  within 2. Being humid starts a shower (see "Shower lifecycle"); it does not keep one going.
- **Shower lifecycle.** A shower is in progress from its start until the water stops, whatever started it. The
  "Shower detected" binary sensor, the rolling flow and the shower report all follow that one state, not the
  humidity. The binary sensor is on from any of the four start triggers below, the fallback while no humidity sensor
  reports included.

  ```
                      bathroom becomes humid (rise edge)
     +--------+  --------------------------------------->  +-----------+
     |  idle  |                                           |  SHOWER   |  every litre is mixed
     +--------+  <-------------------+                    +-----------+
       ^   |                         |                       |     ^
       |   | no humidity sensor:     | not humid             |     | still humid or no humidity
       |   | a session of the        |                       |     | sensor reports, and a
       |   | long-draw duration      |       no water for    |     | session has lasted the
       |   +-------------------------|-----> the shower end  |     | next shower time (M)
       |        (to SHOWER)          |       time (N)        v     |
       |                        +------------------------------------+
       +------------------------|  ended, humid: other draws, and   |
            not humid           |  no humidity edge can occur       |
                                +------------------------------------+
  ```

  - **Start.** A shower starts on one of four triggers: the bathroom becomes humid (the edge, so a bathroom that is
    still humid after a shower cannot restart one from the humidity); a draw session that has lasted the next
    shower time (default 5 minutes) while the bathroom is humid and no shower is in progress; the same session
    while no humidity sensor reports (see "Humidity silence and the backup"); or, with no humidity sensor
    configured, a session of the long-draw duration. At the start, the litres of the current session drawn
    within the reclassify window become mixed draws.
  - **End.** A shower ends at `t_ref + N`, where `t_ref` is the later of its last meter increase and its start,
    and N the shower end time (default 5 minutes). The classification ends then, not at the next reading: every call
    into the classifier first ends a shower whose time has passed, dating the end at that time, so a reading after it
    is classified as the first litre after the shower, whether it comes from the runtime, the setup fit or the
    backtest, and whatever their tick. The shower's litres and minutes do not depend on the call time either. The
    shower flow event is logged by the call that sees the end: at the deadline in the runtime (a timer), at the next
    reading or tick in a replay. This holds for the shower end only: the humidity hysteresis is evaluated at each
    call, so an extra runtime wake-up can in rare cases differ from a replay. A pause shorter than N keeps the
    shower. A shower with no water ends N minutes after its start and reports nothing.
  - **After the end.** When the bathroom is no longer humid the classifier is idle. When it is still humid, other
    draws stay other draws, and a new shower needs a session of the next shower time. Nothing else is stored for
    this: it is "humid and no shower in progress".
  - **Long-draw rule.** When set (minutes, default 0 = off) and no humidity sensor is configured, a session that has
    lasted that long starts a shower, which ends like any other. With a humidity sensor configured the duration starts
    nothing: a long draw without a humidity rise is not in the bathroom (a garden hose). The classifier is told
    whether a sensor is configured by the entry's sources, not by readings, because a configured sensor may not have
    reported yet. Without a humidity sensor there is no humid state, so the next shower time does not apply.
  - **Why the water ends it.** In the October data of the development installation the humidity had fallen only 1-3
    points from its peak 10 minutes after the water stopped in most showers (the bathroom stays at 85-90 %), so ending
    on a fall would still be late, or would need a threshold that also fires during a shower. The bathroom
    temperature rose 0.2-0.9 K per shower, peaked 2-25 minutes after the water stopped, and its sensor reported a
    median of 15 minutes apart.
  - **Shower end time, 5 minutes.** Pauses within one wash were at most 2 minutes in October (1.6 and 2.0 minutes),
    and a 3-minute pause stays one shower. The second showers of a pair started 5.0 and 5.7 minutes after the first
    ended; 8 minutes merged the 5.7-minute pair (backtest of the month: 3 minutes counted 2743 L as mixed with 19
    samples, 5 minutes 2749 L with 19, 8 minutes 2770 L with 18). The shower end time must be longer than the
    session gap (default 60 s, configurable 5-600 s), so that a session always ends before its shower does, and the
    options form rejects one that is not. Otherwise a pause longer than the shower end time but shorter than the gap
    would end the shower inside a session that has already lasted the next shower time, and the next litre would
    start a new shower at once, splitting one wash.
  - **Next shower time, 5 minutes.** In the humid tail after a shower, the draws of 2.0-4.5 minutes were the cold
    washbasin, while the two second showers ran 6.7 and 30.5 minutes. Backtest of a month on the development
    installation (shower end time 5 minutes): a next shower time of 3 minutes counted 2799 L as mixed, 4 minutes 2772 L
    and 5 or 6 minutes 2749 L, against 2923 L under the rule where the humidity ended the shower. At 3 and 4 minutes
    washbasin draws start showers (21 and 20 shower flow samples against 19 at 5 minutes); at 5 minutes only the two
    second showers start one. Four days of a later month moved by 1 L with these values.
  - **Effect on the energy balance.** A litre counted as mixed instead of as an other draw costs
    `((T_mix - T_cold) - share * (T_ch - T_cold)) / V` kelvin of T_avg: at T_mix 38 C, T_cold 13.6 C, share 0.16, T_ch
    57.1 C and V 285 L that is 0.061 K per litre. The month's 174 L less counted as mixed are at most about 10.6 K
    (0.42 K per closure over 25 charge closures); the backtest measured less, because draws inside a heating run and in
    the interval of the sensor start do not reach a closure error. The signed charge error with the options as given
    moved by 0.17 K on average over the 25 closures (4.01 to 4.17 K, about 4.1 K in all): the model shows more hot water
    than the old rule, and it already showed more than the charge reading. The mean absolute error rose from 4.10 to
    4.20 K as given and from 1.52 to 1.59 K fitted, and the setup fit raised the other-draws hot share from 0.181 to
    0.191 to absorb it. On the week fixture the fit moved the hot share from 0.105 to 0.127 and the mean charge error
    from 1.57 to 2.05 K.
  - **Long draws with a humidity sensor.** In October the draws of at least 3 minutes that the humidity did not catch
    ran up to 8.1 minutes, apart from two: a 14.2-minute draw at 4.2 L/min with the humidity flat (a garden hose) and
    a 10.2-minute draw during a silence of the humidity sensor. The long-draw duration stays off with a sensor, because
    it would be right for the second only; the silence is handled by the backup below.
  - **Humidity silence and the backup.** A humidity sensor that sends no report for the humidity silence time
    (default 2 hours, 0-24, 0 is off) counts as silent. A report is any reading, also one that repeats the last
    value: the runtime reads the time of each sensor's last report (`last_reported`) with every state it feeds, at
    start too, and on every 5-minute tick, so an unchanged report counts without a listener and a reload does not
    restart a silence. A sensor that has not reported yet counts from the model's start. A silent sensor counts as
    unavailable for shower detection until it reports again. While a humidity sensor is configured and every one is
    unavailable or silent (the degraded state), no humidity edge can occur, and a draw session that has lasted the
    next shower time starts a shower, with the reclassify window as in the humid bathroom, and the shower ends by the
    shower end time. The fallback ends at the next valid reading of any humidity sensor; a shower in progress runs
    to its end. A silent sensor with one still reporting does not start the fallback. The classifier gets the state
    from the model on each call and does not save it: it follows from the sensors' reports, which the model saves.
    Replays of recorded history see only recorded changes, so every gap between two recorded states counts as a
    silence when it is long enough, which overstates the backup at worst for a sensor that reports unchanged values.
    A Home Assistant restart counts a silence again from the restart, because the states are new; only a reload keeps
    it. An unchanged report reaches the model at the next tick, so a sensor can count as silent for up to 5 minutes
    after it has reported.
  - **Why the next shower time, and why 2 hours.** The long-draw duration is off by default and ignored with a
    humidity sensor, whereas the next shower time already separates showers from washbasin draws (2.0-4.5 minutes in
    the humid tail above). Gaps between recorded states of the humidity sensor of the development installation, October:
    6 of 0.5-1 h, 4 of 1-1.5 h, 2 of 1.5-2 h, 1 of 2-3 h and 1 of 3.7 h; the first six days of November one of 0.5-1 h.
    So two silences of at least 2 hours in 2026-10-01 to 2026-11-06. The sensor was never unavailable: it goes silent
    instead. The silence of 3.7 hours held a shower of 10.2 minutes and 71 L, which was counted as other draws and left
    the next charge closure 7.14 K off; the other silence (3.0 hours) held no draw of 5 minutes (the longest was 4.4
    minutes and 22 L). At 2 hours a silence counts from 2 hours after the last report; at 1.5 hours two more silences
    would count, with no shower in them. Backtest with the backup (October 2026-10-01 to 2026-10-31, 285 L): the
    shower is added (71 L mixed, 10.2 minutes, flow sample 6.9 L/min) and no other shower changes; the closure after it
    falls from 7.14 K to 3.86 K with the options as given and from 2.20 K to -1.08 K fitted, the mean absolute error
    from 4.20 to 4.06 K as given and from 1.59 to 1.51 K fitted, and the worst fitted error from 5.03 to 4.95 K. The
    first days of November, with no silence, are unchanged.
- **Reclassify window.** Humidity rose 0.9-6.3 minutes after a shower started on the development installation, and the
  other triggers fire only after their duration. When a shower starts, the litres of the current session that were
  drawn within the last 10 minutes (the window) and counted as other draws become mixed draws, and the model is
  corrected by the energy difference `dV * (min(t_mix, t_ch) - t_cold) / V - share * dV * (t_ch - t_cold) / V`, less
  what a cap step already took for that water (see "The tank sensor as a measurement"). With a 3-minute window, six
  showers of the month kept 8-21 L as other draws, up to about 1.2 K of T_avg each; 10 minutes covers every case seen.
  The window still bounds the reclassification, so a long session in which other draws ran into a shower does not take
  mix energy for all of it. The data had no such session, so this is a safeguard, not evidence.
- **Draw just before a shower.** A draw that ends within the session gap (default 60 s) before a shower, such as a
  toilet flush, becomes part of the shower's session. When the shower is detected it is reclassified as mixed with
  the rest of the session, and its litres count in that shower's flow sample. Counting a 7 L flush as mixed instead
  of as an other draw costs `7 * ((T_mix - T_cold) - share * (T_ch - T_cold)) / V` kelvin: at T_mix 38, T_cold 13.6,
  share 0.16, T_ch 57.1 and V 285 L that is about 0.4 K. The session gap stays at 60 s: a longer gap merges more
  unrelated draws, and a shorter one splits a shower with a short pause. The 10-minute reclassify window also bounds
  it. In the flow sample the session's first increase is left out, and a gap below the session gap counts as flow time.

### Shower flow

A shower in the history or in progress is a group of draw sessions, from its start to its end (see "Shower
lifecycle"): a pause shorter than the shower end time is part of it. The classifier reports, when it ends, which is
the shower end time after its last increase:
- the **mixed litres** drawn within those minutes: those reclassified at the start included, the first increase of
  each session left out, because it was drawn before the session began;
- the **minutes of flow**: the summed duration of its sessions, each from its first to its last increase. A pause
  longer than the session gap is no flow, so a shower with a 3-minute pause in the middle counts its two sessions
  only. Sixty litres in sessions of 5 and 3 minutes are 8 minutes of flow, which is 7.5 L/min and not the 5.5 L/min
  that the 11 minutes on the wall clock would give. A meter read every 30 s at 3.75 L per reading gives 17 readings
  in an 8-minute session: 16 count, so 60 L over 8 minutes is 7.5 L/min, and not the 8.0 that counting the first
  reading would give.

While a shower is in progress the classifier also gives its **rolling flow**: the mixed litres over the last 2 minutes
of flow, divided by those minutes. Only the time between the increases of a session counts, so a pause with the water
off neither dilutes the flow nor ends it, and the litre of a session's first increase, drawn before the session
began, is left out of the window. With less than 1 minute of flow in the shower there are too few litres for a flow,
and there is none. Two minutes are about 15 L at 7.5 L/min: a meter that counts whole litres then resolves the flow
to about 7 %, and a change at the tap still shows within a minute or two. The rolling flow is for display only; at
the shower's end the whole-shower flow goes to the learner (see "Learning").

The shower minutes divide the shower water by the **flow in use**: the rolling flow while a shower is in progress and
has 1 minute of flow, otherwise the shower flow in use (the median of the history, or the locked value). The sensor says
which in its `flow` and `flow_basis` attributes (`current_shower` or `median`), and gives the minutes at the highest
and the lowest flow of the history as `minutes_low` and `minutes_high` (the state itself when the history is empty).
The meter's resolution shows: with whole litres the rolling flow steps by about 0.5 L/min, so the minutes can change
by 1 between two readings.

## Calibration and backtest

The code is `calibration.py` (closures, the fitter, quiet windows, the width) and `setup_fit.py` (the replay of
history). Both are pure Python. Each tank fits its own parameters, because the hot share of tap water, the start-up
energy of the plumbing, the insulation and the thermocline differ per house. The defaults are only where it starts.

| Parameter | Bounds | Learned from |
|---|---|---|
| other-draws hot share `share` | 0-0.6 | charge closures |
| start-up energy `S` | 0-3 kWh | charge closures |
| loss coefficient `k` | 0.001-0.015 per hour | charge closures, quiet windows |
| thermocline width `w` | 0.1-0.6 | first sensor drop after a charge |
| usable fraction `u` | 0.5-0.98 | the "Hot water ran out" button |
| shower flow | 3-20 L/min | the median of the last detected showers |

The value in use is the option value until a parameter has been learned, then the learned value. A parameter the
user locks keeps its option value and is never learned; removing the lock discards the value learned before it, so
the option value applies until the next fit. The source of a value is option, setup fit, learned or locked. The
shower flow is the exception that a lock holds the value set with the "Shower flow" number (or the value in use when
the lock was turned on), and that removing the lock returns to the median of the history within 3-20 L/min, or to
the starting value (the 7.5 L/min default, or the value an older version kept in the options) while the history is
empty. There is one lock: the "Shower flow locked" switch, the number and the options all read and write the same
entry in the lock list and the calibrator's locks, so they share one lock.
Turning the switch on holds the value in use at that moment; turning it off does what removing the lock in the options
does.

### The charge closure

The balance in `model.py` keeps a second copy of `t_avg` and `t_ch` that leaves out the sensor bounds, and sums,
since the previous charge, the three terms that change `t_avg`: `loss` (the sum of `(t_avg - t_ambient) * dt`, in
K*h), `other` (the sum of `dV * (t_ch - t_cold) / V` over other draws, in K, for a share of 1) and `mixed` (the
mixed-draw drops, in K). So learning measures the balance and not the corrections.

At the end of a run the model counts the tank at `t_charge`, so the true average at the start of the run follows from
the run's energy `E_run` (kWh), the start-up energy `S` and the draws and loss during the run. With
`C = 1.163 * V / 1000` kWh/K:

```text
t_true_start = t_charge - (E_run - S) / C + mixed_run + share * other_run + k * loss_run
t_ch_prev - t_true_start = k * loss + share * other + mixed - heat   (the interval before the run)
```

`heat` is the sum of the heat outside runs in the interval, in K of `t_avg` and with the part that was dropped at
`t_ch` (see "Heat input"). It is measured, like `mixed`, so it is a known input and does not bias the fit. It never
falls inside a run, where every counter increase is `E_run`, so `t_true_start` and the charge error keep their formula.
A closure stores `heat`; a closure stored without it reads as 0. A counter that overstates this heat biases the
closures of its days. The caps of the tank sensor do not correct it: they limit the hot water (`t_hot`), and without
drawn water the energy stays in `t_avg` as `L`. So an overcount stays in the model until the next charge and shows
there as a warm charge error. While the sensor contradicts the heat, `t_avg` holds it up to `t_ch` at most; otherwise
`t_ch` rises with it, and nothing limits it.

- The charge error is the model's `t_avg` at the run start (with its sensor bounds) minus `t_true_start`. A sensor
  bound that corrected a missed shower shows as a smaller error, so the error measures the whole estimate.
- The `_run` sums are the same three terms inside the run. Showers and loss do not stop while the heater runs, and a
  run that starts during a shower is common.
- Together the two lines are linear in `k`, `share` and `S`:
  `t_ch_prev - t_charge + E_run / C + heat - mixed_total = k * loss_total + share * other_total + S / C`, with the
  totals over the interval and the run. The fit solves this.
- **Counter lag.** When a binary sensor or the heat power decides the run, the energy counter can report the last
  step after the run ended. Counter increases up to 10 minutes after the end count towards `E_run`. The model has
  charged by then, so only the closure uses them (after a short run they raise `t_avg`, see above).
- A run ended by the counter timeout is found 10 minutes late. Its sums are those at the last counter increase.

A closure is excluded from the fit and from the error statistics when:
- the interval holds a short run (the charge's `short_runs` is above 0, reason `short_run_in_interval`), because the
  closure equation has one start-up energy per interval and a short run used it as well. The next interval counts
  again. A run that is short itself makes no closure now. Closures stored by earlier releases with the reason
  `short_run` still load;
- a source was unavailable for more than 10 % of the interval. The model counts the unavailable seconds of every
  source it was given: water meter, energy counter, power, heating sensor, flow and return, tank sensor, cold water
  sensor and each humidity sensor. The ambient sensor does not count: the model always has an ambient value (the
  sensor, its last reading or the option), and it enters only the loss term, where a 1 K error moves a closure by
  about 0.03 K over 8 hours;
- the "Hot water ran out" button reset the model in the interval or at its start. The model then starts from a guessed
  state, so the interval has no charged start;
- the run has no charged temperature (no flow and return and no tank sensor). The model keeps its values, and the
  next interval is excluded too, because it has no known charged start.

The first charge of a replay is a sensor start and not a closure: the model starts at the sensor's reading, which
ignores the draws since the real last charge. Its error is information only. The same holds live: a new entry starts
at the tank sensor's reading, so its first heating run is a sensor start and does not raise the number of
calibration samples. The run after it is the first closure. Without an energy counter or power
sensor there are no closures, and `k` comes from quiet windows only.

### Learning

- **Closure fit.** After each valid closure the fitter solves the equation above for `k`, `share` and `S` over the
  stored closures (at most 100) by weighted least squares. The newest closure has weight 1 and each older one 0.95
  times the next. A locked parameter moves to the right-hand side and leaves the unknowns. The fit is applied only
  with at least 5 closures stored. From 3 quiet-window estimates on, `k` is held at their mean and counts as locked
  here, so the closures fit only `share` and `S` (see below why).
- **Bounds and steps.** Every update of a learned parameter (closure fit, quiet-window `k` and width alike) is first
  limited to the bounds, then moves from the value in use by at most a quarter of the bound range. A share of 0.2
  and a fit of 0.5 give 0.35. One odd interval (a guest's bath, a leaking tap) cannot throw the values off, and a fit
  that wanders needs several updates to get anywhere. The button is an exception: it is the user's observation. The
  shower flow is the other: it is the median of recent showers, and one odd shower cannot move a median of ten.
- **Loss from quiet windows.** A window is a stretch of at least 5 hours with no draw and no heating, in which the
  tank sensor reads within `delta` of `t_ch`. A window opens no earlier than 1 hour after a run end (or after heat
  outside a run), because the sensor still settles then (windows opened at the run end gave estimates about half of
  the others). A window opens no later than `QUIET_MAX_HOURS_AFTER_CHARGE = 12` hours after the last charge (the end
  of a heating run that charged the tank), and not at all while no charge is known; a window that opened in time runs
  on until it ends. Windows that opened 1 to 9 hours after a charge stayed in the usual range, and windows that opened
  later gave estimates up to about twice as high: the sensor falls faster than the tank loses heat as the tank ages
  after a charge, a likely cause being the thermocline creeping up towards the sensor. The data shows the timing, not
  the mechanism, and 12 hours is tight: 10 and 12 hours remove the same windows, and a window at 13 hours was already
  high. A later export kept to the usual range with the rule. A run with no charged temperature and a manual
  `set_tank_state` are not charges for this rule. Then
  `k = rate / (t_mean - t_ambient)`, with the sensor's fall in K/h, its time-weighted mean reading, and the
  time-weighted mean of the ambient temperature in use over the window. The last 10
  windows are averaged. From 3 estimates on their mean is the loss coefficient in use, and the closure fit holds it.
  With fewer, the closure fit sets `k` once 5 closures are stored (without a heat measurement, the quiet windows
  always do). Any draw ends a window, even one litre, so busy households get few windows.
- **Width from the first drop.** When the sensor first falls below `t_ch - delta` after a charge, with heating off,
  the balance's cold fraction `f_e` is the cold fraction at the top of the thermocline, `h - w / 2`. So
  `w = 2 * (h - f_e)`. Each estimate is limited to the bounds, the width is the mean of the last 10, and it is
  applied after 3. A heating run (also a short one) or heat outside a run before that drop cancels the estimate until
  the next charge.
- **What survives a reload.** The store keeps the open quiet window (its start, first reading, reading in force and
  its time, the two integrals and the ambient in use), the time of the last charge (a store without it loads with no
  charge known, so no window opens until the next charge) and the first-drop state (armed, seen hot, or done). So saving
  the options in the middle of a night does not lose the window: the first update after the reload integrates the
  held reading over the downtime, and the window still closes on the first draw or heating, which show up as events
  when the sources report again. The long-downtime rule: when the first update after the restore comes more than 10
  minutes after the calibrator's last update (saved as `observed`; a store without it skips the rule), the held
  reading is not integrated over the downtime (a probe gave a loss estimate 17 % low after 1 hour and 38 % low after
  3 hours): the window closes at its last update, still gives its estimate if it lasted 5 hours, and the awaited
  first drop is cleared, with or without a window. After a Home Assistant restart the tank sensor is often
  unavailable until its integration has loaded, so the saved window mostly helps reloads. A setup fit or a
  recalibrate replaces the window and the drop. A fresh model (the stored one was rejected) or a replaced tank sensor
  discards both, because the window's first reading and the drop's state belong to the old charge and sensor. A store
  without these keys restores no window and no awaited drop.
- **Usable fraction.** Only a person can tell that hot water ran out. The button "Hot water ran out" applies to the
  end of the last draw, not to the moment of the press, because the user leaves the shower or the tap first and a
  press up to 20 minutes later still means that draw. A draw session that is still running counts as ending now. The
  model keeps, for the last draw session, the state after its last increase: end time, `f`, `t_ch`, `t_avg`, `t_cold`,
  the tank sensor reading and `u` in use. The press then runs these steps on that record:
  1. No session running or ended within the last 20 minutes: reject (`no_recent_draw`). A tap counts like a shower,
     because a tap running cold is the same evidence.
  2. The tank sensor read at least `t_ch - delta` at the end of that draw: reject (`sensor_hot`). While the sensor
     reads hot, the cold layer is below it and cannot have reached the outlet at the top, so a cold outlet is cold
     pipe water and not an empty tank. A record without a sensor reading skips this check.
  3. Unless `u` is locked, `u = clamp(f_end, 0.5, 0.98)`, set directly because it is the user's observation.
  4. The tank is emptied at the end of that draw: `D = max(0, u - f_end) * (t_ch_end - t_cold_end)` in K is the
     `t_avg` drop that makes `V * (u - f) = 0` there (`f` rises by `dT / (t_ch - t_cold)` per K). It is applied to
     the current `t_avg`, so heat added since the draw end stays and the loss since is already in `t_avg`. With a
     learned `u` set to `f_end`, `D` is 0 and only the new `u` empties the outputs; with a locked `u`, or `u` held
     at 0.5, `D` is positive. `D` is not applied when `t_avg` was replaced after the draw end, by a charge (the end
     of a heating run), by the `set_tank_state` action or by an earlier press: that reset already replaced the
     `t_avg` that `D` would correct, so a press after a charge would lower a freshly charged tank, and a second press
     on the same draw with a locked `u` would apply `D` twice. Only `u` is learned then.

  A rejected press changes nothing, is logged as an event with the reason and its values, and shows a notification
  that names the reason (for example the sensor reading). "Cold" differs a little between a tap and a shower: a tap
  runs cold when the outlet water at the tap is cold, while a shower with a thermostatic mixer turns cold once the hot
  side falls below the mix temperature. The model treats both as the moment `f` reached the limit `u`, so a tap and a
  shower teach the same parameter, and the difference is absorbed in the learned value.

  **Undo.** The "Undo hot water ran out" button reverses the last accepted press. The press leaves a record: its time,
  the `u` learned before it with its source (and whether one was learned at all, the marker that makes a recalibrate
  keep a button-learned `u`), `D`, and the `t_avg` replacement time from before the press. Undo then depends on
  whether `t_avg` was replaced after the press (a charge or the `set_tank_state` action; the press's own reset is at
  the press time and does not count):
  - Not replaced yet: `u` and its source are restored, `t_avg` is raised by `D` (within the physical bounds), and the
    replacement time goes back to its value from before the press, so a later press on the same draw applies `D`
    again, as if the undone press never happened. Only `D` is reversed, not the state at the press time: the draws
    and the heat since the press stay counted, and restoring the old `t_avg` would lose them.
  - Replaced since: only `u` and its source are restored. The new `t_avg` (a charged temperature, or the user's
    value) has no error from the press left to reverse, and raising it by `D` would distort it. This holds for 24
    hours after the first such replacement, because a wrong `u` shows at the next time the tank runs low, which in a
    household with daily showers is within a day. After that the record is cleared.
  - A press that did not change `u` (locked) restores nothing for `u`. Before a replacement undo still raises `t_avg`
    by `D`; after one there is nothing left to undo, so the record is cleared at the first replacement.

  The record is cleared by an undo and replaced by the next accepted press, so only the last press can be undone. It
  is saved with the calibration, and a recalibrate keeps it, as it keeps the `u` from the button.
- **Precedence.** Option value, then the setup fit, then live learning, unless locked. Live learning changes a
  parameter the setup fit set from `setup_fit` to `learned`: `setup_fit` returns a calibrator that is already live
  (`Calibrator.go_live`), so only what the fit itself changed keeps the source `setup_fit`. A recalibrate replaces
  the calibration state with the new fit, but keeps the usable fraction learned from the button (and its source) and
  the undo record of the last press, which no replay can learn.
- **What the data can separate.** The loss sum and the other-draw sum of the closures move together (a correlation of
  0.93-0.96 in the development data), because both grow with the length of an interval. `S` is a constant per run,
  and `k` and `share` trade off against each other. Over a month (25 closures) all three separate; over a week
  (7 closures) the standard errors of `k` and `share` are wider than their bounds, and the fit gave `share` 0.00 and
  `k` 0.0094 per hour, then a different pair when one closure was left out. Quiet windows measure `k` directly from
  the sensor, so the closure fit holds `k` there and fits `share` and `S`; this gave the same values on a month as
  a free `k` did and a stable fit on a week. Without quiet windows (a busy household) `k` is fitted from the
  closures too; expect the first weeks to move the values then. The step limit and the minimum of 5 closures
  limit the damage of any single fit.

- **Shower flow.** A detected shower with at least 3 minutes of flow adds `litres / minutes` to a history of the last
  10 flows (also while the flow is locked). The value in use is the median of the history, within 3-20 L/min, and the
  default 7.5 L/min (or the value an older version kept in the options) until the first sample. Why these values:
  - The median, not a mean: two people at 7.5 and 12 L/min give a median that sits with the majority and not between
    them, and a bath fill, a detected "shower" at tap flow, does not pull it. An exponential average like the other
    parameters would swing between the two people's flows.
  - At least 3 minutes of flow: shorter detected draws are mostly a washbasin during a humidity rise, not a shower
    setting.
  - 3-20 L/min spans water-saving heads at about 5-6 L/min up to large rain heads.
  - 10 showers are about a week for two people, so a new shower head is followed within a week.

  Because the median is robust, the quarter-range step limit does not apply to it. The number sets the flow by hand,
  which locks it. A long shower of 239 L on the development installation drew 7-8 L/min.

  The first increase of each session is left out of the litres, because the time before it is not in the minutes of
  flow. Counting it would bias every sample high by about one reading's litres per session, a systematic error that
  grows with the litres per reading (3.75 L per reading in an 8-minute session is 6 %), and a median cannot remove a
  bias that all samples share.

### The setup fit

When an entry is created, and when the recalibrate action runs, the history of the sources (the configured number of
days, up to 30, as far as the recorder keeps them: 10 days by default) is replayed through the same model and learner.
`setup_fit.setup_fit(history, options, locks=...)` takes a `History` (per source: role, entity ID, unit and `(time,
state)` rows, the first row being the state in force at the start). It returns the fitted options, the parameters with
their sources, the closures with their charge errors and the calibration state. `setup_fit.evaluate(history, options)`
replays with fixed options and reports the same errors, so fitted options can be compared with the defaults. A fixture
becomes a `History` with `history_from_fixture`, and a recorder export with the reader in the backtest script.

In the integration the fit runs in the background when an entry is first set up, and again at each start until it
has run once (a missing recorder integration does not count, so the fit runs again at the next start; a recorder
that returns no rows for the sources counts as done, and the values stay at the options until the recalibrate action
runs). Sources excluded from the recorder weaken it, because their rows are missing. The live model does not take
the replay's end state: it keeps its own state, which starts at the tank sensor's reading, and only the calibration
comes from the fit.

The replay feeds the ends of the showers it finds to the calibrator, so a fit or a recalibrate fills the shower flow
history, and replaces the history before it. A shower detected while a background fit ran is added to the replay's
history, a flow set by hand stays locked, and a lock removed during the fit stays removed.

The fit also runs at the first start after the configured ambient sensor differs from the one the calibration was
fitted with (added, removed or replaced), because `k` depends on it. The entry stores the ambient entity of its last
fit, and the fit repeats at each start until it completes or finds no history.

The replay starts the model at the tank sensor's first numeric reading and ticks every 5 minutes. A history with an
ambient series feeds it to the model like the cold water sensor, so the loss and the quiet windows of the replay use
the ambient in use (see "Ambient temperature in use"). It applies each
learned change to the model as it goes, so the fit of a long history converges the way live learning does. A parameter
with too little data keeps its option value: with fewer than 5 closures the share and `S` stay, and `k` may still come
from quiet windows.

### The backtest

`scripts/backtest.py` is the developer's view of what an entry's setup fit does. It runs the setup fit on a fixture or
on a history export, then replays the history with the options as given and with the fitted ones. It prints the charge
error at every closure for both, the showers, the fitted parameters with their sources and the mean absolute error for
both. The shower list has the sessions with at least 50 L counted as mixed. A line gives the session's start and end
(first and last litre, UTC), its litres, the litres counted as mixed (a detection's reclassified litres included), its
minutes of flow and its shower flow sample, or `no sample`, then the tank and shower litres at the start, each quarter
and the end. A shower's sample is the first one the model reports after its last litre and before the next draw counted
as other; it needs 3 minutes of flow. A second list gives every shower
flow sample the model reported (time, litres, minutes, flow), so samples of fragments and of small detections show too,
and the totals give the litres drawn, counted as mixed and reclassified, per options set.

Each closure line also shows, from the replay with the options as given:
- `heat K`: the heat outside heating runs in the closure's interval, in K of T_avg (the closure's stored heat, also the
  part that was dropped at T_ch), `-` when there was none;
- `caps`, `removed` and `mixed`: the cap steps of the tank sensor in the interval (the thermocline cap and the cold
  cap, one step per sensor-bound event), the K of them that lowered T_avg (water the draws explain) and the K that
  went to L (mixing). Both are the model's own split, from the events.
  The interval runs from the previous closure's run end to this one's.

A list of quiet windows follows the closures: the windows of at least 5 hours that closed during the setup fit's
replay (the last 100, `QUIET_LOG_KEEP`, so an export with more drops the oldest), with its start, hours, mean sensor
reading, loss estimate (or why it gave none: `no_fall`, the sensor did not fall, or `not_above_ambient`, the mean
sensor reading was at or below the ambient mean) and the hours from the last heat outside a run to the window's start
(`none` when there has been no such heat since the last charge). The calibrator keeps this record in memory only
(`Calibrator.quiet_log`, the last 100 windows); it is not saved. Its estimates are the ones the fit averages. On a
fixture:

```sh
uv run --no-project scripts/backtest.py tests/fixtures/week.json
```

On an export folder from `scripts/history.py` the tank volume is needed, and file names that are not role names need
a mapping from file stem to role:

```sh
uv run --no-project scripts/backtest.py EXPORT_DIR --volume 281 --map-file MAPPING.json
```

- `--options '{"sensor_tolerance": 2.0}'` (or `--options-file`) sets tuning values.
- `--lock PARAMETER` keeps a parameter at its option value.
- `--days N` fits the last N days only.
- `--sensor-height` (default 0.5) and `--water-unit` (default m3) are for an export.

The roles of an export are the names of the setup fit (`tank_temperature`, `water_meter`, `dhw_energy`, `dhw_power`,
`dhw_heating`, `flow_temperature`, `return_temperature`, `bathroom_humidity`, `cold_water_temperature` and
`ambient_temperature`). An export with an `ambient_temperature` file replays the ambient sensor; without it the
`ambient_temperature` option is used all through. Before the ambient sensor's first row the replay uses the option too.

Ambient sensor evidence. On a month of history, the same fit with and without the ambient sensor (a basement air
sensor averaging 19.6 C, against the 20 C default) gave quiet-window estimates that were about 0.0001 per hour lower
(0.0039 against 0.0040 per hour for `k`), and no change in the charge errors (mean absolute error 1.52 against 1.51 K
with the fitted options). In a room close to the default the sensor is not an accuracy gain, but it removes the guess
and keeps `k` right in a room that is not at 20 C: a 4 K cooler room moves a quiet-window estimate by about 10 %
(`0.1375 / 36.45` against `0.1375 / 40.45`).

A rising mean charge error points at a wrong sensor height or a changed household: check the sensor height first.

## Repair issues

A source that stays out raises a repair issue in the runtime (not the model), because only Home Assistant's states know
how long a source has been out across restarts. Out is an unavailable, unknown or non-numeric state (since its last
change), a missing entity (since the estimator's start, or since it disappeared) and a silent humidity sensor (since
its last report). The thresholds are fixed, not options, because the user can only confirm or dismiss an issue:

| Source | Threshold | Why |
|---|---|---|
| Water meter | 30 min | Draws are not classified while it is out, and a catch-up above the plausible draw per reading is dropped. |
| Energy counter, power, heating detector | 30 min | Twice the detector hold (15 min); the longest outage seen (19 min, all heat pump entities at once) stays below. |
| Tank sensor | 1 h | The sensor bounds pause and the balance runs alone; short outages stay below. |
| Humidity | 2 h | The silence time default; shower detection falls back to the next shower rule. A silent sensor's issue comes at the later of the silence time and 2 h, and never for silence while the silence time is 0. |
| Flow, return, cold water, ambient | 3 h | The ambient fallback time; the cold water falls back to the seasonal curve and the charged temperature to the tank sensor. |

An entity with several roles uses its first role's text and the shortest threshold. Issues are removed when the source
is back, on unload (a reload raises them again) and on entry removal.
