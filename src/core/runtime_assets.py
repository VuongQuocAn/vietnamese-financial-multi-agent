"""Tải và xác minh tài nguyên truy vấn; không can thiệp lựa chọn bằng chứng."""

import hashlib
import json
import os
import shutil
import tempfile
import urllib.request
import zipfile
from contextlib import contextmanager
from pathlib import Path
from time import sleep


def sha(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def verify(root, lock):
    manifest_path = root / "asset-manifest.json"
    if not manifest_path.is_file() or sha(manifest_path) != lock["manifest_sha256"]:
        raise ValueError("asset_manifest_checksum_mismatch")
    manifest = json.loads(manifest_path.read_bytes())
    for name, item in manifest["files"].items():
        path = (root / name).resolve()
        if not path.is_relative_to(root.resolve()) or not path.is_file():
            raise ValueError(f"asset_missing_or_outside_root: {name}")
        if path.stat().st_size != item["bytes"] or sha(path) != item["sha256"]:
            raise ValueError(f"asset_checksum_mismatch: {name}")


@contextmanager
def installation_lock(cache, version):
    # The OS releases this lock even when an installer is killed. Keep the file:
    # unlinking it would let another process lock a different file at this path.
    with (cache / f"{version}.lock").open("a+b") as stream:
        if stream.seek(0, os.SEEK_END) == 0:
            stream.write(b"0")
            stream.flush()
        stream.seek(0)
        if os.name == "nt":
            import msvcrt

            while True:
                try:
                    msvcrt.locking(stream.fileno(), msvcrt.LK_NBLCK, 1)
                    break
                except OSError as error:
                    if error.errno not in {13, 36}:
                        raise
                    sleep(0.1)
            try:
                yield
            finally:
                stream.seek(0)
                msvcrt.locking(stream.fileno(), msvcrt.LK_UNLCK, 1)
        else:
            import fcntl

            fcntl.flock(stream, fcntl.LOCK_EX)
            try:
                yield
            finally:
                fcntl.flock(stream, fcntl.LOCK_UN)


def ensure_assets():
    lock = json.loads(Path(__file__).with_name("runtime-assets.json").read_bytes())
    cache = Path(
        os.getenv("DACNTT_CACHE_DIR")
        or Path(os.getenv("LOCALAPPDATA") or Path.home() / ".cache") / "DACNTT"
    ).resolve()
    cache.mkdir(parents=True, exist_ok=True)
    with installation_lock(cache, lock["version"]):
        # Recheck only after acquiring installation rights, including when an
        # earlier installer published the files but died before writing READY.
        return install_assets(cache, lock)


def install_assets(cache, lock):
    target = cache / lock["version"]
    ready = target / "READY"
    if target.is_dir():
        try:
            verify(target, lock)
            if not ready.is_file():
                ready.write_text(lock["manifest_sha256"], encoding="ascii")
            print(f"Tài nguyên đã xác minh, dùng lại cache: {target}", flush=True)
            return target
        except (ValueError, OSError):
            ready.unlink(missing_ok=True)
            print("Cache thiếu/hỏng; tải lại gói đã khóa.", flush=True)
    url = os.getenv("DACNTT_ASSET_URL") or lock["url"]
    print(f"Chuẩn bị tài nguyên ({lock['archive_bytes']:,} byte): {url}", flush=True)
    # Temporary downloads are never treated as ready; retry starts from a fresh file.
    with tempfile.TemporaryDirectory(prefix="download-", dir=cache) as tmp:
        tmp = Path(tmp)
        archive = tmp / "assets.zip"
        received = 0
        with urllib.request.urlopen(url, timeout=60) as response, archive.open("wb") as stream:
            while block := response.read(1024 * 1024):
                stream.write(block)
                received += len(block)
                if received % (16 * 1024 * 1024) < 1024 * 1024:
                    print(f"Đã tải {received:,}/{lock['archive_bytes']:,} byte", flush=True)
        if received != lock["archive_bytes"] or sha(archive) != lock["archive_sha256"]:
            raise ValueError("asset_archive_checksum_mismatch; chạy lại để tải mới")
        stage = tmp / "unpacked"
        stage.mkdir()
        with zipfile.ZipFile(archive) as z:
            for member in z.infolist():
                dest = (stage / member.filename).resolve()
                if (
                    not dest.is_relative_to(stage.resolve())
                    or (member.external_attr >> 16) & 0o170000 == 0o120000
                ):
                    raise ValueError("asset_archive_unsafe_path")
            z.extractall(stage)
        verify(stage, lock)
        if target.exists():
            # Only the dedicated versioned cache directory is replaced.
            assert target.parent == cache and target.name == lock["version"]
            shutil.rmtree(target)
        shutil.move(str(stage), target)
        ready.write_text(lock["manifest_sha256"], encoding="ascii")
    print(f"Tài nguyên sẵn sàng: {target}", flush=True)
    return target
