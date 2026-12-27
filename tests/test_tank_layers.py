"""Tests for the read-only figures of the model that the tank card draws.

Named after the scenarios of the tank-card spec: a 285 L tank with a usable fraction of 0.85, a
thermocline width of 35 %, a charged temperature of 57 C and cold water at 14 C.
"""

from datetime import UTC, datetime, timedelta
from itertools import pairwise

import pytest

from custom_components.hot_water_tank_estimator.model import (
    IntervalSums,
    Sources,
    TankModel,
)

from .test_model import make_options, start_shower

T0 = datetime(2026, 10, 31, 12, 0, tzinfo=UTC)
MINUTE = timedelta(minutes=1)
SPAN = 43.0  # K, from cold water at 14 C to the charged temperature of 57 C
VOLUME = 285.0


def make_tank(
    cold: float,
    heat_below: float = 0.0,
    sources: Sources | None = None,
    **overrides: float,
) -> TankModel:
    """A tank with a cold fraction `cold` and `heat_below` K below the hot layer."""
    values: dict[str, float] = {
        "volume": VOLUME,
        "usable_fraction": 0.85,
        "thermocline_width": 0.35,
    }
    values.update(overrides)
    model = TankModel(
        make_options(**values),
        Sources(energy_counter=True) if sources is None else sources,
        T0,
        57.0 - cold * SPAN + heat_below,
        57.0,
    )
    model.heat_below = heat_below
    return model


def kwh(kelvin: float) -> float:
    """Return the heat in kWh that `kelvin` K of the 285 L tank is."""
    return kelvin * 1.163 * VOLUME / 1000


def thermocline(model: TankModel) -> tuple[float, float]:
    """Return the heights where the thermocline starts and ends."""
    layers = model.layers
    return (
        layers.boundary - layers.half_width,
        layers.boundary + layers.half_width,
    )


def added_area(model: TankModel, steps: int = 4000) -> float:
    """Return the mean over the height of what the mixed zone adds, by dense sampling."""
    layers = model.layers
    return (
        sum(
            layers.temperature((i + 0.5) / steps)
            - layers.base_temperature((i + 0.5) / steps)
            for i in range(steps)
        )
        / steps
    )


def test_half_used_tank() -> None:
    """F 0.40: the thermocline runs from 37.5 % to 72.5 %, with 128 L above its middle."""
    model = make_tank(0.40)
    assert thermocline(model) == pytest.approx((0.375, 0.725))
    assert (1 - model.layers.boundary) * VOLUME == pytest.approx(128.25)
    assert model.outputs.tank_litres == 128
    layers = model.layers
    assert layers.temperature(0.375) == pytest.approx(14.0)
    assert layers.temperature(0.55) == pytest.approx(35.5)
    assert layers.temperature(0.725) == pytest.approx(57.0)


def test_just_after_a_charge() -> None:
    """F 0: cold up to 10 %, charged from 20 %, the middle at 15 %."""
    model = make_tank(0.0)
    assert model.layers.boundary == pytest.approx(0.15)
    assert thermocline(model) == pytest.approx((0.10, 0.20))
    profile = model.layers.profile()
    assert len(profile) == 81
    assert profile[:9] == pytest.approx([14.0] * 9)  # heights 0 to 0.10
    assert profile[16:] == pytest.approx([57.0] * 65)  # heights 0.20 to 1


def test_little_water_used() -> None:
    """F 0.10: the thermocline runs from 10 % to 40 % of the height."""
    assert thermocline(make_tank(0.10)) == pytest.approx((0.10, 0.40))


@pytest.mark.parametrize("cold", [0.85, 0.9, 1.0])
def test_out_of_hot_water(cold: float) -> None:
    """F at or above u without heat below: the whole tank is cold and no litres remain."""
    model = make_tank(cold)
    assert model.layers.profile() == pytest.approx([14.0] * 81)
    assert model.outputs.tank_litres == 0


def test_usable_fraction_learned() -> None:
    """U from 0.85 to 0.80 on a charged tank moves the middle from 15 % to 20 %."""
    model = make_tank(0.0)
    assert model.layers.boundary == pytest.approx(0.15)
    model.set_options(
        make_options(volume=VOLUME, usable_fraction=0.80, thermocline_width=0.35)
    )
    assert model.layers.boundary == pytest.approx(0.20)


def test_all_usable_and_charged() -> None:
    """U 1 and f 0 leave no cold water: the whole tank is at the charged temperature."""
    model = make_tank(0.0, usable_fraction=1.0)
    assert model.layers.profile() == pytest.approx([57.0] * 81)


