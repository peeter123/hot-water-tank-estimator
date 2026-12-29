# Tasks

Read before each group: `AGENTS.md`, `openspec/config.yaml`, `docs/development.md`, this change's proposal and design,
and its spec delta `specs/packaging/spec.md`.

Applies to every group:
- The tests and hassfest run in a container on the Docker engine that plain `docker` reaches, one run at a time.
- Nothing installation-specific enters a tracked file.
- No live Home Assistant step, version bump, tag or release is part of this change.

## 1. Test package, ruff and hassfest at Home Assistant 2026.12.3

- [x] 1.1 Replace both pins in `requirements_test.txt` with `pytest-homeassistant[bluetooth]==2026.12.3` (design
  decision 1), rename the imports in `tests/` and set the two pytest options in `pyproject.toml`.
  Remove `tests/conftest.py` and the requests for `enable_custom_integrations`. Verify: the whole test suite
  passes, the warning about `asyncio_default_fixture_loop_scope` is gone, and `git grep
  pytest_homeassistant_custom_component` finds nothing outside `openspec/changes/archive/` and this change.
- [x] 1.2 Move ruff to 0.17.5 in `scripts/lint.py` and `required-version`, and copy core's rules at the tag 2026.12.3
  with the import aliases (design decision 2). Name the tag in the comments of both files. Verify: `ruff check` and
  `ruff format --check` pass, and a comparison with core's file at the tag shows only the adapted paths and targets.
- [x] 1.3 Make `scripts/hassfest_container.py` find core's hassfest package (design decision 3). Verify: `python
  scripts/lint.py --hassfest` rebuilds the volume, prints `homeassistant 2026.12.3` and reports 0 invalid
  integrations; a second run does not rebuild.
- [x] 1.4 Update the docs: the tool table, its notes on habluetooth and on when to refresh the rules, "hassfest" and
  "Tests" in `docs/development.md`, the test package's name in `AGENTS.md` and `openspec/config.yaml`. Remove the
  backlog item "Move the test package and the ruff copy to the target Home Assistant tag". Verify: `git grep` finds no
  `0.17.3`, `0.13.375`, `2026.10.4` or `pytest-homeassistant-custom-component` in these files, apart from the backlog
  item that group 2 removes, and `python scripts/lint.py` passes.

## 2. Marketplace instead of HACS

- [x] 2.1 Add the categories to the manifest (design decision 4). Verify: `tests/test_manifest.py` checks the exact
  list and the key order, and `python scripts/lint.py --hassfest` passes without a manifest warning.
- [x] 2.2 Set the minimum version 2026.11.0 in `hacs.json` and the README (design decision 5). Verify: a test checks
  the version in `hacs.json` and that the README names 2026.11.
- [x] 2.3 Replace HACS with the Marketplace (design decision 6): the README's "Installation" and "Removal",
  `docs/development.md`, `AGENTS.md`, `openspec/config.yaml`, the comment in `quality_scale.yaml`, the docstrings in
  `tests/test_manifest.py`, and the job in `.github/workflows/validate.yml`. Say once in `docs/development.md` why
  `hacs.json` and `hacs/action` keep their names. Remove the backlog item "Manifest categories, after the next Home
  Assistant release", and add the Marketplace's exclude markers for the install steps to the README rewrite item.
  Verify: `git grep -in hacs` outside `openspec/` finds only those two names, and `check-jsonschema` accepts the
  workflow.
- [x] 2.4 User review: the user compares the README's install and removal steps with the Marketplace in their Home
  Assistant, without changing anything there. Record the decision with its date here. Verify: the names of the menus
  and buttons in the README are those of the interface, and `python scripts/lint.py --hassfest` passes.
  User decision on 2026-12-28: the names and the wording are fine as written.

## 3. Guard tests

- [x] 3.1 Add the test for the fixtures' entity IDs (design decision 7). Verify: it passes, and it fails and names the
  fixture and the ID when one ID in a copy of a fixture is changed.
- [x] 3.2 Add the test for a Markdown file with CRLF line endings (design decision 7). Verify: it covers the scenario
  "Markdown with CRLF" of the packaging spec, both the finding and the repair.
- [x] 3.3 Describe both tests under "Tests" in `docs/development.md` and remove the backlog item "Small follow-ups
  from the whole-change review of add-hot-water-estimator". Verify: `python scripts/lint.py --card --hassfest` passes.

## 4. Check on GitHub

- [x] 4.1 **Requires the user's explicit authorization** (the push): after the push, check the CI run. Verify: all
  jobs are green, the job "Marketplace validation" gives no warning about categories, and the date is noted here.
  Green on 2026-12-29 at b31e0c3: lint and test (760 passed), dashboard card, hassfest and Marketplace validation (all
  10 checks passed, no warning about categories).

## Workflow follow-up

- Whole-change Opus review, then sync the packaging spec delta and archive the change.
- At the sync, replace HACS by hand in the Purpose of `openspec/specs/packaging/spec.md` and in the title of its
  scenario "Installed through HACS or by hand": a delta can change neither.
