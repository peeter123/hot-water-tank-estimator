# Backlog

Follow-up changes that are agreed but not yet proposed. Each one becomes an OpenSpec change (`/opsx:propose`)
when it is taken up. Installation-specific evidence stays in `private/installation.md`; the items here only point
to it.

## Live check carried over: heat loss follows the ambient sensor

This check was moved out of `add-tank-insights-and-controls` (task 5.4) at the user's request on 2026-11-03. Over a
few days with a changing room temperature, check that the "Heat loss" sensor follows
`k * C * (T_avg - T_ambient)` with the ambient sensor's reading, and that it falls back to the configured ambient
temperature after a long sensor outage. Record the result in `private/installation.md`. It can be done
in any later change that touches the loss model, or on its own.

## Live check carried over: humidity silence and the detection backup

Moved out of `harden-sources-and-heat-input` (task 7.3) at the user's request on 2026-11-06, because a silence of 2
hours or more is rare (two in October 2026, none in November up to the 6th). Reading only, with the user's
authorization: at the next humidity silence of at least 2 hours, check that
- the humidity repair issue appears 2 hours after the last report and goes at the next report;
- the diagnostics show the sensor silent and the fallback on;
- a draw of at least 5 minutes in that time counts as a shower, if there is one;
- the diagnostics' last report against the last recorded change shows whether the sensor reports unchanged values.

Record the evidence in `private/installation.md`.

## Live check carried over: heat outside a heating run in the cooling season

Carried over from `harden-sources-and-heat-input`, which counts a counter increase outside a heating run as energy
only (no charge, no start-up energy), with the heat in the closure equation, while the option "Count heat outside
heating runs" is on (default off; on for the development installation).
The heating season is done: `model-htr-heat-and-sensor-cap` models that heat, and its live check passed on 2026-12-26.
The charge error after such heat is a separate item, "Warm charge errors: counted against delivered heat".
- **Evidence for the cooling season.** A heat pump can dump the heat of cooling into the tank with DHW demand off, up
  to its own setpoint. The hourly statistics of the development installation show the DHW energy counter rising
  during cooling in June 2026, and it is not known whether that came in DHW runs. The numbers are in
  `private/installation.md`, section "Evidence for harden-sources-and-heat-input".
- **Check before the cooling season (outside this project).** The heat pump's firmware on the development
  installation now derives the DHW heat power during cooling from the full condensing power. Check that its counter
  matches the heat that reaches the tank (about 1.3 kW in June 2026), since the model trusts the counter.
- **Check in the cooling season.** With a separate heating detector, check that heat outside a run raises T_avg by
  `E * 1000 / (1.163 * V)` K (E in kWh, V in litres) and L, the heat below the hot layer (`heat_below_hot_layer`), by
  the same amount, up to T_avg = T_ch while the tank sensor reads more than the tolerance below T_ch. Check that L
  moves to the hot layer, and the litres rise, once the sensor shows the heat as hot water: cooling heat for hours may
  warm the tank above the coil to T_ch. Check also that the closures that contain it stay within the usual charge
  error. A backtest of that time needs the option on (`scripts/backtest.py --options` with `outside_heat`), as the live
  entry has it. Record the result in `private/installation.md`.

## add-second-heat-source

From `add-tank-insights-and-controls` (proposal, Out of scope).
- A second heat source, such as an electric element, heats only the water above it. It needs a model with two zones,
  and evidence from a tank that has one.
- The development installation has no element.

## Small follow-ups from the whole-change review of add-hot-water-estimator

Added 2026-11-04, from the review before that change was archived. It is not blocking; it is kept here so it is not
lost. The other two items of that review moved to `harden-sources-and-heat-input`.

- **Guard the fixtures against real entity IDs.** The packaging scenarios "Fixture from real history" and
  "Markdown with CRLF" were verified once by hand (tasks 3.2 and 1.3). Add tests: one that every entity ID in
  `tests/fixtures/` is one of the made-up IDs, and one that the Markdown check rejects a CRLF file.

