# Design

## Context

See `proposal.md` for the motivation and the user's decisions. What shapes the approach:

- One `TankEstimator` per config entry owns the model and sends a dispatcher signal after every input and tick. Entities
  read from it. The signal's name follows from the entry ID, so it stays the same when the entry reloads.
- The model holds all the card needs: `f`, `t_ch`, `t_cold`, `L`, the options `V`, `h`, `w`, `u`, the heating state
  and the sums since the last charge (`IntervalSums`). The volume, the heating state and the sums are in no entity.
- The repository has only Python tooling. The author's card repositories have a working TypeScript set-up to copy.
- Facts about Home Assistant were checked in core 2026.10.4, the version the tests target, and are marked "core" below.

Symbols are those of `docs/model.md`.

## Goals / Non-Goals

**Goals:**

- One source for every figure: Python calculates, the card draws.
- The drawing follows the model's cold fraction, and the height of its hot part is the hot water remaining.
- Nothing changes for a user who does not use the card.

**Non-Goals:**

- A general API for other cards. The subscription's message may change with any version, because the card ships with it.
- Changing the estimate, the events or the stored state.

## Decisions

### 1. The layers drawn from `f` and `w`

Heights are fractions of the tank from the bottom. The hot water remaining is `V * (u - f)`, so `1 - u` of the tank is
never drawn hot: the water below a low coil is part of it. The drawing puts that share at the bottom, as cold water, and
lets the boundary rise from there (user decision 2026-12-26):

```text
c       = 1 - u                                        the share that is not usable
f_d     = min(1, c + f)                                height of the boundary
a       = min(w / 2, f_d - c + 0.05, f_d, 1 - f_d)     half the thermocline's width
bottom  = f_d - a                                      below it: t_cold
top     = f_d + a                                      above it: t_ch
t(y)    = t_cold + (t_ch - t_cold) * (y - bottom) / (top - bottom)      C, between bottom and top
```

- **The hot part is the hot water remaining:** `V * (1 - f_d) = V * (u - f)`. The ramp is symmetric around `f_d`, so the
  thermocline does not change that share. At 0 L the boundary is at the top and the whole tank is cold, so the drawing
  needs no mark for the point where the outlet runs cold.
- **`c` follows the usable fraction in use**, also when it is learned. It is not a setting of the card.
- **Why `a` is small near the bottom.** A charge mixes the water above the heater, so the boundary is sharp right after
  it: 0.05 to each side, a chosen value that keeps it visible as a transition. It reaches its full width as water is
  drawn. `f_d` and `1 - f_d` keep the ramp inside the tank. With `a` = 0 there is no ramp.
- **The heater** is drawn with its lowest part at `c`, limited to 0.10-0.35 so that it fits in the tank.
- **The model's temperatures count a charged tank as fully hot** (`T_avg = t_ch`), while its litres leave `c` out. The
  drawing follows the litres.
- **The tank sensor.** The sensor rules compare the sensor's height with `f`, without `c`, so the drawn boundary passes
  the sensor `c * V` litres before the model expects the sensor to fall (43 L at `u` 0.85 and 285 L). The marker shows
  the reading, so the water drawn beside it can look clearly colder. Whether the rules should include `c` is an item in
  `openspec/backlog.md`, "Sensor height and the unusable water at the bottom".
- Examples with `u` 0.85 and `w` 0.35: `f` 0 gives `f_d` 0.15 and a ramp from 0.10 to 0.20; `f` 0.10 gives 0.25 and 0.10
  to 0.40; `f` 0.40 gives 0.55 and 0.375 to 0.725; `f` 0.85 gives 1.00 and no ramp.

*Alternative:* the boundary at `f`, with a mark at `u` for the point where the outlet runs cold. Rejected by the user:
it shows no cold water below the coil after a charge, and the hot part is larger than the hot water remaining.

**Heat below the hot layer** (user decision 2026-12-26) is drawn as a mixed zone of one temperature. Heat that comes in
slowly at the heater rises until it meets water of its own temperature, so it mixes the water between the heater and the
thermocline and eats into the thermocline from below, while the hotter water above stays:

