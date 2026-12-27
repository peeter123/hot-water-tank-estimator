"""Two-layer tank model: how much hot water is left in a domestic hot water tank.

Pure Python: standard library only, no Home Assistant imports and no I/O. The formulas and
their symbols are those of `docs/model.md`:

- `t_avg` is the tank average temperature in C, `t_ch` the charged temperature of the hot
  layer in C, `t_cold` the cold water temperature in C and `t_mix` the shower mix temperature.
- `heat_below` is L, the part of `t_avg` in K that is heat in the tank but not hot water at
  `t_ch`; `t_hot = t_avg - L` is the average of the hot layer. L can be above 0 at
  `t_avg = t_ch`: the counted heat then fills the tank, but the tank sensor has not shown it.
- `f = (t_ch - t_hot) / (t_ch - t_cold)` is the cold fraction (0-1).
- `h` is the sensor height and `w` the thermocline width, both fractions of the tank.
- `u` is the usable fraction of the tank.
- `V` is the tank volume in litres. Energy is `V * 1.163 * t_avg` Wh above 0 C.

Every input method takes a timezone-aware `datetime` and a number (None when the source is
unavailable) and returns the events it caused. The same calls serve the Home Assistant runtime,
the replay tests and the backtest.
"""

from collections import deque
from collections.abc import Mapping
from dataclasses import dataclass, replace
from datetime import datetime, timedelta
from enum import StrEnum
from itertools import pairwise
import math
from typing import Any

from .classification import ClassifierOptions, DrawClassifier
from .const import (
    CAP_DRAW_MINUTES,
    CHARGE_WINDOW_SECONDS,
    COUNTER_LAG_SECONDS,
    DEFAULT_AMBIENT_FALLBACK,
    DEFAULT_AMBIENT_TEMPERATURE,
    DEFAULT_COLD_AMPLITUDE,
    DEFAULT_COLD_COLDEST_DAY,
    DEFAULT_COLD_MEAN,
    DEFAULT_HUMIDITY_RISE,
    DEFAULT_HUMIDITY_SILENCE,
    DEFAULT_HUMIDITY_WINDOW,
    DEFAULT_LONG_DRAW_MINUTES,
    DEFAULT_LOSS_COEFFICIENT,
    DEFAULT_MAX_DRAW,
    DEFAULT_MAX_TEMPERATURE,
    DEFAULT_MIX_TEMPERATURE,
    DEFAULT_NEXT_SHOWER_MINUTES,
    DEFAULT_OTHER_HOT_SHARE,
    DEFAULT_OUTSIDE_HEAT,
    DEFAULT_POWER_THRESHOLD,
    DEFAULT_RECLASSIFY_WINDOW,
    DEFAULT_SENSOR_HEIGHT,
    DEFAULT_SENSOR_MARGIN,
    DEFAULT_SENSOR_TOLERANCE,
    DEFAULT_SESSION_GAP,
    DEFAULT_SHOWER_END_MINUTES,
    DEFAULT_SHOWER_FLOW,
    DEFAULT_STARTUP_ENERGY,
    DEFAULT_THERMOCLINE_WIDTH,
    DEFAULT_USABLE_FRACTION,
    DETECTOR_HOLD_SECONDS,
    HEAT_ZONE_RAMP,
    HEATING_TIMEOUT_SECONDS,
    MIN_RUN_MINUTES,
    PROFILE_POINTS,
    SHOWER_MIN_MINUTES,
    THERMOCLINE_MIN_HALF_WIDTH,
    WATER_HEAT_CAPACITY_WH,
)

STATE_VERSION = 1

_CAP_RULES = frozenset({"thermocline_cap", "cold_cap"})

# Flow and return readings are kept this long: the counter timeout (10 min) is found late, and
# the charge window (2 min) lies before the last counter increase, so keep 10 + 2 min plus margin.
_RING_RETENTION_SECONDS = 1200.0


class EventKind(StrEnum):
    """The kinds of model event."""

    DRAW = "draw"
    HEAT = "heat"
    CHARGE = "charge"
    LOSS = "loss"
    SENSOR_BOUND = "sensor_bound"
    CALIBRATION = "calibration"
    HOT_WATER_RAN_OUT = "hot_water_ran_out"
    SHOWER_FLOW = "shower_flow"
    SHORT_RUN = "short_run"


@dataclass(frozen=True)
class ModelEvent:
    """One change of the model, for diagnostics and calibration.

    Attributes:
        time: When it happened.
        kind: What kind of change it was.
        change: The input change, for example litres drawn or kWh of heat. A charge event
            carries the run and interval figures calibration needs.
        t_avg_before: Tank average before the change, in C.
        t_avg_after: Tank average after the change, in C.
        t_ch_before: Charged temperature before the change, in C.
        t_ch_after: Charged temperature after the change, in C.
    """

    time: datetime
    kind: EventKind
    change: dict[str, Any]
    t_avg_before: float
    t_avg_after: float
    t_ch_before: float
    t_ch_after: float

    def as_dict(self) -> dict[str, Any]:
        """Return the event as a JSON-compatible dict."""
        return {
            "time": self.time.isoformat(),
            "kind": str(self.kind),
            "change": self.change,
            "t_avg_before": self.t_avg_before,
            "t_avg_after": self.t_avg_after,
            "t_ch_before": self.t_ch_before,
            "t_ch_after": self.t_ch_after,
        }


@dataclass(frozen=True)
class DrawEnd:
    """The state of the tank at the end of a draw session.

    Attributes:
        time: When the session ended (the time of its last increase).
        cold_fraction: The cold fraction f at that moment.
        t_ch: The charged temperature at that moment, in C.
        t_avg: The tank average at that moment, in C.
        t_cold: The cold water temperature at that moment, in C.
        tank_sensor: The tank sensor reading at that moment in C, None when unavailable.
        usable_fraction: The usable fraction in use at that moment.
    """

    time: datetime
    cold_fraction: float
    t_ch: float
    t_avg: float
    t_cold: float
    tank_sensor: float | None
    usable_fraction: float

    def as_dict(self) -> dict[str, Any]:
        """Return the record as a JSON-compatible dict."""
        return {
            "time": self.time.isoformat(),
            "cold_fraction": self.cold_fraction,
            "t_ch": self.t_ch,
            "t_avg": self.t_avg,
            "t_cold": self.t_cold,
            "tank_sensor": self.tank_sensor,
            "usable_fraction": self.usable_fraction,
        }

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> DrawEnd:
        """Return the record saved by `as_dict`."""
        sensor = data["tank_sensor"]
        return cls(
            time=datetime.fromisoformat(data["time"]),
            cold_fraction=float(data["cold_fraction"]),
            t_ch=float(data["t_ch"]),
            t_avg=float(data["t_avg"]),
            t_cold=float(data["t_cold"]),
            tank_sensor=None if sensor is None else float(sensor),
            usable_fraction=float(data["usable_fraction"]),
        )


@dataclass(frozen=True, kw_only=True)
class ModelOptions:
    """The tuning values of the tank model. The defaults are in `const.py`."""

    volume: float  # V, litres
    sensor_height: float = DEFAULT_SENSOR_HEIGHT  # h, fraction of the tank
    thermocline_width: float = DEFAULT_THERMOCLINE_WIDTH  # w, fraction of the tank
    usable_fraction: float = DEFAULT_USABLE_FRACTION  # u
    mix_temperature: float = DEFAULT_MIX_TEMPERATURE  # t_mix, C
    max_temperature: float = DEFAULT_MAX_TEMPERATURE  # t_max, C
    sensor_tolerance: float = DEFAULT_SENSOR_TOLERANCE  # delta, K
    sensor_margin: float = DEFAULT_SENSOR_MARGIN  # m, K
    ambient_temperature: float = DEFAULT_AMBIENT_TEMPERATURE  # t_ambient, C
    ambient_fallback: float = DEFAULT_AMBIENT_FALLBACK  # hours
    cold_mean: float = DEFAULT_COLD_MEAN  # C
    cold_amplitude: float = DEFAULT_COLD_AMPLITUDE  # K
    cold_coldest_day: int = DEFAULT_COLD_COLDEST_DAY  # day of the year
    loss_coefficient: float = DEFAULT_LOSS_COEFFICIENT  # k, per hour
    other_hot_share: float = (
        DEFAULT_OTHER_HOT_SHARE  # share of other-draw litres that is hot
    )
    startup_energy: float = DEFAULT_STARTUP_ENERGY  # S, kWh per run
    shower_flow: float = DEFAULT_SHOWER_FLOW  # L/min, the flow in use (see Calibrator)
    # The lowest and highest flow of the shower flow history in L/min, None when it is empty.
    shower_flow_range: tuple[float, float] | None = None
    humidity_rise: float = DEFAULT_HUMIDITY_RISE  # percentage points
    humidity_window: float = DEFAULT_HUMIDITY_WINDOW  # minutes
    # Hours without a report after which a humidity sensor counts as silent; 0 is off.
    humidity_silence: float = DEFAULT_HUMIDITY_SILENCE
    long_draw_minutes: float = DEFAULT_LONG_DRAW_MINUTES  # 0 is off
    reclassify_window: float = DEFAULT_RECLASSIFY_WINDOW  # minutes
    session_gap: float = DEFAULT_SESSION_GAP  # seconds
    max_draw: float = DEFAULT_MAX_DRAW  # litres per reading
    shower_end_minutes: float = DEFAULT_SHOWER_END_MINUTES  # minutes
    next_shower_minutes: float = DEFAULT_NEXT_SHOWER_MINUTES  # minutes
    power_threshold: float = DEFAULT_POWER_THRESHOLD  # W
    # Whether heat outside a heating run (counter increases or power above the threshold
    # while no run is active) raises the tank average. Off drops it.
    outside_heat: bool = DEFAULT_OUTSIDE_HEAT

    def classifier_options(
        self, humidity_configured: bool = False
    ) -> ClassifierOptions:
        """Return the part of the options the draw classification uses.

        Args:
            humidity_configured: Whether a humidity sensor is configured (the sources say).
        """
        return ClassifierOptions(
            humidity_rise=self.humidity_rise,
            humidity_window=self.humidity_window,
            long_draw_minutes=self.long_draw_minutes,
            reclassify_window=self.reclassify_window,
            session_gap=self.session_gap,
            max_draw=self.max_draw,
            shower_end_minutes=self.shower_end_minutes,
            next_shower_minutes=self.next_shower_minutes,
            humidity_configured=humidity_configured,
        )


