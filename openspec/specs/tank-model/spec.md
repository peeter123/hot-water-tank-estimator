# tank-model Specification

## Purpose

Keeps a two-layer energy balance of one hot water tank (a hot layer at the charged temperature above a cold
layer), corrected by the tank sensor at its configured height, and derives from it how much hot water is left.

## Requirements

### Requirement: Model state is the tank average and the charged temperature
Each tank SHALL keep two temperatures in degrees Celsius, the tank average T_avg and the charged temperature T_ch of
its hot layer, and the heat below the hot layer L in kelvin: the part of T_avg that is heat in the tank but not hot
water at T_ch. The hot-layer average SHALL be `T_hot = T_avg - L`. The cold fraction SHALL be
`f = (T_ch - T_hot) / (T_ch - T_cold)`, limited to 0-1, and SHALL be 0 when T_ch is not above T_cold. T_avg and T_ch
SHALL be exposed as temperature sensors, and L as the attribute `heat_below_hot_layer` of the tank average sensor, in
kWh (`L * 1.163 * V / 1000`).

#### Scenario: Cold fraction
- **WHEN** T_ch is 57 C, T_avg 50 C, L 0 K and T_cold 14 C
- **THEN** the cold fraction is 7 / 43 = 0.163

#### Scenario: Cold fraction with heat below the hot layer
- **WHEN** T_ch is 57 C, T_avg 50 C, L 3 K and T_cold 14 C on a 285 L tank
- **THEN** T_hot is 47 C, the cold fraction is 10 / 43 = 0.233, and the attribute reads 3 * 1.163 * 285 / 1000 =
  0.99 kWh

### Requirement: Mixed draws take the mix energy
A litre classified as a mixed draw (see draw-classification) SHALL lower T_avg by `(T_mix - T_cold) / V` kelvin,
where V is the tank volume in litres. The house meter counts the hot and cold litres that the mixer combines, so
this is the energy the mix takes from the tank. When T_ch is at or below T_mix, the mixer draws only tank water, and
the drop SHALL be `(T_ch - T_cold) / V` per litre.

#### Scenario: Shower from a charged tank
- **WHEN** V is 281 L, T_ch 57 C, T_mix 38 C and T_cold 14 C, and 10 litres of mixed draw are measured
- **THEN** T_avg drops by 10 * 24 / 281 = 0.854 K, and T_ch is unchanged

#### Scenario: Shower from a tank charged below the mix temperature
- **WHEN** V is 281 L, T_ch 35 C, T_mix 38 C and T_cold 14 C, and 10 litres of mixed draw are measured
- **THEN** T_avg drops by 10 * 21 / 281 = 0.747 K

### Requirement: Other draws take a hot share at the charged temperature
A litre classified as another draw SHALL lower T_avg by `share * (T_ch - T_cold) / V` kelvin, where share is the
configured other-draws hot share (0-1). It covers hot taps among cold toilet flushes and appliances.

#### Scenario: Taps and toilet
- **WHEN** V is 281 L, T_ch 57 C, T_cold 14 C, the share 0.2, and 6 litres of other draws are measured
- **THEN** T_avg drops by 6 * 0.2 * 43 / 281 = 0.184 K

### Requirement: Heat from an energy counter raises the tank average
When a thermal energy counter is configured, each increase of dE kWh during a heating run SHALL raise T_avg by
`dE * 1000 / (1.163 * V)` kelvin, after the configured start-up energy of that run has been used up. While heating,
T_ch SHALL be at least T_avg, because a heating run mixes the tank above the heat source.

#### Scenario: Energy counter step
- **WHEN** the counter rises by 3.27 kWh on a 281 L tank at 40 C, with the start-up energy already used up
- **THEN** T_avg rises by 3270 / (1.163 * 281) = 10.0 K, to 50.0 C, and T_ch is at least 50.0 C

#### Scenario: Start-up energy
- **WHEN** the start-up energy is 1.8 kWh and a run's counter rises by 5.0 kWh on a 281 L tank
- **THEN** T_avg rises by 3200 / (1.163 * 281) = 9.79 K over the run

