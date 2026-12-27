#!/usr/bin/env python3
"""Lint and test the repository with pinned tools.

Usage (from anywhere, no venv, Python standard library only):

    python scripts/lint.py          check: ruff, Markdown format, codespell, yamllint, pytest
    python scripts/lint.py --fix    apply the ruff and Markdown fixes first, then check
    python scripts/lint.py --hassfest   also run hassfest, in a container
    python scripts/lint.py --card   also check the dashboard card and its committed build

The tests (and hassfest) run in a pinned uv container on the Docker engine that plain `docker`
reaches, on Windows always and elsewhere when private/engine-source.txt exists; otherwise on
Linux and macOS through `uv run` directly.

Every Python tool runs through `uvx` or `uv run` at an exact version, never from PATH (Docker,
where used, comes from PATH and runs a pinned image). The card's tools need bun and Node.js from
PATH and run at the versions in frontend/bun.lock; only --card needs them. The ruff rules are
Home Assistant core's (pyproject.toml). Exit status: 0 clean, 1 findings, 2 a tool could not be run (no Docker
engine answers, or no bun for --card). See docs/development.md.
"""

import argparse
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys

import md_format  # scripts/md_format.py (scripts/ is sys.path[0] for this script)

# Home Assistant core pins (requirements_test_pre_commit.txt, dev branch, 2026-10-31).
RUFF_VERSION = "0.17.3"
CODESPELL_VERSION = "2.4.3"
YAMLLINT_VERSION = "1.38.0"

ROOT = Path(__file__).resolve().parent.parent
MARKDOWN_EXCLUDE = (".claude/", "openspec/changes/archive/")
TEST_REQUIREMENTS = ROOT / "requirements_test.txt"
# Linux image with uv and Python 3.14, used to run the tests and hassfest in a container.
DOCKER_IMAGE = "ghcr.io/astral-sh/uv:0.13.1-python3.14-trixie-slim"
DOCKER_CACHE_VOLUME = "hwte-uv-cache"
DOCKER_HASSFEST_VOLUME = "hwte-hassfest"
# docker run exit codes meaning docker itself failed, not the tests.
DOCKER_FAILURE_CODES = (125, 126, 127)
# scripts/hassfest_container.py exits with this when its setup or a tool fails (1: hassfest found problems).
HASSFEST_TOOL_FAILED = 255
# Git-ignored file with the path of this checkout as the Docker engine sees it (one line).
ENGINE_SOURCE_FILE = ROOT / "private" / "engine-source.txt"
# The dashboard card: its source and tools, the file it builds and the committed copy that ships.
CARD_DIR = ROOT / "frontend"
CARD_BUNDLE = "hot-water-tank-card.js"
CARD_BUILT = CARD_DIR / "build" / CARD_BUNDLE
CARD_COMMITTED = (
    ROOT / "custom_components" / "hot_water_tank_estimator" / "frontend" / CARD_BUNDLE
)


class ToolError(Exception):
    """A tool could not be fetched or run."""


def run(args: list[str], cwd: Path = ROOT) -> int:
    """Run a command (in the repository root by default) and return its exit code."""
    print(f"$ {' '.join(args)}", flush=True)
    try:
        return subprocess.run(args, cwd=cwd, check=False).returncode
    except OSError as error:
        raise ToolError(f"{args[0]}: {error}") from error


def docker_available() -> bool:
    """Whether a Docker engine answers, checked quickly."""
    try:
        return (
            subprocess.run(
                ["docker", "info"],
                capture_output=True,
                timeout=15,
                check=False,
            ).returncode
            == 0
        )
    except OSError:
        return False
    except subprocess.TimeoutExpired:
        return False


def engine_source() -> str | None:
    """The checkout's path on the Docker engine, from private/engine-source.txt (None if unset)."""
    try:
        line = ENGINE_SOURCE_FILE.read_text(encoding="utf-8-sig").strip()
    except OSError:
        return None
    return line or None


def use_docker() -> bool:
    """Whether the tests run in a container: always on Windows, else when the path file exists."""
    return os.name == "nt" or engine_source() is not None


