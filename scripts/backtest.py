"""Backtest the tank model and the setup fit on recorded history.

Usage:
    uv run --no-project scripts/backtest.py INPUT [--volume LITRES] [--sensor-height FRACTION]
        [--options JSON | --options-file FILE] [--lock PARAMETER ...] [--days N]
        [--map-file FILE.json] [--map STEM=ROLE ...] [--water-unit UNIT]

`INPUT` is a replay fixture (one JSON file, the format of `scripts/anonymise.py`) or a history
export folder as written by `scripts/history.py` (one `<stem>.json` per source with
`[time, state]` rows). The tank volume and sensor height come from a fixture; an export needs
`--volume` and takes `--sensor-height` (default 0.5). A stem that is a role name needs no
mapping, any other stem is mapped to a role by `--map STEM=ROLE` or a JSON file
`{"stem": "role"}` (such a file holds installation names and stays in `private/`). Files whose
stem has no role are left out. Meters have no unit in an export, so `--water-unit` (default
m3) names it.

`--options` takes the tuning values as JSON (the field names of `ModelOptions`, for example
`{"sensor_tolerance": 2.0}`), `--lock` keeps a learned parameter at its option value, and
`--days` fits the last N days only.

It replays the history twice through the same code as the setup fit of a config entry
(`setup_fit.py`) and prints:
  - the charge error at every closure, with the options as given and with the fitted ones, and
    per closure the heat outside runs of its interval in K, and the cap steps of the tank
    sensor (thermocline cap and cold cap) with the K the model removed from T_avg and the K it
    mixed into L, from the replay with
    the options as given;
  - the quiet windows of at least 5 hours of the setup fit, with their estimates and the hours
    since the last heat outside a run;
  - the outputs through every shower;
  - the fitted parameters;
  - the mean absolute charge error with the fitted parameters against the options as given.

The pure modules import only the standard library, but the package `__init__` imports Home
Assistant. So this script loads `model.py`, `classification.py`, `calibration.py` and
`setup_fit.py` as a package of its own, without that `__init__`. They need Python 3.14, the
version of the repository (`.python-version`), which `uv run` selects; no packages are needed.
Standard library only.
"""

import argparse
from dataclasses import dataclass
from datetime import datetime
import importlib
import json
from pathlib import Path
import sys
import types
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
PACKAGE_DIR = ROOT / "custom_components" / "hot_water_tank_estimator"
PURE_PACKAGE = "hwte_pure"
MIN_PYTHON = (3, 14)
DEFAULT_SENSOR_HEIGHT = 0.5


def load_pure() -> types.SimpleNamespace:
    """Load the pure modules without the package `__init__` (which imports Home Assistant).

    Returns:
        A namespace with the modules `const`, `model`, `calibration` and `setup_fit`.
    """
    if sys.version_info < MIN_PYTHON:
        raise SystemExit(
            "The model needs Python 3.14 or later: run `uv run --no-project scripts/backtest.py`"
        )
    if PURE_PACKAGE not in sys.modules:
        package = types.ModuleType(PURE_PACKAGE)
        package.__path__ = [str(PACKAGE_DIR)]
        sys.modules[PURE_PACKAGE] = package
    return types.SimpleNamespace(
        **{
            name: importlib.import_module(f"{PURE_PACKAGE}.{name}")
            for name in ("const", "model", "calibration", "setup_fit")
        }
    )


def read_history(
    pure: types.SimpleNamespace,
    path: Path,
    *,
    stem_roles: dict[str, str] | None = None,
    water_unit: str = "m3",
) -> tuple[Any, dict[str, float]]:
    """Read a fixture or an export folder.

    Args:
        pure: The loaded pure modules.
        path: A fixture file or an export folder.
        stem_roles: The role of each file stem of an export (stems named like a role need none).
        water_unit: The water meter unit of an export.

    Returns:
        The history and the tank figures a fixture holds (`volume`, `sensor_height`).

    Raises:
        SystemExit: The path is neither, or an export has no readable source.
    """
    setup_fit = pure.setup_fit
    if path.is_file():
        data = json.loads(path.read_text(encoding="utf-8"))
        return setup_fit.history_from_fixture(data), dict(data.get("tank", {}))
    if not path.is_dir():
        raise SystemExit(f"{path} is neither a fixture file nor an export folder")
    stem_roles = stem_roles or {}
    roles = {
        setup_fit.TANK_TEMPERATURE,
        setup_fit.WATER_METER,
        setup_fit.DHW_ENERGY,
        setup_fit.DHW_POWER,
        setup_fit.DHW_HEATING,
        setup_fit.FLOW_TEMPERATURE,
        setup_fit.RETURN_TEMPERATURE,
        setup_fit.BATHROOM_HUMIDITY,
        setup_fit.COLD_WATER_TEMPERATURE,
        setup_fit.AMBIENT_TEMPERATURE,
    }
    series = []
    for file in sorted(path.glob("*.json")):
        role = stem_roles.get(file.stem, file.stem if file.stem in roles else None)
        if role is None:
            continue
        rows = json.loads(file.read_text(encoding="utf-8"))
        states = [(datetime.fromisoformat(time), str(state)) for time, state in rows]
        unit = water_unit if role == setup_fit.WATER_METER else None
        series.append(setup_fit.Series(role, f"{role}.{file.stem}", unit, states))
    if not series:
        raise SystemExit(f"No source file with a known role in {path}")
    start = min(s.states[0][0] for s in series if s.states)
    end = max(s.states[-1][0] for s in series if s.states)
    return setup_fit.History(start, end, series), {}