### Requirement: Heat from a power sensor raises the tank average
When a heat power sensor is configured instead of an energy counter, the energy SHALL be the power integrated over
time between readings, applied with the same rules as the energy counter. Gaps where the power was unavailable
SHALL count as no energy.

#### Scenario: Constant power for ten minutes
- **WHEN** a 281 L tank receives 6 kW for 10 minutes, with the start-up energy used up
- **THEN** T_avg rises by 1000 Wh / (1.163 * 281) = 3.06 K

### Requirement: Heat outside a heating run raises the tank average
While the option "Count heat outside heating runs" is on (default off), each energy counter increase of dE kWh while
no heating run is active, and more than 10 minutes after the last run ended, SHALL raise T_avg by
`dE * 1000 / (1.163 * V)` kelvin, with no start-up energy and no charge. The same rise SHALL be added to L, so the
heat counts as energy but not as hot water. When T_avg would then exceed T_ch:
- while the last tank sensor reading since the last charge or manual tank state is below `T_ch - tolerance`, T_avg
  SHALL stop at T_ch, L SHALL rise by the same amount as T_avg, T_ch SHALL NOT change, and the rest of the heat SHALL
  be dropped, because the sensor shows that the tank is not at T_ch. An unavailable sensor SHALL count with its last
  reading, and a reading still in force at the charge or manual tank state counts as well;
- otherwise, or with no such reading, T_ch SHALL rise to T_avg. Only the part of the rise up to the old T_ch SHALL be
  added to L, and the part beyond it SHALL move as many kelvin of L into the hot layer, down to L 0.

The plain balance and the heat of the closure SHALL count the whole increase in both cases. Without an energy
counter, heat power above the power threshold SHALL count the same way, integrated over time. While the option is
off, such heat SHALL be dropped.

#### Scenario: Heat of cooling with the DHW demand off
- **WHEN** the option is on, a heating-active binary sensor is off, a 285 L tank holds T_avg 45.0 C, T_ch 55.0 C and
  L 0 K, and the counter rises by 1.3 kWh
- **THEN** T_avg is 45.0 + 1300 / (1.163 * 285) = 48.9 C, L is 3.9 K, T_ch stays 55.0 C, no charge happens, and the
  tank water litres do not change

#### Scenario: Heat recovery while the heat pump heats the house
- **WHEN** the option is on, no run is active, a 285 L tank holds T_avg 40.0 C, T_ch 55.0 C and L 2.0 K, and the
  counter rises by 0.5 kWh over an hour
- **THEN** T_avg is 40.0 + 500 / (1.163 * 285) = 41.5 C and L is 3.5 K, so T_hot stays 38.0 C

#### Scenario: Heat outside a run reaches the charged temperature
- **WHEN** the option is on, no run is active, T_avg is 54.0 C, T_ch 55.0 C and L 0 K on a 285 L tank, and the
  counter rises by 1.0 kWh
- **THEN** T_avg and T_ch are both 54.0 + 3.02 = 57.0 C and L is 0 K, with no tank sensor reading or one of at least
  `T_ch - tolerance`: 1.0 K fills the tank up to T_ch and goes to L, and the 2.02 K beyond it moves that 1.0 K into the
  hot layer

#### Scenario: Small heat step on a full tank with heat below the hot layer
- **WHEN** the option is on, no run is active, the tolerance is 1.5 K, the tank sensor reads 53.5 C, T_avg and T_ch
  are 55.0 C and L 15.0 K on a 285 L tank, and the counter rises by 0.01 kWh
- **THEN** T_avg and T_ch are 55.03 C and L is 14.97 K, so the litres do not jump to a full tank

#### Scenario: Heat outside a run reaches the charged temperature while the sensor reads lower
- **WHEN** the option is on, no run is active, the tolerance is 1.5 K, the tank sensor reads 50.0 C, T_avg is 54.0 C,
  T_ch 55.0 C and L 14.0 K on a 285 L tank, and the counter rises by 1.0 kWh
