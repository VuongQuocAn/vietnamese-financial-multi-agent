"""Start the web demo with a verified query cache and a persistent user library."""

import json
import os
import shutil
import sys
import tempfile
import urllib.request
import zipfile
from pathlib import Path
from time import monotonic

from run_web_demo import main
from vietnamese_financial_multi_agent.core.runtime_assets import (
    ensure_assets,
    installation_lock,
    sha,
)


def download(cache, item):
    target = cache / item["sha256"]
    if target.exists() and target.stat().st_size == item["bytes"] and sha(target) == item["sha256"]:
        return target
    print(f"Tải {item.get('filename', 'dữ liệu thư viện mẫu')}...", flush=True)
    with tempfile.TemporaryDirectory(dir=cache) as tmp:
        partial = Path(tmp) / "download"
        with urllib.request.urlopen(item["url"], timeout=120) as src, partial.open("wb") as dest:
            shutil.copyfileobj(src, dest)
        if partial.stat().st_size != item["bytes"] or sha(partial) != item["sha256"]:
            raise ValueError(f"Sai checksum: {item['url']}")
        partial.replace(target)
    return target


def prepare_library(state, cache, *, include_pdfs=True):
    state.mkdir(parents=True, exist_ok=True)
    library = state / "library"
    with installation_lock(state, "demo-seed"):
        if not library.exists():
            lock = json.loads(Path("configs/web-library.json").read_bytes())
            with tempfile.TemporaryDirectory(dir=state) as tmp:
                stage = Path(tmp) / "library"
                with zipfile.ZipFile(download(cache, lock)) as z:
                    z.extractall(stage)
                for pdf in lock["pdfs"] if include_pdfs else ():
                    original = (
                        stage / "documents-store/documents" / pdf["document"] / "original.pdf"
                    )
                    shutil.copyfile(download(cache, pdf), original)
                stage.rename(library)
    if not (library / "sessions.sqlite3").is_file():
        raise RuntimeError("Thiếu sessions.sqlite3 trong volume thư viện.")
    return library


def bundle():
    """Docker build only. Fetch from the pinned release, never a developer workspace."""
    lock = json.loads(Path("src/core/runtime-assets.json").read_bytes())
    root = Path("/bundle")
    root.mkdir()
    archive = download(
        root,
        dict(url=lock["url"], sha256=lock["archive_sha256"], bytes=lock["archive_bytes"]),
    )
    archive.rename(root / "query.zip")
    with tempfile.TemporaryDirectory() as cache:
        prepare_library(Path("/state"), Path(cache), include_pdfs=False)


def start(*, cloud=False):
    started = monotonic()
    if cloud:
        if os.environ.get("FINTRACE_MODE") != "cloud":
            raise RuntimeError("Cloud image requires FINTRACE_MODE=cloud")
        os.environ["DACNTT_ASSET_URL"] = "file:///bundle/query.zip"
    cache = Path(os.environ["DACNTT_CACHE_DIR"])
    assets = ensure_assets()
    print(f"startup verified_query_s={monotonic() - started:.3f}", flush=True)
    library = Path("/state/library") if cloud else prepare_library(Path("/state"), cache)
    sys.argv[1:] = ["--host", "0.0.0.0", "--assets", str(assets), "--storage", str(library)]
    main()


if __name__ == "__main__":
    if sys.argv[1:] == ["--bundle"]:
        bundle()
    elif sys.argv[1:2] == ["--prepare-public-library"]:
        state = Path(sys.argv[2])
        if (state / "library").exists():
            raise SystemExit("Thư mục library đã tồn tại. Hãy kiểm tra nguồn dữ liệu.")
        with tempfile.TemporaryDirectory() as cache:
            print(prepare_library(state, Path(cache)))
    else:
        start(cloud=sys.argv[1:] == ["--cloud"])