@dataclass
class BacktestResult:
    """What the backtest computed.

    Attributes:
        history: The replayed history.
        options: The options as given.
        fit: The setup fit.
        given: The replay with the options as given.
        fitted: The replay with the fitted options.
    """

    history: Any
    options: Any
    fit: Any
    given: Any
    fitted: Any


def run_backtest(
    pure: types.SimpleNamespace,
    history: Any,
    options: Any,
    *,
    locks: frozenset[str] = frozenset(),
    days: float | None = None,
) -> BacktestResult:
    """Fit the parameters to a history and compare the fitted options with the given ones."""
    if days is not None:
        history = history.last_days(days)
    fit = pure.setup_fit.setup_fit(history, options, locks=locks)
    return BacktestResult(
        history,
        options,
        fit,
        pure.setup_fit.evaluate(history, options),
        pure.setup_fit.evaluate(history, fit.options),
    )


def _fmt(value: float | None, digits: int = 2) -> str:
    """Return a number with fixed digits, or `-` for None."""
    return "-" if value is None else f"{value:.{digits}f}"


CAP_RULES = frozenset({"thermocline_cap", "cold_cap"})


def cap_steps(
    evaluation: Any,
    pure: types.SimpleNamespace,
    after: datetime | None,
    until: datetime,
) -> tuple[int, float, float]:
    """Return the cap steps of the tank sensor in an interval: their count and the K of each part.

    A cap step is a sensor-bound event with the thermocline cap or the cold cap. The model splits
    it: `removed` K lowered T_avg (water that recent draws explain), `mixed` K went to L (the
    thermocline mixing that left the energy in the tank). The parts are the model's own, from the
    event.

    Args:
        evaluation: The replay with fixed options.
        pure: The loaded pure modules.
        after: The start of the interval (exclusive), None for the start of the history.
        until: The end of the interval (inclusive).

    Returns:
        The number of steps, the K removed from T_avg and the K mixed into L.
    """
    steps = 0
    removed = 0.0
    mixed = 0.0
    for event in evaluation.replay.events:
        if event.kind != pure.model.EventKind.SENSOR_BOUND:
            continue
        if (after is not None and event.time <= after) or event.time > until:
            continue
        if CAP_RULES.isdisjoint(event.change.get("rules", ())):
            continue
        steps += 1
        removed += event.change.get("removed", 0.0)
        mixed += event.change.get("mixed", 0.0)
    return steps, removed, mixed


def quiet_window_lines(calibrator: Any) -> list[str]:
    """Return the quiet windows of a calibrator as report lines, with the hours since heat."""
    lines = [
        f"{'start (UTC)':<17} {'hours':>6} {'mean C':>7} {'estimate':>9} "
        f"{'since heat h':>13}  note"
    ]
    for window in calibrator.quiet_log:
        since = window.hours_since_heat
        lines.append(
            f"{window.start:%Y-%m-%d %H:%M} {window.hours:>6.1f} "
            f"{window.mean_sensor:>7.2f} {_fmt(window.estimate, 4):>9} "
            f"{'none' if since is None else format(since, '.1f'):>13}  "
            f"{window.reason or ''}"
        )
    return lines


def shower_sample(
    evaluation: Any, shower: Any, pure: types.SimpleNamespace
) -> Any | None:
    """Return the shower flow event that ends the shower, None when it has no sample.

    A shower is a sample of the shower flow with at least `SHOWER_MIN_MINUTES` of flow. The
    model reports it when the shower ends, so the sample is the first shower flow event
    reported after the session's last litre and before the next draw counted as other.

    Note: after a late-found run end (counter timeout) `TankModel._replay_late_draws` records
    the draws since the run end a second time with their past times. Those draws can come out of time order here.
    Neither baseline is affected (drawn equals the meter rise).
    """
    minutes = (shower.end - shower.start).total_seconds() / 60
    if minutes < pure.const.SHOWER_MIN_MINUTES:
        return None
    sample_kind = pure.model.EventKind.SHOWER_FLOW
    draw_kind = pure.model.EventKind.DRAW
    for event in evaluation.replay.events:
        if event.time < shower.end:
            continue
        if event.kind == sample_kind:
            return event
        if (
            event.kind == draw_kind
            and event.time > shower.end
            and event.change.get("mixed") is False
        ):
            return None
    return None


