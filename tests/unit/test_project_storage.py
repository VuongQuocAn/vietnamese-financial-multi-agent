import os
import subprocess

import pytest
from scripts import project_storage as storage


@pytest.fixture
def repo(tmp_path):
    subprocess.run(["git", "init", "-q", tmp_path], check=True)
    (tmp_path / ".gitignore").write_text("__pycache__/\nartifacts/\n*.tsbuildinfo\n")
    return tmp_path


def test_apply_only_ignored_cache(repo):
    cache = repo / "src" / "__pycache__"
    cache.mkdir(parents=True)
    good = cache / "temp.pyc"
    kept = [cache / n for n in ("data.sqlite", "paid.json", "keep.pyc", "report.zip")]
    kept += [repo / "artifacts" / "__pycache__" / "temp.pyc", repo / ".env"]
    for p in [good, *kept]:
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(b"test")
    subprocess.run(["git", "add", "-f", "src/__pycache__/keep.pyc"], cwd=repo, check=True)
    assert storage.run(repo)["eligible_files"] == 1
    assert good.exists()
    assert storage.run(repo, True)["removed_bytes"] == 4
    assert not good.exists()
    assert all(p.read_bytes() == b"test" for p in kept)
    assert storage.run(repo)["eligible_files"] == 0


def test_links_and_nested_repo(repo):
    target = repo / "artifacts" / "__pycache__"
    target.mkdir(parents=True)
    (target / "secret.pyc").write_bytes(b"safe")
    src = repo / "src"
    src.mkdir()
    hard = src / "lib" / "__pycache__"
    hard.mkdir(parents=True)
    os.link(target / "secret.pyc", hard / "linked.pyc")
    nested = src / "nested"
    subprocess.run(["git", "init", "-q", nested], check=True)
    (nested / "__pycache__").mkdir()
    (nested / "__pycache__" / "file.pyc").touch()
    (src / "__pycache__").symlink_to(target, target_is_directory=True)
    assert storage.run(repo, True)["eligible_files"] == 0
    assert (target / "secret.pyc").read_bytes() == b"safe"


def test_change_during_cleanup(repo, monkeypatch):
    cache = repo / "web" / "tsconfig.tsbuildinfo"
    cache.parent.mkdir()
    cache.write_text("old")
    inventory = storage.inventory

    def changed(root):
        result = inventory(root)
        cache.write_text("new contents")
        return result

    monkeypatch.setattr(storage, "inventory", changed)
    assert storage.run(repo, True)["skipped_on_apply"] == 1
    assert cache.read_text() == "new contents"
