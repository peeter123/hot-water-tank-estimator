# packaging Specification

## Purpose

Describes how the integration is distributed, documented and checked so that other Home Assistant users can
install it through the Marketplace and understand how to tune it.

## Requirements

### Requirement: Installable through the Marketplace
The repository SHALL be installable from its link in the Home Assistant Marketplace, as an integration. It needs:
- a `hacs.json` with the display name and the minimum Home Assistant version;
- the integration in `custom_components/hot_water_tank_estimator/`;
- a manifest with domain, name, version, documentation and issue tracker URLs, codeowners, `config_flow` true,
  categories, `integration_type` device (one tank device per entry), `iot_class` calculated, and no runtime
  requirements.

#### Scenario: Add as custom repository
- **WHEN** a user adds the repository URL in the Marketplace and installs it
- **THEN** "Hot Water Tank Estimator" can be set up without a restart, and each entry is listed on the Integrations page
  with its tank device

#### Scenario: Categories in the manifest
- **WHEN** the Marketplace validation runs on the repository
- **THEN** it finds the categories `climate.water_heaters` and `helpers.calculate_value` in the manifest, and gives no
  warning or error about them

#### Scenario: Home Assistant older than the Marketplace
- **WHEN** `hacs.json` is read for the minimum Home Assistant version
- **THEN** it names 2026.11.0, the first version with the Marketplace, and the README names the same version

### Requirement: Own brand images
The integration SHALL ship exactly two brand files in `custom_components/hot_water_tank_estimator/brand/`,
`icon.png` (256 px) and `icon@2x.png` (512 px), drawn by `scripts/brand.py` with the Python standard library only.
Home Assistant 2026.3 and later serves them instead of the brands repository. `hacs.json` SHALL name a minimum Home
Assistant version of at least 2026.3.