- **THEN** T_avg is 55.0 C, T_ch stays 55.0 C, L is 15.0 K, T_hot stays 40.0 C, and 2.02 K of the 3.02 K is dropped

#### Scenario: Sensor drops out while it reads lower
- **WHEN** the same holds, but the tank sensor became unavailable after its reading of 50.0 C
- **THEN** the result is the same

#### Scenario: Counter lag after a run
- **WHEN** a run of at least 15 minutes ended 4 minutes ago and the counter rises by 0.2 kWh
- **THEN** T_avg and L do not change, and the 0.2 kWh counts towards that run's closure

#### Scenario: Power below the threshold
- **WHEN** the option is on, only a heat power sensor and a heating-active binary sensor are configured, the binary
  sensor is off, and the power reads 40 W for an hour with a threshold of 100 W
- **THEN** T_avg does not rise

#### Scenario: Option off
- **WHEN** the option is off, a heating-active binary sensor is off, and the counter rises by 1.3 kWh
- **THEN** T_avg, T_ch and L do not change, as for a counter that also measures space heating

### Requirement: Heating run detection
Heating SHALL count as active:
- while the configured heating-active binary sensor is on; otherwise
- while the heat power is above the configured threshold; otherwise
- for 10 minutes after the last energy counter increase.

The first of these that is configured decides. While it is unavailable, heating SHALL keep its last state; once it
has been unavailable for 15 minutes, the next configured one decides until it returns.

A heating run SHALL end when heating stops counting as active. When the counter timeout ends it, the run SHALL end
at the last counter increase, because heat input stopped then. Draws and standing loss between that end and the
moment it is found SHALL be applied to the charged tank, and they belong to the interval that starts at the end.

#### Scenario: Binary sensor drives the run
- **WHEN** a heating-active binary sensor is configured and turns from on to off
- **THEN** the heating run ends at that moment

#### Scenario: Binary sensor flickers during a run
- **WHEN** a heating-active binary sensor is on, becomes unavailable for 2 seconds, and returns on
- **THEN** the run continues without a charge, and its start-up energy is not counted again

#### Scenario: Counter timeout
- **WHEN** only an energy counter is configured, and its last increase of a run is at 12:30
- **THEN** at 12:40 the run is found to have ended, and it ends at 12:30 with the charge window 12:28-12:30

#### Scenario: Shower before the counter timeout finds the end
- **WHEN** only an energy counter is configured on a 281 L tank, the run's last increase is at 12:30 and the charge
  is 54.0 C, and 60 L of mixed draw at T_mix 38 C and T_cold 14 C follow before the end is found
- **THEN** T_avg is 54.0 - 60 * 24 / 281 = 48.9 C, less standing loss, and T_ch 54.0 C less standing loss

### Requirement: A tank is charged at the end of a heating run
When a heating run of at least 15 minutes ends, T_avg and T_ch SHALL both be set to the charged temperature, and L
SHALL be 0, because the run has mixed the tank above the heat source. When flow and return temperature sensors are
configured, the charged temperature SHALL be the highest mean of their readings over the 2 minutes before the run
ended, where the reading in force at the start of those 2 minutes counts as well. Otherwise, or when flow and return
have no reading with both values in that window, it SHALL be the tank sensor's reading.

#### Scenario: Run ends below the setpoint
- **WHEN** a run ends, and over its last 2 minutes the highest mean of flow and return was (52.2 + 48.4) / 2 = 50.3 C
- **THEN** T_avg and T_ch become 50.3 C, L becomes 0 K, and the cold fraction is 0

#### Scenario: No flow and return sensors
- **WHEN** a run ends with no flow and return sensors configured, and the tank sensor reads 58.0 C
- **THEN** T_avg and T_ch become 58.0 C

#### Scenario: Charged temperature unavailable
- **WHEN** a run ends while neither the flow and return readings nor the tank sensor are available
- **THEN** T_avg, T_ch and L keep their modelled values

