# Tasks

Read these before each group:
- `AGENTS.md`, `openspec/config.yaml` and `docs/development.md`;
- this change's proposal and design;
- its specs: `specs/tank-model/spec.md` and `specs/calibration/spec.md`, and the requirements they modify in
  `openspec/specs/`.

Each group runs in a fresh session and is committed on its own by the apply workflow. So each group must leave
`python scripts/lint.py` and the tests passing.

Applies to every group:
- Nothing installation-specific enters a tracked file. Entity IDs, history and results of the development
  installation stay in `private/`. Fixtures use made-up entity IDs.
- Never read or print `%USERPROFILE%\.ha_token`. Scripts read it themselves.
- Live Home Assistant steps (deploy, restart) run only in the tasks that name them. They run after the user
  authorizes them in the session, through the config workspace's `scripts/deploy.ps1` (path in
  `private/installation.md`) or the home-assistant MCP server.
- Documentation follows the "Documentation" section of `AGENTS.md`, in the same group as the change it describes.
  There are no line-number citations, and superseded text is removed.
- Numbers in tests come from the spec scenarios. A test named after a scenario checks that scenario's numbers.
- `STATE_VERSION` stays the same. Every new store key is read with a default, and a store saved by this change loads
  in 0.2.0 (design decision 5). The group that adds a key tests both directions.
- Backtests use the settings of design decision 6: volume 285 L, sensor height 0.58, map file
  `private/analysis/stem_roles.json`, options `{"sensor_tolerance": 1.5, "outside_heat": true}`, on
  `private/history/2026-10-01_2026-10-31` and `private/history/2026-11-25_2026-12-09`. Outputs go to
  `private/analysis/` with the date and the group in the name.

## 1. Backtest reporting and baseline

- [x] 1.1 Extend `scripts/backtest.py` so each closure line shows the heat outside runs of its interval in K (the
  closure's stored heat). Verify: a test in `tests/test_backtest.py` with a replay that has 1.0 kWh of heat outside a
  run on a 285 L tank shows 3.02 K on that closure, and the 2026-11-25 export shows 4.1 K on the closure of
  2026-11-27 13:05 UTC.
- [x] 1.2 Let the calibrator keep, in memory only, a record of each closed quiet window of at least 5 hours (start,
  end, mean sensor, estimate or the reason it gave none; shorter windows give no estimate and are not listed), and
  add to `scripts/backtest.py` a list of these windows with the hours since the last heat outside a run (or "none"
  since the last charge). Verify: a test with two windows, one after heat
  outside a run, lists both with the right hours, and the 2026-11-25 export lists windows that include the 10
  estimates of the 2026-12-09 output `private/analysis/backtest_2026-12-09_tol1.5_2026-11-25.txt`.
- [x] 1.3 Add to each closure line the number of cap steps (thermocline cap and cold cap) of its interval and the K
  they lowered T_avg. Verify: a test with one thermocline cap step of 1.9 K shows 1 step and 1.9 K.
- [x] 1.4 Describe the new report parts in "The backtest" of `docs/model.md`. Verify: `python scripts/lint.py` passes.
- [x] 1.5 Run the backtest at this group's code on both exports and save the outputs as the baseline of this change.
  Record in `private/installation.md` (dated) the mean and worst charge errors, the closures with heat outside runs
  and their cap steps, and the quiet windows. Verify: the charge errors equal those of the 2026-12-09 outputs (the
  group only adds reporting), and the summary is in `private/installation.md`.

## 2. Heat below the hot layer

- [x] 2.1 Add L to the model state in `model.py`: `T_hot = T_avg - L`, the cold fraction and every output from
  T_hot, the bounds `0 <= L <= T_avg - T_cold` and L = 0 when T_avg reaches T_ch, and the store key
  `heat_below_hot_layer` (default 0). The caps act on T_hot and still lower T_avg by their whole step (group 3 splits
  them). Verify: tests for the scenarios "Cold fraction", "Cold fraction with heat below the hot layer" and "Draw
  takes the heat below an empty hot layer", and a store round trip in both directions (a store without the key loads
  with L = 0; a store with it loads in the 0.2.0 `from_dict`, which ignores unknown keys).
