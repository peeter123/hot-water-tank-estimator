#!/usr/bin/env python3
"""Run hassfest on this integration, inside the pinned uv container (started by scripts/lint.py).

Usage: hassfest_container.py SRC_DIR STATE_DIR. Not meant to be run by hand.

STATE_DIR is a volume. On the first run, and when requirements_test.txt, this script or the image's Python changed, it
gets Home Assistant core at the tag of the `homeassistant` version in the test requirements, and a venv for hassfest:
the frozen package set of the test requirements (wheels proven to install here) plus the extras hassfest needs at core's
pins, installed as wheels only. Later runs only validate. Standard library only (the image has no git: core comes as a
tag archive).

Core keeps hassfest's runner in packages/hassfest, which script.hassfest imports. The package is not on PyPI
and the venv does not install it, so hassfest runs with that folder on PYTHONPATH.
"""

import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tarfile
import urllib.error
import urllib.request

IMPORT = re.compile(r"^\s*from homeassistant\.components\.(\w+)", re.MULTILINE)
TOOL_FAILED = 255  # setup or tool failure, as opposed to hassfest finding problems (1)
CORE_URL = "https://github.com/home-assistant/core/archive/refs/tags/{tag}.tar.gz"


def run(args: list[str], **kwargs) -> subprocess.CompletedProcess:
    """Run a command, echoing it, and stop on failure."""
    print(f"$ {' '.join(args)}", flush=True)
    return subprocess.run(args, check=True, **kwargs)


def pinned(path: Path, name: str) -> str:
    """The version pinned for `name` in a requirements file of core."""
    match = re.search(
        rf"^{name}==(\S+)", path.read_text(encoding="utf-8"), re.MULTILINE
    )
    if not match:
        raise SystemExit(f"{name} is not pinned in {path}")
    return match.group(1)


def component_requirements(core: Path) -> list[str]:
    """Requirements of the components that hassfest imports, found in core's script/hassfest."""
    components = set()
    for source in (core / "script" / "hassfest").glob("*.py"):
        components.update(IMPORT.findall(source.read_text(encoding="utf-8")))
    requirements = set()
    for name in sorted(components):
        manifest = core / "homeassistant" / "components" / name / "manifest.json"
        requirements.update(
            json.loads(manifest.read_text(encoding="utf-8")).get("requirements", [])
        )
    return sorted(requirements)


def setup(src: Path, state: Path) -> None:
    """Build the hassfest environment in the state folder."""
    state.mkdir(parents=True, exist_ok=True)
    # The state folder is a volume mount: empty it, do not remove it.
    for old in state.iterdir():
        if old.is_dir():
            shutil.rmtree(old)
        else:
            old.unlink()
    test_python = state / "test-venv" / "bin" / "python"
    run(["uv", "venv", "-q", "--python", sys.executable, str(state / "test-venv")])
    requirements_test = str(src / "requirements_test.txt")
    run(
        [
            "uv",
            "pip",
            "install",
            "-q",
            "--python",
            str(test_python),
            "-r",
            requirements_test,
        ]
    )
    version = subprocess.run(
        [
            str(test_python),
            "-c",
            "import importlib.metadata as m; print(m.version('homeassistant'))",
        ],
        check=True,
        capture_output=True,
        text=True,
    ).stdout.strip()
    print(f"homeassistant {version}", flush=True)
    archive = state / "core.tar.gz"
    urllib.request.urlretrieve(CORE_URL.format(tag=version), archive)
    core = state / "core"
    with tarfile.open(archive) as tar:
        root = tar.getnames()[0].split("/")[0]
        tar.extractall(state, filter="data")
    (state / root).rename(core)
    archive.unlink()

    frozen = run(
        ["uv", "pip", "freeze", "--python", str(test_python)],
        capture_output=True,
        text=True,
    ).stdout
    frozen_file = state / "frozen.txt"
    frozen_file.write_text(frozen, encoding="utf-8")
    venv_python = str(state / "venv" / "bin" / "python")
    run(["uv", "venv", "-q", "--python", sys.executable, str(state / "venv")])
    run(["uv", "pip", "install", "-q", "--python", venv_python, "-r", str(frozen_file)])
    extras = [
        f"pipdeptree=={pinned(core / 'requirements_test.txt', 'pipdeptree')}",
        f"tqdm=={pinned(core / 'requirements_test.txt', 'tqdm')}",
        f"ruff=={pinned(core / 'requirements_test_pre_commit.txt', 'ruff')}",
    ]
    wheels = ["uv", "pip", "install", "-q", "--python", venv_python]
    wheels += ["--only-binary", ":all:"]
    run([*wheels, *extras])
    requirements = state / "components.txt"
    requirements.write_text(
        "\n".join(component_requirements(core)) + "\n", encoding="utf-8"
    )
    constraints = core / "homeassistant" / "package_constraints.txt"
    run([*wheels, "-c", str(constraints), "-r", str(requirements)])
    shutil.rmtree(state / "test-venv")


def main() -> int:
    """Set up when needed, then validate the integration; TOOL_FAILED when the setup or a tool fails."""
    os.environ["UV_PYTHON_DOWNLOADS"] = "never"
    try:
        return validate()
    except (
        subprocess.CalledProcessError,
        urllib.error.URLError,
        tarfile.TarError,
        SystemExit,
        OSError,
    ) as error:
        print(f"hassfest setup failed: {error}", file=sys.stderr)
        return TOOL_FAILED


def validate() -> int:
    """Set up when needed, then run hassfest."""
    src, state = Path(sys.argv[1]), Path(sys.argv[2])
    digest = hashlib.sha256((src / "requirements_test.txt").read_bytes())
    digest.update(Path(__file__).read_bytes())  # new setup logic rebuilds
    digest.update(sys.version.encode())  # so does a new image Python
    stamp = digest.hexdigest()
    stamp_file = state / "stamp"
    if not stamp_file.is_file() or stamp_file.read_text(encoding="utf-8") != stamp:
        setup(src, state)
        stamp_file.write_text(stamp, encoding="utf-8")
    env_path = f"{state / 'venv' / 'bin'}:/usr/local/bin:/usr/bin:/bin"  # hassfest runs ruff from PATH
    integration = src / "custom_components" / "hot_water_tank_estimator"
    hassfest = [str(state / "venv" / "bin" / "python"), "-m", "script.hassfest"]
    core = state / "core"
    packages = str(core / "packages" / "hassfest")  # see the module docstring
    return subprocess.run(
        [*hassfest, "--action", "validate", "--integration-path", str(integration)],
        cwd=core,
        env={"PATH": env_path, "HOME": "/tmp", "PYTHONPATH": packages},  # noqa: S108
        check=False,
    ).returncode


if __name__ == "__main__":
    sys.exit(main())