### Requirement: A short heating run adds its heat without a charge
A heating run shorter than 15 minutes SHALL NOT charge the tank: T_avg and T_ch SHALL keep their modelled values. Its
heat SHALL raise T_avg as for any run, after the start-up energy, and counter increases and heat power above the
threshold in the 10 minutes after it ends SHALL raise T_avg the same way, whether or not heat outside heating runs is
counted. A short run does not mix the tank, so there is no charged temperature to set.

#### Scenario: Run cut off by a cooling demand
- **WHEN** a 285 L tank holds T_avg 40.0 C and T_ch 55.0 C, a run of 6 minutes adds 1.5 kWh, and the start-up energy
  is 0.5 kWh
- **THEN** after the run T_avg is 40.0 + 1000 / (1.163 * 285) = 43.0 C and T_ch 55.0 C

#### Scenario: Run of 15 minutes
- **WHEN** a run of exactly 15 minutes ends and the charged temperature is 52.0 C
- **THEN** T_avg and T_ch become 52.0 C

### Requirement: Heating without a heat input follows the sensor upward
When no energy counter and no heat power sensor is configured, T_avg and T_ch SHALL rise to the tank sensor's
reading whenever heating is active and that reading is higher.

#### Scenario: Binary-only heating source
- **WHEN** only a heating-active binary sensor is configured, it is on, the sensor reads 45 C and T_avg is 41 C
- **THEN** T_avg becomes 45 C

### Requirement: Standing loss cools both temperatures
At least every 5 minutes, T_avg and T_ch SHALL each drop by `k * (T - T_ambient) * dt` kelvin, where T is the value
itself, k the loss coefficient per hour, T_ambient the ambient temperature in use and dt the hours since the last
loss step. There SHALL be no loss below T_ambient. L SHALL drop by `k * L * dt`, so the heat below the hot layer
loses its share of the loss.

#### Scenario: One hour of standing loss
- **WHEN** T_avg and T_ch are 57 C, T_ambient 20 C and k 0.004 per hour, and one hour passes with no draw or heat
- **THEN** both drop by 0.004 * 37 = 0.148 K

#### Scenario: Cooler room from an ambient sensor
- **WHEN** T_avg and T_ch are 57 C, the ambient sensor reads 15 C and k is 0.004 per hour, and one hour passes with
  no draw or heat
- **THEN** both drop by 0.004 * 42 = 0.168 K

#### Scenario: Loss of the heat below the hot layer
- **WHEN** L is 5 K and k 0.004 per hour, and one hour passes with no draw or heat
- **THEN** L drops by 0.004 * 5 = 0.02 K

### Requirement: Sensor still at the charged temperature bounds the cold fraction from above
While heating is not active, if the tank sensor reads at least `T_ch - tolerance`, the cold layer is below the
sensor. The cold fraction SHALL then be at most `h - w / 2`, limited to 0-1. Here h is the sensor height as a
fraction of the tank (from the bottom) and w the thermocline width as a fraction of the tank. So T_hot SHALL be at
least `T_ch - (h - w / 2) * (T_ch - T_cold)`. A rise of T_hot to that floor SHALL come first from L, which moves into
the hot layer with T_avg unchanged, and only the rest SHALL raise T_avg.

#### Scenario: Model drew too much
- **WHEN** heating is off, h is 0.5, w 0.35, the tolerance 1.5 K, T_ch 57 C, T_cold 14 C, the sensor reads 57 C,
  T_avg is 40 C and L 0 K
- **THEN** T_avg becomes 57 - 0.325 * 43 = 43.0 C

#### Scenario: Sensor confirms heat below the hot layer as hot water
- **WHEN** the same holds but T_avg is 42 C and L 4 K, so T_hot is 38 C
- **THEN** L becomes 0 K and T_avg 43.0 C: 4 K of the 5.0 K rise moves from L and 1.0 K is new heat

