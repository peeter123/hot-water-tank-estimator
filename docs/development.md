# Development rules

The rules for code, tests, scripts and docs in this repository. `scripts/lint.py` enforces them with pinned tools.
They apply to every file a change creates or edits.

## Lint commands

`scripts/lint.py` is the single entry point. It uses only the Python standard library and runs every tool through
`uvx` or `uv run` at an exact version, never from `PATH` (Docker, where used, comes from `PATH` and runs a pinned
image), so it needs no venv; it does need [uv](https://docs.astral.sh/uv/). Only `--card` also needs bun and Node.js
(see [Dashboard card](#dashboard-card)). Exit status: `0` clean, `1` findings, `2` a tool could not be run.

```sh
python scripts/lint.py          # ruff check, ruff format --check, Markdown format, codespell, yamllint, pytest
python scripts/lint.py --fix    # apply ruff fixes, ruff format and Markdown line-ending fixes, then check
python scripts/lint.py --hassfest   # the same, plus hassfest
python scripts/lint.py --card   # the same, plus the dashboard card's checks and build
```

Home Assistant does not run on native Windows, so the tests run in a container (`pytest_command` in
`scripts/lint.py`, shared with the edit hook; the choice is printed):
- On Windows, always, and on Linux and macOS when the setting below exists: in the
  `ghcr.io/astral-sh/uv:0.13.1-python3.14-trixie-slim` container on the Docker engine that plain `docker` reaches
  (the Docker CLI picks the engine from `DOCKER_CONTEXT` or `DOCKER_HOST`, so a remote engine needs no change to the
  scripts). The checkout is mounted read-only at `/src`; the venv, the caches and the bytecode stay in the
  container, and the uv cache lives in the named volume `hwte-uv-cache`. Run `python scripts/lint.py` once after the
  engine is available to warm that cache: the first run can exceed the edit hook's timeout.
- On Linux and macOS without the setting: pytest runs directly through `uv run`.

There is no native Windows fallback: without a Docker engine the tests cannot run there.

**Engine-side path.** A bind mount names a path as the engine sees it. With an engine on this machine that is the
checkout's own path. With an engine in a VM or on another host it is where that engine sees the checkout (for
example a shared folder). Put that path on one line in the git-ignored file `private/engine-source.txt`; without the
file, lint mounts the checkout's own path.

**No engine.** When `docker info` fails (engine stopped, wrong context, closed port), lint prints that no Docker
engine answers and exits `2` (a tool could not be run). pytest's own exit code 2 (collection errors) stays a finding.
The same holds when the container cannot start (for example the engine-side path does not exist: the checkout is
mounted with `--mount`, which does not create it) and when the hassfest setup fails (no network, a bad archive): the
script exits 255 and lint exits `2`, while hassfest finding problems is exit code 1.

## hassfest

`python scripts/lint.py --hassfest` runs hassfest on the integration after the other checks, in the same container
image and on the same engine, with `scripts/hassfest_container.py`. That script keeps Home Assistant core in the named
volume `hwte-hassfest`: the tag archive of the `homeassistant` version that `requirements_test.txt` installs (the tag
the tests target, see the table below), and a venv of its own built from the frozen package set of the test
requirements plus the extras hassfest needs at core's pins (installed as wheels only), so its dependencies never
change the test environment. Core keeps hassfest's runner in a package of its own, `packages/hassfest`, which is not on
PyPI, so hassfest runs with that folder of the downloaded core on `PYTHONPATH`. The volume is rebuilt when
`requirements_test.txt` changes (about a minute); later runs only validate. The stamp covers `requirements_test.txt`,
`scripts/hassfest_container.py` and the image's Python, so a change to any of them rebuilds it;
`docker volume rm hwte-hassfest` resets it by hand.

`scripts/brand.py` draws the brand images in `brand/` with the Python standard library only: a white tank on a deep
orange tile, in two files, `icon.png` (256 px) and `icon@2x.png` (512 px). Home Assistant falls back to the icon for
the logo and dark names. Run it with `python scripts/brand.py [output-folder]`; without an argument it rewrites the
integration's `brand/` folder. `tests/test_brand.py` redraws the 256 px icon and compares it with the committed file,
so change the geometry in the script and regenerate the files together.

The Claude Code hook in `.claude/settings.json` runs `scripts/check_on_edit.py` after every Edit or Write. It
handles each file type differently:
- an edited `.py` file: ruff fix, ruff format and ruff check, then that module's tests (`tests/test_<module>.py`)
  when they exist;
- an edited `.ts` file of the dashboard card: Prettier, ESLint, the type check, then the related unit tests (it
  needs Node.js and the card's packages);
- an edited `.md` file: the line endings and final newline are repaired and the format is checked;
- an edited YAML file: yamllint.

Findings come back with exit code 2, so the editing agent sees them and fixes them before moving on.

## Dashboard card

The card's source is in `frontend/`, a package of its own: TypeScript and Lit 3, bundled by Vite into one file,
tested with Vitest (happy-dom, and headless Chromium through Playwright), linted with ESLint and formatted with
Prettier. The built file `custom_components/hot_water_tank_estimator/frontend/hot-water-tank-card.js` is committed,
because the Marketplace installs the repository's files as they are. It is 65 kB (22 kB gzipped). Change the source
and the built file in the same commit.

**Source.** `src/index.ts` is the bundle's entry and lists the card in the card picker, `src/card.ts` is the card's
element and `src/editor.ts` the visual editor's. The calculations are pure functions, apart from the rendering,
so unit tests run them directly:

| Folder or file | Holds |
|---|---|
| `src/types.ts` | the subscription's message, the card's options with their defaults, the parts of `hass` used |
| `src/strings.ts` | every text of the card and the editor |
| `src/lib/config.ts` | the check of the configuration, with its errors, and the stub config |
| `src/lib/editor.ts` | the editor's fields and what it writes into the configuration |
| `src/lib/subscription.ts` | the subscription to the tank |
| `src/lib/sample.ts` | the made-up values of a card without a device |
| other files in `src/lib/` | colours, the drawing's coordinates, formats in Home Assistant's units, what the card shows when |
| `src/view/` | the tank drawing (SVG without text), the full and compact layouts (HTML) and the styles |
| `dev/` | the preview page and the page of the README picture, stand-ins for `ha-card`, `ha-icon` and `ha-form`, and made-up messages; never bundled |
| `test/` | happy-dom tests with a mock connection, `*.browser.test.ts` for positions, motion, fit and keyboard in Chromium, `node/` for the release |

**Preview.** `bun run dev` in `frontend/` opens `dev/index.html`: the card in every state, with controls for the
layout, the heater, the pipes, the heating effect, the theme, the unit system, the width of a section, the sensor
height and the low limit. The compact layout takes 3 or 6 columns of that width and 3 rows. The view `editor` shows
the visual editor of both layouts beside its card, with a plain stand-in for Home Assistant's form. The controls are
also query parameters, for example `?state=Heating+run&theme=dark&width=300`. "Almost empty" was
last charged two days ago, so that the start time shows its weekday. The messages in
`dev/mock-tank.ts` repeat the model's formulas for the layers and the message's rounding; the tests use them too, so
change them with `model.py` and `websocket.py`.

**README picture.** `bun run picture` in `frontend/` takes `docs/images/card.png` from `dev/readme.html` at twice its
size, with made-up values. Run it when the card's look changes; CI does not compare it. The README links it with a
relative path, which the Marketplace resolves to the repository's files on GitHub.

**Serving and loading.** `card.py`, called from `async_setup`, serves the committed file at
`/hot_water_tank_estimator/hot-water-tank-card.js` (`async_register_static_paths`; `http` is in the manifest's
`dependencies`) and gives the frontend that address with `add_extra_js_url`. The dashboard resources are not touched.
- The address is fixed, because users add it as a resource for cast dashboards, which load nothing else.
- Core serves it with `Cache-Control: public, max-age=2678400` (31 days), so the frontend gets it with `?v=` and the
  first 8 hex digits of the file's SHA-256, read in the executor at start-up.
- The module is added when the frontend is set up (`async_when_setup`): at once, or when it follows. Without a
  frontend nothing is added. `frontend` is in `after_dependencies`, so at start-up it comes first.
- A file that cannot be read logs one warning, and the integration is set up without the card.
- A changed card needs a restart of Home Assistant: the fingerprint is taken once.
- The file may be loaded twice (the module and a resource): the first copy defines the element and stays in use.

**Live data.** The card subscribes when it is in the page and has a device, and unsubscribes when it leaves the page
or the device changes. It turns the connection's own renewal off (`resubscribe: false`): after a reconnect
home-assistant-js-websocket subscribes once, does not report a failure to the subscriber and leaves that rejection
unhandled. The card listens to the connection's `disconnected` and `ready` events instead. It drops the old
unsubscribe function without calling it, because the new socket numbers its commands anew. A failed command is sent
again after 5 s, for example while the integration is not set up after a restart (`unknown_command`), and after 60 s
for `not_found` and `unauthorized`, which only a change in Home Assistant alters.

**Home Assistant.** `hass` is set at every state change in the house; the card draws again only when its units,
locale or connection are another object. More-info opens with the `hass-more-info` event, and the card calls no
action. The editor wraps `ha-form`, because it converts the water colours between `#rrggbb` and the colour
selector's list, hides the fields of the heater in the compact layout and leaves unchosen defaults out of the
configuration. In the sections view the full layout takes 12 columns with its own height, at least 9 rows, so that a
saved height of a compact card does not draw it over the next card; the compact layout takes 6 columns and 3 rows,
at least 3 by 3.

**Time.** Some of what the card shows changes without a message: the flow and the heat recovery end at a time of the
message, and at midnight the bar's start time gets its weekday or date. One timer covers both: it wakes at least at
every full minute and draws again only when one of these happened. Calendar days, weekdays and times follow the time
zone, language and time format of Home Assistant.

**Colours.** The water colours are hex colours. `src/lib/colors.ts` calculates the yellow for lukewarm water from the
medium colour, and every blend of water colours (the water, the outlet, the coil during a run, the tint of the warmth
and the bar) in OKLab, as CSS `color-mix(in oklab, ...)` would, within 1 per RGB channel
(`test/colors.browser.test.ts` compares them in Chromium). A gradient between hex colours blends in sRGB, not in
OKLab as one with colour mixes does, so `waterStops` adds stops to the water's gradient where the two differ. The
warning, alarm, standing loss, idle heater, heat
recovery and bar border colours mix a theme colour, which is not known in TypeScript. `src/view/styles.ts` holds them
as custom properties `--hwt-*`: a plain theme colour, replaced by the `color-mix()` inside `@supports`. An
`@supports` rule is needed, because a browser does not drop an unknown function in a declaration with `var()` when it
reads the style sheet. In the plain colours the warning and alarm have less contrast, and the recovering heater has the
theme's warning colour.

**Browsers.** The oldest are Chrome and Edge 105, Firefox 110, Safari and iOS 16.0. `build.target` in
`vite.config.ts` names them, and the README names them for users. Home Assistant also loads the card in older browsers;
they are not supported. The versions are those of MDN's compatibility data
([`@mdn/browser-compat-data`](https://github.com/mdn/browser-compat-data) 8.1.14, read on 2026-12-28):

| Feature the card uses | Chrome, Edge | Firefox | Safari |
|---|---|---|---|
| Container queries and their units (`@container`, `cqi`) | 105 | 110 | 16.0 |
| Public class fields | 72, 79 | 69 | 16.0 (partly from 14.1) |
| Private class fields (`static #e`, which the build writes) | 74, 79 | 90 | 14.1, iOS 14.5 |
| `aspect-ratio` | 88 | 89 | 15.0 |
| `inset` | 87 | 66 | 14.1 |
| `:focus-visible` | 86 | 85 | 15.4 |
| `??=` | 85 | 79 | 14.0 |
| `gap` in a flex box | 84 | 63 | 14.1 |
| `?.` and `??` | 80 | 74 | 13.1 |
| `clamp()`, `min()`, `max()` | 79 | 75 | 13.1 |
| Custom elements, shadow DOM, `:host`, reduced motion, `Intl` hour cycle | 74, 79 or older | 63 or older | 13.0 or older |

Container queries alone set the limit for Chrome, Edge and Firefox: the next highest features need Chrome 88 and
Firefox 90. `color-mix()` needs Chrome 111, Firefox 113 and Safari 16.2, which is why the card does without it where it
can. Check this list when the source starts to use a newer feature.

**Drawing rules.** The ids inside a drawing are numbered per card. An animation changes only position (transform, or
the offset of dashes) and opacity, never a filter, and stops when the browser asks for reduced motion.

**Build.** It always runs in production mode, whatever `NODE_ENV` says: with `development`, Lit's larger development
build would be bundled, and the comparison on the same PC would not notice. The bundle starts with Lit's full licence
text, read from `node_modules/lit/LICENSE`, because BSD-3-Clause asks for its conditions and disclaimer in binary
copies too, and users only get this file. Only Lit's packages (`lit`, `lit-html`, `lit-element` and
`@lit/reactive-element`) may be bundled, so the card declares its properties with `static properties` and not with
Lit's decorators, which would add a helper of another package.

**Tools.** bun installs the packages and runs the scripts; Node.js runs the tools themselves (`--bun` is not used).
Install both, then in `frontend/`:

```sh
bun ci                              # the locked packages
bunx playwright install chromium    # the browser of the locked Playwright version
bun run check                       # types, lint, format and tests
bun run test                        # the tests only (`bun test` is bun's own runner: do not use it)
bun run format                      # apply Prettier
bun run dev                         # the preview page
bun run release                     # check, build, load the build and copy it to the integration
```

`bun run release` copies `frontend/build/` to the integration's folder only when the build is that one file, is not
older than the source, holds Lit's licence notices and full text, holds no module of another package than Lit's and
registers the card when loaded.

**Versions.** `bun.lock` holds the exact versions, and `bunfig.toml` sets `minimumReleaseAge = 259200`, so bun
takes a package version only when it is at least 3 days old. To change a version, edit `package.json`, run
`bun install` and commit the lock file.

| Tool | Version | Named in |
|---|---|---|
| bun | 1.4.5 | `packageManager` in `frontend/package.json` |
| Node.js | 24.22.3 (`package.json` accepts 22.13 and later 22, 24, or 26 and later) | `lint.yml` |
| Lit | 3.3.3 | `bun.lock` |
| Vite | 8.4.6 | `bun.lock` |
| Vitest, `@vitest/browser-playwright` | 5.1.2 | `bun.lock` |
| Playwright (Chromium 161) | 1.66.1 | `bun.lock` |
| happy-dom | 21.0.4 | `bun.lock` |
| TypeScript | 6.0.3, because typescript-eslint supports versions below 6.1 | `bun.lock` |
| ESLint, typescript-eslint | 10.17.0, 8.77.0 | `bun.lock` |
| Prettier | 3.10.3 | `bun.lock` |

**Checks.** `python scripts/lint.py --card` runs `bun run check`, builds the card and compares the build with the
committed file; a difference is a finding. Without bun, Node.js, the installed packages or a headless Chromium that
starts it exits `2`, and so it does when the installed version of a direct package differs from `bun.lock`. It
installs nothing: run `bun ci` after a pull. A build on Windows and one on Linux give the same file, so CI can compare
them.

## Tool versions

The test package, the tool versions and the ruff rules are Home Assistant core's, so the integration is held to the
same standard as core integrations. The test package, the ruff rules and hassfest follow one Home Assistant tag,
2026.12.3:

| Tool | Version | Source |
|---|---|---|
| ruff | 0.17.5 | core `requirements_test_pre_commit.txt` (tag 2026.12.3) |
| codespell | 2.4.3 | same |
| yamllint | 1.38.0 | same |
| Python | 3.14.2 or later | core `pyproject.toml` `requires-python` |
| hassfest core tag | derived from `requirements_test.txt` | the `homeassistant` version in the test requirements |
| uv image (tests and hassfest in Docker) | `ghcr.io/astral-sh/uv:0.13.1-python3.14-trixie-slim` | `scripts/lint.py` |
| uv in CI | 0.13.1 | the version of that image, set in `lint.yml` |
| `actions/checkout`, `actions/setup-python` | v7 | tags (latest majors, 2026-11-03) |
| `actions/setup-node` | v7 | tag (latest major, 2026-12-27) |
| `oven-sh/setup-bun` | SHA of v2.2.0 | latest release on 2026-12-27 |
| `astral-sh/setup-uv` | SHA of v10.3.3 | its README's pin |
| `home-assistant/actions/hassfest`, `hacs/action` | `master`, `main` | documented without release tags |
| `pytest-homeassistant[bluetooth]` | 2026.12.3 | `requirements_test.txt`; its version is Home Assistant's |

- The `bluetooth` extra of the test package pins habluetooth to Home Assistant's own version. The extra is needed:
  without it the newest habluetooth is installed, which can lack what the test package's bluetooth fixture patches,
  and then every test fails in its set-up.
- `.python-version` (3.14) makes `uv run` pick a Python that Home Assistant supports, not the newest installed one.
- The ruff `[tool.ruff.lint]` section in `pyproject.toml` is a copy of core's: selected and ignored rules, banned
  APIs, import aliases, isort settings, mccabe complexity 25 and the Google docstring convention. Only paths are
  adapted: first-party `custom_components`, and `scripts/*` may print.
- The test package, the ruff rules and hassfest move together to one Home Assistant tag. Change the version in
  `requirements_test.txt` (hassfest follows it), copy core's ruff section at that tag, take the ruff, codespell and
  yamllint pins from its `requirements_test_pre_commit.txt`, copy the rule names of `ALL_RULES` in its
  `script/hassfest/quality_scale.py` to `HASSFEST_RULES` in `tests/test_quality_scale.py`, update this table and run
  `python scripts/lint.py --hassfest`.
- Core bans `voluptuous` in favour of `probatio` and the old `config_validation` helpers it replaces, so config and
  options flow schemas use `probatio`.

## Markdown format

`scripts/md_format.py` (from esphome-zehnder-comfoair, same author) checks every tracked Markdown file outside
`.claude/` and `openspec/changes/archive/`:
- LF line endings only;
- exactly one final newline;
- lines of at most 120 characters, except table rows, fenced code and lines with no space to break at (a long URL
  alone).

`--fix` repairs only line endings and final newlines. Prose is never rewrapped automatically.

## Architecture rules

- `model.py`, `classification.py`, `calibration.py` and `setup_fit.py` in
  `custom_components/hot_water_tank_estimator/` are pure Python: standard library only, no Home Assistant imports,
  and no I/O. They take timestamps and numbers and return state and events. Tests, the setup fit and
  `scripts/backtest.py` all run the same code. `setup_fit.py` replays a neutral `History` (per source: role, entity
  ID, unit and `(time, state)` rows), which a fixture, a recorder export and Home Assistant's recorder states can all
  be turned into; the reading of files and of the recorder stays outside the pure modules.
- One `TankEstimator` (`estimator.py`) per config entry, kept in `entry.runtime_data`. It owns the subscriptions
  (`async_track_state_change_event`, a 5-minute `async_track_time_interval`, and a one-shot
  `async_track_point_in_utc_time` at the model's next wake-up (the shower end, or just past a session expiry while a
  draw can still become a shower), rescheduled in `_finish` after every input and
  tick and cancelled in `async_stop`), the model and the calibrator. Entities
  read from it through a dispatcher signal. There is no coordinator, because nothing is polled.
  - The repair issues and the feed of each humidity sensor's `last_reported` on the tick live in the runtime only;
    the pure modules see just the times and values passed in.
  - A source state goes to the model with the state's `last_updated` as its time: the moment the reading was
    produced. `last_changed` only moves with the value.
  - After every input and tick, `Calibrator.observe` sees the model's events and learns. Changed options go back to
    the model with `set_options`.
  - Temperatures are converted to C, the energy counter to kWh and the power sensor to W (`readings.py`). The
    model converts the water meter's unit itself, from the state's attributes.
  - `async_setup_entry` loads the store, creates the estimator (which restores the model and the calibration from
    it), sets up the platforms and only then starts the listeners.
- Heavy work (the setup fit's history read and replay) runs in the recorder's executor and the default executor,
  never in the event loop. `history.py` turns recorder states into the pure `History`. The fit itself runs as a
  background task of the entry.
- The model state and the calibration state persist together in a `Store` per entry, not in entity restore data, so
  disabling or renaming an entity loses nothing. The estimator asks for a save after every input (it
  requests one only when none is pending, because `Store.async_delay_save` would move a pending write later with
  every request, so the store is written 60 s after the first input and then at most once per 60 s while inputs
  keep arriving) and saves at unload.
  - A replaced water meter or energy counter entity starts a new baseline (`TankModel.forget_reading`).
  - Fits run one at a time. The fit works on a copy of the calibrator, and a button press or manual reset made
    while it ran is kept when it is applied.
  - Calibration changes are logged as `calibration` events with the old and new values and the source.
- Actions (`set_tank_state`, `recalibrate`) are registered in `async_setup` (`services.py`) and resolve their target
  to loaded entries with `async_extract_config_entry_ids`.
- The tank card's data is the WebSocket command `hot_water_tank_estimator/subscribe_tank` with a `device_id`
  (`websocket.py`), registered in `async_setup`. It answers with a result, then one message at once and one after each
  change. The message has no version of its own, because the card ships with the integration.
  - The maths stays in the model (`TankModel.layers`, `heat_use`, `shower_flow_until`, `last_outside_heat`); the module
    rounds and sends. A message equal to the last one sent is not sent again.
  - `status` is `ok`, `waiting` (a model not restored from the store, so a new tank, whose tank sensor has not given
    a usable reading to the estimator) or `not_loaded`; only `ok` has the other fields. Temperatures are in C, volumes
    in L and heat in kWh.
  - A subscription holds the entry ID, not the estimator, and listens to the entry's dispatcher signal and to its
    state (`async_on_state_change`), so it lives through a reload, a failed setup and the removal of the entry.
  - A device that is not a tank gives `not_found`. A user without read permission for the tank's "Hot water
    remaining" entity gets `unauthorized`, sent with
    `send_error` and not raised: core logs a raised `Unauthorized` as an error, and the card asks again every minute.
- The config flow stores everything in the entry options. The sensor height and the thermocline width are
  percentages there, and fractions in the model.
- All user-facing text lives in `strings.json` and `translations/en.json`. Plain text, no emoji.
- Formulas in code use the symbols of `docs/model.md` (`t_avg`, `t_ch`, `t_cold`, `f`, `h`, `w`, `u`) and give
  units in names or comments.

## Continuous integration

Two workflows in `.github/workflows/` run on every push and pull request:
- `validate.yml` runs hassfest (`home-assistant/actions/hassfest`) and the Marketplace validation (`hacs/action`,
  category integration). The validation needs the repository's description, topics and issues, so it fails until the
  GitHub repository has them. The file `hacs.json` and the action `hacs/action` keep their names, because the
  Marketplace reads the one and documents both.
- `lint.yml` has two jobs. The first sets up Python (from `.python-version`) and uv (pinned, see the table) and runs
  `python scripts/lint.py`. On Linux that runs pytest through `uv run` with the pinned `requirements_test.txt`. The
  second also sets up Node.js and bun, installs the card's packages with `bun ci` (which fails when `package.json`
  and `bun.lock` differ) and Playwright's Chromium, and runs `python scripts/lint.py --card`.

Check the workflow files with
`uvx check-jsonschema --builtin-schema vendor.github-workflows .github/workflows/*.yml`.

## Quality scale

Home Assistant's Integration Quality Scale is the checklist for integration code. The integration keeps a
`quality_scale.yaml` with the status of each rule (`done`, `todo` or `exempt` with a comment). hassfest does
not validate this file for custom integrations, so `tests/test_quality_scale.py` checks it against a copy of
hassfest's rule list. The target for the first release is Silver, plus these Gold rules that apply to this
integration:
- diagnostics;
- entity translations and icon translations;
- entity categories and device classes;
- reconfiguration (a reconfigure step in the config flow);
- documentation of the data and the known limitations.

Rules about discovery, network connections and authentication are `exempt`, with the reason. The integration has one
device per entry, so only the rules about devices appearing or disappearing at runtime are `exempt`.

## Tests

- pytest with `pytest-homeassistant` and `asyncio_mode = auto`. As the package's README asks, `pyproject.toml` also
  sets `-p no:respx`, so that Home Assistant installs its httpx alias first, and
  `asyncio_default_fixture_loop_scope = "function"`.
- A test named after a spec scenario checks that scenario's numbers.
- Fixtures in `tests/fixtures/` come from `scripts/anonymise.py`: made-up entity IDs and only the roles the model
  uses. No real entity ID, hostname or serial enters the repository; the real ones stay in the git-ignored
  `private/` folder.
- `tests/test_fixtures.py` checks the `tests/fixtures/*.json` files against its list of made-up IDs. It fails on any
  other ID among the entities, and on another ID of the usual domains elsewhere in the text. Add a new made-up ID to
  that list.
- `tests/test_lint.py` runs the Markdown check of `scripts/lint.py` on a temporary file: CRLF line endings are a
  finding that names the file, and fixing turns them into LF.
- `tests/test_replay.py` replays the fixtures through the model with a tick every 5 minutes. A fixture is one JSON
  file: tank volume and sensor height, the window, and the states per made-up entity with its role and unit. The
  format is in the docstring of `scripts/anonymise.py`. The tests read the tank parameters from the fixture, so
  no installation fact is hard-coded.
- `scripts/history.py` exports recorder history over the REST API (one JSON file per role, token read from a file),
  and `scripts/anonymise.py` cuts a window from such an export into a fixture. Both use only the standard library
  and run under the system Python 3.13; `pyproject.toml` sets ruff's target to py313 for `scripts/*.py`, so ruff does
  not rewrite syntax 3.13 cannot parse. An export whose files are not named by role needs a mapping from file stem
  to role (`--map-file`); that mapping holds the installation's naming, so it stays in `private/`. A fixture must
  stay under 500 kB (a test checks it): identical consecutive states are merged, 32-bit float noise is shortened,
  times are rounded to the millisecond, and `--thin` can thin a counter (the `week` fixture uses 20 s on the energy
  counter, keeping the rows around every heating change so each increase stays in its run).
- `tests/fixtures/previous_release_model.txt` and `tests/fixtures/previous_release_calibration.txt` are copies of
  `model.py` and `calibration.py` of the release v0.2.0 (tag v0.2.0, commit 742e0e6). A test loads each as a module
  and restores a store saved now with its own `TankModel.from_dict` and `Calibrator.restore`, so a rollback is checked
  by running the old code: a store saved now loads in v0.2.0. Refresh them after a release, before the next change
  that adds store keys, and adapt it if it stops importing against the current package.
- Home Assistant tests share `tests/common.py`: made-up source entity IDs, entry options, and a `Rig` that changes
  the sources and feeds the same inputs to a reference `TankModel` to compare the entities with. `TID251` (banned
  `tests` import) is ignored under `tests/` for these relative imports. A test with the recorder asks for
  `recorder_mock` before `hass`.
  `tests/test_calibration_runtime.py` writes a fixture into the recorder at its own times with `freezer`.
- `tests/test_calibration.py` has a test per calibration scenario, named after it, and the closure rules: the
  exclusions, the counter lag, the in-run draws. A model with known parameters generates a month of history and the
  fitter has to find them again within 5 %. `tests/test_setup_fit.py` runs the setup fit on the `week` fixture.
- `scripts/backtest.py` runs the setup fit and the comparison with the given options on a fixture or a history export
  (usage in `docs/model.md`). The package `__init__` imports Home Assistant, so the script does not import the package.
  It registers the folder of the pure modules as a package of its own (`hwte_pure`) and imports `const`, `model`,
  `calibration` and `setup_fit` from it, so no Home Assistant and no package is needed. Those modules need Python 3.14
  (the annotations in `model.py` and `calibration.py` refer to their own class, which 3.14 evaluates lazily), so unlike
  `history.py` and `anonymise.py` it does not run under the system Python 3.13. It is run with `uv run --no-project
  scripts/backtest.py`, which picks 3.14 from `.python-version`, and exits with that command in its message on an older
  Python. The script itself has no syntax newer than 3.13. `tests/test_backtest.py` loads it by path and checks that
  it fits the same parameters as `setup_fit` and that its shower list, sample list and litre totals are right, and
  that the heat outside runs, the cap steps and the quiet-window list of the report are right.

## Private data

- `private/installation.md` holds the development installation's entity IDs, calibration evidence and results.
- `private/history/` holds raw recorder exports. The recorder keeps only 15 days, so export what may be needed as
  evidence.
- `private/analysis/` holds analysis scripts and their outputs.
- Scripts read the Home Assistant token from `%USERPROFILE%\.ha_token` themselves. Never read or print it in a
  session.
