"""Tests for `scripts/backtest.py`: it fits the same parameters as the setup fit."""

from datetime import UTC, datetime, timedelta
import importlib.util
import json
from pathlib import Path
import sys
from types import ModuleType, SimpleNamespace

import pytest

from custom_components.hot_water_tank_estimator.model import ModelOptions
from custom_components.hot_water_tank_estimator.setup_fit import (
    history_from_fixture,
    setup_fit,
)

ROOT = Path(__file__).parent.parent
WEEK = ROOT / "tests" / "fixtures" / "week.json"
BACK_TO_BACK = ROOT / "tests" / "fixtures" / "back_to_back.json"


def load_script() -> ModuleType:
    """Import `scripts/backtest.py` by path (`scripts/` is not a package)."""
    spec = importlib.util.spec_from_file_location(
        "hwte_backtest_script", ROOT / "scripts" / "backtest.py"
    )
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def test_week_fits_the_same_parameters_as_the_setup_fit() -> None:
    """The backtest loads the pure modules on its own and fits the same values as the package."""
    script = load_script()
    pure = script.load_pure()
    history, tank = script.read_history(pure, WEEK)
    data = json.loads(WEEK.read_text(encoding="utf-8"))
    assert tank == data["tank"]
    options = pure.model.ModelOptions(
        volume=tank["volume"], sensor_height=tank["sensor_height"]
    )
    result = script.run_backtest(pure, history, options)
    expected = setup_fit(
        history_from_fixture(data),
        ModelOptions(volume=tank["volume"], sensor_height=tank["sensor_height"]),
    ).parameters
    assert {n: v for n, (v, _) in result.fit.parameters.items()} == pytest.approx(
        {n: v for n, (v, _) in expected.items()}
    )
    assert {n: s for n, (_, s) in result.fit.parameters.items()} == {
        n: s for n, (_, s) in expected.items()
    }
    assert len(result.fit.intervals) == 7
    assert result.fitted.mean_abs_error < result.given.mean_abs_error


def test_the_report_has_every_section(capsys: pytest.CaptureFixture[str]) -> None:
    """The documented command prints the charge errors, showers, parameters and the comparison."""
    script = load_script()
    assert script.main([str(WEEK)]) == 0
    out = capsys.readouterr().out
    assert "Charge errors in K" in out
    assert out.count("closure ") >= 7
    assert "sensor_start" in out
    assert "Showers" in out and "given" in out and "fitted" in out
    assert "other_hot_share" in out and "startup_energy" in out
    assert "Summary" in out and "mean absolute error" in out


def test_options_locks_and_days(capsys: pytest.CaptureFixture[str]) -> None:
    """Options come from JSON, a lock keeps a parameter, and --days cuts the history."""
    script = load_script()
    argv = [
        str(WEEK),
        "--options",
        json.dumps({"other_hot_share": 0.25, "sensor_tolerance": 2.0}),
        "--lock",
        "other_hot_share",
    ]
    assert script.main(argv) == 0
    out = capsys.readouterr().out
    line = next(line for line in out.splitlines() if line.startswith("other_hot_share"))
    assert "0.2500" in line and "locked" in line
    assert script.main([str(WEEK), "--days", "2"]) == 0
    assert "History: 2026-10-28 12:30 to 2026-10-30 12:30" in capsys.readouterr().out
    with pytest.raises(SystemExit):
        script.main([str(WEEK), "--lock", "nonsense"])


def test_an_export_folder_needs_a_mapping_and_a_volume(tmp_path: Path) -> None:
    """A folder of `[time, state]` files is read by role, with a stem mapping for other names."""
    script = load_script()
    pure = script.load_pure()
    rows = [
        ["2026-10-01T10:00:00+00:00", "50.0"],
        ["2026-10-01T11:00:00+00:00", "49.0"],
    ]
    (tmp_path / "tank_temperature.json").write_text(json.dumps(rows), encoding="utf-8")
    (tmp_path / "meter.json").write_text(json.dumps(rows), encoding="utf-8")
    (tmp_path / "ignored.json").write_text(json.dumps(rows), encoding="utf-8")
    history, tank = script.read_history(
        pure, tmp_path, stem_roles={"meter": "water_meter"}, water_unit="L"
    )
    assert tank == {}
    assert {s.role for s in history.series} == {"tank_temperature", "water_meter"}
    assert next(s for s in history.series if s.role == "water_meter").unit == "L"
    assert history.end.hour == 11
    with pytest.raises(SystemExit):
        script.main([str(tmp_path)])  # no volume
    with pytest.raises(SystemExit):
        script.read_history(pure, tmp_path / "missing")
    # The ambient sensor is a role of the map file.
    (tmp_path / "room.json").write_text(json.dumps(rows), encoding="utf-8")
    history, _ = script.read_history(
        pure, tmp_path, stem_roles={"room": "ambient_temperature"}
    )
    assert "ambient_temperature" in {s.role for s in history.series}
    assert pure.setup_fit.sources_for(history).ambient_sensor