def shower_summary(evaluation: Any, shower: Any, pure: types.SimpleNamespace) -> str:
    """Return a shower's times, litres, minutes of flow and flow sample as text."""
    minutes = (shower.end - shower.start).total_seconds() / 60
    event = shower_sample(evaluation, shower, pure)
    if event is None:
        sample = "no sample"
    else:
        change = event.change
        sample = (
            f"sample {change['flow']:.2f} L/min ({change['litres']:.0f} L in "
            f"{change['minutes']:.1f} min, reported {event.time:%H:%M})"
        )
    end_format = "%H:%M" if shower.end.date() == shower.start.date() else "%m-%d %H:%M"
    return (
        f"{shower.start:%Y-%m-%d %H:%M}-{shower.end.strftime(end_format)} "
        f"{shower.litres:4.0f} L "
        f"({shower.mixed_litres:3.0f} mixed) {minutes:4.1f} min, {sample}"
    )


def litre_totals(evaluation: Any, pure: types.SimpleNamespace) -> tuple[float, ...]:
    """Return the litres drawn, counted as mixed and reclassified in a replay.

    Litres counted as mixed include the reclassified ones, which are drawn litres that first
    counted as other draws.

    Note: after a late-found run end (counter timeout) `TankModel._replay_late_draws` records
    the draws since the run end a second time with their past times. They would be counted twice in these totals.
    Neither baseline is affected (drawn equals the meter rise).
    """
    draw_kind = pure.model.EventKind.DRAW
    drawn = mixed = reclassified = 0.0
    for event in evaluation.replay.events:
        if event.kind != draw_kind:
            continue
        change = event.change
        if "litres" in change:
            drawn += change["litres"]
            if change["mixed"]:
                mixed += change["litres"]
        else:
            reclassified += change.get("reclassified_litres", 0.0)
    return drawn, mixed + reclassified, reclassified


def report(result: BacktestResult, pure: types.SimpleNamespace) -> str:
    """Return the backtest as text."""
    lines: list[str] = []
    history, fit = result.history, result.fit
    sources = pure.setup_fit.sources_for(history)
    lines.append(
        f"History: {history.start:%Y-%m-%d %H:%M} to {history.end:%Y-%m-%d %H:%M} UTC"
    )
    lines.append(
        f"Volume {result.options.volume:g} L, sensor height {result.options.sensor_height:g}; "
        f"sources: {', '.join(k for k, v in vars(sources).items() if v) or 'none'}"
    )

    lines += [
        "",
        "Charge errors in K (model T_avg at the run start minus the true one)",
    ]
    lines.append(
        "heat K: the heat outside runs of the interval, in K of T_avg; caps: cap steps of the "
        "tank sensor in it, with the K removed from T_avg and the K mixed into L (options as given)"
    )
    lines.append(
        f"{'run end (UTC)':<17} {'status':<13} {'hours':>6} {'E kWh':>6} "
        f"{'given':>7} {'fitted':>7} {'heat K':>7} {'caps':>5} {'removed':>7} {'mixed':>6}  note"
    )
    fitted_by_end = {c.run_end: c for c in result.fitted.closures}
    previous_end = None
    for closure in result.given.closures:
        other = fitted_by_end.get(closure.run_end)
        note = closure.reason or ""
        steps, removed, mixed = cap_steps(
            result.given, pure, previous_end, closure.run_end
        )
        previous_end = closure.run_end
        heat = _fmt(closure.heat) if closure.heat else "-"
        lines.append(
            f"{closure.run_end:%Y-%m-%d %H:%M}   {closure.status:<13} "
            f"{_fmt(closure.hours, 1):>6} {_fmt(closure.energy_kwh):>6} "
            f"{_fmt(closure.error):>7} {_fmt(other.error if other else None):>7} "
            f"{heat:>7} {steps:>5} {_fmt(removed, 1):>7} {_fmt(mixed, 1):>6}  {note}"
        )

    lines += [
        "",
        "Quiet windows of at least 5 hours in the setup fit: estimate in 1/h, and the hours from the",
        "last heat outside a run to the window's start (none: no such heat since the last charge)",
    ]
    lines += quiet_window_lines(fit.calibrator)

    lines += [
        "",
        "Showers: start-end (UTC), litres, minutes of flow and the shower flow sample, then",
        "tank litres / shower litres at the start, each quarter and the end",
    ]
    for label, evaluation in (("given", result.given), ("fitted", result.fitted)):
        for shower in evaluation.showers():
            points = "  ".join(
                f"{litres:3.0f} L: {snap.tank_litres:3.0f}/{snap.shower_litres:3.0f}"
                for litres, snap in shower.points
            )
            lines.append(
                f"{shower_summary(evaluation, shower, pure)} {label:<6} {points}"
            )

    lines += ["", "Shower flow samples the model reported (every one, UTC)"]
    for label, evaluation in (("given", result.given), ("fitted", result.fitted)):
        kind = pure.model.EventKind.SHOWER_FLOW
        for event in evaluation.replay.events:
            if event.kind == kind:
                change = event.change
                lines.append(
                    f"{event.time:%Y-%m-%d %H:%M} {label:<6} {change['litres']:4.0f} L "
                    f"{change['minutes']:5.1f} min {change['flow']:5.2f} L/min"
                )

    lines += ["", "Litres over the history: drawn, counted as mixed, reclassified"]
    for label, evaluation in (("given", result.given), ("fitted", result.fitted)):
        drawn, mixed, reclassified = litre_totals(evaluation, pure)
        lines.append(
            f"{label:<6} options: {drawn:.0f} L drawn, {mixed:.0f} L counted as mixed, "
            f"{reclassified:.0f} L of them reclassified"
        )

    lines += ["", f"{'parameter':<20} {'given':>9} {'fitted':>9}  source"]
    for name, (value, source) in fit.parameters.items():
        given = getattr(result.options, name)
        lines.append(f"{name:<20} {given:>9.4f} {value:>9.4f}  {source}")
    lines.append(
        f"quiet-window loss estimates: {[round(v, 4) for v in fit.calibrator.quiet_estimates]}"
    )
    lines.append(
        f"first-drop width estimates: {[round(v, 3) for v in fit.calibrator.width_estimates]}"
    )

    lines += ["", "Summary"]
    for label, evaluation in (("given", result.given), ("fitted", result.fitted)):
        errors = [abs(c.error) for c in evaluation.intervals if c.error is not None]
        worst = max(errors, default=None)
        lines.append(
            f"{label:<6} options: {len(errors)} closures, mean absolute error "
            f"{_fmt(evaluation.mean_abs_error)} K, worst {_fmt(worst)} K"
        )
    excluded = [
        c for c in result.given.closures if c.status == pure.calibration.EXCLUDED
    ]
    for closure in excluded:
        lines.append(f"excluded: {closure.run_end:%Y-%m-%d %H:%M} {closure.reason}")
    return "\n".join(lines)


