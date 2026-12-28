# Tasks

Read these before each group:
- `AGENTS.md`, `openspec/config.yaml` and `docs/development.md`;
- this change's proposal and design;
- its specs, and the packaging requirements they modify in `openspec/specs/`.

Applies to every group:
- Each group runs in a fresh session and is committed on its own by the apply workflow. It must leave
  `python scripts/lint.py` passing, and from group 2 also `python scripts/lint.py --card`.
- Nothing installation-specific enters a tracked file, including mock data, screenshots and tests of the card.
- Live Home Assistant steps run only in the tasks that name them, after the user authorizes them in the session.
- Numbers in tests come from the spec scenarios. A test named after a scenario checks that scenario's numbers.
- The model's events, outputs and stored state do not change.
- A group that changes the card's source also commits the new build.
- Installing or updating tools on the user's PC (the card's packages, the Playwright browser) needs the user's go.

## 1. Data for the card

- [x] 1.1 Add read-only properties to `model.py` for the layer heights (design decision 1) and the heat left and used
  since the last charge (design decision 2). Verify: tests with the numbers of the scenarios "Half used tank", "Just
  after a charge", "Little water used", "Out of hot water", "Usable fraction learned", "Showers, taps and loss", "Heat
  left", "Heat outside a heating run", "Much heat", "Tank filled with heat", "Run in progress", "Shower during a run"
  and "Run ends with a charge"; a test over a grid of `f` and `w` that the boundary never falls as `f` rises, that the
  share above it times the volume equals the unrounded hot water remaining, and that the added area equals `L` while the
  rise is not limited; and the existing model and replay tests pass unchanged.
- [x] 1.2 Add the message of design decision 3 and the WebSocket command `hot_water_tank_estimator/subscribe_tank` in a
  module of its own, registered in `async_setup`. Verify: tests for the first message, the scenarios "Water drawn",
  "Input without a change", "Same as the entities", "Hot water ran out pressed" and "User without permission", an
  unknown device, a device of another integration, two tanks, and an unsubscribe that leaves no listener.
- [x] 1.3 Keep the subscription through a reload, a failed setup and the removal of the entry. Verify: tests that a
  reload gives `not_loaded` and then `ok` with values of the new estimator, that `waiting` comes before the first
  readings, and that a removed entry gives `not_loaded` without an error in the log.
- [x] 1.4 Send `shower_until` only while a shower is detected and a draw session is open, and `recovery_until` from the
  last heat event outside a run. Verify: tests for the scenarios of "Heat recovery" and for "Water stops
  during a shower" and "Tap outside a shower" at the level of the message.
- [x] 1.5 Describe the layers for drawing and the heat use in `docs/model.md`, with formulas, units and reasons, and the
  subscription in the architecture rules of `docs/development.md`. Verify: `python scripts/lint.py` passes.

## 2. Card toolchain

- [x] 2.1 Create `frontend/` with the set-up of design decision 6 and a card that only registers its element and shows
  its name. Every package version is at least 3 days old. Verify: `bun ci` and `bun run check` pass in `frontend/`, and
  `node_modules` and the build folder are git-ignored.
- [x] 2.2 Add `bun run release`, which checks, builds, loads the build and copies it to the integration's `frontend/`
  folder. Verify: the copy happens only when the element registers (a test build without it is refused), and the bundle
  holds Lit's licence notice.
- [x] 2.3 Add `--card` to `scripts/lint.py` and keep the Python checks away from `node_modules`, the lock file and the
  bundle. Extend the edit hook to the card's TypeScript files. Verify: the scenarios "Card source changed without a new
  build" and "No bun or Node.js" by hand, with the output noted here, and `python scripts/lint.py` without the option
  passes.
  Checked by hand on 2026-12-27:
  - card name changed without a new build: `--card` passed the card's checks, printed
    `custom_components/hot_water_tank_estimator/frontend/hot-water-tank-card.js is not the build of the card's source:
    run `bun run release` in frontend/ and commit the file` and `lint: findings`, and exited 1;
  - bun and Node.js hidden from the PATH of the lint process: without the option every check ran (734 tests,
    `lint: clean`, exit 0); with `--card` the same checks ran, then `the card needs bun and Node.js; see
    docs/development.md`, exit 2.
- [x] 2.4 Check that Windows and Linux give the same bundle, by building in a Linux container. Verify: the two files
  have the same SHA-256. If not, stop: how CI compares the build is then a decision point for the user.
- [x] 2.5 Add a CI job for `--card`. Verify: `check-jsonschema` passes on the workflow files. The first run on GitHub is
  task 6.5.
- [x] 2.6 Describe the toolchain, its pinned versions and the bundle size in `docs/development.md`, and `frontend/` in
  `AGENTS.md`. Verify: `python scripts/lint.py --card` passes.

## 3. Full layout

- [x] 3.1 Add a preview page with mock messages: just charged, half used, almost empty, heating run, heat recovery,
  shower, heat below the hot layer, sensor unavailable, waiting and not loaded, with both heaters, both pipes and every
  heating effect, in light and dark theme. Verify: `bun run dev` shows each one.
- [x] 3.2 Draw the tank: layers, sensor marker, heat below the hot layer, both heaters and outlet, in the
  style of the author's hrv-ventilation-card (design decisions 1 and 5). Verify: tests for the scenarios of "Heater
  drawing", "Heating effect", "Heat recovery", "Layers during a heating run", "Water pipes", "Tank layers", "Temperature
  labels", "Tank sensor marker", "Heat below the hot layer" and "Activity", with the browser tests covering positions
  and reduced motion.