def test_the_shower_list_has_times_litres_minutes_and_the_flow_sample(
    capsys: pytest.CaptureFixture[str],
) -> None:
    """Each shower line gives its start and end, litres, minutes of flow and the flow sample.

    Expected values for the first shower of `back_to_back`, derived from the fixture's raw
    meter rows (not from the script): its session starts at the first increase at 16:36:15
    UTC, ends at the last at 16:48:45 (12.5 min, a gap above 60 s starts the next session) and
    the meter rose 88.0 L from the reading before the first increase to the last. The flow
    sample is the model's own report when the shower ends, 5 minutes after its last increase
    (16:53:45): the humidity flicker in the shower does not split it, and the second shower
    (200 L, 30.53 min) has a sample of its own. The first shower's sample counts
    88 - 1 = 87 L (the first increase of its session is left out) in 12.5 min, and `flow` is
    their quotient.
    """
    script = load_script()
    pure = script.load_pure()
    history, tank = script.read_history(pure, BACK_TO_BACK)
    options = pure.model.ModelOptions(
        volume=tank["volume"], sensor_height=tank["sensor_height"]
    )
    result = script.run_backtest(pure, history, options)
    first, second = result.given.showers()
    assert first.start.isoformat() == "2026-10-22T16:36:15.359000+00:00"
    assert first.end.isoformat() == "2026-10-22T16:48:45.359000+00:00"
    assert first.litres == pytest.approx(88.0)
    # Detection came during the session and reclassified its earlier litres (the replay test
    # `back_to_back` checks that no litre of either shower stays an other draw).
    assert first.mixed_litres == pytest.approx(88.0)
    assert second.mixed_litres == pytest.approx(200.0)
    assert (first.end - first.start).total_seconds() / 60 == pytest.approx(12.5)
    sample = script.shower_sample(result.given, first, pure)
    assert sample is not None
    assert sample.time >= first.end
    assert sample.time.replace(microsecond=0).isoformat() == "2026-10-22T16:53:45+00:00"
    assert sample.change["litres"] == pytest.approx(87.0)
    assert sample.change["minutes"] == pytest.approx(12.5, abs=0.05)
    assert sample.change["flow"] == pytest.approx(
        sample.change["litres"] / sample.change["minutes"]
    )
    # The water ends each shower, so the second one has its own sample.
    second_sample = script.shower_sample(result.given, second, pure)
    assert second_sample is not None
    assert second_sample is not sample
    assert second_sample.change["litres"] == pytest.approx(199.0)

    assert script.main([str(BACK_TO_BACK)]) == 0
    line = next(
        line
        for line in capsys.readouterr().out.splitlines()
        if line.startswith("2026-10-22 16:36-16:48")
    )
    assert (
        "88 L ( 88 mixed)" in line
        and "12.5 min" in line
        and "sample 6.96 L/min" in line
    )
    assert "87 L in 12.5 min" in line


def test_a_shower_under_three_minutes_of_flow_has_no_sample() -> None:
    """Below `SHOWER_MIN_MINUTES` of flow the list says `no sample`."""
    script = load_script()
    pure = script.load_pure()
    start = datetime(2026, 10, 1, 12, 0, tzinfo=UTC)
    shower = pure.setup_fit.Shower(start, start + timedelta(minutes=2), 20.0, 20.0)
    evaluation = SimpleNamespace(replay=SimpleNamespace(events=[]))
    assert script.shower_sample(evaluation, shower, pure) is None
    assert script.shower_summary(evaluation, shower, pure).endswith(
        "2.0 min, no sample"
    )