## Manifest categories, after the next Home Assistant release

Added 2026-11-04 at the user's request, taken out of `add-tank-insights-and-controls` (it was task 8.1 there).

- **Why.** The first CI run on GitHub (2026-11-04) had the HACS action warn "The integration manifest has no
  categories". The user chose `"categories": ["climate.water_heaters", "helpers.calculate_value"]` (1-3 values from
  https://contributors.home-assistant.io/core/integrations/categories/).
- **Why not yet.** hassfest in Home Assistant 2026.10.4, the version the test pin
  (`pytest-homeassistant-custom-component` 0.13.375) targets and `--hassfest` runs, rejects the key:
  "Invalid manifest: not a valid option at 'categories'". The 2026.11 release candidate (2026.11.0b5) and the dev
  branch accept it; CI's `hassfest@master` would too. Home Assistant 2026.10 does not validate the manifest at
  runtime, so the key is harmless for older versions.
- **Steps, once a Home Assistant release accepts the key and a matching
  `pytest-homeassistant-custom-component` exists:**
  1. Bump the test pin in `requirements_test.txt` and the pin table in `docs/development.md`.
  2. Add the categories to the manifest in hassfest's key order, with a check in `tests/test_manifest.py`, and add
     them to the packaging spec's "Installable through HACS" requirement (a MODIFIED delta).
  3. Verify with `python scripts/lint.py --hassfest`, and after a push the HACS action no longer warns.

## Move the test package and the ruff copy to the target Home Assistant tag

Added 2026-11-26 at the user's request.

- **Why.** `requirements_test.txt` pins `pytest-homeassistant-custom-component==0.13.375`. Its README says since
  2026-11-03 that the package "is now broken", and 0.13.375 (2026-10-25) is its last release, pinning Home Assistant
  2026.10.4. The test package now comes from core as `pytest-homeassistant`
  (`packages/pytest-homeassistant` in home-assistant/core), with versions equal to Home Assistant's (2026.11.1 to
  2026.11.3 and 2026.12.0b1 on PyPI on 2026-11-26).
- **Test package.** Replace the pin with the `pytest-homeassistant` release equal to the target Home Assistant
  version, and update the pin table in `docs/development.md`. Never install both packages together.
- **ruff.** `pyproject.toml` copies core's ruff sections from the dev branch (fetched 2026-10-31, ruff 0.17.3). Copy
  them at the target Home Assistant tag instead, with ruff at core's pin from `requirements_test_pre_commit.txt` at
  that tag, and name the tag in the comment. Refresh both when the target tag moves.
- **Unblocks.** "Manifest categories, after the next Home Assistant release" above waits for a test package that
  targets 2026.11; `pytest-homeassistant` 2026.11.x is that package, so its steps can follow this item.

## Rewrite the README to the README style rules

Added 2026-12-09 at the user's request. A restructure, so it starts with a keep, move or remove table for the user
to approve.

- **Why.** `README.md` is 602 lines with 25 H2 sections. The style rules aim for at most 150 lines, standard
  section names in a fixed order (opening, Requirements, Installation, Usage, Configuration, Troubleshooting,
  Limitations, Removal, Documentation, License), and one home per fact.
- **Moves to consider.**
  - The options table (about 30 rows) and the setup fields go to a new `docs/configuration.md`; the README keeps
    the required options and a link.
  - "The model in short", "How the estimate updates", "Why the hot water remaining is less than the tank volume",
    "Calibration" and the diagnostic sensors' detail go to `docs/model.md` or a new page under `docs/`.
  - The dashboard and automation examples move to a page under `docs/`, or one minimal example stays under Usage.
  - "Development" becomes a line under Documentation.
  - "Entities", "Actions", "Repair issues" and "Tuning" are user tasks; decide whether they stay as extra H2s or move
    under Usage and Troubleshooting.
