# Spec Delta

## RENAMED Requirements

- FROM: `### Requirement: Installable through HACS`
- TO: `### Requirement: Installable through the Marketplace`

## MODIFIED Requirements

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

#### Scenario: Installed through HACS or by hand
- **WHEN** a user installs the integration through the Marketplace, or copies its folder by hand and restarts Home
  Assistant, then adds a tank and reloads the page
- **THEN** the card is available, with nothing else to build or download
