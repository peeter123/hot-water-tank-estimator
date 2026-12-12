# Design

## Context

- **Current generator.** `scripts/brand.py` draws a coloured tank at 2048 px with pillow, cuts the heat waves and the
  pipes out of two MDI glyphs with svg.path, and writes eight PNG files: icon and logo at 256 and 512 px, each with
  a `dark_` variant.
- **Reference.** The family reference is `heatpump-efficiency-integration`'s `scripts/brand.py` and
  `tests/test_brand.py`.
  - The script places shapes in a 256 by 256 grid of design units.
  - It rasterises each shape from a signed distance function, with one pixel of anti-aliasing:
    `coverage = clamp(0.5 - d * size / 256, 0, 1)`, where `d` is in design units and `size` in pixels.
  - It mixes white over the tile colour by the glyph coverage, takes alpha from the tile coverage alone, and writes
    the PNG with `zlib` and `struct`.
  - Its test redraws the 256 px icon and compares it with the committed file.
- **Fallbacks.** Home Assistant core's brand view (`homeassistant/components/brands/const.py`, `IMAGE_FALLBACKS`,
  read at core 2026.10.4, the version the hassfest volume holds) resolves a missing image through fallback chains
  that mirror the brands CDN build. For example:
  - `logo.png` falls back to `icon.png`;
  - `dark_icon.png` falls back to `icon.png`;
  - `dark_logo@2x.png` falls back to `dark_icon@2x.png`, `logo@2x.png`, `logo.png` and then `icon.png`.

  A brand folder with only `icon.png` and `icon@2x.png` therefore never shows the placeholder. The efficiency
  integration has shipped exactly those two files since its first release.
- **Mockups.** The glyph was chosen on 2026-12-12 from four rounds of throwaway mockups, each rendered at 256, 128,
  48 and 32 px on light and dark backgrounds, next to the efficiency icon.

## Goals / Non-Goals

**Goals:**

- The same tile, line width, rasteriser and test approach as the efficiency integration, so the two read as one
  family.
- A glyph that stays legible at 32 to 48 px: a solid white lower part and a white drop carry the icon when the
  outline and pipes blur.
- A generator with no third-party packages and no downloaded artwork.

**Non-Goals:**

- Sharing code with the efficiency repository. Each public repository stays self-contained, so the rasteriser and
  PNG writer are rewritten here, not imported.
- Pixel-identical output across Python versions beyond the test's one-level tolerance.

## Decisions

### Geometry (design units, 256 by 256 grid, y down)

Boxes are given as centre x, centre y, half width, half height and corner radius.

| Shape         | Value                                                                | Reason                                                                                                                         |
| ------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Tile          | box (128, 128, 128, 128, 56), colour #D84315                         | Same box and radius as the efficiency tile. The colour is Material deep orange 800: it reads as hot water, white stays legible on it, and it is far from the efficiency green. |
| Line width    | 12                                                                   | Same as the efficiency icon.                                                                                                   |
| Tank outline  | box (128, 119, 58, 72, 40), stroked 12 wide on its edge              | 116 wide by 144 tall (outer edge x 64..192, y 41..197). Taller than wide, so it reads as a standing tank: a square tank read as a pot in mockup round 2. Radius 40 keeps the rounded cylinder ends. |
| Split         | y = 131                                                              | The cold part is the tank box below y 131. That leaves 78 of the 132 inner units (59 %) for the hot part, enough room for the drop with about 10 units of margin above and below. |
| Cold fill     | inside the tank box and below the split, white, flush with the outline | Flush, not inset: an inset block read as a window (a tram front) in mockup round 1. White at the bottom keeps the tile colour as "hot" above it. |
| Drop          | circle centre (128, 101), radius 19, joined to its tangent triangle from the apex (128, 63) | The apex sits 2 radii above the centre, so the drop's half angle is 30 degrees. It spans y 63..120 inside the hot part (inner top edge 53, split 131). Radius 19 is the largest that fits. A radius of 14 shrank to a dot at 48 px in round 2. |
| Pipes         | two capsules 12 wide each: (106, 195) to (106, 209) to (86, 209), mirrored at x 150 to 170 | They go down from the tank, then outward, like the pipes of a wall-mounted tank. Their bottom edge at y 215 leaves a 41 unit margin, equal to the 41 unit margin above the outline, so the glyph is centred vertically. |

