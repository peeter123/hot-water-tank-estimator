# tank-card Specification

## Purpose

Describes the dashboard card that ships with the integration: what it shows of the tank, how it is configured, how it
behaves without data, and how the integration serves it and gives it its data.

## Requirements

### Requirement: Card available with the integration
The integration SHALL make the card `custom:hot-water-tank-card` available on every dashboard shown in Home Assistant's
frontend, without the user adding a dashboard resource. It SHALL NOT change the user's list of dashboard resources. The
integration SHALL keep working when the frontend is not set up or the card's file cannot be read.

#### Scenario: First use
- **WHEN** a user installs the integration, restarts Home Assistant, adds a tank and reloads the page
- **THEN** the card picker lists the card with a preview, and the dashboard resources are the same as before

#### Scenario: Update
- **WHEN** a new version with a changed card is installed and Home Assistant has restarted
  and finished starting
- **THEN** the address of the card's file differs from the one before, so a page load gets the new card and not a cached
  one, at the latest the second load when Home Assistant's frontend first serves the page from its own cache

#### Scenario: Card file missing
- **WHEN** the card's file is not in the integration folder
- **THEN** the tank and its entities are set up as usual, and the log holds one warning

#### Scenario: Loaded twice
- **WHEN** the user has also added the card's file as a dashboard resource
- **THEN** the card works and is in the card picker once

### Requirement: Card configuration
The card SHALL have these options: `device_id`, the tank's device; `layout`, which is `full` (the default) or `compact`;
`heater`, which is `coil` (the default) or `element`; and `pipes`, which is `straight` (the default) or `bent`. An
unknown layout, heater or pipes value SHALL give a configuration error that names the option.

#### Scenario: Added from the picker
- **WHEN** a user with one tank adds the card from the card picker
- **THEN** the card is configured with that tank and shows its values in the full layout

#### Scenario: Two tanks
- **WHEN** two cards have the devices of two different tanks
- **THEN** each card shows the values of its own tank

#### Scenario: No device chosen
- **WHEN** the configuration has no device
- **THEN** the card shows sample values and says that they are sample values

#### Scenario: Wrong layout
- **WHEN** the configuration has `layout: small`
- **THEN** Home Assistant shows an error that names `layout` and the two valid values

#### Scenario: Wrong heater
- **WHEN** the configuration has `heater: gas`
- **THEN** Home Assistant shows an error that names `heater` and the two valid values

### Requirement: Visual editor
Every option of the card SHALL be editable in the visual editor, which SHALL offer only devices of this integration. The
editor SHALL hide the fields for the heater and the heating effect while the layout is `compact`, and SHALL keep their
values.

#### Scenario: Choosing a tank
- **WHEN** the user opens the device field in a home with two tanks and other devices
- **THEN** the field lists the two tanks only

#### Scenario: Heater field in the compact layout
- **WHEN** a card has `heater: element` and the user chooses the compact layout in the editor, and later the full layout
- **THEN** the heater field is hidden while the layout is `compact`, the configuration keeps `heater: element`, and the
  field shows Element again in the full layout

### Requirement: Colour options
The card SHALL colour water by its temperature with three colours, for 15 C, 38 C and 60 C, and blend between them,
from cold to medium through a yellow for 25 C that follows the medium colour. The
option `colors` SHALL set each of them (`cold`, `medium` and `hot`), also in the visual editor; a colour that is not set
SHALL keep its default: blue, amber and red.

#### Scenario: Own medium colour
- **WHEN** the configuration sets only `colors.medium`
- **THEN** water at 38 C has that colour, and water at 10 C and 60 C has the default blue and red

#### Scenario: Lukewarm water
- **WHEN** the colours are the defaults and water is at 25 C
- **THEN** it is drawn in a clear yellow, and water up to 15 C in the default blue

#### Scenario: Low charge
- **WHEN** the tank is charged to 45 C
- **THEN** the hot layer has a colour between the medium and the hot colour

### Requirement: Heat recovery
While heat outside a heating run comes into the tank, the full layout SHALL light the heater dimly and say "Heat
Recovery", without the flow and return temperatures. This SHALL end 15 minutes after the last such heat, or when a run
starts.