def build_parser() -> argparse.ArgumentParser:
    """Return the argument parser."""
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("input", type=Path, help="a fixture file or an export folder")
    parser.add_argument("--volume", type=float, help="tank volume in litres")
    parser.add_argument("--sensor-height", type=float, help="tank sensor height, 0-1")
    parser.add_argument("--options", help="tuning values as JSON")
    parser.add_argument(
        "--options-file", type=Path, help="tuning values as a JSON file"
    )
    parser.add_argument("--lock", action="append", default=[], metavar="PARAMETER")
    parser.add_argument("--days", type=float, help="fit the last N days only")
    parser.add_argument("--map-file", type=Path, help="JSON {stem: role} for an export")
    parser.add_argument("--map", action="append", default=[], metavar="STEM=ROLE")
    parser.add_argument("--water-unit", default="m3", help="meter unit of an export")
    return parser


def main(argv: list[str] | None = None) -> int:
    """Run the backtest from the command line."""
    args = build_parser().parse_args(argv)
    pure = load_pure()
    stem_roles: dict[str, str] = {}
    if args.map_file:
        stem_roles.update(json.loads(args.map_file.read_text(encoding="utf-8")))
    for item in args.map:
        stem, _, role = item.partition("=")
        stem_roles[stem] = role
    history, tank = read_history(
        pure, args.input, stem_roles=stem_roles, water_unit=args.water_unit
    )

    values: dict[str, Any] = {}
    if args.options_file:
        values.update(json.loads(args.options_file.read_text(encoding="utf-8")))
    if args.options:
        values.update(json.loads(args.options))
    volume = args.volume if args.volume is not None else tank.get("volume")
    if volume is None:
        raise SystemExit("The tank volume is needed: pass --volume")
    height = args.sensor_height
    if height is None:
        height = tank.get("sensor_height", DEFAULT_SENSOR_HEIGHT)
    values.setdefault("volume", volume)
    values.setdefault("sensor_height", height)
    options = pure.model.ModelOptions(**values)

    unknown = set(args.lock) - set(pure.calibration.PARAMETER_BOUNDS)
    if unknown:
        raise SystemExit(f"Unknown parameter to lock: {', '.join(sorted(unknown))}")
    result = run_backtest(
        pure, history, options, locks=frozenset(args.lock), days=args.days
    )
    print(report(result, pure))
    return 0


if __name__ == "__main__":
    sys.exit(main())
