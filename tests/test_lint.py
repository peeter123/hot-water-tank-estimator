"""Tests for `scripts/lint.py`: its Markdown check finds and repairs CRLF line endings."""

from collections.abc import Iterator
import importlib.util
from pathlib import Path
import sys
from types import ModuleType

import pytest

ROOT = Path(__file__).parent.parent


@pytest.fixture
def lint(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[ModuleType]:
    """`scripts/lint.py`, imported by path, with `tmp_path` as the repository.

    It imports `md_format` from its own folder, so that folder is on `sys.path` during the test. The
    imported `md_format` is removed afterwards.
    The list of files is replaced, because it comes from git, which the test container does not have.
    """
    monkeypatch.syspath_prepend(str(ROOT / "scripts"))
    spec = importlib.util.spec_from_file_location(
        "hwte_lint_script", ROOT / "scripts" / "lint.py"
    )
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    monkeypatch.setattr(module, "ROOT", tmp_path)
    monkeypatch.setattr(module, "markdown_files", lambda: ["note.md"])
    yield module
    sys.modules.pop("md_format", None)


def test_markdown_with_crlf(
    lint: ModuleType, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """Markdown with CRLF: the check fails naming the file, and fixing repairs it."""
    note = tmp_path / "note.md"
    note.write_bytes(b"# Note\r\n\r\nText.\r\n")
    assert lint.check_markdown(False) == 1
    assert "note.md:1: carriage return" in capsys.readouterr().out
    assert note.read_bytes() == b"# Note\r\n\r\nText.\r\n"

    assert lint.check_markdown(True) == 0
    assert note.read_bytes() == b"# Note\n\nText.\n"


def test_clean_markdown(lint: ModuleType, tmp_path: Path) -> None:
    """A file with LF line endings has no finding."""
    (tmp_path / "note.md").write_bytes(b"# Note\n\nText.\n")
    assert lint.check_markdown(False) == 0