#### Scenario: Heat pump heats the house and the tank
- **WHEN** no run is active and the energy counter rose 5 minutes ago with "Count heat outside heating runs" on
- **THEN** the heater is lit dimly, and the text says "Heat Recovery"

#### Scenario: Recovery stops
- **WHEN** the counter has not risen for 15 minutes
- **THEN** the heater is drawn as idle, and the text is gone

#### Scenario: Option off
- **WHEN** "Count heat outside heating runs" is off
- **THEN** the card never shows heat recovery

### Requirement: Low hot water warning
Both layouts SHALL show the shower minutes in a warning colour below the option `low_minutes` (10 by default) and in an
alarm colour below half of it. With 0 there SHALL be no warning. A value outside 0 to 60 SHALL give a configuration
error that names the option.

#### Scenario: Low
- **WHEN** `low_minutes` is 10 and 9 minutes are left
- **THEN** the minutes have the warning colour

#### Scenario: Very low
- **WHEN** `low_minutes` is 10 and 4 minutes are left
- **THEN** the minutes have the alarm colour

#### Scenario: Warning off
- **WHEN** `low_minutes` is 0 and 0 minutes are left
- **THEN** the minutes have the normal text colour

### Requirement: Heating effect
During a heating run the full layout SHALL show the warmth in the water as the option `heating_effect` says: `waves`
(the default), thin lines that rise from the heater; `patches`, soft warm patches that rise; `halo`, a slow glow around
the heater; or `none`. Waves and patches SHALL rise to the top of the zone that is being warmed, for as long as the run
lasts. An unknown value SHALL give a configuration error that names the option.

#### Scenario: Start of a run
- **WHEN** a run has just started in a tank with a thin hot layer at the top
- **THEN** the waves rise from the heater and fade at the bottom of the thermocline

#### Scenario: End of a run
- **WHEN** the run has warmed all water above the heater to the charged temperature and is still active
- **THEN** the waves are still shown

#### Scenario: Flow temperature not known
- **WHEN** a heating run is active and the flow temperature is not known, or the heater is an element
- **THEN** the effect is shown from the start to the end of the run, as with a known flow temperature

#### Scenario: Effect off
- **WHEN** the configuration has `heating_effect: none`
- **THEN** the water shows no effect, and the heater is lit as before

#### Scenario: Reduced motion for the effect
- **WHEN** the browser asks for reduced motion during a heating run
- **THEN** waves and patches are not shown, and the halo is shown without a pulse

### Requirement: Water pipes
Both layouts SHALL draw the hot outlet at the top and the cold inlet at the bottom of the tank: with `straight` as short
pipes on the tank's axis, with `bent` as pipes that bend to the right.

#### Scenario: No pipes chosen
- **WHEN** the configuration has no `pipes`
- **THEN** the pipes are short and straight, and the tank is centred between them

#### Scenario: Bent pipes
- **WHEN** the configuration has `pipes: bent` and shower water is being drawn
- **THEN** both pipes bend to the right, and the flow follows the bends

### Requirement: Heater drawing
The full layout SHALL draw the heater in the lower part of the tank: with `coil` a coil with two pipes through the
tank's wall, with `element` a straight rod with a connection box on the outside. The choice SHALL change only the
drawing.

#### Scenario: Electric boiler
- **WHEN** the configuration has `heater: element`
- **THEN** the full layout shows the rod and no coil, and the figures, layers and bar are the same as with `coil`

#### Scenario: No heater chosen
- **WHEN** the configuration has no `heater`
- **THEN** the full layout shows the coil

### Requirement: Tank layers
The card SHALL draw the hot layer at the charged temperature, the cold layer at the cold water temperature and the
thermocline between them, coloured by temperature. Outside a heating run the share of the tank above the middle of the
thermocline SHALL be the hot water remaining, so the unusable share is cold water at the bottom, also right after a
charge.

