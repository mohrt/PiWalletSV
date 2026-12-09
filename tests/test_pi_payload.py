"""Pi payload allowlist — dev sync and production provision must match."""

from __future__ import annotations

import shutil
import subprocess
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[1]

# Local checkout extras (not on a git clone tarball, may be unreadable in CI).
_COPYTREE_DEV_IGNORE = shutil.ignore_patterns(
    ".git",
    ".venv",
    ".venv-docs",
    ".venv.broken-314",
    ".cursor",
    ".pytest_cache",
    ".ruff_cache",
    "node_modules",
    ".DS_Store",
    "piwallet.egg-info",
)


def _rsync_payload_allowlist(dest: Path) -> None:
    """Simulate sync-to-pi.sh and provision-pi.sh --src."""
    dest.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        [
            "bash",
            str(REPO_ROOT / "scripts" / "rsync-pi-payload.sh"),
            str(REPO_ROOT),
            f"{dest}/",
        ],
        check=True,
        cwd=REPO_ROOT,
    )


def test_pi_payload_allowlist_passes_verify(tmp_path: Path) -> None:
    payload = tmp_path / "payload"
    _rsync_payload_allowlist(payload)
    subprocess.run(
        ["bash", str(REPO_ROOT / "scripts" / "prune-pi-payload.sh"), str(payload)],
        check=True,
        cwd=REPO_ROOT,
    )
    subprocess.run(
        ["bash", str(REPO_ROOT / "scripts" / "verify-pi-payload.sh"), str(payload)],
        check=True,
        cwd=REPO_ROOT,
    )


@pytest.mark.parametrize(
    "forbidden",
    [
        "companion",
        "hardware",
        "docs",
        "tests",
        "releases",
        "site",
        "images",
        ".pytest_cache",
    ],
)
def test_pi_payload_forbidden_dirs_not_synced(tmp_path: Path, forbidden: str) -> None:
    payload = tmp_path / "payload"
    _rsync_payload_allowlist(payload)
    assert not (payload / forbidden).exists(), f"{forbidden}/ must not be in Pi payload"


def test_pi_payload_prune_keeps_a_pi_venv(tmp_path: Path) -> None:
    payload = tmp_path / "payload"
    _rsync_payload_allowlist(payload)
    venv = payload / ".venv"
    venv.mkdir()
    (venv / "pyvenv.cfg").write_text("home = /usr/bin\n", encoding="utf-8")

    subprocess.run(
        ["bash", str(REPO_ROOT / "scripts" / "prune-pi-payload.sh"), str(payload)],
        check=True,
        cwd=REPO_ROOT,
    )
    subprocess.run(
        ["bash", str(REPO_ROOT / "scripts" / "verify-pi-payload.sh"), str(payload)],
        check=True,
    )
    assert (venv / "pyvenv.cfg").is_file()


def test_pi_payload_prune_removes_git_clone_bulk(tmp_path: Path) -> None:
    """Simulate git clone (full tree) then prune — production fallback path."""
    payload = tmp_path / "payload"
    shutil.copytree(REPO_ROOT, payload, ignore=_COPYTREE_DEV_IGNORE)
    assert (payload / "docs").is_dir()
    assert (payload / "tests").is_dir()

    subprocess.run(
        ["bash", str(REPO_ROOT / "scripts" / "prune-pi-payload.sh"), str(payload)],
        check=True,
        cwd=REPO_ROOT,
    )
    subprocess.run(
        ["bash", str(REPO_ROOT / "scripts" / "verify-pi-payload.sh"), str(payload)],
        check=True,
        cwd=REPO_ROOT,
    )
