# Proposal

## Why

The tests run against Home Assistant 2026.10.4 through `pytest-homeassistant-custom-component`, which is no longer
maintained, while users already run 2026.12. Its successor `pytest-homeassistant` is published from Home Assistant
core with matching versions. Since Home Assistant 2026.11 the built-in Marketplace also replaces HACS, and core blocks
the HACS custom integration, so the install steps in the README no longer work on a current Home Assistant.

## What Changes

- **Test package.** `requirements_test.txt` pins `pytest-homeassistant[bluetooth]==2026.12.3` alone. The separate
  `habluetooth` pin goes, because the `bluetooth` extra carries Home Assistant's own pin.
- **ruff.** ruff goes from 0.17.3 to 0.17.5 and the copied rules move from core's dev branch to the tag 2026.12.3.
- **hassfest.** `scripts/hassfest_container.py` finds the `hassfest` package that core split off, without which
  `python scripts/lint.py --hassfest` fails on 2026.12.
- **Categories.** The manifest gets `climate.water_heaters` and `helpers.calculate_value`, so the Marketplace can show
  what the integration is for and the validation action no longer warns.
- **BREAKING: Home Assistant 2026.11 is the minimum**, up from 2026.10, in `hacs.json` and the README. 2026.11 is the
  first version with the Marketplace. Users of an older version stay on 0.4.0.
- **Marketplace instead of HACS** in the README (install, removal), the docs, the specs and the CI job's name. The file
  `hacs.json` and the action `hacs/action` keep their names: the Marketplace reads and documents both.
- **Two missing guard tests:** every entity ID in the test fixtures is one of the made-up ones, and the Markdown check
  rejects and repairs a file with CRLF line endings.

Out of scope:
- The rewrite of the README to the style rules, including leaving the install steps out of the Marketplace's page with
  its exclude markers. It stays the backlog item "Rewrite the README to the README style rules".
- A listing in the Marketplace's catalog. Users add the repository from its link, as now. A follow-up change can take
  it up when the user wants it.
- The manifest key `connectivity`: it says how an integration reaches devices or a service, and this one reaches none.
- A version bump, tag or release. The next release carries the categories and the new minimum version.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `packaging`: installation goes through the Marketplace with 2026.11 as the minimum version, the manifest has
  categories, CI runs the Marketplace validation, and a test guards the fixtures against real entity IDs.

## Impact

- **Integration:** only `manifest.json` and a comment in `quality_scale.yaml` change. No Python code, entity, option,
  stored state or card changes.
- **Tests:** `requirements_test.txt`, the imports in 8 test files, the pytest settings in `pyproject.toml`,
  `tests/test_manifest.py`, a comment in `tests/test_quality_scale.py`, and the new `tests/test_fixtures.py` and
  `tests/test_lint.py`. `tests/conftest.py` is removed: the new test package does its work.
- **Marketplace metadata:** the minimum version in `hacs.json`.
- **Tools:** `scripts/lint.py` (the ruff pin), `scripts/hassfest_container.py` and `.github/workflows/validate.yml`.
- **Docs:** `README.md`, `docs/development.md`, `AGENTS.md`, `openspec/config.yaml` and
  `openspec/backlog.md` (three items done).
- **Live Home Assistant:** no change, so there is nothing to verify or roll back there. The installed 0.4.0 stays.