def test_the_sample_match_stops_at_the_next_other_draw() -> None:
    """A sample reported after a draw counted as other does not belong to the shower."""
    script = load_script()
    pure = script.load_pure()
    kind = pure.model.EventKind
    start = datetime(2026, 10, 1, 12, 0, tzinfo=UTC)
    shower = pure.setup_fit.Shower(start, start + timedelta(minutes=10), 80.0, 80.0)

    def event(minutes: int, event_kind: object, change: dict) -> SimpleNamespace:
        return SimpleNamespace(
            time=start + timedelta(minutes=minutes), kind=event_kind, change=change
        )

    sample = event(40, kind.SHOWER_FLOW, {"litres": 70, "minutes": 10, "flow": 7.0})
    other = event(20, kind.DRAW, {"litres": 1.0, "mixed": False})
    mixed = event(15, kind.DRAW, {"litres": 1.0, "mixed": True})
    run = SimpleNamespace(replay=SimpleNamespace(events=[mixed, sample]))
    assert script.shower_sample(run, shower, pure) is sample
    run = SimpleNamespace(replay=SimpleNamespace(events=[mixed, other, sample]))
    assert script.shower_sample(run, shower, pure) is None


def test_the_report_lists_every_sample_and_the_litre_totals(
    capsys: pytest.CaptureFixture[str],
) -> None:
    """The report has the list of all shower flow samples and the litres per options set.

    Expected values derived from the `back_to_back` fixture: the meter rose 373 L over the
    window (345.979 less 345.606 m3 in its raw rows). The model reclassifies 8 L when the
    first shower starts (16:37:17 UTC, the humidity rise), 29 L when the second one starts
    after 5 minutes of its session (17:00:21) and 9 L at the humidity rise of 17:49:54, 46 L
    in all.
    """
    script = load_script()
    pure = script.load_pure()
    history, tank = script.read_history(pure, BACK_TO_BACK)
    options = pure.model.ModelOptions(
        volume=tank["volume"], sensor_height=tank["sensor_height"]
    )
    result = script.run_backtest(pure, history, options)
    drawn, mixed, reclassified = script.litre_totals(result.given, pure)
    assert drawn == pytest.approx(373.0)
    assert reclassified == pytest.approx(46.0)
    assert 288.0 <= mixed <= drawn  # both showers are fully mixed

    assert script.main([str(BACK_TO_BACK)]) == 0
    out = capsys.readouterr().out
    assert "Shower flow samples the model reported" in out
    assert "2026-10-22 16:53 given    87 L  12.5 min  6.96 L/min" in out
    assert "2026-10-22 17:33 given   199 L  30.5 min  6.52 L/min" in out
    assert "given  options: 373 L drawn" in out
    assert "46 L of them reclassified" in out


def test_the_option_to_count_heat_outside_runs_comes_from_the_options_json(
    capsys: pytest.CaptureFixture[str],
) -> None:
    """`--options '{"outside_heat": true}'` turns the option on: the charge error of a day of cooling heat goes."""
    script = load_script()
    fixture = ROOT / "tests" / "fixtures" / "heat_of_cooling.json"
    base = {"loss_coefficient": 0.0, "startup_energy": 1.8}
    for extra, expected in (({}, "1.50 K"), ({"outside_heat": True}, "0.03 K")):
        argv = [str(fixture), "--options", json.dumps({**base, **extra})]
        assert script.main(argv) == 0
        out = capsys.readouterr().out
        assert f"given  options: 1 closures, mean absolute error {expected}" in out