### Requirement: Sensor at the cold temperature bounds the cold fraction from below
While heating is not active, if the tank sensor reads at most `T_cold + tolerance`, the cold layer has passed the
sensor. The cold fraction SHALL then be at least `h + w / 2`, limited to 0-1, so T_hot SHALL be at most
`T_ch - (h + w / 2) * (T_ch - T_cold)`. The lowering of T_hot SHALL be split as the requirement "A cap step removes
only the heat that recent draws can explain" says.

#### Scenario: Tank emptied past the sensor
- **WHEN** heating is off, h is 0.5, w 0.35, the tolerance 1.5 K, T_ch 57 C, T_cold 14 C, the sensor reads 15 C,
  T_avg is 33 C and L 0 K, and the water drawn in the 30 minutes before can explain at least 5 K
- **THEN** T_avg becomes 57 - 0.675 * 43 = 28.0 C and L stays 0 K

### Requirement: Sensor in the thermocline caps the tank average
While heating is not active, when the sensor reads between those two cases, the thermocline has reached it. T_hot
SHALL then be at most `T_ch - q * (T_ch - (T_s_avg + margin))`, where:
- `s = (T_sensor - T_cold) / (T_ch - T_cold)`;
- `f_lo = h - w / 2` and `f_hi = h + w / 2`, each limited to 0-1;
- cold fraction `f_s = f_hi - s * (f_hi - f_lo)`, which is `h + w / 2 - s * w` when neither is limited;
- sensor average `T_s_avg = T_ch - f_s * (T_ch - T_cold)`;
- `q = ((T_ch - tolerance) - T_sensor) / tolerance`, limited to 0-1, so the cap grows from nothing at
  `T_ch - tolerance` to the full linear cap at `T_ch - 2 * tolerance`.

The model SHALL NOT be raised towards T_s_avg, because the thermocline widens during long draws and the linear
reading then overstates the hot water left. The lowering of T_hot SHALL be split as the requirement "A cap step
removes only the heat that recent draws can explain" says.

#### Scenario: Sensor falling during a long shower
- **WHEN** heating is off, h is 0.5, w 0.35, the margin 2 K, the tolerance 1.5 K, T_ch 57 C, T_cold 14 C, the
  sensor reads 40 C, T_avg is 41 C and L 0 K, and the water drawn in the 30 minutes before can explain at least 2 K
- **THEN** q is 1, T_s_avg is 57 - (0.675 - 0.6047 * 0.35) * 43 = 37.1 C, T_avg becomes 39.1 C and L stays 0 K

#### Scenario: Model below the sensor reading
- **WHEN** the same holds but T_avg is 33 C
- **THEN** T_avg stays 33 C

#### Scenario: Sensor just past the tolerance
- **WHEN** heating is off, h 0.5, w 0.35, the margin 2 K, the tolerance 1.5 K, T_ch 57 C, T_cold 14 C, T_avg 53 C
  and L 0 K, no water was drawn in the 30 minutes before, and the sensor reads 54.75 C
- **THEN** q is 0.5, the linear cap is 57 - 0.3433 * 43 + 2 = 44.2 C, the cap is 57 - 0.5 * 12.8 = 50.6 C, T_avg
  stays 53 C and L becomes 2.4 K, so T_hot is 50.6 C

#### Scenario: Sensor reading one step lower
- **WHEN** the same holds, after that cap, and the sensor reads 54.65 C
- **THEN** q is 0.567 and the cap moves to 57 - 0.567 * 12.8 = 49.7 C, a change of 0.9 K for a 0.1 K step in the
  reading

### Requirement: Sensor above the charged temperature raises it
While heating is not active, if the tank sensor reads more than `T_ch + tolerance`, T_ch SHALL be raised to the
sensor reading, and T_hot SHALL rise by the same step, which keeps `T_ch - T_hot`, so the outputs do not fall when
heat arrives. That rise SHALL come first from L, then from the metered heat that raised T_avg directly without a
charge (heat of short runs and of runs without a charged temperature) since the last charge or manual reset, as far
as an earlier raise has not used it. Only the rest SHALL raise T_avg. This covers heat the model does not see, such
as a backup heater without a meter, without counting metered heat twice.