- **Conflicts to settle first.** `tests/test_readme.py` requires every config and options field, every entity and
  every action in `README.md`, plus the headings of the packaging spec, and `AGENTS.md` sends options, entities and
  tuning to the README. Agree the new home of each, then change the tests, the packaging spec (a MODIFIED delta),
  `AGENTS.md`, `openspec/config.yaml` and `docs/README.md` with the README in one change.
- **Check.** Links to the old headings, including any from code, repair issues or `strings.json`.

## Energy remaining sensor

Added 2026-12-09 at the user's request.

- **What.** A sensor in kWh for the energy left in the tank, computed from the model's state, next to Hot water
  remaining.
- **Choose the definition.** Two candidates:
  - usable energy: the tank water litres times `1.163 * (t_ch - T_cold) / 1000`, which matches Hot water remaining
    and reaches 0 kWh when it does;
  - stored energy above cold water: `V * 1.163 * (t_avg - T_cold) / 1000`, which includes the lukewarm water below
    the usable fraction and does not reach 0 kWh when the outlet runs cold.

  The first fits the purpose of the integration; the second could be an attribute. Note the choice and the reason in
  `docs/model.md`.
- **Also.** Device class energy storage, state class measurement; a translated name; README entity table (covered by
  `tests/test_readme.py`); unavailable when Hot water remaining is.

## Current shower flow sensor

Added 2026-12-09 at the user's request.

- **Now.** The flow of the shower in progress exists only as the `flow` attribute of Shower time remaining, with
  `flow_basis` `current_shower`; with no shower in progress the attribute holds the median flow instead.
- **What.** A sensor in L/min for the flow of the shower in progress, so it can be graphed and used in automations.
- **Decide.** Its state with no shower in progress: unknown (recommended, so a graph shows only showers) or 0 L/min.
  Its window: the same flow the shower minutes use, or the rate over the last minute of water meter readings, which
  follows a change in flow sooner. Decide whether it is a diagnostic sensor.
- **Also.** Translated name, README entity table, and a recorder check that it does not write a state on every meter
  reading when the flow is unchanged.

## Warm charge errors: counted against delivered heat

Added 2026-12-26 at the user's request, from the live check of `model-htr-heat-and-sensor-cap`. Evidence in
`private/installation.md`, section "Live check and backtest of model-htr-heat-and-sensor-cap (2026-12-26, tasks 5.2 and
5.3)". Take it up together with "Share of heat outside runs that reaches the tank" and "Closure error when a shower runs
into the run start" below: they may share a cause.

- **Problem.** The model reads too warm at the run start: the 12 live closures of 2026-12-12 to 2026-12-24 have a mean
  absolute error of 2.97 K, a signed mean of +2.21 K and a worst of +7.30 K. This can overstate the hot water left.
- **First question.** Does the energy counter overstate the heat that reaches the tank, inside runs as well as outside
  them? Late in two long runs the flow and return temperature rose only 0.77 of what the counted energy gives; other
  runs show 0.92-1.10. More water being heated than the model assumes would look the same.
- **Lead, not a result.** A start-up energy of 0.5 kWh with 85 % of the run energy lowered the worst live error to
  4.43 K, but it was tuned on the same closures. Test it on an export it was not tuned on.
- **Learned share.** The other-draws hot share went from 0.177 to 0.248 in the same two weeks. Check whether it absorbs
  part of the bias.
- **Lower bound, after that.** The tank sensor lags a long draw, so the lower bound can raise T_avg during and after a
  shower (seen clearly in two showers). Without the bound the signed mean fell from +2.58 to +1.64 K, but removing it
  lowers T_avg in any case, and two earlier exports gave mixed results. Retest it once the bias is understood.

## Closure error when a shower runs into the run start

Added 2026-12-09 at the user's request, out of the scope of `model-htr-heat-and-sensor-cap`. Evidence in
`private/installation.md`, section "Legionella runs and the positive closure errors (2026-12-09)".

- **Problem.** Large positive charge errors (the model too warm at the run start) follow runs that start during or
  just after a shower: +6.96 K after 273 L and +7.80 K after 209 L in October (options as given), and +7.24 K and
  +6.27 K from 2026-11-25. A fit over the closures from 2026-11-25 gives +2.4 K for a shower that ran into the run
  start. The mechanism is not known.
