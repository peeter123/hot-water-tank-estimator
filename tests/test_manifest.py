"""Tests for the integration manifest and the Marketplace metadata."""

import json
from pathlib import Path
import tomllib

from custom_components.hot_water_tank_estimator.const import DOMAIN

ROOT = Path(__file__).resolve().parent.parent
INTEGRATION = ROOT / "custom_components" / "hot_water_tank_estimator"
REPOSITORY_URL = "https://github.com/peeter123/hot-water-tank-estimator"


def test_manifest_fields() -> None:
    """The manifest has the fields the packaging spec requires."""
    manifest = json.loads((INTEGRATION / "manifest.json").read_text("utf-8"))
    assert manifest["domain"] == DOMAIN == "hot_water_tank_estimator"
    assert manifest["name"] == "Hot Water Tank Estimator"
    assert manifest["version"] == "0.4.0"
    assert manifest["documentation"] == REPOSITORY_URL
    assert manifest["issue_tracker"] == f"{REPOSITORY_URL}/issues"
    assert manifest["codeowners"]
    assert manifest["config_flow"] is True
    assert manifest["integration_type"] == "device"
    assert manifest["iot_class"] == "calculated"
    assert manifest["requirements"] == []
    assert manifest["dependencies"] == ["http"]
    assert manifest["after_dependencies"] == ["frontend", "recorder"]
    assert manifest["categories"] == [
        "climate.water_heaters",
        "helpers.calculate_value",
    ]


def test_pyproject_version() -> None:
    """The project's version is the manifest's."""
    manifest = json.loads((INTEGRATION / "manifest.json").read_text("utf-8"))
    project = tomllib.loads((ROOT / "pyproject.toml").read_text("utf-8"))["project"]
    assert project["version"] == manifest["version"]


def test_marketplace_metadata() -> None:
    """The metadata has the display name and the minimum version, which the README names."""
    metadata = json.loads((ROOT / "hacs.json").read_text("utf-8"))
    assert metadata["name"] == "Hot Water Tank Estimator"
    assert metadata["homeassistant"] == "2026.11.0"
    assert "Home Assistant 2026.11 or newer" in (ROOT / "README.md").read_text("utf-8")


def test_manifest_key_order() -> None:
    """The keys are in hassfest's order: domain, name, then alphabetical."""
    manifest = json.loads((INTEGRATION / "manifest.json").read_text("utf-8"))
    keys = list(manifest)
    assert keys[:2] == ["domain", "name"]
    assert keys[2:] == sorted(keys[2:])