def docker_command(*command: str, hassfest_volume: str | None = None) -> list[str]:
    """A `docker run` of the pinned image with the checkout read-only at /src and the uv cache volume.

    Raises ToolError when no Docker engine answers. The container keeps the venv, the caches and
    bytecode to itself, never in the checkout.
    """
    if not docker_available():
        raise ToolError(
            "no Docker engine answers (`docker info` failed): start the engine or fix DOCKER_CONTEXT / "
            "DOCKER_HOST; see docs/development.md"
        )
    return [
        "docker",
        "run",
        "--rm",
        "--mount",
        f"type=bind,src={engine_source() or ROOT},dst=/src,readonly",
        "-v",
        f"{DOCKER_CACHE_VOLUME}:/root/.cache/uv",
        *(["-v", f"{hassfest_volume}:/hassfest"] if hassfest_volume else []),
        "-e",
        "UV_LINK_MODE=copy",
        "-e",
        "PYTHONDONTWRITEBYTECODE=1",
        "-w",
        "/src",
        DOCKER_IMAGE,
        *command,
    ]


def pytest_command(*pytest_args: str) -> list[str]:
    """The command that runs pytest with the given arguments.

    Home Assistant does not run on native Windows, so on Windows (or with private/engine-source.txt)
    pytest runs in the pinned container on the Docker engine; elsewhere through uv run directly.
    Raises ToolError when the container is needed and no engine answers.
    """
    uv_run = [
        "uv",
        "run",
        "--no-project",
        "--with-requirements",
        "requirements_test.txt",
        "pytest",
    ]
    if not use_docker():
        print("pytest: uv run", file=sys.stderr, flush=True)
        return [*uv_run, *pytest_args]
    print("pytest: Docker engine", file=sys.stderr, flush=True)
    return docker_command(*uv_run, "-p", "no:cacheprovider", *pytest_args)


def run_pytest() -> int:
    """Run the test suite and return pytest's exit code; a failing docker is a ToolError."""
    cmd = pytest_command("-q")
    code = run(cmd)
    if cmd[0] == "docker" and code in DOCKER_FAILURE_CODES:
        raise ToolError(f"docker run failed with exit code {code}")
    return code


def tracked(*patterns: str) -> list[str]:
    """Tracked and untracked-but-not-ignored files matching the patterns."""
    result = subprocess.run(
        ["git", "ls-files", "--cached", "--others", "--exclude-standard", *patterns],
        cwd=ROOT,
        capture_output=True,
        text=True,
        check=False,
    )
    if result.returncode != 0:
        raise ToolError(f"git ls-files: {result.stderr.strip()}")
    return [line for line in result.stdout.splitlines() if (ROOT / line).is_file()]


def markdown_files() -> list[str]:
    """The Markdown files the format check covers."""
    return [name for name in tracked("*.md") if not name.startswith(MARKDOWN_EXCLUDE)]


def check_markdown(fix: bool) -> int:
    """Check (and with fix, repair line endings and final newline of) the Markdown files."""
    print("$ markdown format check", flush=True)
    failed = 0
    for name in markdown_files():
        path = ROOT / name
        data = path.read_bytes()
        if fix:
            fixed = md_format.fix_bytes(data)
            if fixed != data:
                path.write_bytes(fixed)
                data = fixed
        for line, message in md_format.check_bytes(data):
            print(f"{name}:{line}: {message}")
            failed = 1
    return failed


def run_hassfest() -> int:
    """Run hassfest in the container and return its exit code."""
    cmd = docker_command(
        "python",
        "scripts/hassfest_container.py",
        "/src",
        "/hassfest",
        hassfest_volume=DOCKER_HASSFEST_VOLUME,
    )
    code = run(cmd)
    if code in DOCKER_FAILURE_CODES:
        raise ToolError(f"docker run failed with exit code {code}")
    if code == HASSFEST_TOOL_FAILED:
        raise ToolError("hassfest could not be set up or run (see its output above)")
    return code


def card_packages() -> list[str]:
    """The names of the card's direct packages."""
    try:
        package = json.loads((CARD_DIR / "package.json").read_text(encoding="utf-8"))
    except (OSError, ValueError) as error:
        raise ToolError(f"frontend/package.json: {error}") from error
    return [*package.get("dependencies", {}), *package.get("devDependencies", {})]


def installed_package(name: str) -> Path:
    """The package.json of an installed package of the card."""
    return CARD_DIR / "node_modules" / name / "package.json"


