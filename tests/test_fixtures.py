"""Tests that the fixtures in `tests/fixtures/` hold made-up entity IDs only."""

from collections.abc import Iterator
import json
from pathlib import Path
import re

import pytest

FIXTURES = Path(__file__).parent / "fixtures"
# Every made-up entity ID a fixture may hold. Add a new one here on purpose.
MADE_UP_IDS = {
    "binary_sensor.dhw_heating",
    "sensor.bathroom_humidity",
    "sensor.dhw_energy",
    "sensor.flow_temperature",
    "sensor.return_temperature",
    "sensor.tank_temperature",
    "sensor.water_meter",
}
# The domains a tank or heater installation has.
ENTITY_ID = re.compile(
    r"\b(?:binary_sensor|button|climate|input_boolean|input_number|number|select|sensor"
    r"|switch|water_heater)\.[a-z0-9_]+"
)
UNKNOWN_ID = "sensor.made_up_unknown"


def strings(data: object) -> Iterator[str]:
    """Every string in parsed JSON, keys and values, at every depth."""
    if isinstance(data, str):
        yield data
    elif isinstance(data, dict):
        for key, value in data.items():
            yield key
            yield from strings(value)
    elif isinstance(data, list):
        for item in data:
            yield from strings(item)


def unknown_ids(paths: list[Path]) -> list[str]:
    """A finding per fixture and ID that is not made up, in `entities` or in the text.

    No fixture at all is a finding too, so that a wrong folder or pattern cannot pass.
    """
    if not paths:
        return ["no fixtures found"]
    findings = []
    for path in paths:
        data = json.loads(path.read_text(encoding="utf-8"))
        text = "\n".join(strings(data))
        ids = set(data["entities"]) | set(ENTITY_ID.findall(text))
        findings += [f"{path.name}: {entity_id}" for entity_id in ids - MADE_UP_IDS]
    return sorted(findings)


def test_fixtures_hold_only_made_up_entity_ids() -> None:
    """Unknown entity ID in a fixture: the finding names the fixture and the ID."""
    assert unknown_ids(sorted(FIXTURES.glob("*.json"))) == []


@pytest.mark.parametrize(
    ("old", "new", "entity_id"),
    [
        # An entity of the fixture is renamed.
        ('"sensor.water_meter"', f'"{UNKNOWN_ID}"', UNKNOWN_ID),
        # The key is of a domain that the pattern does not look for.
        (
            '"sensor.water_meter"',
            '"light.made_up_unknown"',
            "light.made_up_unknown",
        ),
        # The ID is only in the text, not among the entities.
        ('"description": "', f'"description": "{UNKNOWN_ID} ', UNKNOWN_ID),
        (
            '"description": "',
            '"description": "climate.made_up_unknown ',
            "climate.made_up_unknown",
        ),
        (
            '"description": "',
            '"description": "water_heater.made_up_unknown ',
            "water_heater.made_up_unknown",
        ),
        # An escaped newline is directly before the ID in the raw JSON.
        ('"description": "', f'"description": "\\n{UNKNOWN_ID} ', UNKNOWN_ID),
    ],
)
def test_a_changed_fixture_is_found(
    tmp_path: Path, old: str, new: str, entity_id: str
) -> None:
    """A copy of a fixture with one ID changed or added gives a finding for it."""
    text = (FIXTURES / "week.json").read_text(encoding="utf-8")
    assert old in text
    copy = tmp_path / "week.json"
    copy.write_text(text.replace(old, new, 1), encoding="utf-8")
    assert unknown_ids([copy]) == [f"week.json: {entity_id}"]


def test_no_fixtures_is_a_finding(tmp_path: Path) -> None:
    """An empty list of fixtures does not pass."""
    assert unknown_ids(sorted(tmp_path.glob("*.json"))) == ["no fixtures found"]