#### Scenario: Family style
- **WHEN** the icon is shown next to the author's heat pump efficiency integration
- **THEN** both are a white line drawing on a rounded tile of the same shape and line width; this one is a tank
  (lower part filled white, upper part in the tile colour with a white drop, pipes below) on a deep orange
  (#D84315) tile with a transparent outside

#### Scenario: Integration list
- **WHEN** a user opens Settings, Devices and services
- **THEN** the Hot Water Tank Estimator entry shows its own icon, not the placeholder

#### Scenario: Dark theme and logo
- **WHEN** the frontend asks the brand view for `dark_icon.png`, `logo.png` or `dark_logo@2x.png`
- **THEN** it gets the orange tile icon, not the placeholder, because no other image name is in the brand folder

#### Scenario: Brand folder contents
- **WHEN** the test suite runs
- **THEN** it fails if the brand folder holds any file other than `icon.png` and `icon@2x.png`, or if either file
  is not a 256 or 512 px RGBA PNG

#### Scenario: Committed icon drifts from the script
- **WHEN** the geometry in `scripts/brand.py` changes but the PNG files are not regenerated
- **THEN** the test that redraws the 256 px icon and compares it with the committed file fails

#### Scenario: Drawing without extra packages
- **WHEN** a contributor runs `python scripts/brand.py` on a plain Python 3.13 or later
- **THEN** it rewrites both icon files without installing any package or downloading any glyph

### Requirement: README explains install, setup, model and tuning
The README SHALL cover:
- what the integration estimates and what it needs;
- how to find the tank sensor's height from the tank's data sheet;
- installation through the Marketplace and by hand;
- each config and options field;
- each entity;
- a short explanation of the model, linking to `docs/model.md`;
- how to tune the usable fraction, thermocline width and other-draws share, with the backtest;
- example dashboard YAML using stock cards;
- its known limitations.

#### Scenario: New user
- **WHEN** a user with a tank sensor, a water meter and a heat pump energy counter reads the README
- **THEN** they can install it, set it up and tell which option to change when the shower runs cold earlier than
  predicted

### Requirement: Model documentation
`docs/README.md` SHALL be the entry point to the docs. `docs/model.md` SHALL give:
- every formula with its units;
- the reason for each charge rule, sensor bound and default value;
- how draws are classified;
- the backtest script's usage.

It SHALL contain no installation-specific entity IDs.

#### Scenario: Formula lookup
- **WHEN** a reader wants to know how the remaining litres are computed
- **THEN** `docs/model.md` gives the formula, the meaning of each symbol and its unit

### Requirement: One lint and test entry point
`scripts/lint.py` SHALL be the single local check. It uses only the Python standard library and runs pinned tools:
- ruff check and format with Home Assistant core's rule set;
- a Markdown check (line length 120, LF endings, final newline);
- codespell and yamllint;
- the pytest suite.

It SHALL exit 0 when clean, 1 on findings and 2 when a tool cannot run, and `--fix` SHALL apply the ruff and
Markdown fixes first.

#### Scenario: Markdown with CRLF
- **WHEN** a Markdown file has CRLF line endings
- **THEN** `python scripts/lint.py` exits 1 naming the file, and `python scripts/lint.py --fix` repairs it

### Requirement: Quality scale
The integration SHALL keep a `quality_scale.yaml` that records each Home Assistant Integration Quality Scale rule as
done, todo or exempt (with a reason). The first release SHALL meet every Silver rule that applies, plus the Gold
rules for diagnostics, entity and icon translations, entity categories, device classes and reconfiguration (a
reconfigure step in the config flow).

#### Scenario: Release check
- **WHEN** version 0.1.0 is tagged
- **THEN** `quality_scale.yaml` has no applicable Bronze or Silver rule marked todo, the quality scale test finds
  every rule of hassfest's rule list with a valid status, and hassfest passes

### Requirement: Automated checks
GitHub Actions SHALL run hassfest, the Marketplace validation, `python scripts/lint.py` and its `--card` checks on every
push and pull request.

#### Scenario: Pull request with a lint error
- **WHEN** a pull request introduces a ruff error
- **THEN** the checks fail

#### Scenario: Pull request with an outdated card build
- **WHEN** a pull request changes the card's source but not the committed build
- **THEN** the checks fail

### Requirement: No installation-specific data in tracked files
Tracked code, tests, fixtures, examples and docs SHALL NOT contain entity IDs, device serials, hostnames or
dashboard IDs of a real installation. Fixtures SHALL use made-up entity IDs.

#### Scenario: Fixture from real history
- **WHEN** a replay fixture is built from a real shower
- **THEN** its entity IDs are replaced with made-up ones such as `sensor.tank_temperature` before it is committed

#### Scenario: Unknown entity ID in a fixture
- **WHEN** a JSON fixture holds an entity ID that is not one of the made-up IDs listed in the tests, among its entities
  or, for the usual domains of a tank or heater, elsewhere in its text
- **THEN** the test suite fails and names the fixture and the entity ID

### Requirement: Card in the download
The integration's folder SHALL hold the built dashboard card in its `frontend/` folder, so that installing the
integration needs no build step, no JavaScript tools and no further download.

#### Scenario: Installed through the Marketplace or by hand
- **WHEN** a user installs the integration through the Marketplace, or copies its folder by hand and restarts Home
  Assistant, then adds a tank and reloads the page
- **THEN** the card is available, with nothing else to build or download

### Requirement: Card checks
`python scripts/lint.py --card` SHALL also run the dashboard card's checks (types, lint, format and tests), build the
card and compare the build with the committed one, with the exit codes of the other checks. Only this option SHALL need
bun and Node.js, and the card's packages SHALL be pinned by a lock file.

#### Scenario: Card source changed without a new build
- **WHEN** the card's source changes and the committed card is not rebuilt
- **THEN** `python scripts/lint.py --card` exits 1 and says how to rebuild it

#### Scenario: No bun or Node.js
- **WHEN** bun or Node.js is not installed
- **THEN** `python scripts/lint.py` runs all its other checks as before, and with `--card` it exits 2

### Requirement: README explains the card
The README SHALL cover the dashboard card: what it shows, how to add it, each of its options, why its bar is an estimate
and when that bar restarts, and what to do for dashboards cast to a screen.

#### Scenario: Adding the card
- **WHEN** a user reads the README to put the tank on a dashboard
- **THEN** they find how to add the card and what each option does
