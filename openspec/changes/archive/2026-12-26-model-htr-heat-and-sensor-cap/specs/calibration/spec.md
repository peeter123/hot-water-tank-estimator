# Spec Delta

## MODIFIED Requirements

### Requirement: Loss learning from quiet windows
After every window of at least 5 hours without a draw or heating, the integration SHALL estimate the loss
coefficient from the tank sensor's fall, while the sensor still reads within the tolerance of T_ch. A window SHALL
open no earlier than 1 hour after a run end or after heat outside a heating run (see tank-model), because the sensor
still settles then. A window SHALL NOT open more than 12 hours after the last charge, because later windows fall
faster than the standing loss as the tank ages; a window that opened in time SHALL run on until it ends. With no
charge known, no window SHALL open until the next charge. The estimate is `k = rate / (T_mean - T_ambient)`, where
rate is the fall in K/h, T_mean the window's mean sensor reading and T_ambient the window's mean ambient
temperature in use (see tank-model). From 3 estimates on, their mean SHALL be the loss coefficient in use and the one
the closure fit holds. With fewer, the mean of the estimates so far SHALL be the loss coefficient in use while fewer
than 5 intervals are stored, or always when no energy counter or power sensor is configured; otherwise the closure fit
SHALL fit k as well.

#### Scenario: Quiet night
- **WHEN** the sensor falls from 57.0 to 55.9 C over 8 hours with no draw and no heating, with T_ambient 20 C
- **THEN** the window's estimate is 0.1375 / 36.45 = 0.0038 per hour

#### Scenario: Quiet night with an ambient sensor
- **WHEN** the same window has an ambient sensor whose readings average 16.0 C over it
- **THEN** the window's estimate is 0.1375 / 40.45 = 0.0034 per hour

#### Scenario: Settle after heat outside a run
- **WHEN** a run charged the tank at 08:00, heat outside a heating run last raised T_avg at 13:00, and the tank is
  quiet from then on
- **THEN** no quiet window opens before 14:00

#### Scenario: Evening window after a midday charge
- **WHEN** a run charges the tank at 13:00, and the tank is quiet from 20:00 to 06:00
- **THEN** a window opens at 20:00, 7 hours after the charge, and gives an estimate at its end

#### Scenario: Window long after the last charge
- **WHEN** a run charged the tank at 13:00 on one day, no run follows, and the tank is quiet from 02:00 to 09:00 the
  next day, 13 hours after the charge
- **THEN** no window opens and no estimate is added

#### Scenario: Window that opened in time runs on
- **WHEN** a run charged the tank at 13:00, and the tank is quiet from 00:30 to 08:00, so the window opens 11.5
  hours after the charge
- **THEN** the window runs until 08:00 and gives an estimate over its 7.5 hours

#### Scenario: No charge known
- **WHEN** the calibration state has no time of a last charge, and the tank is quiet for 8 hours
- **THEN** no window opens until a run charges the tank

### Requirement: Calibration state persists
The learned values, the stored intervals, the width estimates, the shower flow history, the undo record of the last
"Hot water ran out" press, the calibration history, the open quiet window, the time of the last charge and whether a
first sensor drop is awaited after a charge SHALL be saved per entry and restored after a restart or reload. The
`recalibrate` action SHALL replace them with the new fit, except the usable fraction learned from the "Hot water ran
out" button and its undo record, which a replay cannot learn. An open quiet window or an awaited first drop whose last
update is more than 10 minutes before the first update after the restore SHALL be closed at that last update, without
the time between.

#### Scenario: Restart keeps the learned share
- **WHEN** Home Assistant restarts after learning a share of 0.22
- **THEN** the share in use after the restart is 0.22

#### Scenario: Restart keeps the undo
- **WHEN** Home Assistant restarts 5 minutes after an accepted "Hot water ran out" press
- **THEN** the undo button is still available, and undo restores the usable fraction from before the press

#### Scenario: Options saved during a quiet night
- **WHEN** a quiet window opened at 23:00 with the sensor at 57.0 C, the user saves the options at 02:00, and the
  window closes at 07:00 with the sensor at 55.9 C and T_ambient 20 C
- **THEN** one loss estimate is added for the whole 8 hours, 0.1375 / 36.45 = 0.0038 per hour

#### Scenario: Reload before the first sensor drop
- **WHEN** the entry reloads after a charge and before the sensor first falls below `T_ch - tolerance`
- **THEN** the first drop after the reload still adds a width estimate

#### Scenario: Restart after a long downtime
- **WHEN** a quiet window opened at 23:00 with the sensor at 57.0 C, its last update before a restart was at 04:00 with
  the sensor at 56.3 C, and Home Assistant is back at 07:00 with the tank sensor unavailable
- **THEN** the window closes at 04:00 and gives one estimate over its 5 hours, and the 3 hours of downtime are not in
  it

#### Scenario: Store from before the change
- **WHEN** a store saved without the open quiet window and the first-drop state is loaded
- **THEN** it loads with no open window and no awaited first drop, and the rest of the calibration is kept

#### Scenario: Store without the time of the last charge
- **WHEN** a store saved before the time of the last charge was kept is loaded
- **THEN** it loads with no charge known, so no quiet window opens until the next run charges the tank, and the rest
  of the calibration is kept
