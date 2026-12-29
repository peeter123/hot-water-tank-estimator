# Design

## Context

See proposal.md for the motivation. The plan was tried on 2026-12-28 on a scratch copy of the repository at 0.4.0, in
the pinned uv container on the Docker engine:

| Check at Home Assistant 2026.12.3 | Result |
|---|---|
| pytest, imports renamed | 750 passed, with and without `-p no:respx` |
| ruff 0.17.5, current rules | 4 import blocks to sort again after the rename, all fixable; formatting clean |
| ruff 0.17.5, core's import aliases added | clean |
| `hassfest_container.py` unchanged | fails: `No module named 'hassfest'` |
| `hassfest_container.py` with decision 3 | passes with the two categories, 0 invalid |
| the same with an unknown category | a warning that names it, exit code 0 |

## Goals / Non-Goals

**Goals:**
- One Home Assistant tag (2026.12.3) for the tests, hassfest and the ruff rules.
- Documentation that works for a user on a current Home Assistant.

**Non-Goals:**
- Testing against several Home Assistant versions. The minimum version 2026.11.0 is declared and not tested.
- Any change in how the integration behaves.

## Decisions

### 1. Pin `pytest-homeassistant[bluetooth]==2026.12.3`

It is the newest stable release (2026-12-19), so older than 3 days, and pins `homeassistant==2026.12.3`. The
`bluetooth` extra pins `habluetooth` 7.2.1, as core's `package_constraints.txt` does. Without it the newest
`habluetooth` is installed, which broke every test's set-up before.
- **Alternative:** 2026.11.3, the last release of the minimum version. Rejected: it tests what users are leaving.
- **Alternative:** the package without the extra and our own `habluetooth` pin. Rejected: two pins to keep equal.

The pytest settings follow the package's README: `addopts = "-p no:respx"`, so that Home Assistant installs its httpx
alias first, and `asyncio_default_fixture_loop_scope = "function"`, which also ends a deprecation warning.
`tests/conftest.py` goes, and so do the requests for
`enable_custom_integrations` in the tests: the `hass` fixture of the new package enables custom integrations itself
(corrected on 2026-12-28 after the review of group 1, whose run without the file passed all 750 tests). A test with the
recorder still asks for `recorder_mock` before `hass`.

### 2. Copy the ruff rules at the tag

At 2026.12.3 core's rule selection equals ours. The differences are `required-version` (0.17.5) and core's
`flake8-import-conventions.extend-aliases`, which our copy lacks and gets now. Paths stay adapted as today. codespell
2.4.3 and yamllint 1.38.0 are already core's pins at that tag.

### 3. Put core's hassfest package on `PYTHONPATH`

Core moved hassfest's runner to `packages/hassfest`, and `script.hassfest` imports it. The script runs hassfest with
`PYTHONPATH` set to `<core>/packages/hassfest` in the downloaded core.
- **Alternative:** an editable install, as core's own image does. It works too, but needs a build step and setuptools.
- **Alternative:** the image `ghcr.io/home-assistant/hassfest` that CI's action runs. Rejected for the local check: it
  follows core's dev branch, and the local check is there to test the target version. CI keeps covering dev.
- The package is not on PyPI, and its README says it is not ready for use outside core.

The volume's stamp covers the script and the requirements, so the environment is rebuilt by itself once.

### 4. Categories `climate.water_heaters` and `helpers.calculate_value`

The user chose them on 2026-11-04, and both are still in core's list. The first says where someone looks for a hot
water tank. The second says what the integration is: a value calculated from other entities. hassfest only warns about
an unknown category in a custom integration, while the validation action fails on it, so the manifest test checks the
exact list. In hassfest's key order `categories` comes after `after_dependencies`.

### 5. Minimum version 2026.11.0

The user decided on 2026-12-28 that HACS is obsolete and the Marketplace replaces it. The Marketplace exists from
2026.11, so an older minimum would need HACS steps in the README for versions we no longer test.
- **Alternative:** keep 2026.10.0 and document both ways. Rejected with the decision above.
- **Alternative:** 2026.12.0, the tested version. Rejected: nothing in the integration needs it.

### 6. Which names change

"HACS" becomes "Marketplace" wherever it means the place to install from. It stays in the names `hacs.json` and
`hacs/action`, with one sentence in `docs/development.md` that says why. The CI job is shown as "Marketplace
validation" and its id becomes `marketplace`. The archived changes and the private notes stay as they are.

README steps, from the Marketplace's official documentation (corrected on 2026-12-28 during group 2), for the user to
confirm in the live interface (task 2.4):
- **Install:** Settings, Marketplace, Add from link, enter the repository's address (this needs a connected GitHub
  account), then Install. A first install of an integration with a config flow loads without a restart and opens the
  setup.
- **Update:** it appears under Settings, Updates, and needs a restart, which a repair offers.
- **Remove:** delete the entries, then open the repository in the Marketplace, choose Uninstall and restart when the
  repair asks for it.

### 7. The guard tests

- **Fixtures.** A test reads every `tests/fixtures/*.json` and compares its `entities` keys with a fixed set in the
  test: `binary_sensor.dhw_heating` and `sensor.` with `bathroom_humidity`, `dhw_energy`, `flow_temperature`,
  `return_temperature`, `tank_temperature` and `water_meter`. An allow list needs no real ID in the repository, and a
  new made-up ID has to be added on purpose. Every other string in a fixture is searched, after decoding the JSON, for
  IDs of the domains a tank or heater installation has: `binary_sensor`, `button`, `climate`, `input_boolean`,
  `input_number`, `number`, `select`, `sensor`, `switch` and `water_heater` (widened on 2026-12-28 after the review
  of group 3: the spec scenario covers any entity ID, and the heater's own IDs are often of these domains). The two
  `previous_release_*.txt` files are code and are left out.
- **Markdown.** A test writes a CRLF file in a temporary folder and runs `check_markdown` of `scripts/lint.py` on it,
  with the root and the file list replaced (the container has no git). It checks the result, the file's name in the
  output and the repair with `--fix`.

## Risks / Trade-offs

- [2026.11 is declared but not tested] → The tests passed on 2026.10.4 at 0.4.0 and pass on 2026.12.3, on both sides.
- [CI's hassfest and validation action follow moving branches and can start to fail by themselves] → Unchanged; the
  local check at the pinned tag shows whether the cause is ours.
- [Core moves hassfest again] → The failure is loud, and the pin only moves in a change that runs `--hassfest`.
- [A crash of hassfest exits with 1, which lint reports as findings] → Accepted: the traceback is in the output.

## Migration Plan

Nothing is deployed. Reverting the commits restores the old pins; the hassfest volume then rebuilds itself.
