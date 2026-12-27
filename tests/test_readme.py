"""The README documents every field, entity, action and card option."""

import json
from pathlib import Path
import re

import pytest

from custom_components.hot_water_tank_estimator.card import CARD_URL

ROOT = Path(__file__).resolve().parent.parent
README = (ROOT / "README.md").read_text("utf-8")
STRINGS = json.loads(
    (
        ROOT / "custom_components" / "hot_water_tank_estimator" / "strings.json"
    ).read_text("utf-8")
)
TRANSLATION = json.loads(
    (
        ROOT
        / "custom_components"
        / "hot_water_tank_estimator"
        / "translations"
        / "en.json"
    ).read_text("utf-8")
)


def labels(flow: str) -> set[str]:
    """Return the field labels of a flow's steps."""
    return {
        label
        for step in STRINGS[flow]["step"].values()
        for label in step["data"].values()
    }


@pytest.mark.parametrize("flow", ["config", "options"])
def test_every_field_is_in_the_readme(flow: str) -> None:
    """Each field label of the config flow and the options flow is in the README."""
    missing = sorted(label for label in labels(flow) if label not in README)
    assert not missing


def test_every_entity_is_in_the_readme() -> None:
    """Each entity name is in the README."""
    names = {
        entity["name"]
        for domain in STRINGS["entity"].values()
        for entity in domain.values()
    }
    assert len(names) == 8 + 13 + 1 + 1 + 1 + 1 + 1
    missing = sorted(name for name in names if name not in README)
    assert not missing


def test_every_action_and_field_is_in_the_readme() -> None:
    """Each action and each of its fields is in the README."""
    for action, service in STRINGS["services"].items():
        assert f"hot_water_tank_estimator.{action}" in README
        for field in service["fields"].values():
            assert field["name"] in README


def test_the_translation_file_matches_the_strings() -> None:
    """translations/en.json is a copy of strings.json."""
    assert TRANSLATION == STRINGS


def test_no_emoji_in_the_strings() -> None:
    """The user-facing text is plain."""
    text = json.dumps(STRINGS, ensure_ascii=False)
    assert all(ord(char) < 0x2000 for char in text)


@pytest.mark.parametrize(
    "heading",
    [
        "What it is for",
        "Requirements",
        "Installation",
        "Finding the sensor height",
        "Configuration",
        "Options",
        "Entities",
        "Calibration",
        "Diagnostic sensors",
        "The model in short",
        "Tuning",
        "Dashboard card",
        "Dashboard example",
        "Troubleshooting",
        "Removal",
        "Limitations",
    ],
)
def test_the_readme_has_its_sections(heading: str) -> None:
    """The README has a section for each item of the packaging spec."""
    assert re.search(rf"^#+ {heading}$", README, re.MULTILINE)


def card_source(name: str) -> str:
    """Return a source file of the dashboard card."""
    return (ROOT / "frontend" / "src" / name).read_text("utf-8")


def interface_fields(name: str) -> list[str]:
    """Return the field names of an interface in the card's types."""
    body = re.search(
        rf"interface {name} \{{\n(.*?)\n\}}", card_source("types.ts"), re.DOTALL
    )
    assert body, f"no interface {name}"
    fields = re.findall(r"^  (?:readonly )?(\w+)\??:", body[1], re.MULTILINE)
    assert fields, f"no fields in {name}"
    return fields


def card_section() -> str:
    """Return the README's section about the card."""
    section = re.search(
        r"^## Dashboard card$(.*?)^## ", README, re.DOTALL | re.MULTILINE
    )
    assert section
    return section[1]


def option_row(option: str) -> str:
    """Return the table row of a card option."""
    row = re.search(rf"^\| `{re.escape(option)}` \|.*$", card_section(), re.MULTILINE)
    assert row, f"no row for the card option {option}"
    return row[0]


def test_every_card_option_is_in_the_readme() -> None:
    """Each option of the card has a row in the card's section."""
    # `CardOptions` holds every option but the device, which the configuration check reads apart.
    for option in ["device_id", *interface_fields("CardOptions")]:
        option_row(option)
    for color in interface_fields("WaterColors"):
        option_row(f"colors.{color}")


def test_every_card_value_is_in_the_readme() -> None:
    """Each value of a choice is in its option's row."""
    choices = re.search(
        r"CHOICES = \{\n(.*?)\n\} as const", card_source("lib/config.ts"), re.DOTALL
    )
    assert choices
    found = re.findall(r"(\w+): \[(.*?)\]", choices[1])
    assert found
    for option, values in found:
        row = option_row(option)
        for value in re.findall(r"'(\w+)'", values):
            assert f"`{value}`" in row


def cells(row: str) -> list[str]:
    """Return the cells of a table row."""
    return [cell.strip() for cell in row.strip("|").split("|")]


def test_the_card_defaults_and_range_are_in_the_readme() -> None:
    """The Default column holds the card's defaults, and `low_minutes` has its range."""
    defaults = re.search(
        r"DEFAULT_OPTIONS: CardOptions = \{\n(.*?)\n\};",
        card_source("types.ts"),
        re.DOTALL,
    )
    assert defaults
    # A choice is quoted, a number is not; `colors` is an object and read apart.
    simple = dict(re.findall(r"^  (\w+): '?(\w+)'?,$", defaults[1], re.MULTILINE))
    assert set(simple) == set(interface_fields("CardOptions")) - {"colors"}
    for option, default in simple.items():
        # Option, name in the editor, values, default, meaning.
        shown = cells(option_row(option))[3]
        assert shown == (default if default.isdigit() else f"`{default}`"), option
    colors = re.findall(r"(cold|medium|hot): '(#\w{6})'", defaults[1])
    assert len(colors) == len(interface_fields("WaterColors"))
    for color, default in colors:
        # Option, default, water at.
        assert cells(option_row(f"colors.{color}"))[1].startswith(f"`{default}`")
    limits = re.search(
        r"LOW_MINUTES = \{ min: (\d+), max: (\d+) \}", card_source("lib/config.ts")
    )
    assert limits
    assert cells(option_row("low_minutes"))[2] == f"{limits[1]}-{limits[2]}"


def test_the_readme_gives_the_card_resource() -> None:
    """The manual resource for cast dashboards has the served address and its type."""
    assert f"{CARD_URL}?v=" in card_section()
    assert "JavaScript module" in card_section()


def test_the_readme_links_the_model_docs() -> None:
    """The model summary links docs/model.md."""
    assert "(docs/model.md" in README


def test_the_readme_mentions_the_backtest() -> None:
    """The tuning section shows the backtest."""
    assert "scripts/backtest.py" in README


def test_no_stray_backslash_n_in_shell_blocks() -> None:
    """A fenced sh block has real line continuations, not a literal backslash and n."""
    fence = "`" * 3
    for block in re.findall(rf"{fence}sh\n(.*?){fence}", README, re.DOTALL):
        assert "\\n" not in block