@dataclass
class HumidityReport:
    """What the model knows of one humidity sensor's reports.

    Attributes:
        last_report: When the sensor last reported a valid reading, None before its first.
            An unchanged report counts, so this can be later than the last change.
        unavailable: Whether its last state was unavailable (or not a number).
    """

    last_report: datetime | None = None
    unavailable: bool = False


@dataclass(frozen=True)
class Sources:
    """Which heat sources and optional sensors are configured.

    The rules differ per combination: counter, power or binary-only heat, flow and return or
    not, a cold water sensor or not, an ambient sensor or not. The tank sensor and the water
    meter are always present.
    """

    energy_counter: bool = False
    power: bool = False
    heating_binary: bool = False
    flow_return: bool = False
    cold_sensor: bool = False
    ambient_sensor: bool = False
    humidity_sensors: tuple[str, ...] = ()


@dataclass
class IntervalSums:
    """Energy balance sums since the last charge, without the sensor bounds.

    Calibration fits `T_ch_prev - T_true_start = loss * k + other * share + mixed`.

    Attributes:
        hours: Hours since the last charge.
        loss: Sum of `(t_avg - t_ambient) * dt` in K*h.
        other: Sum of `dV * (t_ch - t_cold) / V` over other draws in K, for a share of 1.
        mixed: Sum of the mixed-draw drops in K.
        heat: Heat outside a heating run in K of T_avg, also the part the tank sensor kept out
            of T_avg.
    """

    hours: float = 0.0
    loss: float = 0.0
    other: float = 0.0
    mixed: float = 0.0
    heat: float = 0.0

    def as_dict(self) -> dict[str, float]:
        """Return the sums as a JSON-compatible dict."""
        return {
            "hours": self.hours,
            "loss": self.loss,
            "other": self.other,
            "mixed": self.mixed,
            "heat": self.heat,
        }

    @classmethod
    def from_dict(cls, data: dict[str, float]) -> IntervalSums:
        """Create the sums from `as_dict` output."""
        return cls(
            hours=float(data["hours"]),
            loss=float(data["loss"]),
            other=float(data["other"]),
            mixed=float(data["mixed"]),
            # Added with the heat outside a run: older saved sums lack it.
            heat=float(data.get("heat", 0.0)),
        )


@dataclass
class DrawCapacity:
    """What the water of one draw can still explain of a cap step.

    Attributes:
        time: When the water was drawn.
        left: The capacity that is left in K: the most the water can take, less what the model
            took for it.
        taken: What cap steps took of the capacity in K, less what a reclassification left out.
    """

    time: datetime
    left: float
    taken: float = 0.0


@dataclass(frozen=True)
class Outputs:
    """The four outputs of the model.

    Attributes:
        tank_litres: Litres of tank water at the charged temperature that can still be drawn.
        shower_litres: Litres of mixed water at the mix temperature the tank water makes.
        percent_charged: Percent of the usable tank compared with the last charge.
        shower_minutes: Minutes of shower left.
    """

    tank_litres: int
    shower_litres: int
    percent_charged: int
    shower_minutes: int


@dataclass(frozen=True)
class ShowerMinutes:
    """The shower minutes left, and the flows they come from.

    Attributes:
        minutes: Minutes of shower left at `flow`, whole minutes.
        flow: The flow in use in L/min: the rolling flow of the shower in progress, or the
            shower flow in use.
        basis: `current_shower` or `median`: which of the two `flow` is.
        low: Minutes at the highest flow of the history, `minutes` when it is empty.
        high: Minutes at the lowest flow of the history, `minutes` when it is empty.
    """

    minutes: int
    flow: float
    basis: str
    low: int
    high: int


@dataclass(frozen=True)
class HeatUse:
    """The heat left in the hot water and the heat used since the last charge, in kWh.

    Attributes:
        since: When the sums started: the last charge, or a manual state.
        left: The heat of the hot water that can still be drawn, above cold water.
        showers: Heat taken by mixed draws.
        other: Heat taken by other draws.
        loss: Heat lost standing.
    """

    since: datetime
    left: float
    showers: float
    other: float
    loss: float


BASIS_CURRENT_SHOWER = "current_shower"
BASIS_MEDIAN = "median"


@dataclass(frozen=True, kw_only=True)
class Layers:
    """How the water lies in the tank, for drawing it. Heights are fractions from the bottom.

    Attributes:
        unusable: c = 1 - u, the share that is never drawn hot, at the bottom.
        boundary: f_d = min(1, c + f), the height of the middle of the thermocline.
        half_width: a, half the thermocline's height.
        t_cold: The cold water temperature in C.
        t_ch: The charged temperature in C.
        zone_rise: x in K: the mixed zone of the heat below the hot layer is at t_cold + x.
    """

    unusable: float
    boundary: float
    half_width: float
    t_cold: float
    t_ch: float
    zone_rise: float

    def base_temperature(self, height: float) -> float:
        """Return the temperature in C at a height without the mixed zone."""
        if self.boundary <= 0:
            return self.t_ch
        if self.half_width <= 0:
            return self.t_cold if height <= self.boundary else self.t_ch
        bottom = self.boundary - self.half_width
        share = _clamp01((height - bottom) / (2 * self.half_width))
        return self.t_cold + (self.t_ch - self.t_cold) * share

    def temperature(self, height: float) -> float:
        """Return the temperature in C at a height: the layers and the mixed zone."""
        return self.base_temperature(height) + max(0.0, self._over_base(height))

    def _over_base(self, height: float) -> float:
        """Return the mixed zone's temperature minus the layers' at a height, in K."""
        ramp = _clamp01((height - self.unusable) / HEAT_ZONE_RAMP + 0.5)
        return self.t_cold + self.zone_rise * ramp - self.base_temperature(height)

    def profile(self, points: int = PROFILE_POINTS) -> list[float]:
        """Return the temperatures in C at even heights from the bottom to the top."""
        return [self.temperature(i / (points - 1)) for i in range(points)]

    def mean_rise(self) -> float:
        """Return the mean over the height of what the mixed zone adds, in K (exact).

        Both profiles are straight lines between the breakpoints, so each part is the area
        of a trapezium, or of the triangle above the point where the lines cross.
        """
        edges = {
            0.0,
            1.0,
            self.boundary - self.half_width,
            self.boundary + self.half_width,
            self.unusable - HEAT_ZONE_RAMP / 2,
            self.unusable + HEAT_ZONE_RAMP / 2,
        }
        area = 0.0
        for low, high in pairwise(sorted(edge for edge in edges if 0 <= edge <= 1)):
            # From two inner points, so that a step at an edge is on the right side.
            first, second = (
                self._over_base(y)
                for y in (low + (high - low) / 4, high - (high - low) / 4)
            )
            start = 1.5 * first - 0.5 * second
            end = 1.5 * second - 0.5 * first
            if start >= 0 and end >= 0:
                area += (start + end) / 2 * (high - low)
            elif start > 0 or end > 0:
                area += max(start, end) ** 2 / abs(end - start) / 2 * (high - low)
        return area


def _finite(value: Any) -> bool:
    """Return whether a value is a real number (not None, bool, NaN or infinite)."""
    return (
        isinstance(value, int | float)
        and not isinstance(value, bool)
        and math.isfinite(value)
    )


def _clamp01(value: float) -> float:
    """Limit a value to 0-1."""
    return min(1.0, max(0.0, value))


def _round_half_up(value: float) -> int:
    """Round a non-negative value to a whole number, halves up."""
    return int(value + 0.5)


def _iso(value: datetime | None) -> str | None:
    """Return an ISO string for a datetime, or None."""
    return None if value is None else value.isoformat()


def _from_iso(value: str | None) -> datetime | None:
    """Return the datetime of an ISO string, or None."""
    return None if value is None else datetime.fromisoformat(value)


