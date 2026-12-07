"""Start the web demo with a verified query cache and a persistent user library."""
import json
import os
import shutil
import sys
import tempfile
import urllib.request
import zipfile
from pathlib import Path

from vietnamese_financial_multi_agent.core.runtime_assets import ensure_assets, installation_lock, sha
from run_web_demo import main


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


def start():
    state = Path("/state")
    cache = Path(os.environ["DACNTT_CACHE_DIR"])
    assets = ensure_assets()
    library = state / "library"
    with installation_lock(state, "demo-seed"):
        if not library.exists():
            lock = json.loads(Path("configs/web-library.json").read_bytes())
            with tempfile.TemporaryDirectory(dir=state) as tmp:
                stage = Path(tmp) / "library"
                with zipfile.ZipFile(download(cache, lock)) as z:
                    z.extractall(stage)
                for pdf in lock["pdfs"]:
                    original = stage / "documents-store/documents" / pdf["document"] / "original.pdf"
                    shutil.copyfile(download(cache, pdf), original)
                stage.rename(library)
    if not (library / "sessions.sqlite3").is_file():
        raise RuntimeError("Thiếu sessions.sqlite3 trong volume thư viện.")
    sys.argv[1:] = ["--host", "0.0.0.0", "--assets", str(assets), "--storage", str(library)]
    main()


if __name__ == "__main__":
    start()
