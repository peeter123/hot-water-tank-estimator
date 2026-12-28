# Proposal

## Why

The integration knows how the hot and cold water lie in the tank, but shows it as separate numbers, and the tank sensor
alone says little: it keeps reading hot until the cold layer reaches it. A card that draws the tank makes the estimate
readable at a glance, and shipping it with the integration means one install, no resource to add by hand, and a card
that always matches the integration's version.

### Existing cards checked (2026-12-26)

- **Puffer Card** (giorgioparri/puffer-card): draws a stratified buffer tank from up to three temperature sensors. This
  integration is for tanks with one sensor, whose layers come from the model, so it does not fit.
- **Reclaim Tank Insights** (r5e/ha-reclaim-tank-insights): draws hot, transition and cold layers, but is tied to the
  Reclaim Energy integration, has its own model and needs button-card and apexcharts-card.
- **water-heater-card** (rsnodgrass/water-heater-card): shows a `water_heater` entity, without layers.

## What Changes

- **New card `custom:hot-water-tank-card`**, read-only, with settings for the tank's device, the layout, the heater, the
  effect while heating, the water pipes, the limit for the low warning and the three water colours. `full`, the default,
  is drawn below; `compact` shows only the tank and the shower minutes, for an overview.

  ```text
           +--------------+ --> tap       18 min of shower
    57 C   |##############|               138 L shower water
           |##############|               80 L hot water
  sensor o |++++++++++++++|
           |..............|               Heating
           |..(coil)......|
    12 C   +--------------+ <-- cold
    Estimated Heat Distribution      Since 13:05
    [ left ######## | showers ##### | other ## | loss # ]  kWh
  ```

  - **Tank:** the hot layer at the charged temperature, the thermocline and the cold layer, with the tank sensor at its
    configured height. The hot part is the hot water remaining; the share that is never drawn hot is cold water at the
    bottom.
  - **Heater:** drawn as a coil (the default) or as an electric element, always low in the tank. It changes only the
    drawing.
  - **Activity:** the heater lights up during a heating run, and the outlet flows while shower water is drawn. Other
    draws are not animated, because the house meter cannot tell whether they are hot. Motion stops when the browser asks
    for reduced motion.
  - **Figures:** shower minutes, shower water and hot water remaining. Tapping a figure opens its entity.
  - **Bar:** the heat left in the hot water, and the estimated heat that left the tank since the last charge, split into
    showers, other draws and standing loss, in the tank's colours.
  - **Honesty:** only the sensor marker is shown as measured, and the bar is named an estimate. An unavailable
    tank sensor or a model without values yet has its own look instead of a drawn guess.
  - **Editor and picker:** a visual editor, and an entry in the card picker with a preview.
- **The integration serves and loads the card.** The bundled JavaScript file is in the integration folder, and the
  integration loads it in the frontend with a fingerprint of the file in its URL, so an update is not hidden by the
  browser cache.
- **The integration gives the card its data.** The card needs values that no entity has: the tank volume, the heating
  state, the layer boundaries and the energy sums since the last charge.
- **A card toolchain in this repository:** TypeScript and Lit, bundled by Vite into one file, with the same lint and
  test setup as the author's other cards. The bundle is committed, because HACS installs the repository's files as
  they are. CI rebuilds it and fails when the committed file differs.
- **Docs:** a card section in the README, the drawing's formulas in `docs/model.md` and the toolchain in
  `docs/development.md`.
- The version goes up one minor step. Tagging and releasing are not part of this change.

## Decisions

All decided by the user on 2026-12-26. The reasons and the alternatives are in `design.md`.

1. One card with two layouts: `full` for a heating dashboard and `compact` (tank and shower minutes only) for an
   overview.
2. The card gets its data from a WebSocket subscription of the integration.
3. The integration loads the card in the frontend itself and leaves the user's dashboard resources alone.
4. The bar shows the heat left and the estimated heat use since the last charge.
5. Heat below the hot layer is drawn as a mixed zone of one temperature above the heater, with its kWh as text.
6. The option `heater` chooses the drawing: `coil` or `element`. A heat pump boiler uses `coil`.
7. The cold, medium and hot colours are options. The defaults are blue at 15 C, amber at 38 C and red at 60 C,
   with a yellow in between for lukewarm water.
8. The coil shows the flow and return temperature as a gradient when they are known, else the medium colour.
9. A flow runs through the coil during a heating run, and the option `heating_effect` chooses how the warmth in the
   water is shown: `waves` (the default), `patches`, `halo` or `none`.
10. The option `pipes` chooses `straight` (the default) or `bent` water pipes.
11. The hot part of the drawing is the hot water remaining. The unusable share is cold water at the bottom, below the
    heater, and there is no mark for 0 L.
12. The bar uses the tank's colours, and the layers have no "estimate" label.
13. During a heating run the water above the heater warms evenly in the drawing, and becomes hot water at the end.
14. The heater is lit dimly, with "Heat Recovery", while heat comes in outside a run.
15. The minutes show their range, and turn amber and red below a limit (`low_minutes`, 10 by default).

## Capabilities

### New Capabilities

- `tank-card`: what the card shows and how it maps the model to the drawing, its configuration and editor, its states
  without data, the data the integration gives it, and how the integration serves and loads it.

### Modified Capabilities

- `packaging`: new requirements for the built card in the download, the card's checks and its README section;
  "Automated checks" also runs the card's checks.

The `tank-model` requirements do not change: the card shows the existing estimate.

## Impact

- **Code:** new `frontend/` folder (card source, tests and preview page); the bundle in
  `custom_components/hot_water_tank_estimator/frontend/`; new Python for serving the card and its data; read-only
  additions to `model.py` for the layer boundaries and the energy sums in kWh; `manifest.json`.
- **Dependencies:** bun and Node.js for whoever changes the card. Users of the integration need nothing new. Lit is
  bundled, so its licence notice ships with the file.
- **Existing users:** entities, options and stored state stay as they are. The card appears in the picker after the
  update and a restart, and nobody has to use it.
- **Live Home Assistant** (each step needs the user's explicit authorization):

  | Change | Verification | Rollback |
  |---|---|---|
  | Deploy the integration folder and restart | the entry loads, the entities keep their values, no new log errors | deploy the previous version and restart |
  | Add the card to a dashboard | the figures match the entities at rest, in a heating run and in a shower, in light and dark theme | remove the card |

  The existing hot water tiles and chart stay until the user decides otherwise.

## Out of scope

- **When the tank will be full.** The model has no heater setpoint, so a ready time would be a guess. It needs a new
  source and its own evidence. Follow-up: a backlog item, if wanted.
- **Why heating is paused** (a price block or a schedule). The integration does not know that. An optional entity for a
  status line can be a later change to the card.
- **Dashboards cast to a screen.** Home Assistant's Cast receiver loads only dashboard resources, so the card does not
  appear there by itself. The README gives the manual resource as a workaround. No follow-up is planned.
- **Translations of the card.** Its text is English, like the author's other cards. A follow-up only on request.
- **History in the card.** Home Assistant's own charts cover it. No follow-up is planned.
- **Buttons in the card** ("Hot water ran out" and its undo). The card stays read-only, and the buttons remain entities.
- **Energy remaining and current shower flow sensors.** They stay separate items in `openspec/backlog.md`. The heat left
  in the bar uses the usable energy that the backlog item for the first one recommends.
- **A second heat source or several sensors in the drawing.** This follows the model, see `add-second-heat-source` in
  the backlog.
