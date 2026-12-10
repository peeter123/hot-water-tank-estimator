# Spec Delta

## MODIFIED Requirements

### Requirement: Loss learning from quiet windows
After every window of at least 5 hours without a draw or heating, the integration SHALL estimate the loss
coefficient from the tank sensor's fall, while the sensor still reads within the tolerance of T_ch. A window SHALL
open no earlier than 1 hour after a run end, because the sensor still settles then. A window SHALL NOT open after
heat outside a heating run (see tank-model) until the next charge, and heat outside a run SHALL end an open window,
because the mixing it causes makes the sensor fall faster than the standing loss. The estimate is
`k = rate / (T_mean - T_ambient)`, where rate is the fall in K/h, T_mean the window's mean sensor reading and
T_ambient the window's mean ambient temperature in use (see tank-model). From 3 estimates on, their mean SHALL be the
loss coefficient in use and the one the closure fit holds. With fewer, the mean of the estimates so far SHALL be the
loss coefficient in use while fewer than 5 intervals are stored, or always when no energy counter or power sensor is
configured; otherwise the closure fit SHALL fit k as well.

#### Scenario: Quiet night
- **WHEN** the sensor falls from 57.0 to 55.9 C over 8 hours with no draw and no heating, with T_ambient 20 C
- **THEN** the window's estimate is 0.1375 / 36.45 = 0.0038 per hour

#### Scenario: Quiet night with an ambient sensor
- **WHEN** the same window has an ambient sensor whose readings average 16.0 C over it
- **THEN** the window's estimate is 0.1375 / 40.45 = 0.0034 per hour

#### Scenario: Settle after heat outside a run
- **WHEN** heat outside a heating run last raised T_avg at 13:00, and the tank is quiet from then on
- **THEN** no quiet window opens before the next charge, so none opens before 14:00 either

#### Scenario: Night after heat outside a run
- **WHEN** a run ended at 13:00, heat outside a heating run raised T_avg from 21:00 to 23:00, and the tank is quiet
  from 23:00 until the next run at 11:00
- **THEN** no quiet window opens before that run, and no estimate is added

#### Scenario: Heat outside a run during a window
- **WHEN** a quiet window opened at 15:00 and heat outside a heating run raises T_avg at 19:00
- **THEN** the window ends at 19:00 without an estimate, because it is shorter than 5 hours, and no new window opens
  before the next charge

#### Scenario: Next interval without heat outside a run
- **WHEN** the next run charges the tank at 12:00, and no heat outside a run follows
- **THEN** a quiet window can open from 13:00 again