```text
r(y)    = (y - c + 0.05) / 0.10, limited to 0-1        0 below the heater, 1 above it
t(y)    = max(t0(y), t_cold + x * r(y))                C, with t0(y) the profile above
x       such that the mean over y of t(y) - t0(y) = L  K, limited to t_ch - t_cold
```

- `x` is found by bisection, because the mean rises steadily with `x`. The drawing then holds the energy of `L` exactly.
  At the limit all water above the heater is at `t_ch`; the text still gives the whole amount.
- The water below the heater stays cold, and `r` has the same width as the boundary right after a charge.
- The mixing is an assumption of the drawing: the model gives this heat no temperature. The outputs do not use it, so
  water in this zone that is warm enough to shower with is not in the litres. That is an item in `openspec/backlog.md`,
  "Lukewarm water that is warm enough to shower".
- Examples with `f` 0.40, `u` 0.85, `w` 0.35, `t_ch` 57 C and `t_cold` 14 C: `L` 3.0 K gives `x` 11.1 K, a zone of 25.1
  C; `L` 11.0 K gives 31.2 K, a zone of 45.2 C.

**During a heating run** (user decision 2026-12-26) the heat of the run is drawn as part of the mixed zone too, because
it comes in at the same place. The model counts it as hot water at once, so the drawing takes it out of the hot layer:

```text
H       = (E_run - S_used) * 1000 / (1.163 * V)              K, the heat of this run that reached the tank
f_run   = min(1, (t_ch - t_hot + H) / (t_ch - t_cold))       used for f in f_d
L_run   = L + H                                              used for L in the mixed zone
```

- **A run that heats past the old charged temperature.** `t_ch` then rises with the run, so `f_run` rises too, but this
  does not show: at that moment `x` reaches its limit, and all water above the heater is drawn at `t_ch`. All eight runs
  of a recorded week did this. A draw after it leaves a slightly warmer layer at the top; the energy stays right.
- `H` is counted from the run's energy and not from the change of `t_hot`, so a shower during the run still takes its
  water from the hot layer.
- The figures stay those of the entities, so during a run the hot part is smaller than the hot water remaining. The text
  about heat that is not hot yet still gives only `L`, because the litres already hold `H`.
- When the run ends with a charge, the water above the heater becomes the hot layer at once. After a run of less than 15
  minutes, which does not charge, the drawing goes back to the model's layers.
- Without an energy counter or a power sensor `H` is 0, and the drawing follows the model during a run.
- Example, 285 L, `u` 0.85, `w` 0.35, 57 C and 14 C: a run that started at `f` 0.70 and added 12 K (4.0 kWh) gives a
  zone of 33.4 C under the same hot layer, while the model has `f` 0.421 and 122 L.

*Alternative:* warmest at the top and falling to `t_cold` at the bottom (drafted first). Rejected by the user: heat from
below mixes the water above it, so it leaves no such slope.

The function is a read-only property of the model, next to `cold_fraction`, so it is tested without Home Assistant.

*Alternative:* the card calculates this from entities. Rejected (user decision 2): a second copy of the formulas, and it
breaks when a diagnostic entity is disabled.

### 2. Heat use since the last charge

From `IntervalSums` and `C = 1.163 * V / 1000` kWh/K:

```text
showers = C * mixed             kWh
other   = C * share * other     kWh
loss    = C * k * loss          kWh      (loss in K*h)
```

- Example, 285 L (`C` 0.3315): `mixed` 10 K, `other` 5 K at a share of 0.2 and `loss` 300 K*h at `k` 0.004 per hour give
  3.31, 0.33 and 0.40 kWh.
- These sums are the plain energy balance that calibration uses. They leave out the corrections of the sensor bounds, so
  they do not add up exactly to the fall in stored energy.
- A newly learned `share` or `k` changes the figures of the whole interval at once. This is accepted: it is then the
  best estimate for the interval.
- The sums restart at a charge, and also at the "Hot water ran out" button, its undo and `set_tank_state`, because these
  start a new calibration interval. The card shows the start time beside the title, taken as the model's time minus
  the interval's hours. A second set of sums only for the card was rejected: more stored state for a rare case.