- [x] 3.3 Add the figures and the status texts with their icons, and the bar. Verify: tests for the scenarios of
  "Figures" (without the compact one), "Low hot water warning" and "Estimated heat since the last charge", and a browser
  test that nothing overlaps or is cut off at 300, 400 and 600 px.
- [x] 3.4 User review: show the preview page's states to the user, with alternatives where the design leaves a choice,
  and record the decision with its date here. Verify: the user approved the look, and the tests match it.
  User decisions on 2026-12-27 (details in design decision 5): the darker warning colours; the coil's temperatures above
  and below its pipe ends, which are cut straight without a glow; "N/A" for an unavailable sensor; labels in title case;
  the title "Estimated Heat Distribution"; the weekday in the start time; the range on its own line above "Shower Left";
  a clear yellow for lukewarm water; and the full layout always at 12 columns.

## 4. Configuration, compact layout and live data

- [x] 4.1 Connect the card to the subscription and add the states without data. Verify: tests with a mock connection for
  the scenarios of "States without data", a changed device, a card that leaves the page and closes its subscription,
  and a new attempt after `unknown_command` (design decision 5).
- [x] 4.2 Add the options, the visual editor, the picker entry, the stub config and the sample values. Verify: tests for
  the scenarios of "Card configuration", "Visual editor", "Colour options" and "Loaded twice".
- [x] 4.3 Add the compact layout and the grid sizes. Verify: a test for "Compact layout" and a browser test at 3 and 6
  columns of the sections view.
- [x] 4.4 Add the more-info taps, also by keyboard. Verify: tests for the scenarios of "Read-only", and a test that the
  card never calls an action.
- [x] 4.5 User review: show the compact layout and the editor on the preview page, and record the decision with its date
  here. Verify: the user approved them.
  User decision on 2026-12-27: the compact layout without an icon, with the minutes below the tank on a narrow card; the
  editor's fields and texts as shown, without a button that resets the colours.

## 5. Shipping the card with the integration

- [x] 5.1 Serve and load the file (design decision 4), with `http` and `frontend` in the manifest. Verify: tests that
  the file is served, that its address holds the fingerprint and changes with the content, that nothing is added without
  a frontend, that the dashboard resources stay unchanged, and "Card file missing";
  `python scripts/lint.py --hassfest` passes.
- [x] 5.2 Add the card to the README: what it shows, the options, why the bar is an estimate and when it restarts, the
  reload after an update, and the resource for cast dashboards. Verify: `tests/test_readme.py` checks that each option
  of the card is in the README.
- [x] 5.3 Raise the version from 0.3.0 to 0.4.0 in the manifest, `pyproject.toml` and the manifest test. Verify:
  `python scripts/lint.py --card --hassfest` passes.

## 6. Live installation

Every step here needs the user's explicit authorization in the session.

- [x] 6.1 Deploy the integration folder and restart Home Assistant. Verify: the entry is loaded, the entities have their
  values from before the restart, the log has no new errors, the page's source has the card's address with its
  fingerprint, the card is in the picker after a reload, and the dashboard resources are unchanged. Rollback: deploy
  the previous version and restart.
- [x] 6.2 Add the full card to the heating dashboard, next to the existing tiles, and to the overview (user decision
  2026-12-28: the full card there too, below the ventilation card, instead of the compact one).
  Verify: the figures equal the entities, in light and dark theme on a desktop and a phone width. Record the places in
  `private/installation.md`. Rollback: remove the cards.
- [ ] 6.3 Check the card during a heating run, during a shower and just after a charge. Verify: the coil, the flow, the
  bar's restart and the figures follow the entities; the evidence is dated in `private/installation.md`.
  Not checked live: the user skipped it for now on 2026-12-28 and reports it when something is wrong in normal use.
- [x] 6.4 User review: decide which of the existing hot water tiles the card replaces, and record the decision with its
  date here. Verify: the dashboard matches the decision, and the dashboard notes in `private/installation.md` are
  current.
  User decision on 2026-12-28: the card replaces the tiles for hot water, shower water and shower time, which the user
  removed. Charge level, heat loss, shower flow and the chart stay.
- [x] 6.5 After the user has pushed the change, check the first GitHub run of the card's CI job, including the browser
  tests, which run on Linux for the first time there. Verify: the job is green, with the date noted here.
  Green on 2026-12-28 at a5f1f57, with the lint, hassfest and HACS jobs.

## 7. Fixes from the whole-change review

- [x] 7.1 Draw the card correctly in the browsers that the README names, without `color-mix()` for the water, the heater
  and the bar (design decision 5, "Older browsers"), and set the build's target. Verify: unit tests with fixed blended
  colours; a browser test in which the page has no `color-mix()` shows no black or missing part; the colours in current
  browsers do not change visibly; and the README names the oldest browsers with their source in `docs/development.md`.
- [x] 7.2 Answer a user without permission with an error message instead of raising it (design decision 3). Verify:
  "User without permission" also checks that nothing is logged as an error.
- [x] 7.3 Bring the docs in line: the card in `docs/README.md`, `--card` in the README's "Development", and the test
  name and the cold limit of 15 C in the colour tests. Verify: `python scripts/lint.py --card --hassfest` passes.
- [x] 7.4 Add a picture of the card to the README (user decision 2026-12-28): the full layout in light and dark and the
  compact layout, from the preview page with made-up values. Verify: the picture shows the card as built and nothing
  from an installation, it has an alternative text, and `docs/development.md` says how to make it again.
