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

## Live check carried over: heat outside a heating run

Carried over from `harden-sources-and-heat-input`, which counts a counter increase outside a heating run as energy
only (no charge, no start-up energy), with the heat in the closure equation, while the option "Count heat outside
heating runs" is on (default off; on for the development installation).
- **Heating season.** Heat outside runs occurs from late November 2026 as HTR, heat recovery while the heat pump heats
  the house. The change `model-htr-heat-and-sensor-cap` (proposed 2026-12-09) models it and checks it live (its group
  5), and then rewrites this item.
- **Evidence for the cooling season.** A heat pump can dump the heat of cooling into the tank with DHW demand off, up
  to its own setpoint. The hourly statistics of the development installation show the DHW energy counter rising
  during cooling in June 2026, and it is not known whether that came in DHW runs. The numbers are in
  `private/installation.md`, section "Evidence for harden-sources-and-heat-input".
- **Check before the cooling season (outside this project).** The heat pump's firmware on the development
  installation now derives the DHW heat power during cooling from the full condensing power. Check that its counter
  matches the heat that reaches the tank (about 1.3 kW in June 2026), since the model trusts the counter.
- **Check in the cooling season.** With a separate heating detector, check that heat outside a run raises T_avg by
  `E * 1000 / (1.163 * V)` K (E in kWh, V in litres) and that the closures that contain it stay within the usual
  charge error. A backtest of that time needs the option on (`scripts/backtest.py --options` with `outside_heat`),
  as the live entry has it. Record the result in `private/installation.md`.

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
  (`pytest-homeassistant-custom-component` 0.13.375) targets and the runner builds hassfest from, rejects the key:
  "Invalid manifest: not a valid option at 'categories'". The 2026.11 release candidate (2026.11.0b5) and the dev
  branch accept it; CI's `hassfest@master` would too. Home Assistant 2026.10 does not validate the manifest at
  runtime, so the key is harmless for older versions.
- **Steps, once a Home Assistant release accepts the key and a matching
  `pytest-homeassistant-custom-component` exists:**
  1. Bump the test pin in `requirements_test.txt` and the pin table in `docs/development.md`.
  2. Rebuild the remote test runner image, so hassfest comes from the new release tag.
  3. Add the categories to the manifest in hassfest's key order, with a check in `tests/test_manifest.py`, and add
     them to the packaging spec's "Installable through HACS" requirement (a MODIFIED delta).
  4. Verify with `python scripts/lint.py --hassfest`, and after a push the HACS action no longer warns.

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

## Brand icon in the style of heatpump-efficiency-integration

Added 2026-12-09 at the user's request.

- **Why.** The author's integrations should look like one family. The icon of `heatpump-efficiency-integration`
  (in its `custom_components/heatpump_efficiency/brand/`) is a white line drawing (an outdoor unit with a fan ring
  and an arrow to the upper right) on a green rounded tile. Its `scripts/brand.py` draws it from geometry with the
  Python standard library only, and a test redraws the 256 px icon and compares it with the committed file.
- **Now.** `scripts/brand.py` here draws a coloured tank (red top, blue bottom, a dial, heat waves) from the MDI
  `radiator` and `water-boiler` glyphs, with pillow and svg.path, and writes icon and logo at 256 and 512 px, each
  with a `dark_` variant.
- **Direction.** Draw a white tank glyph on a rounded tile with the same corner radius, line width and padding as
  the efficiency icon; pick the tile colour (the same green, or a colour of its own for the family). Port the
  generator to the standard library and add the redraw test. Decide whether the `dark_` variants and the logo are
  still needed, since a white glyph on a solid tile reads on both themes. Update "Brand images" in
  `docs/development.md` and the pins there.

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

## Run the tests on a remote Docker engine instead of the remote test runner

Added 2026-12-10 at the user's request. The remote test runner (`docker/test-runner/`, `scripts/remote_test.py`)
is no longer deployed on the development machine; a Docker engine in a VM, reached through a Docker context,
replaces it.

- **Problem.** `scripts/lint.py` picks the remote runner when `private/test-runner.json` exists, and otherwise
  bind-mounts the Windows checkout path into the uv container. A remote engine cannot resolve that path: it needs
  the path of the checkout as the engine sees it (a shared folder in the VM). So `python scripts/lint.py` cannot
  run its pytest step on the development machine, and the full suite has to be started by hand. `--hassfest` still
  needs the runner. The native Windows fallback is broken as well: with the Home Assistant plugin disabled, the
  autouse fixture in `tests/conftest.py` asks for `enable_custom_integrations`, so every test errors at setup,
  against what `docs/development.md` says.
- **Direction.** Let lint take the engine-side path of the checkout from a git-ignored setting (or an environment
  variable) and keep the plain `docker` call, so the CLI picks the engine from `DOCKER_CONTEXT`. Run hassfest in a
  container at the pinned Home Assistant tag on the same engine. Remove `docker/test-runner/`,
  `scripts/remote_test.py`, the runner branch of `scripts/lint.py` and `scripts/check_on_edit.py`, and their docs
  (`docs/development.md`, `docs/README.md`), and the runner rebuild step in "Move the test package and the ruff copy
  to the target Home Assistant tag". Fix or drop the native Windows fallback.
- **Check.** `python scripts/lint.py` and `python scripts/lint.py --hassfest` run the full suite and hassfest on the
  engine and exit 0; with no engine answering, lint says so and exits 2.
