# Spec Delta

## ADDED Requirements

### Requirement: Card in the download
The integration's folder SHALL hold the built dashboard card in its `frontend/` folder, so that installing the
integration needs no build step, no JavaScript tools and no further download.

#### Scenario: Installed through HACS or by hand
- **WHEN** a user downloads the integration through HACS or copies its folder by hand
- **THEN** the card works after a restart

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

## MODIFIED Requirements

### Requirement: Automated checks
GitHub Actions SHALL run hassfest, HACS validation, `python scripts/lint.py` and its `--card` checks on every push and
pull request.

#### Scenario: Pull request with a lint error
- **WHEN** a pull request introduces a ruff error
- **THEN** the checks fail

#### Scenario: Pull request with an outdated card build
- **WHEN** a pull request changes the card's source but not the committed build
- **THEN** the checks fail
