# Proposal

## Why

The author's integrations should look like one family. `heatpump-efficiency-integration` already has its icon: a white
line drawing on a coloured rounded tile, drawn by a standard-library script and guarded by a redraw test. This
integration still has a coloured tank drawing built from two Material Design Icons glyphs, which reads as a thin
pill at the 40 to 48 px the integrations page uses, and its generator needs pillow and svg.path. The backlog item
"Brand icon in the style of heatpump-efficiency-integration" (added 2026-12-09) asked for the switch. The design was
settled in an explore session on 2026-12-12 from four rounds of mockups (design "r4-b").

## What Changes

- New brand icon. A white tank on a deep orange (#D84315) rounded tile, with the same tile shape, corner radius,
  line width and anti-aliasing as the efficiency icon. The tank has a white outline. Its lower part (cold water) is
  filled white, flush with the outline. Its upper part (hot water) stays in the tile colour and holds a white drop.
  Two pipes run under the tank.
- `scripts/brand.py` is rewritten to draw the icon from geometry with the Python standard library only (signed
  distance functions, own PNG writer). It writes `icon.png` (256 px) and `icon@2x.png` (512 px) and nothing else.
- **BREAKING (brand files):** the brand folder shrinks from eight files to two. Six tracked files are deleted:
  - `brand/logo.png`
  - `brand/logo@2x.png`
  - `brand/dark_icon.png`
  - `brand/dark_icon@2x.png`
  - `brand/dark_logo.png`
  - `brand/dark_logo@2x.png`

  Home Assistant's brand view serves `icon.png` in their place. A white glyph on a solid tile reads on light and
  dark themes alike.
- New `tests/test_brand.py`, in the style of the efficiency repository's test:
  - the brand folder holds only the two icons;
  - size, tile and glyph pixel checks;
  - the committed icon equals a fresh drawing within one level;
  - coverage, compositing and PNG round-trip unit tests.
- `LICENSE-MDI` is deleted, together with the MDI credit in the README's License section and the script docstring,
  because no Material Design Icons artwork remains in the images. The `mdi:` icon names in `icons.json` are
  references that the Home Assistant frontend resolves, not shipped artwork, so they need no licence file.
- Docs follow the change:
  - "Brand images" in `docs/development.md` (the pillow and svg.path pins go);
  - the `brands` comment in `quality_scale.yaml`;
  - the packaging spec;
  - the backlog item is removed.
- The version goes up one minor step, from 0.2.0 to 0.3.0, in the manifest, `pyproject.toml` and the manifest test.
  Tagging and releasing are not part of this change.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `packaging`: the "Own brand images" requirement changes from icon, logo and dark variants to two icon files drawn
  by a standard-library script and checked by a redraw test, in the family style.

## Impact

- Code: `scripts/brand.py` (rewritten); `custom_components/hot_water_tank_estimator/brand/` (two files redrawn,
  six deleted). No integration Python changes, so the entities, the model and the config flow are untouched.
- Tests: new `tests/test_brand.py`, standard library and pytest only.
- Dependencies: the brand script no longer needs pillow or svg.path, or a downloaded `@mdi/svg` package.
- Files deleted: `LICENSE-MDI` and the six brand files listed above.
- Docs: `README.md` (License section), `docs/development.md` (Brand images), `quality_scale.yaml` (`brands`
  comment), `openspec/backlog.md` (item removed).
- Live Home Assistant:
  - The only live change is a deploy of the integration folder, which carries the new brand images. It needs the
    user's explicit authorization.
  - No restart is needed for images, but a stale `dark_*` or `logo*` file left on the host would still be served
    for dark mode or logos, so the live brand folder is checked after the deploy.
  - Verification: the integrations page and the integration's own page show the new tile in light and dark theme,
    and the brand API returns the new icon for `logo.png` and `dark_icon.png`.
  - Rollback: deploy the integration folder as it was before this change again, from master.

## Out of scope

- Entity icons in `icons.json`: unchanged, they stay `mdi:` names. No follow-up change is planned.
- A shared family palette or a shared brand script across the author's repositories. Each repository keeps its own
  script. A family style note, if wanted, belongs in the author's private notes, not in this public repository.
- A landscape logo with a wordmark. If one is wanted later, it would be a separate change that adds `logo.png`
  again.