The whole glyph was moved 3 units down from the round 4 mockup, to make the top and bottom margins equal.

### Compositing

`white = max(outline, cold, drop, pipes)` (coverages), then `rgb = tile + (255 - tile) * white` per channel, and
`alpha = 255 * tile coverage`. This is the efficiency formula without its cutout term, because nothing here is cut
out of another white shape. Pixels are written non-premultiplied, as in the efficiency script.

### Drop distance

The drop is the union of a circle and the triangle formed by the apex and the circle's two tangent points,
`centre + r * (+-cos 30 deg, -sin 30 deg)`. Its signed distance is the minimum of the circle's distance and an exact
polygon distance (edge distances, with the sign from a crossing count). The script uses the kite apex, tangent point,
centre, tangent point as that polygon: it covers the same shape, because the centre (y 101) lies below the tangent
chord (y 91.5), so the extra part is inside the circle. The result is exact outside the drop, which is all the
one-pixel anti-aliasing needs. The approximate cone used in mockup round 2 clipped the apex, so an exact distance is
required.

### Files

The script writes `icon.png` (256 px) and `icon@2x.png` (512 px) only.

- **Logo and dark variants dropped.** Without them, the brand view falls back to the icon (see Context). A white
  glyph on a solid tile works on both themes, so a `dark_` variant would be identical.
- **Alternative considered:** writing `logo*.png` as copies of the icon, as the old script did. This was rejected
  because it adds four identical files and the fallback already serves the icon for them.

### Licence

No MDI path data remains. `LICENSE-MDI`, the README credit paragraph and the docstring credit go. The `mdi:` names
in `icons.json` are references the frontend resolves, not shipped artwork.

### Test (`tests/test_brand.py`)

The test follows the efficiency test's structure.

- **Brand folder:** the folder holds exactly `icon.png` and `icon@2x.png`.
- **PNG reader:** a small reader that checks the signature, the CRCs, IHDR (8-bit RGBA, no interlace) and filter
  type 0.
- **Probe pixels per size** (design-unit coordinates, scaled):
  - corner (0, 0) is transparent;
  - (128, 20) is the opaque tile colour;
  - (90, 100), in the hot part beside the drop, is the opaque tile colour;
  - (128, 101), at the drop centre, is opaque white;
  - (128, 160), in the cold part, is opaque white;
  - (128, 205), between the pipes, is the opaque tile colour.
- **Redraw:** the 256 px drawing equals the committed `icon.png` within one level per channel. `icon@2x.png` is
  guarded by the probe pixels only, as in the efficiency test. A 512 px redraw would take about four times as long,
  and the script always writes both files in one run (review decision 2026-12-12).
- **Unit tests:** coverage at the edge, its clamping and its scaling with size; compositing (alpha from the tile
  only, white over the tile); the drop distance is negative at its centre and positive just above the apex; a PNG
  round trip; a corrupt CRC is rejected.

It loads the script by path with `importlib`, like `tests/test_backtest.py`.

## Risks / Trade-offs

- **[Risk]** The deploy copies new files but leaves the old `dark_*` and `logo*` files on the live host. The brand
  view would then serve the old tank in dark mode and as the logo.
  - **Mitigation:** after the deploy, the live brand folder and the brand API responses are checked. Stale files
    are removed only with the user's authorization.
- **[Risk]** The browser or Home Assistant caches the old images, so the live check looks wrong.
  - **Mitigation:** check with a hard reload. The brand API sets its own cache headers, so a new browser session
    confirms the result.
- **[Trade-off]** For `logo@2x.png` and `dark_logo@2x.png` the brand view's chains end at `logo.png` and then
  `icon.png`, so they serve the 256 px icon, not `icon@2x.png`. The logo slots in the UI are small, so this is
  accepted.
- **[Trade-off]** The drop becomes a dot at 32 px. The white lower part still carries the icon at that size, as
  mockup rounds 3 and 4 showed.

## Migration Plan

1. Merge the code and the image changes. Nothing in the integration's Python changes.
2. With the user's authorization, deploy the integration folder with the deploy script, check the live brand
   folder for stale files, and check the icon in light and dark theme.
3. Rollback: on master, restore the integration folder as it was before this change (commit `d222110`) or revert
   the change, and deploy it. The old eight files and version 0.2.0 come back and nothing else changes.