#### Scenario: Just after a charge
- **WHEN** the tank is charged, the cold fraction is 0 and the usable fraction 0.85
- **THEN** the water is cold up to 10 % of the height and at the charged temperature from 20 %, with the middle of the
  thermocline at 15 %

#### Scenario: Little water used
- **WHEN** the cold fraction is 0.10, the usable fraction 0.85 and the thermocline width 35 %
- **THEN** the thermocline runs from 10 % to 40 % of the height

#### Scenario: Half used tank
- **WHEN** the cold fraction is 0.40, the usable fraction 0.85 and the thermocline width 35 %
- **THEN** the thermocline runs from 37.5 % to 72.5 % of the height, and the 45 % above its middle is the 128 L of hot
  water remaining of a 285 L tank

#### Scenario: Out of hot water
- **WHEN** the cold fraction is equal to or above the usable fraction and there is no heat below the hot layer
- **THEN** the whole tank and the outlet are drawn at the cold water temperature, and hot water remaining shows 0 L

#### Scenario: Usable fraction learned
- **WHEN** the usable fraction in use changes from 0.85 to 0.80 on a charged tank
- **THEN** the middle of the thermocline moves from 15 % to 20 % of the height

### Requirement: Layers during a heating run
During a heating run the card SHALL draw the heat of the run as part of the zone of even temperature above the heater,
and not as a growing hot layer. The figures SHALL stay those of the entities.

#### Scenario: Run in progress
- **WHEN** a run started at a cold fraction of 0.70 and has added 12 K to a 285 L tank with a usable fraction of 0.85, a
  charged temperature of 57 C and cold water at 14 C
- **THEN** the hot layer is as high as at the start of the run, the zone above the heater is at 33.4 C, and hot water
  remaining shows 122 L

#### Scenario: Shower during a run
- **WHEN** shower water is drawn during the run
- **THEN** the hot layer gets smaller, and the zone keeps the heat of the run

#### Scenario: Run ends with a charge
- **WHEN** the run ends and charges the tank
- **THEN** all water above the heater is drawn at the new charged temperature

### Requirement: Temperature labels
The full layout SHALL show the drawn temperature at the top and at the bottom of the tank at all times, named "Top" and
"Bottom".

#### Scenario: Almost empty
- **WHEN** the cold fraction is 0.84, the usable fraction 0.85 and the charged temperature 57 C
- **THEN** the label at the top shows 57 C

#### Scenario: Empty
- **WHEN** no hot water is left, there is no heat below the hot layer and the cold water is at 14 C
- **THEN** both labels show 14 C

#### Scenario: Empty with heat below the hot layer
- **WHEN** no hot water is left and the mixed zone is at 27 C
- **THEN** the label at the top shows 27 C and the label at the bottom the cold water temperature

### Requirement: Tank sensor marker
The full layout SHALL show the tank sensor at its configured height with its reading, marked as measured. No other value
on the tank SHALL be marked as measured.

#### Scenario: Sensor reading
- **WHEN** the sensor height is 58 % and the tank sensor reads 54.0 C
- **THEN** a marker at 58 % of the tank's height shows 54.0 C

#### Scenario: Sensor height changed
- **WHEN** the user changes the sensor height in the integration's options from 58 % to 40 %
- **THEN** the marker moves to 40 % of the tank's height, without a change to the card

#### Scenario: Sensor high or low in the tank
- **WHEN** the sensor height is 80 % or 20 %
- **THEN** the sensor's label is at the marker, and the labels of the top and the bottom do not overlap it

#### Scenario: Sensor at the height of the heater
- **WHEN** the sensor height is within the height of the coil or the element, also during a heating run
- **THEN** the marker and its label do not touch the coil, the element or their glow

#### Scenario: Sensor unavailable
- **WHEN** the tank sensor is unavailable
- **THEN** the marker stays in its place, hollow and with "N/A" as its value, and the layers follow the running estimate

### Requirement: Heat below the hot layer
Heat in the tank that is not hot water yet SHALL be drawn as one zone of even temperature from the heater up to where it
meets warmer water, never warmer than the hot layer, holding the same energy. The water below the heater SHALL stay
cold. From 0.1 kWh the full layout SHALL also give the amount in kWh as text.