def card_node() -> str:
    """The path of Node.js, checked to be there together with the card's packages.

    Raises ToolError when one of them is missing. Nothing is installed here.
    """
    node = shutil.which("node")
    if node is None:
        raise ToolError("the card needs Node.js; see docs/development.md")
    if not all(installed_package(name).is_file() for name in card_packages()):
        raise ToolError(
            "the card's packages are not installed: run `bun ci` in frontend/"
        )
    return node


def check_versions() -> None:
    """Raise ToolError when an installed direct package is not the version in bun.lock."""
    try:
        lock = (CARD_DIR / "bun.lock").read_text(encoding="utf-8")
        for name in card_packages():
            locked = re.search(rf'"{re.escape(name)}": \["[^"]+@([^"@]+)"', lock)
            installed = json.loads(installed_package(name).read_text(encoding="utf-8"))
            if locked is None or installed.get("version") != locked[1]:
                raise ToolError(
                    f"the installed {name} is not the version in frontend/bun.lock: "
                    "run `bun ci` in frontend/"
                )
    except (OSError, ValueError) as error:
        raise ToolError(f"the card's package versions: {error}") from error


def check_browser(node: str) -> None:
    """Raise ToolError when headless Chromium does not start, as the browser tests start it."""
    script = (
        "require('playwright').chromium.launch().then((b)=>b.close())"
        ".catch((e)=>{console.error(e.message);process.exit(3)})"
    )
    if run([node, "-e", script], cwd=CARD_DIR) != 0:
        raise ToolError(
            "Chromium for the card's browser tests does not start: run "
            "`bunx playwright install chromium` in frontend/ (on Linux with --with-deps)"
        )


def run_card() -> int:
    """Run the card's checks, build it and compare the build with the committed bundle."""
    bun = shutil.which("bun")
    if bun is None or shutil.which("node") is None:
        raise ToolError("the card needs bun and Node.js; see docs/development.md")
    node = card_node()
    check_versions()
    check_browser(node)
    if run([bun, "run", "check"], cwd=CARD_DIR) or run(
        [bun, "run", "build"], cwd=CARD_DIR
    ):
        return 1
    name = CARD_COMMITTED.relative_to(ROOT).as_posix()
    if (
        not CARD_COMMITTED.is_file()
        or CARD_COMMITTED.read_bytes() != CARD_BUILT.read_bytes()
    ):
        print(
            f"{name} is not the build of the card's source: "
            "run `bun run release` in frontend/ and commit the file"
        )
        return 1
    return 0


def main() -> int:
    """Run every check and return the combined exit status."""
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument(
        "--fix", action="store_true", help="apply ruff and Markdown fixes first"
    )
    parser.add_argument(
        "--hassfest",
        action="store_true",
        help="also run hassfest in a container",
    )
    parser.add_argument(
        "--card",
        action="store_true",
        help="also check the dashboard card and compare its build",
    )
    args = parser.parse_args()

    if shutil.which("uv") is None or shutil.which("uvx") is None:
        print("uv is not installed: https://docs.astral.sh/uv/", file=sys.stderr)
        return 2

    ruff = ["uvx", f"ruff@{RUFF_VERSION}"]
    status = 0
    try:
        if args.fix:
            run([*ruff, "check", "--fix", "."])
            run([*ruff, "format", "."])
        status |= run([*ruff, "check", "."]) != 0
        status |= run([*ruff, "format", "--check", "."]) != 0
        status |= check_markdown(args.fix)
        status |= run(["uvx", f"codespell@{CODESPELL_VERSION}"]) != 0
        yaml_files = tracked("*.yaml", "*.yml", ".yamllint")
        if yaml_files:
            status |= (
                run(["uvx", f"yamllint@{YAMLLINT_VERSION}", "--strict", *yaml_files])
                != 0
            )
        if TEST_REQUIREMENTS.is_file() and (ROOT / "tests").is_dir():
            code = run_pytest()
            status |= code not in (0, 5)  # 5: no tests collected yet
        if args.hassfest:
            status |= run_hassfest()
        if args.card:
            status |= run_card()
    except ToolError as error:
        print(error, file=sys.stderr)
        return 2
    print("lint: clean" if status == 0 else "lint: findings", flush=True)
    return 1 if status else 0


if __name__ == "__main__":
    sys.exit(main())