#### Scenario: Unmetered heat
- **WHEN** heating is off, the tolerance is 1.5 K, T_ch is 50 C, T_avg 45 C, L 0 K and the sensor reads 55 C
- **THEN** T_ch becomes 55 C and T_avg 50 C

#### Scenario: Sensor sees heat outside a run
- **WHEN** heating is off, the tolerance is 1.5 K, T_ch is 50 C, T_avg 45 C and L 0 K, heat outside a run then
  raises T_avg by 3 K to 48 C and L to 3 K, and the sensor reads 55 C
- **THEN** T_ch becomes 55 C, L 0 K and T_avg 50 C, because 3 K of the 5 K step was in the tank already

### Requirement: The temperatures stay within physical bounds
After every update, the model SHALL keep `T_cold <= T_avg <= T_ch <= T_max`, where T_max is the configured maximum
tank temperature, and `0 <= L <= T_avg - T_cold`. L MAY stay above 0 while T_avg equals T_ch: the counted heat then
says that the tank is full, but the tank sensor has not shown it as hot water.

#### Scenario: Draws on an empty tank
- **WHEN** T_cold is 14 C, T_avg 14.2 C, and a draw would lower it by 1 K
- **THEN** T_avg becomes 14 C

#### Scenario: Draw takes the heat below an empty hot layer
- **WHEN** T_cold is 14 C, T_avg 20 C, L 5 K and T_ch 50 C, and a draw lowers T_avg by 2 K
- **THEN** T_avg is 18 C and L is 4 K, because L cannot exceed T_avg - T_cold

### Requirement: Cold water temperature follows the season or a sensor
The cold water temperature SHALL be `mean - amplitude * cos(2 * pi * (day_of_year - coldest_day) / 365)` from the
configured mean, amplitude and coldest day. When a cold water temperature sensor is configured and available, its
value SHALL be used instead. The value in use SHALL be exposed as a temperature sensor.

#### Scenario: Seasonal curve in late October
- **WHEN** no sensor is configured, the curve is mean 12.5 C, amplitude 5 K, coldest day 46, and the date is
  31 October (day 304)
- **THEN** the cold water temperature is 12.5 - 5 * cos(2 * pi * 258 / 365) = 13.8 C

#### Scenario: Sensor unavailable
- **WHEN** a cold water sensor is configured but unavailable
- **THEN** the seasonal curve value is used

### Requirement: Tank water remaining
The integration SHALL expose the litres of tank water at the charged temperature that can still be drawn as
`max(0, V * (u - f))`, rounded to whole litres. u is the usable fraction: the share of the tank that can be drawn
before the outlet runs cold, which is less than 1 because of the thermocline and the outlet position.

#### Scenario: Partly drawn tank
- **WHEN** V is 281 L, u 0.85, T_ch 57 C, T_avg 50 C and T_cold 14 C (f 0.163)
- **THEN** tank water remaining is 281 * 0.687 = 193 L

#### Scenario: Empty
- **WHEN** f is 0.9 and u 0.85
- **THEN** tank water remaining is 0 L

### Requirement: Shower water remaining
The integration SHALL expose the litres of mixed water at the mix temperature that the remaining tank water makes:
tank water remaining (unrounded) times `(T_ch - T_cold) / (T_mix - T_cold)`, rounded to whole litres. When T_ch is
at or below T_mix, it SHALL equal the tank water remaining.

#### Scenario: Mixing multiplies the tank water
- **WHEN** tank water remaining is 193.1 L, T_ch 57 C, T_mix 38 C and T_cold 14 C
- **THEN** shower water remaining is 193.1 * 43 / 24 = 346 L

### Requirement: Percent charged
The integration SHALL expose percent charged as `(u - f) / u * 100`, limited to 0-100 and rounded to whole percent.
It reads 100 % right after a heating run ends, whatever the charged temperature.