- **Heat left** (user decision 2026-12-26) is the heat of the hot water that can still be drawn, above cold water:

  ```text
  left = tank litres * 1.163 * (t_ch - t_cold) / 1000        kWh
  ```

  It uses the unrounded litres and reaches 0 together with the hot water remaining. Example: 128.25 L at 57 C with cold
  water at 14 C is 6.41 kWh. Heat below the hot layer is not in it, because it is not hot water yet. All stored energy
  was rejected as the measure: it does not reach 0 when the showers run cold.
- **Scale.** The bar's full width is the heat left plus the three uses, so right after a charge it is all "left". In
  the plain balance that sum is what the last charge made usable. The corrections of the sensor bounds and heat added
  since then make it approximate, so the title is "Estimated Heat Distribution" and no total is shown.

### 3. The subscription

WebSocket command `hot_water_tank_estimator/subscribe_tank` with `device_id`, registered in `async_setup`. It answers
with a result, then one message at once and one after each change:

| Field | Meaning |
|---|---|
| `status` | `ok`, `waiting` (a new tank whose tank sensor has not been read yet) or `not_loaded`; the other fields come only with `ok` |
| `volume` | L |
| `t_charged`, `t_cold` | C, 0.1 |
| `layers` | `unusable` (`c`) and `sensor` heights, 0-1 (0.001), and `profile`, the temperature `t(y)` in C (0.1) at 81 even heights from the bottom to the top |
| `tank_sensor` | C, 0.1, or null while unavailable |
| `heat_below` | `L` in kWh, 0.01 |
| `tank_litres`, `shower_litres`, `shower_minutes`, `minutes_low`, `minutes_high` | the model's rounded outputs, the same as the entities and their attributes |
| `heating` | a run is active |
| `recovery_until` | with no run active: the time of the last heat outside a run plus 15 minutes, while that is in the future; else null |
| `flow`, `return` | the heater's flow and return temperature in C, 0.1, during a run; null when not configured or unavailable |
| `shower_until` | while a shower is detected and a draw session is open, the time the session expires; else null |
| `heat` | `since` (time, whole seconds), `left`, `showers`, `other`, `loss` (kWh, 0.01) |
| `entities` | entity IDs behind the figures, for more-info; null for a disabled one |

- **Only changes are sent.** The estimator signals after every input, about every 5 s during a draw. The handler
  compares the rounded message with the last one it sent and sends nothing when they are equal. The rounding is finer
  than what the card shows, except the outputs, which are whole numbers everywhere.
- **`shower_until` and not a flag.** The model notices the end of a draw only at its next input or at the 5-minute tick,
  so a flag could stay on for minutes after the tap closed. The card stops the flow itself at this time. Waking the
  model earlier was rejected, because it would change the model's event log for a drawing.
- **`recovery_until`** comes from the time of the last heat event outside a run in the model's event log, so the model
  gets no new state. A counter reports such heat in steps: 0.1 kWh at 1 kW is one step in 6 minutes, and at 0.4 kW one
  in 15 minutes. After a restart it starts at the next step.
- **`waiting`** lasts while the model was not restored from the store and the tank sensor has not given a reading: until
  then the model stands on a fallback temperature. A restored model has values, also while every source is still
  unavailable after a restart, and the entities show them too.
- **Heat the model does not count.** The model can drop a step of heat outside a run because the tank sensor reads
  colder. `recovery_until` still counts that step: the heater did give heat.
- **Reload.** The subscription holds the entry ID, not the estimator. It listens to the signal and to the entry's state
  (`async_on_state_change`, core) and sends `not_loaded` for any state other than loaded. The last call before an unload
  comes at "unload in progress" (core), which this covers. A removed entry gives `not_loaded` as well.
- **Errors.** A device that is unknown or not a tank gives the error `not_found`.
- **Permission.** A user without read permission for the tank's "Hot water remaining" entity gets `unauthorized`, so the
  subscription shows nobody more than the entities do. No admin right is needed. It is sent as an error answer and not
  raised: core logs a raised one as an error, and the card asks again every minute.

*Alternative:* attributes on a sensor. Rejected (user decision 2): the recorder would store them at every change.

### 4. Serving and loading the file