- [x] 2.2 Send heat outside a run to L as well as T_avg, and take it out of the uncredited heat. The heat event
  records `below_hot_layer`. Verify: tests for the scenarios "Heat of cooling with the DHW demand off", "Heat
  recovery while the heat pump heats the house", "Heat outside a run reaches the charged temperature", "Counter lag
  after a run" and "Option off", also with a power sensor instead of a counter.
- [x] 2.3 Clear L at a charge, and cool it by `k * L * dt` in the loss step. Verify: tests for the scenarios "Run
  ends below the setpoint", "Charged temperature unavailable" and "Loss of the heat below the hot layer".
- [x] 2.4 Let the lower bound and the raise rule take a rise of T_hot from L first, recorded as `from_below` in the
  sensor-bound event. Verify: tests for the scenarios "Model drew too much", "Sensor confirms heat below the hot layer
  as hot water", "Unmetered heat" and "Sensor sees heat outside a run".
- [x] 2.5 Add the attribute `heat_below_hot_layer` (kWh, 2 decimals) to "Tank average temperature", and L to the
  diagnostics state. Verify: tests in `tests/test_entities.py` and `tests/test_diagnostics.py` for 3 K on a 285 L
  tank giving 0.99 kWh.
- [x] 2.6 Update the docs: in `docs/model.md` "Two layers", "Heat input", "Charging at the end of a run", "Standing
  loss" and "The tank sensor as a measurement" (lower bound and raise); in `README.md` the attribute in the entity
  table and the option text of "Count heat outside heating runs" (heat recovery while the heat pump heats the house,
  besides the heat of cooling; the heat counts as energy, not as hot water, until the sensor or a charge shows it).
  Verify: `python scripts/lint.py` passes, `tests/test_readme.py` included.
- [x] 2.7 Backtest both exports at this group's code and record in `private/installation.md` (dated) the errors
  against the group 1 baseline. Verify: the outputs exist, and the summary names each closure after heat outside runs.

## 3. Cap steps: split and band

- [x] 3.1 Add the draw capacity: the model keeps the water drawn in the last 30 minutes (constant
  `CAP_DRAW_MINUTES = 30` in `const.py`) with each draw's remaining capacity, `dV * (T_ch - T_cold) / V` less the drop
  applied for it. A cap step lowers T_avg by at most the capacity, uses it up, and adds the rest to L. The event
  records `removed` and `mixed`. Verify: tests for the scenarios "Sensor falls with no water drawn", "Small draw
  before the sensor falls", "Capacity used by an earlier step" and "Tank emptied past the sensor".
- [x] 3.2 Make the thermocline cap continuous with q over one tolerance below `T_ch - tolerance`. Verify: tests for
  the scenarios "Sensor falling during a long shower", "Model below the sensor reading", "Sensor just past the
  tolerance" and "Sensor reading one step lower".