#### Scenario: Partly drawn
- **WHEN** u is 0.85 and f 0.163
- **THEN** percent charged is 81 %

### Requirement: Shower minutes remaining
The integration SHALL expose the shower minutes left as shower water remaining divided by a flow, rounded to whole
minutes. While a shower is detected and has at least 1 minute of flow, the flow SHALL be the current shower's
rolling flow (see draw-classification); otherwise it SHALL be the shower flow in use (see calibration). The `flow`
and `flow_basis` attributes (`current_shower` or `median`) SHALL say which. The `minutes_low` and `minutes_high`
attributes SHALL give the minutes at the highest and lowest flow in the shower flow history, or the state if empty.

#### Scenario: Minutes from litres
- **WHEN** shower water remaining is 346 L and the shower flow 7.5 L/min
- **THEN** shower minutes remaining is 46 min

#### Scenario: Minutes for two people
- **WHEN** shower water remaining is 346 L, the shower flow in use 7.65 L/min, and the history's flows range from 7.3
  to 12.1 L/min
- **THEN** shower minutes remaining is 45 min, `minutes_low` is 29 and `minutes_high` is 47

#### Scenario: Minutes during a high-flow shower
- **WHEN** a shower is detected with 4 minutes of flow, its rolling flow is 12.0 L/min, shower water remaining is
  240 L, and the shower flow in use is 7.65 L/min
- **THEN** shower minutes remaining is 20 min, with `flow` 12.0 and `flow_basis` `current_shower`

#### Scenario: First minute of a shower
- **WHEN** a shower is detected with 40 seconds of flow, shower water remaining is 346 L, and the shower flow in use
  is 7.65 L/min
- **THEN** shower minutes remaining is 45 min, with `flow_basis` `median`

### Requirement: Ambient temperature in use
When an ambient temperature sensor is configured and available, its reading SHALL be the ambient temperature in use.
While it is unavailable, its last reading SHALL stay in use for the configured fallback time (default 3 hours); after
that, and when no sensor is configured, the configured ambient temperature SHALL be used.

#### Scenario: Sensor available
- **WHEN** an ambient sensor is configured and reads 19.5 C, and the configured ambient temperature is 20 C
- **THEN** the ambient temperature in use is 19.5 C

#### Scenario: Short outage
- **WHEN** the ambient sensor last read 18.0 C and has been unavailable for 1 hour
- **THEN** the ambient temperature in use is 18.0 C

#### Scenario: Long outage
- **WHEN** the ambient sensor has been unavailable for 4 hours and the configured ambient temperature is 20 C
- **THEN** the ambient temperature in use is 20 C

### Requirement: A cap step removes only the heat that recent draws can explain
When the thermocline cap or the cold cap lowers T_hot by a step x, T_avg SHALL drop by at most the draw capacity D,
and the rest `x - D` SHALL be added to L. D is the sum over the water drawn in the 30 minutes before of
`dV * (T_ch - T_cold) / V` less the drop the model already applied for that water, less what earlier cap steps took
from it, at least 0. The sensor-bound event SHALL record both parts.

On a tank with T_avg at T_ch and L 0 K, with no capacity D left, and with no heat outside a run and no short run since
the last charge or manual tank state, a cap step SHALL change nothing: a charge has just set the whole tank to T_ch, and
the cap applies from the next draw, heat outside a run or short run on.
A cap step that changes nothing SHALL NOT record an event.

When draws are reclassified as mixed, the extra drop of T_avg SHALL leave out what cap steps already took for the water
drawn in the 30 minutes before: it SHALL first use the capacity that is left, then leave out at most what cap steps
took, and apply what remains. So the model never takes more from that water than hot water at T_ch could carry. The
plain balance SHALL take the whole extra drop.

#### Scenario: Sensor falls with no water drawn
- **WHEN** a 285 L tank holds T_ch 57 C, T_avg 41 C and L 0 K, T_cold is 14 C, no water was drawn in the 30 minutes
  before, and the thermocline cap is 39.1 C