#### Scenario: Heat outside a heating run
- **WHEN** a 285 L tank has 3.0 K of heat below the hot layer, a cold fraction of 0.40, a usable fraction of 0.85, a
  thermocline width of 35 %, a charged temperature of 57 C and cold water at 14 C
- **THEN** the water from the heater up to the thermocline is drawn at 25.1 C and the water at the bottom at 14 C, the
  text says 1.0 kWh, and the litres are the same as without that heat

#### Scenario: Much heat
- **WHEN** the same tank has 11.0 K of heat below the hot layer
- **THEN** the zone is drawn at 45.2 C, and the water at the top still at 57 C

#### Scenario: Tank filled with heat
- **WHEN** the heat below the hot layer is more than the water above the heater can take up to the charged temperature
- **THEN** all water above the heater is drawn at the charged temperature

#### Scenario: None
- **WHEN** the heat below the hot layer is 0
- **THEN** the whole cold layer is drawn at the cold water temperature, and there is no text about it

### Requirement: Figures
The full layout SHALL show the shower time remaining, the shower water remaining (mixed water) and the hot water
remaining (tank water), with the same numbers as the entities. The compact layout SHALL show the tank and the shower
time remaining only. In the full layout each figure SHALL have the icon of its entity in front.
Temperatures and volumes SHALL follow Home Assistant's unit system.

#### Scenario: Same as the entities
- **WHEN** a 285 L tank with a usable fraction of 0.85 has a cold fraction of 0.40, a charged temperature of 57 C, cold
  water at 14 C, a mix temperature of 38 C and a shower flow of 7.5 L/min
- **THEN** the card shows 128 L of hot water, 230 L of shower water and 31 minutes, as the entities do

#### Scenario: Range of the minutes
- **WHEN** the shower time remaining is 31 minutes, with 25 minutes at the highest and 37 at the lowest flow of the last
  showers
- **THEN** the full layout also shows the range from 25 to 37 minutes, between the number and "Shower Left"

#### Scenario: No showers learned yet
- **WHEN** the low and the high minutes are equal
- **THEN** no range is shown

#### Scenario: Compact layout
- **WHEN** the layout is `compact`
- **THEN** the card shows the tank and the shower minutes, and no heater, sensor marker, bar, icon or other figures

#### Scenario: Icons
- **WHEN** the full layout is shown during a heating run
- **THEN** the shower minutes, the shower water, the hot water and the text about heating each have their icon in front

#### Scenario: Fahrenheit
- **WHEN** Home Assistant uses Fahrenheit and the charged temperature is 57.0 C
- **THEN** the card shows 134.6 F

### Requirement: Estimated heat since the last charge
The full layout SHALL show a bar with the heat left in the hot water that can still be drawn and the estimated heat that
left the tank since the last charge, split into showers, other draws and standing loss, each in kWh, with the start
time. The start time SHALL include the weekday when it was on an earlier day, and the date instead from 7 days on. The
bar SHALL be named an estimate and use the colours of the tank.

#### Scenario: Showers, taps and loss
- **WHEN** since the last charge a 285 L tank lost 10 K to showers, 1 K to other draws and 1.2 K to standing loss
- **THEN** the bar shows 3.3 kWh, 0.3 kWh and 0.4 kWh for them, with widths in proportion to the unrounded amounts

#### Scenario: Charged on an earlier day
- **WHEN** the last charge was on Friday 25 December at 13:05, and it is now Sunday 27 December
- **THEN** the text beside the title is "Since Fri 13:05"

#### Scenario: Charged more than a week ago
- **WHEN** the last charge was on 18 December at 13:05, and it is now 27 December
- **THEN** the text beside the title gives the date and the time, and no weekday

#### Scenario: Heat left
- **WHEN** 128.25 L of hot water remains at a charged temperature of 57 C, with cold water at 14 C
- **THEN** the bar shows 6.4 kWh left

#### Scenario: Just charged
- **WHEN** a heating run has just charged the tank
- **THEN** the whole bar is the heat left, and the three uses are 0.0 kWh