class TankModel:
    """The two-layer tank model and its draw classification."""

    def __init__(
        self,
        options: ModelOptions,
        sources: Sources,
        now: datetime,
        t_avg: float,
        t_ch: float | None = None,
        *,
        max_events: int = 500,
        cold_sensor: float | None = None,
        ambient_sensor: float | None = None,
    ) -> None:
        """Create a model that is charged (or, with `t_ch` above `t_avg`, part drawn).

        Args:
            options: The tuning values.
            sources: Which sources are configured.
            now: The start time.
            t_avg: The tank average in C.
            t_ch: The charged temperature in C, `t_avg` when omitted.
            max_events: Size of the event log.
            cold_sensor: The cold water sensor reading in C, if one is available now.
            ambient_sensor: The ambient sensor reading in C, if one is available now.
        """
        self.options = options
        self.sources = sources
        self.t_avg = t_avg
        self.t_ch = t_avg if t_ch is None else t_ch
        # L: the part of t_avg (K of the whole tank) below the hot layer, not hot water yet.
        self.heat_below = 0.0
        # The same balance without sensor bounds, for the calibration sums.
        self._bal_avg = self.t_avg
        self._bal_ch = self.t_ch
        self._now = now
        self._classifier = DrawClassifier(self._classifier_options(options))
        # The start counts as the last report of a humidity sensor that has not reported yet.
        self._started = now
        self._humidity_reports: dict[str, HumidityReport] = {
            sensor_id: HumidityReport() for sensor_id in sources.humidity_sensors
        }
        # The last draw session that ended, and the state after the latest draw increase,
        # which becomes that record when the classifier reports the session's end.
        self._draw_end: DrawEnd | None = None
        self._last_draw: DrawEnd | None = None
        # When T_avg was last replaced: a charge or a manual set_state (the button's reset too).
        self._last_reset: datetime | None = None
        self._events: deque[ModelEvent] = deque(maxlen=max_events)

        self._tank_sensor: float | None = None
        # The last tank sensor reading, also while the sensor is unavailable. A run end and a
        # manual state forget it when it is not in force any more.
        self._last_reading: float | None = None
        self._cold_sensor: float | None = cold_sensor
        self._ambient_sensor: float | None = ambient_sensor
        # Set on restore: when the restored sensor reading was last known good.
        self._ambient_restored: datetime | None = None
        # The last ambient reading and the time it was last known good (when the sensor went
        # unavailable): it stays in use for `ambient_fallback` hours after that.
        self._ambient_last: tuple[float, datetime] | None = (
            None if ambient_sensor is None else (ambient_sensor, now)
        )
        self._binary: bool | None = None
        # When the detecting sources last became unavailable (the model start counts).
        self._binary_lost = now
        self._power_lost = now
        self._power: float | None = None
        self._power_time: datetime | None = None
        self._last_energy: float | None = None
        self._last_increase: datetime | None = None
        self._ring: list[tuple[datetime, float | None, float | None]] = []

        self._heating = False
        self._run_start: datetime | None = None
        self._run_energy = 0.0
        self._startup_used = 0.0
        self._run_start_avg = self.t_avg
        self._run_snapshot = IntervalSums()
        # Draws since the run started: (time, litres, kind), kind mixed, other or reclass.
        # A counter-timeout end is found late, and these are replayed after its charge.
        self._draw_log: list[tuple[datetime, float, str]] = []
        self._replaying = False
        # The water drawn in the last CAP_DRAW_MINUTES, oldest first. A cap step uses its
        # capacity up. Kept in memory only: it starts empty after a restart.
        self._draw_capacity: list[DrawCapacity] = []

        self._sums = IntervalSums()
        self._last_charge_temp: float | None = None
        # The sums at the last counter increase: a counter-timeout run end is found late, and
        # its closure uses the sums as of the run end.
        self._increase_sums: IntervalSums | None = None
        # When the last run ended: counter increases soon after it still belong to that run.
        self._last_run_end: datetime | None = None
        # Runs shorter than the minimum since the last charge: they added heat without a charge.
        self._short_runs = 0
        # Whether the run that just ended was short: its counter lag then raises T_avg.
        self._last_run_short = False
        # K of T_avg rise from short runs and runs without a charged temperature since the last
        # charge or reset that a raise by the tank sensor has not credited yet.
        self._heat_uncredited = 0.0
        # Seconds each source was unavailable in this calibration interval, and since when the
        # sources that are unavailable now have been.
        self._unavailable: dict[str, float] = {}
        self._down_since: dict[str, datetime] = {}

        self.t_cold = self._cold_at(now)
        self._clamp()

    # ----- inputs -------------------------------------------------------------------------

    def on_water_meter(
        self, now: datetime, value: float | None, unit: str
    ) -> list[ModelEvent]:
        """Process a whole-house water meter reading.

        Args:
            now: Time of the reading.
            value: The meter reading in `unit`, None when unavailable or non-numeric.
            unit: The meter unit: m3, L, gal or ft3.

        Returns:
            The events the reading caused.
        """
        now, events = self._begin(now)
        self._mark("water_meter", _finite(value), now)
        result = self._classifier.on_meter(
            now, value, unit, degraded=self.humidity_degraded(now)
        )
        self._collect_draw_end(now)
        events += self._collect_shower_end(now)
        if result is None:
            return events
        events += self._apply_reclassify(now, result.reclassified)
        events += self._apply_draw(now, result.litres, mixed=result.mixed)
        events += self._apply_sensor_bounds(now)
        self._last_draw = self._draw_record(now)
        return events

    def on_humidity(
        self,
        now: datetime,
        sensor_id: str,
        value: float | None,
        reported: datetime | None = None,
    ) -> list[ModelEvent]:
        """Process a bathroom humidity reading in percent.

        Args:
            now: Time of the reading.
            sensor_id: Which sensor read it.
            value: Relative humidity in percent, None when unavailable.
            reported: When the sensor sent this reading, if that was before `now` (the state's
                `last_reported`, for a state read at a restart or an unchanged report). A valid
                reading is a report at this time, else at `now`.

        Returns:
            The events the reading caused.
        """
        now, events = self._begin(now)
        self._mark(f"humidity:{sensor_id}", _finite(value), now)
        self._note_humidity(now, sensor_id, _finite(value), reported)
        reclassify = self._classifier.on_humidity(
            now, sensor_id, value, degraded=self.humidity_degraded(now)
        )
        self._collect_draw_end(now)
        events += self._collect_shower_end(now)
        events += self._apply_reclassify(now, reclassify)
        events += self._apply_sensor_bounds(now)
        self._resnapshot_draw(now, reclassify)
        return events

    def on_energy(self, now: datetime, kwh: float | None) -> list[ModelEvent]:
        """Process a reading of the thermal energy counter in kWh.

        A decrease is a counter reset: no heat, and the reading is the new starting point.
        """
        now, events = self._begin(now)
        self._mark("energy_counter", _finite(kwh), now)
        if not _finite(kwh):
            return events
        last, self._last_energy = self._last_energy, float(kwh)
        if last is None or self._last_energy <= last:
            return events
        delta = self._last_energy - last
        self._last_increase = now
        self._increase_sums = replace(self._sums)
        self._draw_log.clear()
        events += self._evaluate_heating(now)
        if self._heating and self.sources.energy_counter:
            events += self._apply_heat(now, delta)
        elif self._counter_lag(now) and self._last_run_short:
            # A short run charged nothing, so its counter lag raises T_avg like any run heat.
            events += self._apply_heat(now, delta)
        elif not self._counter_lag(now) and not self._heating:
            # Heat while no run is active, such as the heat of cooling: raises T_avg only.
            # With the option off it is dropped, for a counter that also measures space heating.
            if self.sources.energy_counter and self.options.outside_heat:
                events += self._apply_outside_heat(now, delta)
        elif self._counter_lag(now):
            # The counter reports the last step of a run after the run ended. The model has
            # charged already, so only the closure uses it.
            change = {"counter_lag_kwh": delta, "run_end": _iso(self._last_run_end)}
            events.append(self._record(now, EventKind.HEAT, change, self._temps()))
        return events

    def on_power(self, now: datetime, watts: float | None) -> list[ModelEvent]:
        """Process a reading of the heat power sensor in W.

        The energy is the previous reading times the time since it (left Riemann sum), while
        a run is active. A gap where the power was unavailable counts as no energy.
        """
        now, events = self._begin(now)
        self._mark("power", _finite(watts), now)
        events += self._integrate_power(now)
        if _finite(watts):
            self._power = float(watts)
        else:
            if self._power is not None:
                self._power_lost = now
            self._power = None
        self._power_time = now
        events += self._evaluate_heating(now)
        return events

    def on_heating(self, now: datetime, active: bool | None) -> list[ModelEvent]:
        """Process the heating-active binary sensor: True on, False off, None unavailable."""
        now, events = self._begin(now)
        self._mark("heating_binary", active is not None, now)
        if active is None and self._binary is not None:
            self._binary_lost = now
        self._binary = active
        events += self._evaluate_heating(now)
        events += self._follow_sensor(now)
        return events

    def on_flow_return(
        self, now: datetime, flow: float | None, ret: float | None
    ) -> list[ModelEvent]:
        """Process the heater's flow and return temperatures in C, read together.

        Either value None records a gap.
        """
        now, events = self._begin(now)
        self._mark("flow_return", _finite(flow) and _finite(ret), now)
        if _finite(flow) and _finite(ret):
            self._ring.append((now, float(flow), float(ret)))
        else:
            self._ring.append((now, None, None))
        cutoff = now - timedelta(seconds=_RING_RETENTION_SECONDS)
        # Keep the last reading before the cutoff: it is the value in effect at the window start.
        while len(self._ring) > 1 and self._ring[1][0] <= cutoff:
            self._ring.pop(0)
        return events

    def on_tank_sensor(self, now: datetime, value: float | None) -> list[ModelEvent]:
        """Process the tank temperature sensor in C, None when unavailable."""
        now, events = self._begin(now)
        self._mark("tank_sensor", _finite(value), now)
        self._tank_sensor = float(value) if _finite(value) else None
        if self._tank_sensor is not None:
            self._last_reading = self._tank_sensor
        events += self._follow_sensor(now)
        events += self._apply_sensor_bounds(now)
        return events

    def on_cold_water_sensor(
        self, now: datetime, value: float | None
    ) -> list[ModelEvent]:
        """Process the cold water temperature sensor in C, None when unavailable."""
        now, events = self._begin(now)
        self._mark("cold_sensor", _finite(value), now)
        self._cold_sensor = float(value) if _finite(value) else None
        events += self._refresh_cold(now)
        return events

    def on_ambient_sensor(self, now: datetime, value: float | None) -> list[ModelEvent]:
        """Process the ambient temperature sensor in C, None when unavailable."""
        now, events = self._begin(now)
        self._mark("ambient_sensor", _finite(value), now)
        if _finite(value):
            self._ambient_sensor = float(value)
            self._ambient_last = (self._ambient_sensor, now)
        else:
            if self._ambient_sensor is not None:
                # After a restore the outage began at the saved time, not at the restart.
                lost = self._ambient_restored or now
                self._ambient_last = (self._ambient_sensor, lost)
            self._ambient_sensor = None
        self._ambient_restored = None
        return events

    def tick(
        self, now: datetime, humidity_reports: Mapping[str, datetime] | None = None
    ) -> list[ModelEvent]:
        """Advance time: standing loss, run timeout, shower detection windows, sensor bounds.

        The runtime calls it at least every 5 minutes.

        Args:
            now: The current time.
            humidity_reports: Each humidity sensor's latest `last_reported`, so a report that
                repeats the last value (no state change) counts as a report.
        """
        now, events = self._begin(now)
        for sensor_id, reported in (humidity_reports or {}).items():
            report = self._humidity_reports.get(sensor_id)
            if report is not None and not report.unavailable:
                self._note_humidity(now, sensor_id, True, reported)
        reclassify = self._classifier.update(now, degraded=self.humidity_degraded(now))
        self._collect_draw_end(now)
        events += self._collect_shower_end(now)
        events += self._apply_reclassify(now, reclassify)
        events += self._follow_sensor(now)
        events += self._apply_sensor_bounds(now)
        self._resnapshot_draw(now, reclassify)
        return events

    def _classifier_options(self, options: ModelOptions) -> ClassifierOptions:
        """Return the classifier's options, told whether a humidity sensor is configured."""
        return options.classifier_options(bool(self.sources.humidity_sensors))

    def set_options(self, options: ModelOptions) -> None:
        """Use new tuning values. The state is kept."""
        self.options = options
        self._classifier.set_options(self._classifier_options(options))
        self.t_cold = self._cold_at(self._now)
        self._clamp()

    def set_state(
        self,
        now: datetime,
        t_avg: float | None = None,
        t_ch: float | None = None,
        *,
        keep_heat_below: bool = False,
    ) -> list[ModelEvent]:
        """Set the temperatures by hand (the `set_tank_state` action).

        With neither given, the tank is charged to the tank sensor's reading. The physical
        bounds apply, and the calibration interval starts again.

        Args:
            now: The time.
            t_avg: The new tank average in C, or None to keep it.
            t_ch: The new charged temperature in C, or None to keep it.
            keep_heat_below: Keep L (within its bounds) instead of clearing it. The "Hot water
                ran out" press and its undo shift T_avg by their drop and keep L.

        Returns:
            The events: any caused by catching up to `now`, then the charge event.

        Raises:
            ValueError: Neither temperature is given and the tank sensor is unavailable.
        """
        now, events = self._begin(now)
        if t_avg is None and t_ch is None:
            if self._tank_sensor is None:
                raise ValueError("The tank sensor is unavailable")
            t_avg = t_ch = self._tank_sensor
        before = self._temps()
        if t_ch is not None:
            self.t_ch = t_ch
        if t_avg is not None:
            self.t_avg = t_avg
        if not keep_heat_below:
            self.heat_below = 0.0
            self._draw_capacity.clear()
            self._last_reading = self._tank_sensor
        self._clamp()
        self._bal_avg, self._bal_ch = self.t_avg, self.t_ch
        self._reset_interval(now)
        self._heat_uncredited = 0.0
        self._last_reset = now
        self._classifier.clear_pending()
        events.append(self._record(now, EventKind.CHARGE, {"manual": True}, before))
        return events

    def log_event(
        self,
        now: datetime,
        kind: EventKind,
        change: dict[str, Any],
        before: tuple[float, float] | None = None,
    ) -> ModelEvent:
        """Record an event that is not a model step, such as a calibration change.

        Args:
            now: The time of the event.
            kind: The kind of event.
            change: What changed, a JSON-compatible dict.
            before: T_avg and T_ch before the change, by default those now.

        Returns:
            The recorded event.
        """
        return self._record(
            now, kind, change, self._temps() if before is None else before
        )

    def forget_reading(self, source: str) -> None:
        """Forget the last reading of a counter, so that its next reading is a new start.

        For a source whose entity was replaced: the new entity's first reading must not count
        as a change since the old entity's last one.

        Args:
            source: `water_meter` or `energy_counter`.

        Raises:
            ValueError: The source has no baseline.
        """
        if source == "water_meter":
            self._classifier.forget_meter()
        elif source == "energy_counter":
            self._last_energy = None
        else:
            raise ValueError(f"No baseline for {source}")

    # ----- outputs ------------------------------------------------------------------------

    @property
    def cold_fraction(self) -> float:
        """Return f = (t_ch - t_hot) / (t_ch - t_cold), limited to 0-1, 0 if t_ch <= t_cold."""
        span = self.t_ch - self.t_cold
        if span <= 0:
            return 0.0
        return _clamp01((self.t_ch - self.t_hot) / span)

    @property
    def layers(self) -> Layers:
        """Return how the water lies in the tank, for drawing it.

        During a heating run the heat of the run is drawn in the mixed zone, not in the hot
        layer: f and L are those of `docs/model.md` with H, the heat of the run.
        """
        span = self.t_ch - self.t_cold
        run = 0.0
        cold = self.cold_fraction
        if self._heating:
            energy = self._run_energy - self._startup_used
            run = energy * 1000 / (WATER_HEAT_CAPACITY_WH * self.options.volume)
            if span > 0:
                cold = _clamp01((self.t_ch - self.t_hot + run) / span)
        unusable = 1 - self.options.usable_fraction
        boundary = min(1.0, unusable + cold)
        if boundary > 1 - 1e-9:
            boundary = 1.0  # out of hot water: a rounding error must not leave a ramp
        half_width = max(
            0.0,
            min(
                self.options.thermocline_width / 2,
                boundary - unusable + THERMOCLINE_MIN_HALF_WIDTH,
                boundary,
                1 - boundary,
            ),
        )
        layers = Layers(
            unusable=unusable,
            boundary=boundary,
            half_width=half_width,
            t_cold=self.t_cold,
            t_ch=self.t_ch,
            zone_rise=0.0,
        )
        heat = self.heat_below + run
        if heat <= 0 or span <= 0:
            return layers
        # The mean rise grows with x, so bisection finds the x that holds the heat. 25 steps
        # give x to span / 2**25, under 0.00001 K for any tank.
        low, high = 0.0, span
        if replace(layers, zone_rise=high).mean_rise() > heat:
            for _ in range(25):
                middle = (low + high) / 2
                if replace(layers, zone_rise=middle).mean_rise() < heat:
                    low = middle
                else:
                    high = middle
        return replace(layers, zone_rise=high)

    @property
    def heat_use(self) -> HeatUse:
        """Return the heat left in the hot water and the heat used since the last charge."""
        capacity = WATER_HEAT_CAPACITY_WH * self.options.volume / 1000  # kWh/K
        sums = self._sums
        lift = max(0.0, self.t_ch - self.t_cold)
        return HeatUse(
            since=self._now - timedelta(hours=sums.hours),
            left=self.tank_litres_exact * WATER_HEAT_CAPACITY_WH * lift / 1000,
            showers=capacity * sums.mixed,
            # A reclassification can leave a rounding error below 0.
            other=max(0.0, capacity * self.options.other_hot_share * sums.other),
            loss=capacity * self.options.loss_coefficient * sums.loss,
        )

    @property
    def t_hot(self) -> float:
        """Return the hot-layer average `t_avg - L` in C."""
        return self.t_avg - self.heat_below

    @property
    def balance_cold_fraction(self) -> float:
        """Return f of the energy balance without the sensor bounds, limited to 0-1.

        It is `(t_ch - t_avg) / (t_ch - t_cold)` of the plain balance, which calibration uses
        to estimate the thermocline width.
        """
        span = self._bal_ch - self.t_cold
        if span <= 0:
            return 0.0
        return _clamp01((self._bal_ch - self._bal_avg) / span)

    @property
    def tank_sensor(self) -> float | None:
        """Return the last tank sensor reading in C, None when unavailable."""
        return self._tank_sensor

    def last_draw_end(self, now: datetime) -> DrawEnd | None:
        """Return the state at the end of the last draw, None when there was none.

        A running draw session counts as ending now: the record is built from the current
        state, with `now` as its time.
        """
        if self._classifier.session_active:
            return self._draw_record(now)
        return self._draw_end

    def unavailable_seconds(self, now: datetime) -> dict[str, float]:
        """Return the seconds each source was unavailable since the interval started."""
        result = dict(self._unavailable)
        for source, since in self._down_since.items():
            result[source] = result.get(source, 0.0) + max(
                0.0, (now - since).total_seconds()
            )
        return result

    @property
    def tank_litres_exact(self) -> float:
        """Return max(0, V * (u - f)) in litres, not rounded."""
        return max(
            0.0,
            self.options.volume * (self.options.usable_fraction - self.cold_fraction),
        )

    @property
    def shower_litres_exact(self) -> float:
        """Return the tank litres times (t_ch - t_cold) / (t_mix - t_cold), not rounded."""
        tank = self.tank_litres_exact
        lift = self.options.mix_temperature - self.t_cold
        if self.t_ch <= self.options.mix_temperature or lift <= 0:
            return tank
        return tank * (self.t_ch - self.t_cold) / lift

    @property
    def outputs(self) -> Outputs:
        """Return the four outputs with the rounding of the spec."""
        u = self.options.usable_fraction
        percent = _clamp01((u - self.cold_fraction) / u) * 100 if u > 0 else 0.0
        shower = self.shower_litres_exact
        return Outputs(
            tank_litres=_round_half_up(self.tank_litres_exact),
            shower_litres=_round_half_up(shower),
            percent_charged=_round_half_up(percent),
            shower_minutes=self.shower_time.minutes,
        )

    @property
    def shower_time(self) -> ShowerMinutes:
        """Return the shower minutes left with the flow they use and their range.

        While a shower is in progress with at least 1 minute of flow, the flow is the shower's
        rolling flow; otherwise it is the shower flow in use. The range is the minutes at the
        highest and the lowest flow of the history.
        """
        shower = self.shower_litres_exact
        rolling = self._classifier.rolling_flow
        if rolling is not None and rolling > 0:
            flow, basis = rolling, BASIS_CURRENT_SHOWER
        else:
            flow, basis = self.options.shower_flow, BASIS_MEDIAN
        minutes = _round_half_up(shower / flow)
        flows = self.options.shower_flow_range
        if flows is None:
            low = high = minutes
        else:
            low = _round_half_up(shower / flows[1])
            high = _round_half_up(shower / flows[0])
        return ShowerMinutes(minutes, flow, basis, low, high)

    @property
    def shower_detected(self) -> bool:
        """Return whether a shower or bath is detected."""
        return self._classifier.detected

    @property
    def shower_flow_until(self) -> datetime | None:
        """Return when the draw session of a detected shower expires, None without both.

        Water counts as flowing until then. The session stays open in the model until its
        next call, so the time can be in the past.
        """
        if not self._classifier.detected or not self._classifier.session_active:
            return None
        return self._classifier.session_expiry

    @property
    def next_shower_end(self) -> datetime | None:
        """Return when the shower in progress ends if no water is drawn, None without one.

        The runtime schedules a callback for it, so the end is seen on time.
        """
        return self._classifier.shower_end

    @property
    def next_shower_start(self) -> datetime | None:
        """Return when the draw session in progress becomes a shower, None when it cannot.

        With no shower in progress it is the session start plus the next shower time while the
        bathroom is humid or no humidity sensor reports, or plus the long-draw duration without
        a humidity sensor. It is the earliest moment: the shower starts at the first meter
        increase at or after it.
        """
        return self._classifier.session_shower_time

    @property
    def next_wake_up(self) -> datetime | None:
        """Return when the runtime must call the model next without an input, None when never.

        It is the earlier of the shower end and, only while a draw can still become a shower
        (`next_shower_start` has a time), just past the session expiry, so the countdown to
        a shower start clears when its session ends. The runtime schedules a callback for it.
        """
        wakes = [self.next_shower_end]
        if self.next_shower_start is not None:
            wakes.append(self._classifier.session_expiry)
        return min((wake for wake in wakes if wake is not None), default=None)

    def humidity_silent(self, sensor_id: str, now: datetime) -> bool:
        """Return whether a humidity sensor is silent at `now`.

        It is silent when the silence time is above 0, its last state was not unavailable and
        it has not reported for the silence time. Before its first report it counts from the
        model's start.
        """
        silence = self.options.humidity_silence
        report = self._humidity_reports.get(sensor_id)
        if silence <= 0 or report is None or report.unavailable:
            return False
        last = self._started if report.last_report is None else report.last_report
        return now - last >= timedelta(hours=silence)

    def humidity_degraded(self, now: datetime) -> bool:
        """Return whether a humidity sensor is configured and every one is unavailable or silent.

        Shower detection then falls back to the draw length (see draw-classification).
        """
        return bool(self._humidity_reports) and all(
            report.unavailable or self.humidity_silent(sensor_id, now)
            for sensor_id, report in self._humidity_reports.items()
        )

    def humidity_status(self, now: datetime) -> dict[str, dict[str, Any]]:
        """Return each humidity sensor's last report, unavailable flag and silent state."""
        return {
            sensor_id: {
                "last_report": _iso(report.last_report),
                "unavailable": report.unavailable,
                "silent": self.humidity_silent(sensor_id, now),
            }
            for sensor_id, report in self._humidity_reports.items()
        }

    @property
    def detection_available(self) -> bool:
        """Return whether a detection method (humidity or the long-draw rule) is configured."""
        return bool(self.sources.humidity_sensors) or self.options.long_draw_minutes > 0

    @property
    def heating(self) -> bool:
        """Return whether a heating run is active."""
        return self._heating

    @property
    def interval_sums(self) -> IntervalSums:
        """Return a copy of the energy balance sums since the last charge."""
        return replace(self._sums)

    @property
    def events(self) -> list[ModelEvent]:
        """Return the event log, oldest first."""
        return list(self._events)

    @property
    def last_outside_heat(self) -> datetime | None:
        """Return the time of the last heat outside a run since the last run ended.

        It is read from the event log, which starts empty after a restart.
        """
        for event in reversed(self._events):
            if event.kind == EventKind.HEAT and event.change.get("outside_run"):
                return event.time
            if "run_start" in event.change:  # a charge or a short run
                break
        return None

    def ambient_temperature(self, now: datetime) -> float:
        """Return t_ambient in use at a time.

        The sensor's reading while it is available; its last reading for `ambient_fallback`
        hours after it went unavailable; the `ambient_temperature` option otherwise.
        """
        if not self.sources.ambient_sensor:
            return self.options.ambient_temperature
        if self._ambient_sensor is not None:
            return self._ambient_sensor
        last = self._ambient_last
        if last is not None and now - last[1] < timedelta(
            hours=self.options.ambient_fallback
        ):
            return last[0]
        return self.options.ambient_temperature

    def cold_water_temperature(self, now: datetime) -> float:
        """Return t_cold at a time: the sensor when available, else the seasonal curve."""
        return self._cold_at(now)

    # ----- internals ----------------------------------------------------------------------

    @property
    def last_reset(self) -> datetime | None:
        """Return when T_avg was last replaced (a charge or a manual set_state), None if never."""
        return self._last_reset

    def restore_last_reset(self, time: datetime | None) -> None:
        """Put the time of the last T_avg replacement back to an earlier value (an undo)."""
        self._last_reset = time

    def reset_since(self, time: datetime) -> bool:
        """Return whether T_avg was replaced after `time` (a charge or a manual set_state)."""
        return self._last_reset is not None and self._last_reset > time

    def _resnapshot_draw(self, now: datetime, reclassified: float) -> None:
        """Refresh the open session's record after a reclassification lowered T_avg."""
        if reclassified > 0 and self._last_draw is not None:
            if self._classifier.session_active:
                self._last_draw = replace(
                    self._draw_record(now), time=self._last_draw.time
                )

    def _draw_record(self, time: datetime) -> DrawEnd:
        """Return the current state as a draw end record at `time`."""
        return DrawEnd(
            time=time,
            cold_fraction=self.cold_fraction,
            t_ch=self.t_ch,
            t_avg=self.t_avg,
            t_cold=self.t_cold,
            tank_sensor=self._tank_sensor,
            usable_fraction=self.options.usable_fraction,
        )

    def _collect_draw_end(self, now: datetime) -> None:
        """Keep the record of a draw session that the classifier reports as ended.

        The record is the state after the session's last increase. When the model has no such
        state (the session began before a restart), it is the state now.
        """
        ended = self._classifier.take_session_end()
        if ended is None:
            return
        last = self._last_draw
        if last is None or last.time != ended:
            last = replace(self._draw_record(now), time=ended)
        self._draw_end = last
        self._last_draw = None

    def _collect_shower_end(self, now: datetime) -> list[ModelEvent]:
        """Return the event of a detected shower that the classifier reports as ended.

        Only a shower with enough minutes of flow is a sample of the shower flow (see
        `Calibrator.on_shower`); the event carries its litres, minutes of flow and flow.
        """
        report = self._classifier.take_shower_end()
        if report is None or report.minutes < SHOWER_MIN_MINUTES:
            return []
        change = {
            "litres": report.litres,
            "minutes": report.minutes,
            "flow": report.litres / report.minutes,
        }
        return [self._record(now, EventKind.SHOWER_FLOW, change, self._temps())]

    def _mark(self, source: str, available: bool, now: datetime) -> None:
        """Track how long a source is unavailable within the calibration interval."""
        since = self._down_since.get(source)
        if available:
            if since is not None:
                seconds = max(0.0, (now - since).total_seconds())
                self._unavailable[source] = self._unavailable.get(source, 0.0) + seconds
                del self._down_since[source]
        elif since is None:
            self._down_since[source] = now

    def _note_humidity(
        self,
        now: datetime,
        sensor_id: str,
        valid: bool,
        reported: datetime | None,
    ) -> None:
        """Record a humidity sensor's state: unavailable, or a report at `reported` (else `now`)."""
        report = self._humidity_reports.get(sensor_id)
        if report is None:
            return  # not a configured humidity sensor
        report.unavailable = not valid
        if not valid:
            return
        time = now if reported is None else min(now, reported)
        if report.last_report is None or time > report.last_report:
            report.last_report = time

    def _counter_lag(self, now: datetime) -> bool:
        """Return whether a counter increase now belongs to the run that just ended."""
        end = self._last_run_end
        return (
            not self._heating
            and self.sources.energy_counter
            and end is not None
            and 0 <= (now - end).total_seconds() <= COUNTER_LAG_SECONDS
        )

    def _cold_at(self, now: datetime) -> float:
        """Return t_cold = mean - amplitude * cos(2 pi (doy - coldest_day) / 365)."""
        if self.sources.cold_sensor and self._cold_sensor is not None:
            return self._cold_sensor
        o = self.options
        day = now.timetuple().tm_yday
        return o.cold_mean - o.cold_amplitude * math.cos(
            2 * math.pi * (day - o.cold_coldest_day) / 365
        )

    def _temps(self) -> tuple[float, float]:
        """Return (t_avg, t_ch)."""
        return self.t_avg, self.t_ch

    def _clamp(self) -> None:
        """Keep t_cold <= t_avg <= t_ch <= t_max and 0 <= L <= t_avg - t_cold.

        L may stay above 0 at t_avg = t_ch: the steps that turn it into hot water clear it
        themselves. The plain balance has no L.
        """
        o = self.options
        self.t_ch = min(max(self.t_ch, self.t_cold), o.max_temperature)
        self.t_avg = min(max(self.t_avg, self.t_cold), self.t_ch)
        self._bal_ch = min(max(self._bal_ch, self.t_cold), o.max_temperature)
        self._bal_avg = min(max(self._bal_avg, self.t_cold), self._bal_ch)
        self.heat_below = min(max(self.heat_below, 0.0), self.t_avg - self.t_cold)

    def _record(
        self,
        now: datetime,
        kind: EventKind,
        change: dict[str, Any],
        before: tuple[float, float],
    ) -> ModelEvent:
        """Create an event from the state before and now, and log it."""
        if self._replaying:
            change = {**change, "replayed": True}
        event = ModelEvent(
            time=now,
            kind=kind,
            change=change,
            t_avg_before=before[0],
            t_avg_after=self.t_avg,
            t_ch_before=before[1],
            t_ch_after=self.t_ch,
        )
        last = self._events[-1] if self._events else None
        if kind == EventKind.LOSS and last is not None and last.kind == EventKind.LOSS:
            # Quiet periods log one loss event per tick: merge them so draws stay in the log.
            hours = last.change["hours"] + change["hours"]
            self._events[-1] = replace(
                last,
                change={**change, "hours": hours},
                t_avg_after=event.t_avg_after,
                t_ch_after=event.t_ch_after,
            )
        elif (
            kind == EventKind.HEAT
            and change.get("outside_run")
            and last is not None
            and last.kind == EventKind.HEAT
            and last.change.get("outside_run")
        ):
            # Power outside a run logs a step per input: merge them, as loss events are.
            merged = {
                **change,
                "energy_kwh": last.change["energy_kwh"] + change["energy_kwh"],
                "t_avg_rise": last.change["t_avg_rise"] + change["t_avg_rise"],
                "below_hot_layer": last.change.get("below_hot_layer", 0.0)
                + change["below_hot_layer"],
                "released": last.change.get("released", 0.0) + change["released"],
                "dropped": last.change.get("dropped", 0.0) + change["dropped"],
            }
            self._events[-1] = replace(
                last,
                time=now,
                change=merged,
                t_avg_after=event.t_avg_after,
                t_ch_after=event.t_ch_after,
            )
        else:
            self._events.append(event)
        return event

    def _begin(self, now: datetime) -> tuple[datetime, list[ModelEvent]]:
        """Start every input: standing loss up to now, t_cold, bounds, an ended run.

        Returns:
            The time to use (never before the last one) and the events so far.
        """
        now = max(now, self._now)
        events = self._step_loss(now)
        if not self._heating:
            # Power since its last reading counts before anything else changes, so a sensor
            # raise or a run start sees the heat.
            events += self._integrate_power(now)
        events += self._refresh_cold(now)
        events += self._evaluate_heating(now)
        return now, events

    def _step_loss(self, now: datetime) -> list[ModelEvent]:
        """Apply standing loss from the last step to `now`: t -= k * (t - t_ambient) * dt."""
        hours = (now - self._now).total_seconds() / 3600
        self._now = max(now, self._now)
        if hours <= 0:
            return []
        before = self._temps()
        o = self.options
        factor = min(1.0, o.loss_coefficient * hours)
        amb = self.ambient_temperature(now)
        self._sums.hours += hours
        self._sums.loss += max(0.0, self._bal_avg - amb) * hours
        self.t_avg -= factor * max(0.0, self.t_avg - amb)
        self.t_ch -= factor * max(0.0, self.t_ch - amb)
        # The heat below the hot layer loses its share: k * L * dt.
        self.heat_below -= factor * self.heat_below
        self._clamp()
        self._bal_avg -= factor * max(0.0, self._bal_avg - amb)
        self._bal_ch -= factor * max(0.0, self._bal_ch - amb)
        if self._temps() == before:
            return []
        return [self._record(now, EventKind.LOSS, {"hours": hours}, before)]

    def _refresh_cold(self, now: datetime) -> list[ModelEvent]:
        """Update t_cold and keep the bounds. A clamp it causes is logged as a sensor bound."""
        before = self._temps()
        self.t_cold = self._cold_at(now)
        self._clamp()
        if self._temps() == before:
            return []
        change = {"rules": ["t_cold_clamp"], "t_cold": self.t_cold}
        return [self._record(now, EventKind.SENSOR_BOUND, change, before)]

    def _apply_draw(self, now: datetime, dv: float, *, mixed: bool) -> list[ModelEvent]:
        """Take the energy of a draw of `dv` litres: dt_avg = -dv * lift / V, in K."""
        before = self._temps()
        drop = (
            self._mixed_drop(dv, self.t_ch)
            if mixed
            else self._other_drop(dv, self.t_ch)
        )
        bal_drop = (
            self._mixed_drop(dv, self._bal_ch)
            if mixed
            else self._other_drop(dv, self._bal_ch)
        )
        self._note_capacity(now, self._full_drop(dv, self.t_ch) - drop)
        self.t_avg -= drop
        self._bal_avg -= bal_drop
        if mixed:
            self._sums.mixed += bal_drop
        else:
            self._sums.other += self._other_drop(dv, self._bal_ch, share=1.0)
        self._clamp()
        if self._heating:
            self._draw_log.append((now, dv, "mixed" if mixed else "other"))
        change = {"litres": dv, "mixed": mixed}
        return [self._record(now, EventKind.DRAW, change, before)]

    def _apply_reclassify(self, now: datetime, dv: float) -> list[ModelEvent]:
        """Correct the model by the energy difference of `dv` litres that turned out mixed.

        T_avg leaves out what cap steps took already for the recent water, beyond the capacity
        that is left. The plain balance has no cap steps, so it takes the whole difference.
        """
        if dv <= 0:
            return []
        before = self._temps()
        self._prune_capacity(now)
        extra = self._mixed_drop(dv, self.t_ch) - self._other_drop(dv, self.t_ch)
        left_out = self._leave_out(extra - self._take_capacity(extra))
        self.t_avg -= extra - left_out
        self._bal_avg -= self._mixed_drop(dv, self._bal_ch) - self._other_drop(
            dv, self._bal_ch
        )
        self._sums.mixed += self._mixed_drop(dv, self._bal_ch)
        self._sums.other -= self._other_drop(dv, self._bal_ch, share=1.0)
        self._clamp()
        if self._heating:
            self._draw_log.append((now, dv, "reclass"))
        change = {"reclassified_litres": dv}
        if left_out > 0:
            change["left_out"] = left_out
        return [self._record(now, EventKind.DRAW, change, before)]

    def _full_drop(self, dv: float, t_ch: float) -> float:
        """Return the most `dv` litres can take in K: hot water at t_ch out, cold water in."""
        return dv * max(0.0, t_ch - self.t_cold) / self.options.volume

    def _prune_capacity(self, now: datetime) -> None:
        """Forget the water drawn more than CAP_DRAW_MINUTES before `now`."""
        limit = now - timedelta(minutes=CAP_DRAW_MINUTES)
        self._draw_capacity = [c for c in self._draw_capacity if c.time >= limit]

    def _note_capacity(self, now: datetime, capacity: float) -> None:
        """Keep a draw's remaining capacity in K: what its drop left of `_full_drop`."""
        self._prune_capacity(now)
        if capacity > 1e-12:
            self._draw_capacity.append(DrawCapacity(now, capacity))

    def _take_capacity(self, amount: float, *, cap_step: bool = False) -> float:
        """Use up `amount` K of the capacities that are left, and return what was used.

        A cap step takes from the oldest draw first, and the draw remembers what it took. A
        reclassification takes from the newest first.
        """
        used = 0.0
        for entry in self._draw_capacity if cap_step else reversed(self._draw_capacity):
            step = min(entry.left, amount - used)
            entry.left -= step
            if cap_step:
                entry.taken += step
            used += step
            if used >= amount:
                break
        # A draw with nothing left stays until it expires while it knows what a cap step took.
        self._draw_capacity = [
            c for c in self._draw_capacity if c.left > 1e-12 or c.taken > 1e-12
        ]
        return used

    def _leave_out(self, amount: float) -> float:
        """Return how much of `amount` K cap steps already took for the recent draws, newest first.

        What is left out once is taken off the draws, so a later reclassification applies it.
        """
        left_out = 0.0
        for entry in reversed(self._draw_capacity):
            step = min(entry.taken, max(0.0, amount - left_out))
            entry.taken -= step
            left_out += step
        return left_out

    def _cap_step(self, now: datetime, step: float) -> tuple[float, float]:
        """Lower T_hot by `step` K: T_avg falls by what recent draws can explain, L takes the rest.

        Returns:
            The K removed from T_avg and the K mixed into L.
        """
        self._prune_capacity(now)
        removed = self._take_capacity(step, cap_step=True)
        self.t_avg -= removed
        self.heat_below += step - removed
        return removed, step - removed

    def _just_charged(self, now: datetime) -> bool:
        """Return whether the whole tank is still at t_ch, as a charge or a manual state left it.

        No heat outside a run was counted and no short run ended since then, and no recent draw
        can explain a cap step.
        """
        self._prune_capacity(now)
        return (
            self.t_avg >= self.t_ch - 1e-9
            and self.heat_below <= 0
            and self._sums.heat <= 0
            and self._short_runs == 0
            and not any(c.left > 1e-12 for c in self._draw_capacity)
        )

    def _mixed_drop(self, dv: float, t_ch: float) -> float:
        """Return the drop of a mixed draw in K: dv * (min(t_mix, t_ch) - t_cold) / V."""
        lift = min(self.options.mix_temperature, t_ch) - self.t_cold
        return max(0.0, dv * lift) / self.options.volume

    def _other_drop(self, dv: float, t_ch: float, share: float | None = None) -> float:
        """Return the drop of an other draw in K: share * dv * (t_ch - t_cold) / V."""
        share = self.options.other_hot_share if share is None else share
        return share * dv * max(0.0, t_ch - self.t_cold) / self.options.volume

    def _apply_heat(self, now: datetime, de: float) -> list[ModelEvent]:
        """Raise t_avg by de * 1000 / (1.163 * V) K for `de` kWh, after the start-up energy."""
        before = self._temps()
        de = max(0.0, de)
        self._run_energy += de
        skipped = min(de, max(0.0, self.options.startup_energy - self._startup_used))
        self._startup_used += skipped
        rise = (de - skipped) * 1000 / (WATER_HEAT_CAPACITY_WH * self.options.volume)
        self._raise_average(rise)
        # A raise by the tank sensor does not count this heat twice. A charge clears it.
        self._heat_uncredited += rise
        change = {"energy_kwh": de, "startup_used_kwh": skipped, "t_avg_rise": rise}
        return [self._record(now, EventKind.HEAT, change, before)]

    def _apply_outside_heat(self, now: datetime, de: float) -> list[ModelEvent]:
        """Raise t_avg by de * 1000 / (1.163 * V) K for heat while no run is active.

        No start-up energy, no charge and no reset: the circuit already runs, for cooling.
        The rise up to t_ch also goes to L, and it is not an uncredited heat of the raise rule.
        Beyond t_ch the heat raises t_ch with t_avg and moves L into the hot layer, K for K,
        unless the last tank sensor reading is below `t_ch - tolerance`: then t_avg stops at
        t_ch and the rest is dropped. The plain balance and the heat sum count the whole rise.
        """
        before = self._temps()
        de = max(0.0, de)
        rise = de * 1000 / (WATER_HEAT_CAPACITY_WH * self.options.volume)
        # Up to t_ch the heat enters below the hot layer: energy, not hot water.
        room = max(0.0, self.t_ch - self.t_avg)
        below = min(rise, room)
        beyond = rise - below
        self.heat_below += below
        self.t_avg = self.t_ch if rise >= room else self.t_avg + below
        reading = self._last_reading
        released = dropped = 0.0
        if reading is not None and reading < self.t_ch - self.options.sensor_tolerance:
            dropped = beyond
        else:
            # Beyond t_ch it is hot water, and it moves as many K of L into the hot layer.
            released = min(beyond, self.heat_below)
            self.heat_below -= released
            self.t_avg += beyond
            self.t_ch = max(self.t_ch, self.t_avg)
        self._raise_balance(rise)
        self._clamp()
        self._sums.heat += rise
        change = {
            "energy_kwh": de,
            "t_avg_rise": rise - dropped,
            "below_hot_layer": below,
            "released": released,
            "dropped": dropped,
            "outside_run": True,
        }
        return [self._record(now, EventKind.HEAT, change, before)]

    def _raise_average(self, rise: float) -> None:
        """Raise t_avg and the balance by `rise` K, with t_ch at least t_avg, and clamp.

        Heat that lifts t_avg to or past t_ch makes the whole tank hot water, so it clears L.
        """
        if rise > 0 and rise >= self.t_ch - self.t_avg:
            self.heat_below = 0.0
        self.t_avg += rise
        self.t_ch = max(self.t_ch, self.t_avg)
        self._raise_balance(rise)
        self._clamp()

    def _raise_balance(self, rise: float) -> None:
        """Raise the plain balance by `rise` K, with its t_ch at least its t_avg."""
        self._bal_avg += rise
        self._bal_ch = max(self._bal_ch, self._bal_avg)

    def _integrate_power(self, now: datetime) -> list[ModelEvent]:
        """Apply the energy of the heat power since its last reading (left Riemann sum).

        Only while power is the energy source: de = P * dt, P in W, dt in h. Outside a run it
        counts only a reading above the power threshold, so standby readings do not add up.
        The part within the counter lag after a run end is the run's tail, whatever the
        option: for the closure only after a charge, T_avg after a short run. Only the part
        beyond the lag is heat outside a run, and it counts only with the option on.
        """
        src = self.sources
        if (
            not src.power
            or src.energy_counter
            or self._power is None
            or self._power_time is None
        ):
            return []
        outside = not self._heating
        if outside and self._power <= self.options.power_threshold:
            return []
        start = self._power_time
        total = max(0.0, (now - start).total_seconds()) / 3600
        self._power_time = now
        if total <= 0:
            return []
        if not outside:
            return self._apply_heat(now, self._power * total / 1000)
        lag = 0.0
        end = self._last_run_end
        if end is not None:
            lag_end = end + timedelta(seconds=COUNTER_LAG_SECONDS)
            lag = max(0.0, (min(now, lag_end) - max(start, end)).total_seconds() / 3600)
        events: list[ModelEvent] = []
        if lag > 0:
            de = self._power * lag / 1000
            if self._last_run_short:
                events += self._apply_heat(now, de)
            else:
                change = {"counter_lag_kwh": de, "run_end": _iso(end)}
                events.append(self._record(now, EventKind.HEAT, change, self._temps()))
        if self.options.outside_heat and total - lag > 0:
            events += self._apply_outside_heat(now, self._power * (total - lag) / 1000)
        return events

    def _follow_sensor(self, now: datetime) -> list[ModelEvent]:
        """Without a heat input, rise to the tank sensor while heating is active."""
        t_s = self._tank_sensor
        src = self.sources
        if not self._heating or src.energy_counter or src.power or t_s is None:
            return []
        if t_s <= self.t_avg and t_s <= self.t_ch:
            return []
        before = self._temps()
        self.t_avg = max(self.t_avg, t_s)
        self.t_ch = max(self.t_ch, t_s)
        self._bal_avg = max(self._bal_avg, t_s)
        self._bal_ch = max(self._bal_ch, t_s)
        if self.t_avg >= self.t_ch:
            self.heat_below = 0.0  # the sensor shows the whole tank as hot water
        self._clamp()
        return [self._record(now, EventKind.HEAT, {"sensor": t_s}, before)]

    def _apply_sensor_bounds(self, now: datetime) -> list[ModelEvent]:
        """Apply the sensor rules of D5 while heating is not active."""
        t_s = self._tank_sensor
        if t_s is None or self._heating:
            return []
        o = self.options
        h = o.sensor_height
        w = o.thermocline_width
        delta = o.sensor_tolerance
        before = self._temps()
        rules: list[str] = []
        from_below = 0.0
        removed = mixed = 0.0
        if t_s > self.t_ch + delta:
            # T_ch to the sensor, T_hot by the same step. The rise comes first from L (heat
            # outside a run that proves to be hot water), then from the metered heat of short
            # runs that raised T_avg already (the credit); only the rest raises T_avg.
            step = t_s - self.t_ch
            taken = min(step, self.heat_below)
            self.heat_below -= taken
            from_below += taken
            rest = step - taken
            credit = min(rest, self._heat_uncredited)
            self._heat_uncredited -= credit
            self.t_ch = t_s
            self.t_avg += rest - credit
            rules.append("raise_t_ch")
        self._clamp()
        span = self.t_ch - self.t_cold
        if span > 0:
            # h - w / 2 and h + w / 2, limited to 0-1.
            f_lo = _clamp01(h - w / 2)
            f_hi = _clamp01(h + w / 2)
            if t_s >= self.t_ch - delta:
                # The cold layer is below the sensor: f <= f_lo.
                floor = self.t_ch - f_lo * span
                if self.t_hot < floor:
                    # The rise of T_hot comes first from L, then from new heat.
                    rise = floor - self.t_hot
                    taken = min(rise, self.heat_below)
                    self.heat_below -= taken
                    from_below += taken
                    self.t_avg += rise - taken
                    rules.append("lower_bound")
            elif t_s <= self.t_cold + delta:
                # The cold layer has passed the sensor: f >= f_hi.
                cap = self.t_ch - f_hi * span
                if self.t_hot > cap + 1e-9 and not self._just_charged(now):
                    removed, mixed = self._cap_step(now, self.t_hot - cap)
                    rules.append("cold_cap")
            else:
                # The thermocline is at the sensor: s = (t_s - t_cold) / (t_ch - t_cold),
                # f_s = f_hi - s * (f_hi - f_lo), t_s_avg = t_ch - f_s * (t_ch - t_cold).
                s = (t_s - self.t_cold) / span
                f_s = f_hi - s * (f_hi - f_lo)
                t_s_avg = self.t_ch - f_s * span
                # q grows from 0 at t_ch - tolerance to 1 at t_ch - 2 * tolerance, so the cap
                # moves smoothly from t_ch to the linear cap.
                q = _clamp01(((self.t_ch - delta) - t_s) / delta) if delta > 0 else 1.0
                cap = self.t_ch - q * (self.t_ch - (t_s_avg + o.sensor_margin))
                if self.t_hot > cap + 1e-9 and not self._just_charged(now):
                    removed, mixed = self._cap_step(now, self.t_hot - cap)
                    rules.append("thermocline_cap")
        self._clamp()
        if not rules:
            return []
        change: dict[str, Any] = {"rules": rules, "sensor": t_s}
        if from_below > 0:
            change["from_below"] = from_below
        if _CAP_RULES.intersection(rules):
            change["removed"] = removed
            change["mixed"] = mixed
        return [self._record(now, EventKind.SENSOR_BOUND, change, before)]

    # ----- heating runs -------------------------------------------------------------------

    def _decide(self, now: datetime) -> tuple[bool, datetime] | None:
        """Ask the first configured detector that can decide whether heating is active.

        An unavailable detector holds the heating state (None) for 15 minutes, then the next
        configured one decides until it returns.

        Returns:
            (active, t_end), where t_end is when a run would have ended, or None to hold.
        """
        src = self.sources
        hold = timedelta(seconds=DETECTOR_HOLD_SECONDS)
        if src.heating_binary:
            if self._binary is not None:
                return bool(self._binary), now
            if now - self._binary_lost < hold:
                return None
        if src.power:
            if self._power is not None:
                return self._power > self.options.power_threshold, now
            if now - self._power_lost < hold:
                return None
        if src.energy_counter:
            last = self._last_increase
            if last is None:
                return False, now
            timeout = timedelta(seconds=HEATING_TIMEOUT_SECONDS)
            # The timeout only finds the end: the run ended at the last increase.
            if self._run_start is not None:
                last = max(last, self._run_start)
            return now - self._last_increase < timeout, last
        return None

    def _evaluate_heating(self, now: datetime) -> list[ModelEvent]:
        """Start or end a heating run when the detecting source says so."""
        decision = self._decide(now)
        if decision is None:
            return []
        active, t_end = decision
        if active and not self._heating:
            self._start_run(now)
        elif not active and self._heating:
            return self._end_run(now, t_end)
        return []

    def _start_run(self, now: datetime) -> None:
        """Start a heating run and remember the state the calibration interval ends in."""
        self._heating = True
        self._run_start = now
        self._run_energy = 0.0
        self._startup_used = 0.0
        self._run_start_avg = self.t_avg
        self._run_snapshot = replace(self._sums)
        self._draw_log.clear()
        self._last_run_short = False
        if self._power is not None:
            # Power before the run start is not part of the run (`_begin` has counted it as
            # heat outside a run already).
            self._power_time = now

    def _charge_temperature(self, t_end: datetime) -> tuple[float | None, str]:
        """Return the charged temperature and its source.

        The highest mean of flow and return over the last 2 minutes before the run ended,
        else the tank sensor.
        """
        if self.sources.flow_return:
            start = t_end - timedelta(seconds=CHARGE_WINDOW_SECONDS)
            samples: list[tuple[float | None, float | None]] = []
            prior: tuple[float | None, float | None] | None = None
            for time, flow, ret in self._ring:
                if time <= start:
                    prior = (flow, ret)
                elif time <= t_end:
                    samples.append((flow, ret))
            if prior is not None:
                samples.insert(0, prior)
            means = [(f + r) / 2 for f, r in samples if f is not None and r is not None]
            if means:
                return max(means), "flow_return"
        if self._tank_sensor is not None:
            return self._tank_sensor, "tank_sensor"
        return None, "none"

    def _end_run(self, now: datetime, t_end: datetime) -> list[ModelEvent]:
        """End the run: T_avg = T_ch = the charged temperature."""
        events = self._integrate_power(now)
        before = self._temps()
        start = self._run_start
        if start is not None and (t_end - start).total_seconds() < MIN_RUN_MINUTES * 60:
            return events + self._end_short_run(now, t_end, before)
        charge, source = self._charge_temperature(t_end)
        run_sums = self._run_sums(t_end, now)
        change: dict[str, Any] = {
            "charge_temperature": charge,
            "source": source,
            "run_start": _iso(self._run_start),
            "run_end": t_end.isoformat(),
            "run_energy_kwh": self._run_energy,
            "startup_used_kwh": self._startup_used,
            "startup_energy_kwh": self.options.startup_energy,
            "run_start_t_avg": self._run_start_avg,
            "previous_charge_temperature": self._last_charge_temp,
            "interval": self._run_snapshot.as_dict(),
            "run": run_sums.as_dict(),
            "unavailable_seconds": self.unavailable_seconds(now),
            "short_runs": self._short_runs,
        }
        late = [entry for entry in self._draw_log if entry[0] > t_end]
        self._draw_log.clear()
        self._heating = False
        self._run_start = None
        self._run_energy = 0.0
        self._startup_used = 0.0
        self._last_run_end = t_end
        # The run heated the tank, so of the readings before its end only one in force counts.
        self._last_reading = self._tank_sensor
        if charge is None:
            # Nothing to charge to: the closure is not valid, so the interval starts again.
            self._reset_interval(now)
            self._classifier.clear_pending(until=t_end)
            return [*events, self._record(now, EventKind.CHARGE, change, before)]
        self.t_avg = self.t_ch = self._bal_avg = self._bal_ch = charge
        self.heat_below = 0.0
        self._draw_capacity.clear()
        self._clamp()
        self._last_reset = now
        self._reset_interval(now)
        self._heat_uncredited = 0.0
        self._classifier.clear_pending(until=t_end)
        self._last_charge_temp = self.t_ch
        events.append(self._record(now, EventKind.CHARGE, change, before))
        return events + self._replay_late_draws(now, t_end, late)

    def _end_short_run(
        self, now: datetime, t_end: datetime, before: tuple[float, float]
    ) -> list[ModelEvent]:
        """End a run shorter than the minimum: its heat stays in T_avg, and nothing charges."""
        change = {
            "run_start": _iso(self._run_start),
            "run_end": t_end.isoformat(),
            "run_energy_kwh": self._run_energy,
            "startup_used_kwh": self._startup_used,
        }
        # The run's energy and start-up energy used stay until the next run starts: the counter
        # lag after this run goes through the same start-up energy.
        self._heating = False
        self._run_start = None
        self._draw_log.clear()
        self._last_run_end = t_end
        self._last_run_short = True
        self._short_runs += 1
        return [self._record(now, EventKind.SHORT_RUN, change, before)]

    def _run_sums(self, t_end: datetime, now: datetime) -> IntervalSums:
        """Return the balance sums of the run: from its start to `t_end`.

        A counter-timeout end is found late, so the sums are those taken at the last counter
        increase. They hold the in-run draws and loss that the closure equation needs.
        """
        start = self._run_snapshot
        if t_end >= now:
            end = self._sums
        elif t_end == self._last_increase and self._increase_sums is not None:
            end = self._increase_sums
        else:
            end = start
        return IntervalSums(
            hours=max(0.0, end.hours - start.hours),
            loss=end.loss - start.loss,
            other=end.other - start.other,
            mixed=end.mixed - start.mixed,
            heat=end.heat - start.heat,
        )

    def _replay_late_draws(
        self, now: datetime, t_end: datetime, late: list[tuple[datetime, float, str]]
    ) -> list[ModelEvent]:
        """Apply loss and draws between a run end and the moment it was found to the new charge.

        A counter timeout finds the end late. The charge as of the run end overwrote what
        happened since, so replay it from the run end, into the new interval.
        """
        if t_end >= now:
            return []
        self._now = t_end
        events: list[ModelEvent] = []
        # Other-draw litres after the run end that a detection can still reclassify.
        window = timedelta(minutes=self.options.reclassify_window)
        others: list[tuple[datetime, float]] = []
        self._replaying = True
        try:
            for time, dv, kind in late:
                events += self._step_loss(time)
                if kind == "reclass":
                    # Only litres after the run end: the charge already reflects the rest.
                    dv = sum(amount for t, amount in others if t >= time - window)
                    others.clear()
                    events += self._apply_reclassify(time, dv)
                else:
                    if kind == "other":
                        others.append((time, dv))
                    events += self._apply_draw(time, dv, mixed=kind == "mixed")
            events += self._step_loss(now)
        finally:
            self._replaying = False
        return events

    def _reset_interval(self, now: datetime) -> None:
        """Start a new calibration interval at `now`."""
        self._sums = IntervalSums()
        self._short_runs = 0
        self._last_charge_temp = None
        self._run_snapshot = IntervalSums()
        self._increase_sums = None
        self._unavailable = {}
        self._down_since = dict.fromkeys(self._down_since, now)

    # ----- persistence --------------------------------------------------------------------

    def to_dict(self) -> dict[str, Any]:
        """Return the full model state as a JSON-compatible dict (options are not included)."""
        return {
            "version": STATE_VERSION,
            "t_avg": self.t_avg,
            "t_ch": self.t_ch,
            "bal_avg": self._bal_avg,
            "bal_ch": self._bal_ch,
            "now": self._now.isoformat(),
            "tank_sensor": self._tank_sensor,
            "last_tank_reading": self._last_reading,
            "cold_sensor": self._cold_sensor,
            "ambient_sensor": self._ambient_sensor,
            "ambient_last": None
            if self._ambient_last is None
            else {
                "value": self._ambient_last[0],
                "time": self._ambient_last[1].isoformat(),
            },
            "binary": self._binary,
            "power": self._power,
            "draw_log": [[t.isoformat(), dv, kind] for t, dv, kind in self._draw_log],
            "binary_lost": self._binary_lost.isoformat(),
            "power_lost": self._power_lost.isoformat(),
            "last_energy": self._last_energy,
            "last_increase": _iso(self._last_increase),
            "ring": [[t.isoformat(), f, r] for t, f, r in self._ring],
            "heating": self._heating,
            "run_start": _iso(self._run_start),
            "run_energy": self._run_energy,
            "startup_used": self._startup_used,
            "run_start_avg": self._run_start_avg,
            "run_snapshot": self._run_snapshot.as_dict(),
            "sums": self._sums.as_dict(),
            "last_charge_temp": self._last_charge_temp,
            "increase_sums": None
            if self._increase_sums is None
            else self._increase_sums.as_dict(),
            "last_run_end": _iso(self._last_run_end),
            "short_runs": self._short_runs,
            "last_run_short": self._last_run_short,
            "heat_uncredited": self._heat_uncredited,
            "heat_below_hot_layer": self.heat_below,
            "unavailable": self._unavailable,
            "down_since": {s: t.isoformat() for s, t in self._down_since.items()},
            "humidity_reports": {
                sensor_id: {
                    "last_report": _iso(report.last_report),
                    "unavailable": report.unavailable,
                }
                for sensor_id, report in self._humidity_reports.items()
            },
            "classifier": self._classifier.to_dict(),
            "draw_end": None if self._draw_end is None else self._draw_end.as_dict(),
            "last_draw": None if self._last_draw is None else self._last_draw.as_dict(),
            "last_reset": _iso(self._last_reset),
        }

    @classmethod
    def from_dict(
        cls,
        options: ModelOptions,
        sources: Sources,
        data: dict[str, Any],
        *,
        max_events: int = 500,
    ) -> TankModel:
        """Restore a model from `to_dict` output.

        Args:
            options: The tuning values now in force.
            sources: Which sources are configured now.
            data: A dict produced by `to_dict`.
            max_events: Size of the event log, which starts empty.

        Returns:
            The restored model.

        Raises:
            ValueError: The data is malformed or from an unknown version.
        """
        try:
            if data["version"] != STATE_VERSION:
                raise ValueError(f"Unknown model state version {data['version']}")
            model = cls(
                options,
                sources,
                datetime.fromisoformat(data["now"]),
                float(data["t_avg"]),
                float(data["t_ch"]),
                max_events=max_events,
                # A source that is no longer configured has no say: its reading is dropped.
                cold_sensor=data["cold_sensor"] if sources.cold_sensor else None,
                ambient_sensor=data.get("ambient_sensor")
                if sources.ambient_sensor
                else None,
            )
            # Added with the ambient sensor: older saved states lack it.
            if sources.ambient_sensor:
                if (last := data.get("ambient_last")) is not None:
                    model._ambient_last = (
                        float(last["value"]),
                        datetime.fromisoformat(last["time"]),
                    )
                if model._ambient_sensor is not None:
                    model._ambient_restored = model._now
            model._bal_avg = float(data["bal_avg"])
            model._bal_ch = float(data["bal_ch"])
            model._tank_sensor = data["tank_sensor"]
            # Added with the heat below the hot layer: older saved states lack it.
            model._last_reading = data.get("last_tank_reading", model._tank_sensor)
            model._binary = data["binary"]
            model._power = data["power"]
            # The power integration start is not restored: it restarts at the first reading,
            # so downtime adds no energy.
            model._draw_log = [
                (datetime.fromisoformat(t), float(dv), kind)
                for t, dv, kind in data["draw_log"]
            ]
            model._binary_lost = datetime.fromisoformat(data["binary_lost"])
            model._power_lost = datetime.fromisoformat(data["power_lost"])
            model._last_energy = data["last_energy"]
            model._last_increase = _from_iso(data["last_increase"])
            model._ring = [
                (datetime.fromisoformat(t), f, r) for t, f, r in data["ring"]
            ]
            model._heating = bool(data["heating"])
            model._run_start = _from_iso(data["run_start"])
            model._run_energy = float(data["run_energy"])
            model._startup_used = float(data["startup_used"])
            model._run_start_avg = float(data["run_start_avg"])
            model._run_snapshot = IntervalSums.from_dict(data["run_snapshot"])
            model._sums = IntervalSums.from_dict(data["sums"])
            model._last_charge_temp = data["last_charge_temp"]
            # Added with the calibration bookkeeping: older saved states lack them.
            if data.get("increase_sums") is not None:
                model._increase_sums = IntervalSums.from_dict(data["increase_sums"])
            model._last_run_end = _from_iso(data.get("last_run_end"))
            model._short_runs = int(data.get("short_runs", 0))
            model._last_run_short = bool(data.get("last_run_short", False))
            model._heat_uncredited = float(data.get("heat_uncredited", 0.0))
            # Added with the heat below the hot layer: older saved states lack it.
            model.heat_below = float(data.get("heat_below_hot_layer", 0.0))
            model._unavailable = {
                s: float(v) for s, v in data.get("unavailable", {}).items()
            }
            model._down_since = {
                s: datetime.fromisoformat(t)
                for s, t in data.get("down_since", {}).items()
            }
            # Added with the humidity silence: older saved states lack it, and a sensor that is
            # no longer configured has no say.
            for sensor_id, item in data.get("humidity_reports", {}).items():
                if sensor_id in model._humidity_reports:
                    model._humidity_reports[sensor_id] = HumidityReport(
                        last_report=_from_iso(item.get("last_report")),
                        unavailable=bool(item.get("unavailable", False)),
                    )
            model._classifier.restore(data["classifier"])
            # Added with "Hot water ran out": older saved states lack it.
            if (draw_end := data.get("draw_end")) is not None:
                model._draw_end = DrawEnd.from_dict(draw_end)
            model._last_reset = _from_iso(data.get("last_reset"))
            if (last_draw := data.get("last_draw")) is not None:
                model._last_draw = DrawEnd.from_dict(last_draw)
            model._clamp()
        except (KeyError, TypeError, AttributeError) as err:
            raise ValueError(f"Invalid model state: {err}") from err
        return model


__all__ = [
    "DrawEnd",
    "EventKind",
    "HumidityReport",
    "IntervalSums",
    "ModelEvent",
    "ModelOptions",
    "Outputs",
    "Sources",
    "TankModel",
]
