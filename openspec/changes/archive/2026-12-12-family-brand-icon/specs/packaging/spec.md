# Spec Delta

## MODIFIED Requirements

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