#### Scenario: Own colours
- **WHEN** the configuration sets `colors.medium`
- **THEN** the part for showers has that colour

#### Scenario: No hot water left
- **WHEN** hot water remaining is 0 L
- **THEN** the bar shows 0.0 kWh left and no part for it

#### Scenario: Hot water ran out pressed
- **WHEN** the user presses "Hot water ran out"
- **THEN** the three uses start again from 0 and the start time is the time of the press

### Requirement: Activity
The full layout SHALL show when a heating run is active, by lighting up the heater. Both layouts SHALL show when shower
water is being drawn, by a flow at the outlet. The flow SHALL stop when the draw session ends. Other draws SHALL NOT be
shown as a flow. There SHALL be no motion when the browser asks for reduced motion; the state is then still visible.

#### Scenario: Heating run
- **WHEN** a heating run is active
- **THEN** the coil or the element is lit, and the full layout says that the tank is heating

#### Scenario: Flow and return known
- **WHEN** a heating run is active with `heater: coil`, a flow temperature of 50 C and a return temperature of 42 C
- **THEN** the coil runs from the colour of 50 C at its top to the colour of 42 C at its bottom, and shows both values

#### Scenario: Flow through the coil
- **WHEN** a heating run is active with `heater: coil`
- **THEN** a flow moves through the coil and its pipes, in at the top and out at the bottom

#### Scenario: Element during a heating run
- **WHEN** a heating run is active with `heater: element`
- **THEN** the element is lit and shows no flow

#### Scenario: Flow and return not known
- **WHEN** a heating run is active and the tank has no flow and return temperature sensors
- **THEN** the coil has the medium colour from top to bottom and shows no temperatures

#### Scenario: Water stops during a shower
- **WHEN** a shower is detected, the session gap is 60 s and the last water was drawn 62 s ago
- **THEN** the outlet shows no flow, although the shower is still detected

#### Scenario: Tap outside a shower
- **WHEN** water is drawn and no shower is detected
- **THEN** the outlet shows no flow

#### Scenario: Reduced motion
- **WHEN** the browser asks for reduced motion during a heating run
- **THEN** the coil or the element is lit without moving

### Requirement: States without data
The card SHALL NOT draw layers when it has no estimate. It SHALL instead show an empty tank with the reason: the tank is
waiting for its first readings, is not loaded, or its device does not exist. It SHALL recover without a page reload.

#### Scenario: Entry reloads
- **WHEN** the user saves the options and the entry reloads
- **THEN** the card shows that the tank is not loaded for as long as that lasts, and then its values again

#### Scenario: Home Assistant restarts
- **WHEN** Home Assistant restarts while the dashboard is open
- **THEN** the card shows the tank's values again once the entry is loaded

#### Scenario: Device removed
- **WHEN** the configured device does not exist
- **THEN** the card says that the tank was not found

### Requirement: Read-only
The card SHALL NOT change anything in Home Assistant. Tapping a figure or the sensor marker SHALL open the details of
the entity behind it.

#### Scenario: Tap on the shower minutes
- **WHEN** the user taps the shower minutes
- **THEN** the details of the tank's shower time remaining entity open

#### Scenario: Entity disabled
- **WHEN** the entity behind a figure is disabled
- **THEN** the card still shows the figure, and tapping it does nothing

### Requirement: Live data for the card
The integration SHALL send the card the tank's current values at once and after every change that the card can show. It
SHALL NOT add states or attributes for the card, so the recorder stores nothing extra. A user SHALL only get the values
of a tank whose "Hot water remaining" entity they may read.

#### Scenario: Water drawn
- **WHEN** a draw changes the hot water remaining from 128 L to 127 L
- **THEN** the card shows 127 L without a page reload

#### Scenario: Input without a change
- **WHEN** a source reports and no value of the card changes
- **THEN** nothing is sent to the card

#### Scenario: User without permission
- **WHEN** a user may not read the tank's entities and opens a dashboard with the card
- **THEN** the integration refuses the values and the card shows that it has no access