def test_boundary_and_litres_over_a_grid() -> None:
    """The boundary never falls as f rises, and the share above it is the hot water left."""
    for width in (0.0, 0.1, 0.35, 0.7, 1.0):
        for usable in (0.7, 0.85, 1.0):
            boundaries = []
            for step in range(41):
                model = make_tank(
                    step / 40, thermocline_width=width, usable_fraction=usable
                )
                layers = model.layers
                boundaries.append(layers.boundary)
                assert (1 - layers.boundary) * VOLUME == pytest.approx(
                    model.tank_litres_exact, abs=1e-6
                )
                assert layers.half_width >= 0
                assert layers.boundary + layers.half_width <= 1 + 1e-9
                assert layers.boundary - layers.half_width >= -1e-9
                profile = layers.profile()
                assert all(low <= high for low, high in pairwise(profile))
            assert all(low <= high for low, high in pairwise(boundaries))


def test_added_area_equals_the_heat_below_over_a_grid() -> None:
    """While the rise is not limited, the mixed zone adds exactly L."""
    checked = 0
    for width in (0.0, 0.1, 0.35, 1.0):
        for usable in (0.7, 0.85, 1.0):
            for step in range(11):
                for heat in (0.05, 1.0, 3.0, 11.0, 25.0):
                    model = make_tank(
                        step / 10,
                        heat,
                        thermocline_width=width,
                        usable_fraction=usable,
                    )
                    if model.layers.zone_rise >= SPAN:
                        continue
                    checked += 1
                    assert added_area(model) == pytest.approx(heat, abs=0.01)
                    assert model.layers.mean_rise() == pytest.approx(heat, abs=1e-5)
    assert checked > 300


def test_heat_outside_a_heating_run() -> None:
    """3.0 K below the hot layer is a zone of 25.1 C, 1.0 kWh, without more litres."""
    model = make_tank(0.40, 3.0)
    layers = model.layers
    assert 14.0 + layers.zone_rise == pytest.approx(25.1, abs=0.05)
    assert layers.temperature(0.30) == pytest.approx(25.1, abs=0.05)
    assert layers.temperature(0.0) == pytest.approx(14.0)
    assert kwh(model.heat_below) == pytest.approx(1.0, abs=0.05)
    assert model.tank_litres_exact == pytest.approx(128.25)
    assert model.shower_litres_exact == pytest.approx(
        make_tank(0.40).shower_litres_exact
    )


def test_much_heat() -> None:
    """11.0 K below the hot layer is a zone of 45.2 C under water at 57 C."""
    model = make_tank(0.40, 11.0)
    assert model.layers.temperature(0.30) == pytest.approx(45.2, abs=0.05)
    assert model.layers.temperature(1.0) == pytest.approx(57.0)


def test_tank_filled_with_heat() -> None:
    """More heat than the water above the heater can take: all of it is at 57 C."""
    model = make_tank(0.40, 25.0)
    layers = model.layers
    assert layers.zone_rise == pytest.approx(SPAN)
    for height in (0.20, 0.375, 0.55, 0.8, 1.0):
        assert layers.temperature(height) == pytest.approx(57.0)
    assert layers.temperature(0.05) == pytest.approx(14.0)


def test_no_heat_below_the_hot_layer() -> None:
    """L 0: the whole cold layer is at the cold water temperature."""
    layers = make_tank(0.40).layers
    assert layers.zone_rise == 0.0
    assert layers.temperature(0.30) == pytest.approx(14.0)


def start_run(model: TankModel, added: float) -> None:
    """Start a run by the energy counter that adds `added` K."""
    model.on_energy(T0, 100.0)
    model.on_energy(T0 + MINUTE, 100.0 + kwh(added))
    assert model.heating


def test_run_in_progress() -> None:
    """A run from f 0.70 that added 12 K: the same hot layer, a zone of 33.4 C and 122 L."""
    model = make_tank(0.70)
    start = thermocline(model)
    start_run(model, 12.0)
    assert thermocline(model) == pytest.approx(start)
    assert 14.0 + model.layers.zone_rise == pytest.approx(33.4, abs=0.05)
    assert model.layers.temperature(0.45) == pytest.approx(33.4, abs=0.05)
    assert model.cold_fraction == pytest.approx(0.421, abs=0.0005)
    assert model.outputs.tank_litres == 122


def test_run_without_an_energy_source_follows_the_model() -> None:
    """With only a heating sensor, H is 0 during a run."""
    model = make_tank(0.70, sources=Sources(heating_binary=True))
    model.on_heating(T0, True)
    assert model.heating
    assert model.layers.boundary == pytest.approx(0.85)
    assert model.layers.zone_rise == 0.0


def test_start_up_energy_is_not_drawn() -> None:
    """Only the run's energy above the start-up energy reaches the tank."""
    model = make_tank(0.70, startup_energy=kwh(2.0))
    start_run(model, 14.0)
    assert model.layers.boundary == pytest.approx(0.85)
    assert model.layers.mean_rise() == pytest.approx(12.0)