- **THEN** T_avg stays 41 C and L becomes 1.9 K, so T_hot is 39.1 C, and the event records 0 K removed and 1.9 K
  mixed

#### Scenario: Small draw before the sensor falls
- **WHEN** the same holds but 12 L were drawn in the 30 minutes before as other draws at a hot share of 0.2
- **THEN** D is 12 * 0.8 * 43 / 285 = 1.45 K, T_avg becomes 41 - 1.45 = 39.6 C and L 0.5 K, so T_hot is 39.1 C

#### Scenario: Capacity used by an earlier step
- **WHEN** after that step the sensor falls further and the cap lowers T_hot by another 1 K with no new water drawn
- **THEN** T_avg stays 39.6 C and L becomes 1.5 K, because the 12 L were fully used

#### Scenario: Sensor falls after heat outside a run filled the tank
- **WHEN** heating is off, h is 0.5, w 0.35, the margin 2 K, the tolerance 1.5 K, T_cold is 14 C, T_avg and T_ch are
  57 C and L 0 K, heat outside a run was counted since the last charge, no water was drawn, and the sensor reads 40 C
- **THEN** T_avg stays 57 C and L becomes 17.9 K, so T_hot is the cap of 39.1 C, and the event records 0 K removed and
  17.9 K mixed

#### Scenario: Sensor falls on a tank that was just charged
- **WHEN** the same holds, but no heat outside a run was counted and no short run ended since the last charge
- **THEN** T_avg stays 57 C, L stays 0 K and no event is recorded

#### Scenario: Short runs fill the tank while the sensor reads lower
- **WHEN** the tank sensor reads well below `T_ch - 2 * tolerance`, and short runs lift T_avg to T_ch after the last
  charge
- **THEN** the next sensor update lowers T_hot to the cap, and the tank does not stay at 100 %

#### Scenario: Reclassified draw after a cap step took its capacity
- **WHEN** a 285 L tank holds T_ch 57 C and T_cold is 14 C, 32 L are drawn as other draws at a hot share of 0.2, a cap
  step takes the whole capacity of 32 * 0.8 * 43 / 285 = 3.86 K, and within the 30 minutes the 32 L are reclassified
  as mixed at 38 C, an extra drop of 32 * (24 - 0.2 * 43) / 285 = 1.73 K
- **THEN** T_avg does not drop further: the 32 L have already taken 32 * 43 / 285 = 4.83 K, the most they can carry

#### Scenario: Reclassified draw after a cap step took part of its capacity
- **WHEN** the same holds, but the cap step took 3.0 K
- **THEN** T_avg drops by the 0.86 K of capacity that is left, and the other 0.87 K is left out

### Requirement: A manual tank state clears the heat below the hot layer, a press keeps it
The action `set_tank_state` SHALL set L to 0, because it states the tank by hand, as a charge does. The "Hot water
ran out" press and its undo SHALL change T_avg by their drop and keep L, within its bounds, so the cold fraction after
an accepted press is the one the press aimed at and the tank water litres are 0, and undo returns only the drop.

#### Scenario: Set the average with heat below the hot layer
- **WHEN** L is 3 K, T_ch 55 C, and the action runs with a tank average of 30 C
- **THEN** T_avg becomes 30 C, T_ch stays 55 C and L becomes 0 K

#### Scenario: Press with heat below the hot layer
- **WHEN** T_ch is 55 C, T_cold 14 C, T_avg 50 C and L 3 K, so T_hot is 47 C and the cold fraction 8 / 41 = 0.195,
  and an accepted press lowers the usable fraction from 0.85 to its lower bound 0.50
- **THEN** T_avg drops by (0.50 - 0.195) * 41 = 12.5 K to 37.5 C, L stays 3 K, the cold fraction is 0.50 and the
  tank water litres are 0

#### Scenario: Undo with heat below the hot layer
- **WHEN** after that press, undo runs before the next charge with no draw or heat since
- **THEN** T_avg rises by 12.5 K to 50.0 C and L stays 3 K
