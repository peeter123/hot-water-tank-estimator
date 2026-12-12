# Tasks

Read these before each group:

- `AGENTS.md`, `openspec/config.yaml` and `docs/development.md`;
- this change's proposal and design;
- its spec delta `specs/packaging/spec.md`, and the "Own brand images" requirement it modifies in
  `openspec/specs/packaging/spec.md`.

The family reference is the public repository github.com/peeter123/ha-heatpump-efficiency. Read its
`scripts/brand.py` and `tests/test_brand.py` for the approach. Write the code here from the design. Each repository is
self-contained and neither imports the other. The generic helpers (distance functions, coverage, PNG writer and
reader) may follow the reference closely: both repositories are MIT-licensed and by the same author (review decision
2026-12-12).

Applies to every group:

- Nothing installation-specific enters a tracked file. Live results go to `private/installation.md`.
- Never read or print `%USERPROFILE%\.ha_token`.
- Live Home Assistant steps run only in the tasks that name them. They run after the user authorizes them in the
  session, through the config workspace's `scripts/deploy.ps1` (path in `private/installation.md`) or the
  home-assistant MCP server.
- Delete tracked files with `git rm` by explicit path, never with a wildcard.

## 1. Family brand icon, generator and test

- [x] 1.1 Rewrite `scripts/brand.py` with the Python standard library only, following the design:
  - the 256 unit grid, the signed-distance shapes (tile, tank outline, cold fill below the split, exact drop, pipes)
    and the compositing formula;
  - the PNG writer;
  - usage `python scripts/brand.py [output-folder]`, defaulting to the integration's `brand/` folder;
  - a docstring with no MDI credit.

  Verify: `python scripts/brand.py <scratch folder>` writes only `icon.png` and `icon@2x.png` there, without any
  installed package, and `python scripts/lint.py` reports nothing for the script.
- [x] 1.2 Regenerate the brand folder:
  - run `python scripts/brand.py` to rewrite `icon.png` and `icon@2x.png`;
  - `git rm` exactly `custom_components/hot_water_tank_estimator/brand/logo.png`, `brand/logo@2x.png`,
    `brand/dark_icon.png`, `brand/dark_icon@2x.png`, `brand/dark_logo.png` and `brand/dark_logo@2x.png`.

  Verify: `git status` shows those six deletions and two modified icons, and nothing else in `brand/`.
- [x] 1.3 Add `tests/test_brand.py` as the design's "Test" section lists:
  - brand folder contents;
  - the PNG reader;
  - the six probe pixels at 256 and 512 px;
  - the redraw comparison within one level;
  - coverage, compositing and drop-distance unit tests;
  - the PNG round trip and the corrupt CRC.

  Load the script by path as `tests/test_backtest.py` does. Verify: the new tests pass. Then change one geometry
  constant locally without regenerating, confirm that the redraw test fails, and revert the change.
- [x] 1.4 User review: show the user the regenerated `icon@2x.png` and a 48 px rendering next to the efficiency
  icon, on light and dark backgrounds. Record the user's approval or requested tweaks, with the date, in this task.
  Apply any tweak in 1.1 and repeat 1.2 and 1.3 before going on.
  - 2026-12-12: approved as generated (256, 128, 48 and 32 px on light and dark, next to the efficiency icon). No
    tweaks.
- [x] 1.5 Remove the MDI licence:
  - `git rm LICENSE-MDI`;
  - in `README.md`'s License section, replace the MDI paragraph with one sentence that `scripts/brand.py` draws the
    brand icon from its own geometry, under the repository's MIT licence.

  Verify: `git grep -n -i -E "LICENSE-MDI|Pictogrammers|svg\.path|pillow"` finds nothing outside `openspec/` and
  `private/`.
- [x] 1.6 Update the docs that describe the brand images:
  - **"Brand images" in `docs/development.md`:** two files, a white tank on a deep orange tile, the standard library
    only, `python scripts/brand.py [output-folder]`, and the redraw test. Remove the pillow and svg.path pins.
  - **The `brands` comment in `quality_scale.yaml`:** the folder holds `icon.png` and `icon@2x.png`, drawn by
    `scripts/brand.py`, and Home Assistant falls back to the icon for the logo and dark names.
  - **`openspec/backlog.md`:** remove the item "Brand icon in the style of heatpump-efficiency-integration".

  Verify: `python scripts/lint.py` passes (ruff, Markdown, codespell, yamllint, all tests, including
  `tests/test_quality_scale.py` and `tests/test_readme.py`).

## 2. Live rollout and check

- [x] 2.1 Live, requires the user's explicit authorization: run the deploy script with `-Status` first. Record
  which brand files differ and whether the old `logo*` and `dark_*` files are reported as only on the host. Then
  deploy the integration folder. No restart is needed (no Python change). Verify: the script reports the two icons
  uploaded and nothing outside the integration.
- [x] 2.2 Live, requires the user's explicit authorization if anything is removed: check the live
  `/config/custom_components/hot_water_tank_estimator/brand/` folder. If any of the six old files is still there,
  ask the user, then remove exactly those files. Verify: the live folder lists only `icon.png` and `icon@2x.png`.
- [x] 2.3 Live check, read-only: open Settings, Devices and services, and the integration's own page, in light and
  in dark theme, after a hard reload. Through the brand API, also request `icon.png`, `logo.png` and
  `dark_icon.png` with `placeholder=no`. Verify: all three return the new orange tile and the UI shows it in both
  themes. Record the date, time and result in `private/installation.md`.
- [x] 2.4 User review: the user confirms the live icon in both themes. Record the decision with its date in this
  task. Rollback if rejected: redeploy the previous commit's integration folder (task 2.1 steps) and record it in
  `private/installation.md`.
  - 2026-12-12: approved. The user confirmed the new icon on Settings, Devices and services and on the
    integration's own page, in light and dark theme, after a hard reload. No rollback.

## 3. Version bump

- [x] 3.1 Bump the version by one minor step, from 0.2.0 to 0.3.0 (user decision 2026-12-12), in
  `custom_components/hot_water_tank_estimator/manifest.json`, `pyproject.toml` and the expected version in
  `tests/test_manifest.py`. No tag and no release: those need the user's separate authorization. Verify:
  `git grep -n "0\.2\.0"` finds only historical references (the previous-release fixture note in
  `docs/development.md`, the v0.2.0 fixture docstrings and comments in `tests/test_model.py` and
  `tests/test_calibration.py`, and `openspec/`), and `python scripts/lint.py` passes.

## Workflow follow-up

- Whole-change Opus review, then sync the packaging spec delta and archive the change.