def test_shower_during_a_run() -> None:
    """A shower makes the hot layer smaller, and the zone keeps the heat of the run."""
    model = make_tank(0.40)
    start_run(model, 5.0)
    before = model.layers
    start_shower(model, T0 + 2 * MINUTE)
    model.on_water_meter(T0 + 3 * MINUTE, 1020.0, "L")
    assert model.heating
    # 20 L of mixed water takes 24 K of its own volume from the hot layer, of a span of 43 K.
    rise = model.layers.boundary - before.boundary
    assert rise == pytest.approx(20 * 24 / 285 / 43)
    assert model.layers.mean_rise() == pytest.approx(5.0)


@pytest.mark.parametrize("below", [0.0, 1.0])
def test_run_past_the_old_charged_temperature(below: float) -> None:
    """12 K onto a tank average of 52.7 C at 57 C: all above the heater is at 64.7 C."""
    # The same tank average of f 0.10, with `below` K of it below the hot layer.
    model = make_tank(0.10 + below / SPAN, below)
    assert model.t_avg == pytest.approx(57.0 - 0.10 * SPAN)
    start_run(model, 12.0)
    assert model.t_ch == pytest.approx(64.7)
    layers = model.layers
    for step in range(20, 101):
        assert layers.temperature(step / 100) == pytest.approx(64.7, abs=0.001)
    assert layers.temperature(0.0) == pytest.approx(14.0)


def test_run_ends_with_a_charge() -> None:
    """After a charge, all water above the heater is at the new charged temperature."""
    model = make_tank(0.70, sources=Sources(energy_counter=True, heating_binary=True))
    model.on_tank_sensor(T0, 30.0)
    model.on_heating(T0, True)
    model.on_energy(T0, 100.0)
    model.on_energy(T0 + 10 * MINUTE, 100.0 + kwh(12.0))
    model.on_tank_sensor(T0 + 19 * MINUTE, 55.0)
    model.on_heating(T0 + 20 * MINUTE, False)
    assert not model.heating
    layers = model.layers
    assert layers.zone_rise == 0.0
    assert layers.boundary == pytest.approx(0.15)
    for height in (0.20, 0.5, 1.0):
        assert layers.temperature(height) == pytest.approx(55.0)


def test_showers_taps_and_loss() -> None:
    """10 K of showers, 1 K of other draws and 1.2 K of loss: 3.3, 0.3 and 0.4 kWh."""
    model = make_tank(0.0, loss_coefficient=0.004, other_hot_share=0.2)
    model._sums = IntervalSums(mixed=10.0, other=5.0, loss=300.0)  # noqa: SLF001
    use = model.heat_use
    assert use.showers == pytest.approx(3.31, abs=0.01)
    assert use.other == pytest.approx(0.33, abs=0.005)
    assert use.loss == pytest.approx(0.40, abs=0.005)


def test_heat_left() -> None:
    """128.25 L at 57 C with cold water at 14 C is 6.41 kWh."""
    assert make_tank(0.40).heat_use.left == pytest.approx(6.41, abs=0.005)
    assert make_tank(0.90).heat_use.left == 0.0


def test_just_charged() -> None:
    """A charge leaves no use, and the sums start at the charge."""
    model = make_tank(0.40, sources=Sources(heating_binary=True))
    start_shower(model, T0)
    model.on_water_meter(T0 + MINUTE, 1010.0, "L")
    assert model.heat_use.showers > 0
    model.on_tank_sensor(T0 + 2 * MINUTE, 55.0)
    model.on_heating(T0 + 2 * MINUTE, True)
    model.on_heating(T0 + 30 * MINUTE, False)
    use = model.heat_use
    assert (use.showers, use.other, use.loss) == (0.0, 0.0, 0.0)
    assert use.since == T0 + 30 * MINUTE
    assert use.left == pytest.approx(kwh(0.85 * (model.t_ch - 14.0)))


def test_heat_use_starts_again_at_a_manual_state() -> None:
    """A manual state (also the button's reset) restarts the sums and their start time."""
    model = make_tank(0.0)
    model.on_water_meter(T0, 1000.0, "L")
    model.on_water_meter(T0 + MINUTE, 1050.0, "L")
    assert model.heat_use.other > 0
    assert model.heat_use.since == T0
    model.set_state(T0 + 5 * MINUTE, t_avg=40.0, keep_heat_below=True)
    assert model.heat_use.other == 0.0
    assert model.heat_use.since == T0 + 5 * MINUTE


def test_last_outside_heat() -> None:
    """It is the last heat outside a run, and a run that ended after it clears it."""
    model = make_tank(
        0.40,
        sources=Sources(energy_counter=True, heating_binary=True),
        outside_heat=True,
    )
    model.on_heating(T0, False)
    model.on_energy(T0, 100.0)
    assert model.last_outside_heat is None
    model.on_energy(T0 + MINUTE, 100.1)
    assert model.last_outside_heat == T0 + MINUTE
    model.on_heating(T0 + 2 * MINUTE, True)
    model.on_heating(T0 + 5 * MINUTE, False)  # a short run
    assert model.last_outside_heat is None