- `async_setup` registers a static path for the one bundled file (`async_register_static_paths`, core) at
  `/hot_water_tank_estimator/hot-water-tank-card.js`, and calls `add_extra_js_url` (core: "allows custom integrations to
  register extra js or module").
- **Fingerprint.** The URL ends in `?v=` and the first 8 hex digits of the file's SHA-256, read in the executor. Core
  serves the path with a cache time of 31 days, so the URL has to change with the content. The version number was
  rejected: a development deploy with the same version would show the old card.
- **Dependencies.** `http` goes in `dependencies`. `frontend` goes in `after_dependencies`, and the URL is added only
  when the frontend is set up, so the integration still runs without one, as in the tests. hassfest allows `frontend`
  and `websocket_api` without a declaration (core); `frontend` is declared for the order at start-up.
- **A missing or unreadable file** logs one warning and the integration sets up without the card.
- **Cast.** The Cast receiver loads only dashboard resources (frontend source, checked 2026-12-26). The README tells
  users to add the served URL as a resource for that. Loading the file twice is harmless, because the card defines its
  element once. The copy that loads first stays in use, so the README also tells them to change the `?v=` of that
  resource after an update.

*Alternative:* add a dashboard resource automatically. Rejected (user decision 3): it edits a list the user owns and
cannot work in YAML mode.

### 5. The card

- Element `hot-water-tank-card`, Lit 3, one file. Options: `device_id`, `layout` (`full` by default, or `compact`),
  `heater` (`coil` by default, or `element`), `pipes` (`straight` by default, or `bent`), `heating_effect` (`waves` by
  default, `patches`, `halo` or `none`), `low_minutes` (10 by default, 0-60, 0 is off) and `colors` (`cold`, `medium`
  and `hot`). Without `device_id` it shows sample values and says so; that is also the picker's preview. The stub config
  takes the first tank device when there is one.
- It opens the subscription when it is in the page and has a device, and closes it when it leaves the page or the device
  changes. After a reconnect the card subscribes again itself: Home Assistant's connection renews a subscription only
  once and does not tell the card when that fails. After a restart the web server answers before this integration is
  set up, so the command can fail with `unknown_command`. The card then tries again every 5 s and shows the tank as not
  loaded meanwhile. After `not_found` and `unauthorized` it tries again every 60 s, so a device or a permission that
  comes back shows within a minute. Both times are chosen values, and the card only tries while it is in the page.
- **Before the first answer** the card shows an empty tank without a text, so that no error flashes by.
- **Colours** follow the temperature on a fixed scale, so a tank charged to 45 C looks less hot than one at 60 C,
  blended between three points, through a yellow of the card's own, and constant outside them:

  | Option | Default | Temperature | Why |
  |---|---|---|---|
  | `colors.cold` | `#039be5` | 15 C | cold supply water: pure blue up to here, so that it does not turn turquoise |
  | `colors.medium` | `#ffa726` | 38 C | the default shower mix temperature |
  | `colors.hot` | `#db4437` | 60 C | a common setting for hot water storage |

  The user approved the colours on 2026-12-26 and asked for the options. The temperatures are fixed: they give the
  colours their meaning. **Lukewarm water** (user decision 2026-12-27) is a clear yellow at 25 C, `#ffd54f` for the
  default medium colour: straight from blue to amber, water of 25 to 35 C is grey-green or brown. The card derives the
  yellow from the medium colour in OKLCH (lightness + 0.089, chroma x 0.94, hue + 21.6 degrees), so it follows a colour
  of the user, and calculates it itself, because older browsers cannot. A light cream was rejected: water of 25 C
  became nearly white. Around 20 C the blend from blue to yellow is grey-green, which the user accepted on 2026-12-27
  over a light tint there. The blend is in the OKLab colour space: a plain RGB blend of the blue and the amber is olive
  green around 25 C, which a large mixed zone shows (compared in the draft review). Text never relies on colour alone.
  Contrast is checked in light and dark theme.
- **Older browsers** (whole-change review, 2026-12-28). Home Assistant still loads the card in browsers without
  `color-mix()`, which would draw a black tank there. The card therefore calculates the blends of the water colours
  itself, also those of the heater and the bar, and gives every mix with a theme colour a plain fallback. What is left
  that a browser must support, such as container queries, sets the oldest browsers that the README names, and the
  build's target is set to match.
- **Style** (user decision 2026-12-26): a flat cutaway that matches the author's hrv-ventilation-card, without 3D
  shading, metal texture or waves. Its drawing code and card styles are the reference for sizes and colours.

  | Part | Drawing | Taken from that card |
  |---|---|---|
  | Tank | upright cylinder seen from the front with domed ends; a double wall as insulation, filled with `--secondary-background-color` and outlined with `--divider-color` | the exchanger's two outlines |
  | Water | flat colour with a smooth gradient over the thermocline, clipped to the inner wall | the streams' gradient |
  | Heater | `coil`: flat loops of wire with two short pipes through the side wall; `element`: straight rod with a connection box on the outside; both grey when idle, coloured with a soft glow during a heating run | the pre-heater coil |
  | Water pipes | `straight`: short strokes on the tank's axis, up from the top with an arrowhead and up into the bottom; `bent`: the same pipes with a rounded bend and a longer run to the right. Light moving dashes while shower water flows. `straight` is the default because it keeps the tank centred (user review 2026-12-26) | the streams, their dashes and arrowheads |
  | Text | HTML beside the tank, never on the water, in the theme's font and text colours; the same sizes, dividers and grey secondary lines | the corner labels and the footer |

  Only the water, the lit heater and the bar have colour; everything else uses theme variables, so both themes work. A
  line drawing like the author's ecogeo-card was rejected because the layers stand out less, and the style of the
  integration's icon because it has no room for a gradient.
- **Icons** (user request 2026-12-26): Home Assistant's own icon element with a Material Design Icon before each text
  on the right, in the secondary text colour. The figures have the icon that `icons.json` gives their entity, so the
  card and the entities look alike. The icons are decoration: the text says the same.

  | Text | Icon |
  |---|---|
  | shower minutes | `mdi:timer-outline` |
  | shower water | `mdi:shower-head` |
  | hot water | `mdi:water-boiler` |
  | Heating | `mdi:heat-wave`, as the pre-heater of the hrv-ventilation-card |
  | Shower Running | `mdi:water` (`mdi:shower` looks like a bathtub) |
  | heat that is not hot yet | `mdi:thermometer-chevron-up` |
- **Proportions**, from the interactive draft reviewed on 2026-12-26, in drawing units; group 3 may refine them in its
  user review:
  - tank 126 wide and 268 high, ends rounded over 24, wall 9;
  - water pipes 12 thick, arrowhead twice as wide, straight pipes about 34 long outside the tank;
  - coil wire 5 thick, four passes, 66 high in total; element rod 8.5 thick. The coil's pipes end in a straight cut, and
    the glow stops there (user decision 2026-12-27);
  - on the left the top, sensor and bottom temperatures, on the right the coil's flow and return temperatures.
- **Heater** (user decision 2026-12-26): `coil` is for a heater outside the tank that heats it through a coil, `element`
  for an electric element in the water. A heat pump boiler uses `coil`: its condenser may be wrapped around the tank
  wall, but the message is the same, heat that comes in low in the tank, so a third drawing is not worth its cost.
  - Both are drawn in the lower part of the tank, just above the unusable water (decision 1), because the model supports
    only heat that comes in low and has no height for the heater.
  - **Colour during a run** (user decision 2026-12-26): when the flow and return temperature are known, the coil runs
    from the flow temperature's colour at its top entry to the return temperature's colour at its bottom exit, on the
    water's scale, with both values beside the pipes. Otherwise, and always for `element`, it has the medium colour. A
    light edge and glow keep it apart from water of the same colour.
  - **Flow during a run** (user request 2026-12-26): light dashes move through the coil and its pipes, in at the top and
    out at the bottom, slower than the water pipes' dashes. The heating state drives them, not a measured flow, so
    their speed is fixed. An element has none.
  - The editor hides the fields for the heater and its effect in the compact layout, which draws no heater, and keeps
    their values for a return to `full` (user decision 2026-12-26).
  - It is an option of the card and not of the integration, because it changes only the drawing. The configured sources
    do not tell the type reliably, so it is not detected.
- **Heat recovery** (user decision 2026-12-26): while heat comes in outside a run, the heater is lit dimly (the medium
  colour mixed 60 to 40 with the secondary text colour), with slow dashes in a coil and the text "Heat Recovery"
  (`mdi:recycle`). It shows no flow and return temperature, because those belong to heating or cooling the house then,
  and no heating effect. The heat of cooling that a heat pump dumps into the tank is shown the same.
- **Low warning** (user decision 2026-12-26): the shower minutes are amber below `low_minutes` and red below half of it,
  in both layouts. The default of 10 minutes is about one shower. The colours are the theme's warning and error colours,
  mixed with the text colour for contrast; the number itself says the same.
- **Range of the minutes** (user decision 2026-12-26): the full layout adds "25-37 min" (with an en dash), the
  minutes at the highest and the lowest flow of the last showers, when the two differ. It has a line of its own between
  the number and "Shower Left" (user decision 2026-12-27).
- **Start time of the bar** (user decision 2026-12-27): "Since 13:05" beside the title; with the weekday when it was on
  an earlier calendar day, "Since Fri 13:05"; and from 7 days on with the date instead, "Since 18 Dec 13:05", because
  the weekday is then ambiguous. Day and time follow Home Assistant's time zone and language settings. On a narrow
  card it moves to a line below the title.
- **Labels** are in title case (user decision 2026-12-27), such as "Shower Water" and "Not Hot Yet". Full sentences and
  the texts for screen readers are not.
- **Heating effect** (user decision 2026-12-26: all drafted versions, as an option):

  | Value | Drawing |
  |---|---|
  | `waves` | three thin light wavy lines, one after the other, rising and fading in 3.6 s. The default: it fits the flat style and repeats the "Heating" icon |
  | `patches` | six soft patches in a light tint of the heater's colour, rising, growing and fading in 5 s |
  | `halo` | one soft glow around the heater in the same tint, pulsing in 4 s |
  | `none` | nothing |

  - Waves and patches go from the heater's top to the top of the mixed zone: the first height above the heater where the
    sent profile is more than 0.5 K above its value just above the heater (at `c` + 0.05), or the top of the tank. That
    is the water the heater is warming, so the height grows during a run. The travel is 40 to 150 drawing units: the
    effect is there for the whole run, also when the drawn water is already at the charged temperature, and does not
    get too fast in an empty tank.
  - The flow temperature does not limit it (user review 2026-12-26). While a run is active the heater is warmer than the
    water around it, so a comparison that says otherwise only shows that the drawn temperatures are an estimate.
  - Only position and opacity are animated, never a filter, so that phones and wall tablets keep up. The effect lies
    behind the heater and inside the tank's inner wall.
- **Heat below the hot layer** is part of the layers (decision 1). From 0.1 kWh the full layout also says "+x.x kWh Not
  Hot Yet".
- **Temperature labels** (user decision 2026-12-26): "Top" and "Bottom" with the drawn temperature there, always shown.
  The top is at `t_ch` until the last litre, because the ramp stays inside the tank (decision 1), and then at the cold
  water temperature or that of the mixed zone. "Hot" and "cold" would be wrong names in those cases.
- **The outlet pipe** has the colour of the water at the top of the tank, so it is cold at 0 L without heat below the
  hot layer.
- **Bar colours** come from the tank (user review 2026-12-26): the heat left has the hot layer's colour, showers the
  medium colour (the temperature of shower water), other draws the cold layer's colour, and standing loss the grey of
  the tank's wall, through which it leaves. They follow the colour options.
- **The sensor marker** is at the sensor height from the integration's settings, on the same scale as the layers, and is
  not a setting of the card. Its label stays beside it; the top label moves up and the bottom label moves down when the
  sensor is close to them (20-80 % is allowed). The coil and the element leave a strip of 27 units free along the left
  wall, where the marker's dot sits (9 from the wall, radius 5), so they do not touch at any height. It shows its
  reading and is the only value drawn as measured. It can differ from the layer colour at that height, because the model
  allows a tolerance and a margin. When unavailable, the marker is hollow and the label says
  "N/A" in the font of the temperature (user decision 2026-12-27).
- **Units** follow Home Assistant's unit system: C or F, L or US gallons. Energy is in kWh.
- **Sizes in the sections view:** full always 12 columns, with automatic height (user decision 2026-12-27: at 6
  columns the tank and the figures are unreadable) and at least 9 rows, so that a height saved for the compact layout
  does not draw it over the next card; compact 6 columns and 3
  rows, at least 3 columns and 3 rows. Compact shows the shower minutes and the same tank with its layers and pipes,
  without the heater, the sensor, the bar and the other texts, which would be too small to read. It has no icon either,
  and the minutes are beside the tank, or below it when the card is too narrow (user decision 2026-12-27).
- Tapping a figure or the sensor marker opens the entity's more-info. The card calls no actions.

### 6. Toolchain

- Source in `frontend/` with its own `package.json`: TypeScript, Lit, Vite, Vitest (happy-dom, and Chromium through
  Playwright), ESLint and Prettier, copied from the author's card repositories and adapted. bun installs the packages
  and runs the scripts (user decision 2026-12-26). Exact versions come from the committed `bun.lock`, and `bunfig.toml`
  sets `minimumReleaseAge = 259200` (seconds), so a version is used only when it is at least 3 days old. CI
  installs with `bun ci`, which fails when `package.json` and the lock file differ, and with the bun version that
  `package.json` names.
- **Node.js still runs the tools.** `bun run` starts Vite, Vitest and ESLint with Node.js, as their first line asks for
  (bun's documentation), and Vitest declares only Node.js as supported. The `--bun` flag, which would run them in bun,
  is not used. The tests are started with `bun run test`, because `bun test` is bun's own test runner.
- The build goes to a git-ignored folder. `bun run release` runs the checks, loads the build once to see that the
  element registers, and copies it to `custom_components/hot_water_tank_estimator/frontend/`.
- **Same build everywhere.** The build always runs in production mode, whatever `NODE_ENV` says: with `development`,
  Lit's larger development build would be bundled, and the comparison on the same PC would not notice.
- **Licences.** The bundle starts with Lit's full licence text, read from the installed package at build time, because
  BSD-3-Clause asks for its conditions and disclaimer in binary copies too, and users only get this file. The release
  refuses a bundle without that text, or with modules of any package besides Lit's own. Lit's decorators would add a
  helper of another package, so the card uses `static properties`.
- `python scripts/lint.py --card` runs the card's checks, builds it and compares the build with the committed bundle.
  It is an option, like `--hassfest`, so a Python-only change needs neither. Missing bun, Node.js, packages or browser
  exits 2, and so does an installed package whose version differs from the lock file.
  CI runs it in a job of its own.
- The Python checks skip `frontend/node_modules`, the lock file and the bundle.

*Alternative:* npm with `package-lock.json`, as in the author's other cards. It works too, but with bun the
minimum package age is a committed setting, and bun is the author's preference. The other repositories stay on npm for
now.

*Alternative:* plain JavaScript without a build. It would avoid the toolchain, but drops the type checks and the parts
that can be copied from the other cards. Rejected with the choice for "the same set-up as the other cards" in the
proposal.

## Risks / Trade-offs

- [The drawing looks more certain than the model is; recent charges had errors of a few K] → a marker for the one
  measured value, whole numbers for the figures, and the README. The user chose to leave out a label on the layers
  (2026-12-26).
- [The bar is taken for an exact balance] → its title says "Estimated", and it shows no total.
- [The bundle and the source drift apart] → `--card` and CI compare them.
- [The build differs between Windows and Linux, so the comparison fails] → group 2 checks this in the Linux container
  before anything depends on it; LF line endings are already forced.
- [The file loads on every page of Home Assistant] → one small file, cached for a month. Group 2 records its size; the
  author's other cards are 116 and 167 kB.
- [A browser tab left open keeps the old card after an update] → the message gets new fields only by addition within a
  minor version, and the README says to reload the page.
- [The shower flow and "Heat Recovery" end by the clock of the device that shows the card] → accepted, as Home
  Assistant's own timer countdown does the same. With a clock that is behind they last until the integration's next
  message, at most about 5 minutes; with one that is far ahead they are not shown. The figures and layers are not
  affected.
- [Two repositories' worth of tooling to maintain] → the card's tools are separate from the Python checks.

## Migration Plan

- Existing entries need no migration. The stored state and the options do not change.
- Deploy: the integration folder, then a restart. Rollback: the previous version and a restart; a dashboard that has
  the card then shows Home Assistant's "custom element doesn't exist" error until the card is removed.