- [x] 3.3 Split the cap columns of `scripts/backtest.py` into K removed and K mixed. Verify: a test whose cap step
  comes from a model replay (not from synthetic events, so the split is the model's) shows 1.9 K mixed and 0 K
  removed for a step with no water drawn.
- [x] 3.4 Update the docs: `docs/model.md` "The tank sensor as a measurement" (the band, the split, the 30 minutes
  with their evidence, and the removed text on the tolerance as the only remedy), and any README text on the cap
  (troubleshooting, "How the estimate updates"). Verify: `python scripts/lint.py` passes.
- [x] 3.5 Backtest both exports with a draw window of 15, 30 and 60 minutes, by a script in `private/analysis/` that
  sets the constant before the replay. Record in `private/installation.md` (dated) a table of the mean and worst
  errors, given and fitted, against the group 1 baseline and group 2, and the closures after heat outside runs.
  Verify: the outputs exist and the table is recorded.
- [x] 3.6 User review: show the table of 3.5 against the acceptance of design decision 6. Record the user's decision
  on the draw window and the band with its date here. If the user picks another window, change the constant, its
  docs and tests in this group. Verify: the decision is recorded, and lint and tests pass.
  - 2026-12-10, user review (round 1): not accepted; the user chose to stop and rethink the band or the split
    before committing group 3. The draw window (15, 30 or 60 minutes) is not decided yet. Settled the same day: a cap
    step on a fully charged tank (T_avg = T_ch, no water drawn since) keeps no mixing, because L is 0 at T_ch; the cap
    applies at the next draw. It occurred 0 times in both exports and cannot change T_avg.
  - 2026-12-10, user review (round 2): accepted with a draw window of 30 minutes and the band of one tolerance.
    Basis (`private/installation.md`, group 3 section): decision 6 was amended to judge with the live installation's
    learned parameters. On that basis October meets both guards (+0.02 K given, +0.07 K fitted), and December rises
    (1.62 to 2.20 K given; 1.94 to 2.05 K with the heat outside runs scaled to 0.82). The rise comes from three
    closures. The HTR night of 2026-12-04 improves once the overcount is taken out (-2.86 to +1.18 K at 0.82), and
    two runs that started during a shower got worse; they belong to the open backlog item on that error. The user
    chose to accept, and to record the overcounted heat outside runs (a configured or learned share) as a backlog
    follow-up. December is judged again after group 4 and live in group 5.

## 4. Quiet windows close to a charge

- [x] 4.1 With the window list of the backtest, check design decision 4 on both exports: list every quiet window with
  the hours since the last heat outside a run, and whether the windows the new rule removes are the ones with the high
  estimates, and the rest lie in 0.0033-0.0051 per hour. Record in `private/installation.md` (dated). Verify: the
  list and the conclusion are recorded.
- [x] 4.2 User review: show the result of 4.1. If it does not support the rule, stop and update this change before
  4.3. Record the decision with its date here. Verify: the decision is recorded.
  - 2026-12-10: the result did not support decision 4 (it removes 0 of 37 windows). The user chose rule A: no quiet
    window opens more than 12 hours after the last charge. Decision 4, the calibration spec and 4.3 are updated.
- [x] 4.3 In `calibration.py`, open no quiet window more than `QUIET_MAX_HOURS_AFTER_CHARGE = 12` hours (`const.py`)
  after the last charge, and none while no charge is known; a window that opened in time runs on. The existing rules
  (1 hour after a run end, heat outside a run) stay. The time of the last charge is saved with the calibration state
  (default none). The setup fit replays the same rule. Verify: tests for the scenarios "Evening window after a midday
  charge", "Settle after heat outside a run" (still holds), "Window long after the last charge", "Window that opened
  in time runs on" and "No charge known", and a store round trip in both directions.
- [x] 4.4 Update "Learning" in `docs/model.md` and the README's calibration text where it names the quiet windows.
  Verify: `python scripts/lint.py` passes.
- [x] 4.5 Backtest both exports at this group's code and record in `private/installation.md` (dated) the quiet-window
  estimates, the loss coefficient and the errors, against group 3. Verify: the outputs exist and the summary is
  recorded.
  - 2026-12-10, user review: accepted. The rule brings the December loss coefficient back to 0.0038, the October
    value. The free December fit rises (2.86 to 3.05 K with the live parameters), because it runs into a start-up
    energy of 0; with the start-up energy held at 1.73 to 1.85 kWh, k 0.0038 fits better than 0.0053 (1.82-1.84
    against 1.89-1.94 K). Record in `private/installation.md`, group 4 section.

## 5. Live installation

- [x] 5.1 With the user's explicit authorization: deploy with the config workspace's `scripts/deploy.ps1` and
  restart Home Assistant. Verify through the diagnostics that the entry loads, the state has `heat_below_hot_layer`,
  and the log has no errors from the integration. Record in `private/installation.md` (dated).
- [x] 5.2 After the next interval with heat outside a run, day or night (reading only): check in the diagnostics and
  the history that L grew by that heat, the tank water litres did not rise with it, and the cap steps record mixing.
  Record the numbers in `private/installation.md`. Verify: the record names the interval and the numbers.
- [x] 5.3 After at least 3 closures: compare their charge errors (diagnostics) with the group 1 baseline. Record in
  `private/installation.md`, and in `docs/model.md` any new learning, without installation-specific IDs. Verify: the
  record exists, and `python scripts/lint.py` passes.
- [x] 5.4 Update the backlog item "Live check carried over: heat outside a heating run" with the result of 5.2, so it
  keeps only the cooling-season check. User review: record the user's verdict on the live result with its date here.
  Verify: `openspec/backlog.md` and this task hold the result.
  - 2026-12-26, user review: accepted as it is live. 5.2 passes: the heat below the hot layer grew by the counted heat
    (2.38 of 2.39 kWh on 2026-12-17, 2.66 of 2.64 kWh on 2026-12-22) and the litres did not rise with it. 5.3 misses
    decision 6: on the same export and parameters the given error went from 3.17 K (group 1 code) to 3.29 K, its
    signed mean from +1.06 to +2.90 K. The user accepted this with a backlog item for the warm charge errors.

## 6. Fixes from the whole-change review

Added 2026-12-26 (user decision: fix before the archive). An Opus subagent implements this group, because it changes the
model's update logic.

- [x] 6.1 Outside heat at the charged temperature (design decision 7) in `model.py`: stop T_avg at T_ch while the last
  sensor reading is below `T_ch - tolerance`, keep L there, and let cap steps mix at T_avg = T_ch once heat was counted
  since the last charge. The heat event records `dropped`. No event for a cap step that changes nothing. Verify: tests
  for the scenarios "Heat outside a run reaches the charged temperature" (with and without a sensor), "... while the
  sensor reads lower", "Sensor drops out while it reads lower", "Sensor falls after heat outside a run filled the tank"
  and "Sensor falls on a tank that was just charged"; a store round trip with L above 0 at T_avg = T_ch; and a replay of
  the design's simulated night, from 1.1, 5, 8 and 12 K below T_ch, that never shows a full tank once the sensor is
  `2 * tolerance` below T_ch.
- [x] 6.2 Reclassified draws after a cap step (design decision 8) in `model.py`. Verify: tests for both "Reclassified
  draw ..." scenarios, and one where the capacity expired and the whole extra drop applies.
- [x] 6.3 Docs and text: `docs/model.md` (heat input, the sensor as a measurement, reclassified draws, and "The charge
  closure", where the caps limit the hot water and not T_avg, so an overcount stays until the next charge); the
  `outside_heat` description in `strings.json` and `translations/en.json` names heat recovery while the heat pump heats
  the house, as the README does; the README where it describes this behaviour; and the cooling-season check in
  `openspec/backlog.md` also covers L and its move to the hot layer. Verify: `python scripts/lint.py` passes.
- [x] 6.4 Backtest the exports of 2026-10-01, 2026-11-25 and 2026-12-12 at the code before and after this group, with
  the live parameters. Record in `private/installation.md` (dated) the errors and the events with dropped heat or a
  reclassification after a cap step. Verify: the outputs exist, and no mean absolute error rises by more than 0.1 K.

The live installation gets this code with a later deploy, which needs the user's explicit authorization.

## Workflow follow-up

- One fresh Opus review of the whole change, then sync the specs and archive the change.
- Export the recorder history at least every two weeks while the change is open, because the recorder keeps only 15
  days.