def _outside_heat_history(
    script: ModuleType,
    pure: SimpleNamespace,
    heat_kwh: float,
    sensor: list[float],
    *,
    earlier_charge: bool = False,
) -> object:
    """Return a day on a 285 L tank: a quiet morning, heat outside a run, a quiet day, then a run.

    The counter rises by `heat_kwh` at 08:00 with the heating sensor off. The tank sensor reads
    `sensor[0]` from 00:00, `sensor[1]` at 08:00, falls linearly to `sensor[2]` at 17:00, and a
    run follows from 17:00 to 18:00 (3 kWh, flow and return at 55 C). With `earlier_charge`, the
    history starts at 22:00 the evening before with a run that ends at 23:00 (3 kWh, 55 C).
    """
    day = datetime(2026, 10, 1, tzinfo=UTC)

    def at(hour: float) -> datetime:
        return day + timedelta(hours=hour)

    tank = [(at(0), f"{sensor[0]}"), (at(8), f"{sensor[1]}")]
    for hour in range(9, 18):
        value = sensor[1] + (sensor[2] - sensor[1]) * (hour - 8) / 9
        tank.append((at(hour), f"{value:.3f}"))
    tank.append((at(19), f"{sensor[2]}"))
    base = 1000.0 + (3.0 if earlier_charge else 0.0)
    counter = [(at(0), f"{base}"), (at(8), f"{base + heat_kwh}")]
    counter += [
        (at(17.5), f"{base + heat_kwh + 1.5}"),
        (at(17.9), f"{base + heat_kwh + 3.0}"),
    ]
    flow = [(at(0), "55.0"), (at(17.8), "55.0")]
    heating = [(at(0), "off"), (at(17), "on"), (at(18), "off")]
    start = at(0)
    if earlier_charge:
        start = at(-2)
        tank.insert(0, (at(-2), f"{sensor[0]}"))
        counter = [
            (at(-2), "1000.0"),
            (at(-1.5), "1001.5"),
            (at(-1.1), "1003.0"),
            *counter,
        ]
        flow.insert(0, (at(-2), "55.0"))
        flow.insert(1, (at(-1.1), "55.0"))
        heating = [(at(-2), "on"), (at(-1), "off"), *heating]
    series = [
        pure.setup_fit.Series("tank_temperature", "sensor.tank", "°C", tank),
        pure.setup_fit.Series("dhw_energy", "sensor.energy", "kWh", counter),
        pure.setup_fit.Series("dhw_heating", "binary_sensor.heating", None, heating),
        pure.setup_fit.Series("flow_temperature", "sensor.flow", "°C", flow),
        pure.setup_fit.Series("return_temperature", "sensor.return", "°C", flow),
    ]
    return pure.setup_fit.History(start, at(20), series)


def test_a_closure_line_shows_the_heat_outside_runs_of_its_interval() -> None:
    """1.0 kWh outside a run on a 285 L tank is 1000 / (1.163 * 285) = 3.02 K on its closure."""
    script = load_script()
    pure = script.load_pure()
    history = _outside_heat_history(script, pure, 1.0, [55.0, 55.0, 54.0])
    options = pure.model.ModelOptions(
        volume=285.0, sensor_height=0.58, outside_heat=True
    )
    result = script.run_backtest(pure, history, options)
    closure = result.given.closures[0]
    assert closure.heat == pytest.approx(3.02, abs=0.005)
    line = next(
        line
        for line in script.report(result, pure).splitlines()
        if line.startswith("2026-10-01 18:00")
    )
    assert "3.02" in line.split()


def test_the_quiet_windows_list_the_hours_since_heat_outside_a_run() -> None:
    """Two windows, the second after heat outside a run at 08:00: it opens 1 h later.

    A run charged the tank at 23:00 the evening before. The first window runs from 00:00 until
    that heat ends it, the second from 09:00 until the run at 17:00 ends it; both are 8 h or
    longer, and open within 12 h of the charge, so both are listed.
    """
    script = load_script()
    pure = script.load_pure()
    history = _outside_heat_history(
        script, pure, 0.1, [55.0, 54.6, 54.0], earlier_charge=True
    )
    options = pure.model.ModelOptions(
        volume=285.0, sensor_height=0.58, outside_heat=True
    )
    result = script.run_backtest(pure, history, options)
    log = result.fit.calibrator.quiet_log
    assert [w.start.hour for w in log] == [0, 9]
    assert [w.hours for w in log] == pytest.approx([8.0, 8.0])
    assert log[0].hours_since_heat is None
    assert log[1].hours_since_heat == pytest.approx(1.0)
    assert all(w.estimate is not None and w.estimate > 0 for w in log)
    lines = script.quiet_window_lines(result.fit.calibrator)
    assert "2026-10-01 00:00    8.0" in lines[1] and "none" in lines[1]
    assert "2026-10-01 09:00    8.0" in lines[2] and lines[2].split()[-2:] != ["none"]
    assert " 1.0 " in lines[2] + " "
    assert "Quiet windows of at least 5 hours" in script.report(result, pure)