- **Not the cause.** The weekly 60 C legionella runs show no overshoot of the supply temperature, and their charged
  temperature matches the tank sensor at the run end. Two of the four legionella-related closures are also shower
  closures, so a remaining legionella effect cannot be separated yet.
- **Direction.** Collect more cases, including Sunday runs. The recorder keeps 15 days, so export every two weeks.
  Candidates to test: a run starting inside a draw session (how the closure counts the draws during the run), the
  start-up energy of a run that starts on a freshly cooled bottom, and the shower mix temperature in winter.
- **2026-12-10.** In the group 3 backtest of `model-htr-heat-and-sensor-cap`, two such closures decided the December
  comparison: group 2's spurious cap steps had cancelled part of their positive error, and group 3 removed those steps.

## Share of heat outside runs that reaches the tank

Added 2026-12-10 at the user's request, as the follow-up of `model-htr-heat-and-sensor-cap` group 3. Evidence in
`private/installation.md`, group 3 section.

- **Problem.** The energy counter overstates the heat outside runs that reaches the tank by about 18 % (design
  decision 6 of that change). Group 3 keeps that heat in the tank, so the closures after HTR nights end warm. On the
  development installation, with its learned parameters, the HTR night with 11 K of heat ends at +3.04 K, and at
  +1.18 K when that heat is scaled to 0.82.
- **Direction.** A configured or learned share for the heat outside runs, learned from the closures after HTR
  intervals once enough exist. Weigh the few HTR nights against the risk of fitting noise.
- **Check.** Backtest closures after HTR move towards 0 without a rise in October.

## Sensor height and the unusable water at the bottom

Added 2026-12-26 at the user's request, from the design of `add-tank-card` (decision 1).

- **Problem.** The litres leave out the unusable share `1 - u` (`V * (u - f)`), part of which is the cold water below a
  low coil. The sensor rules compare the sensor height `h` with `f` as if a charged tank were hot down to the bottom. If
  the unusable water is all at the bottom, the cold layer reaches the sensor at `f = h - (1 - u)` and not at `f = h`:
  43 L earlier on a 285 L tank with `u` 0.85.
- **First question.** How much of the unusable share is cold water at the bottom, and how much is lukewarm water that
  reaches the outlet at the end of a draw? Compare the tank water drawn from a charge until the sensor has fallen
  halfway between `t_ch` and `t_cold` with `h * V` and with `(h - (1 - u)) * V`, over the long showers in the history.
- **Take along.** The sensor height, the thermocline width and the start-up energy may have absorbed part of the
  difference. It may also be a lead for "Warm charge errors: counted against delivered heat".
- **If the rules change.** The card's drawing then follows the sensor better by itself. Update `docs/model.md` and
  design decision 1 of the card in its docs section.

## Lukewarm water that is warm enough to shower

Added 2026-12-26 at the user's request, from the design of `add-tank-card` (decision 1).

- **Problem.** Heat outside heating runs warms the water below the hot layer. The model keeps that heat apart (`L`), and
  the litres and minutes leave it out until the sensor or a charge shows it as hot water. Mixed evenly over the water
  above the coil, 11 K of such heat on a 285 L tank with `f` 0.40 gives a zone of about 45 C: warm enough for a shower
  at 38 C, but not counted. A tank that has mixed to one temperature below `t_ch` is still described as a small hot
  layer. Both err towards showing less.
- **First question.** Does it happen? Look in the history for showers after nights with much heat outside runs, and
  compare the shower water drawn with the estimate at the start.
- **Direction.** Count the water of a zone above the shower mix temperature, with its own share of cold water in the
  mix. The model gives `L` no temperature, because one sensor cannot check a second zone, so this needs evidence first.
- **Relation.** "Share of heat outside runs that reaches the tank" comes first: an overstated `L` would become
  overstated litres.