def _mixing_history(script: ModuleType, pure: SimpleNamespace) -> object:
    """Return a day on a 285 L tank: 100 L of other draws at 03:00, a sensor fall at 06:00, then a run.

    The tank sensor reads 55.0 C until 05:00 and 52.185 C from 06:00, with no water drawn
    after 03:00. A run follows from 17:00 to 18:00 (3 kWh, flow and return at 55 C).
    """
    day = datetime(2026, 10, 1, tzinfo=UTC)

    def at(hour: float) -> datetime:
        return day + timedelta(hours=hour)

    flow = [(at(0), "55.0"), (at(17.8), "55.0")]
    series = [
        pure.setup_fit.Series(
            "tank_temperature",
            "sensor.tank",
            "°C",
            [(at(0), "55.0"), (at(5), "55.0"), (at(6), "52.185"), (at(19), "52.185")],
        ),
        pure.setup_fit.Series(
            "water_meter",
            "sensor.water",
            "L",
            [(at(0), "1000"), (at(3), "1000"), (at(3.01), "1100")],
        ),
        pure.setup_fit.Series(
            "dhw_energy",
            "sensor.energy",
            "kWh",
            [(at(0), "1000.0"), (at(17.5), "1001.5"), (at(17.9), "1003.0")],
        ),
        pure.setup_fit.Series(
            "dhw_heating",
            "binary_sensor.heating",
            None,
            [(at(0), "off"), (at(17), "on"), (at(18), "off")],
        ),
        pure.setup_fit.Series("flow_temperature", "sensor.flow", "°C", flow),
        pure.setup_fit.Series("return_temperature", "sensor.return", "°C", flow),
    ]
    return pure.setup_fit.History(at(0), at(20), series)


def test_the_cap_steps_of_an_interval_are_counted_with_the_k_removed_and_mixed() -> (
    None
):
    """A cap step with no water drawn shows 1 step, 0 K removed and 1.9 K mixed, from the model's own replay."""
    script = load_script()
    pure = script.load_pure()
    history = _mixing_history(script, pure)
    options = pure.model.ModelOptions(
        volume=285.0, sensor_height=0.58, outside_heat=True
    )
    result = script.run_backtest(pure, history, options)
    day = datetime(2026, 10, 1, tzinfo=UTC)
    steps, removed, mixed = script.cap_steps(
        result.given, pure, None, day + timedelta(hours=12)
    )
    assert steps == 1
    assert removed == pytest.approx(0.0)
    assert mixed == pytest.approx(1.9, abs=0.01)

    # Rules other than the caps and other intervals stay out.
    steps, removed, mixed = script.cap_steps(
        result.given, pure, day + timedelta(hours=12), day + timedelta(hours=16)
    )
    assert (steps, removed, mixed) == (0, 0.0, 0.0)

    # The closure line of the report shows them.
    line = next(
        line
        for line in script.report(result, pure).splitlines()
        if line.startswith("2026-10-01 18:00")
    )
    assert line.split()[-3:] == ["1", "0.0", "1.9"]


def test_a_cap_step_is_split_into_removed_and_mixed_parts() -> None:
    """The parts come from the event: other rules and intervals stay out."""
    script = load_script()
    pure = script.load_pure()
    kind = pure.model.EventKind.SENSOR_BOUND
    start = datetime(2026, 10, 1, 12, 0, tzinfo=UTC)

    def bound(minutes: int, change: dict) -> object:
        return SimpleNamespace(
            time=start + timedelta(minutes=minutes), kind=kind, change=change
        )

    events = [
        bound(10, {"rules": ["thermocline_cap"], "removed": 0.5, "mixed": 1.4}),
        bound(20, {"rules": ["lower_bound"], "from_below": 2.0}),
        bound(120, {"rules": ["cold_cap"], "removed": 1.0, "mixed": 0.0}),
    ]
    evaluation = SimpleNamespace(replay=SimpleNamespace(events=events))
    end = start + timedelta(hours=1)
    assert script.cap_steps(evaluation, pure, None, end) == (1, 0.5, 1.4)
    assert script.cap_steps(evaluation, pure, end, end + timedelta(hours=2)) == (
        1,
        1.0,
        0.0,
    )
