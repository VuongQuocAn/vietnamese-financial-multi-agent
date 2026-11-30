"""Kiểm tra lớp cấp tài nguyên và cấu hình, không gọi provider."""

import hashlib
import importlib.util
import json
import subprocess
import sys
import threading
import time
import zipfile
from decimal import Decimal
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest
from vietnamese_financial_multi_agent.core import runtime_assets


def test_download_checksum_retry_and_cache(tmp_path, monkeypatch):
    data = b"query resources"

    def h(value):
        return hashlib.sha256(value).hexdigest()

    manifest = json.dumps(
        {"files": {"query.json": {"bytes": len(data), "sha256": h(data)}}}
    ).encode()
    serving = tmp_path / "server"
    serving.mkdir()
    archive = serving / "runtime-assets.zip"
    with zipfile.ZipFile(archive, "w") as z:
        z.writestr("asset-manifest.json", manifest)
        z.writestr("query.json", data)
    correct = archive.read_bytes()
    lock = dict(
        version="test",
        manifest_sha256=h(manifest),
        archive_sha256=h(correct),
        archive_bytes=len(correct),
    )

    class Handler(SimpleHTTPRequestHandler):
        def __init__(self, *args, **kw):
            super().__init__(*args, directory=serving, **kw)

        def log_message(self, *args):
            pass

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    monkeypatch.setattr(runtime_assets, "__file__", str(tmp_path / "module.py"))
    (tmp_path / "runtime-assets.json").write_text(json.dumps(lock))
    monkeypatch.setenv("DACNTT_CACHE_DIR", str(tmp_path / "cache"))
    monkeypatch.setenv(
        "DACNTT_ASSET_URL", f"http://127.0.0.1:{server.server_port}/runtime-assets.zip"
    )
    try:
        archive.write_bytes(correct[:20])
        with pytest.raises(ValueError, match="archive_checksum"):
            runtime_assets.ensure_assets()
        assert not (tmp_path / "cache/test/READY").exists()
        archive.write_bytes(correct)
        target = runtime_assets.ensure_assets()
        (target / "query.json").write_bytes(b"wrong")
        assert runtime_assets.ensure_assets() == target
        assert (target / "query.json").read_bytes() == data
    finally:
        server.shutdown()
        server.server_close()
        thread.join()
    assert runtime_assets.ensure_assets() == target  # Cache works without a server.


def test_cli_budget_unknown_pricing_and_invalid_input():
    path = Path(__file__).resolve().parents[2] / "scripts/run_agent_v2.py"
    spec = importlib.util.spec_from_file_location("portable_cli", path)
    cli = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(cli)
    budget = cli.Budget(Decimal("0.05"), rates=None)
    maximum = budget.reserve(b"test", 1500)
    assert budget.finish(maximum, {"prompt_tokens": 100, "completion_tokens": 20}, 200) is None
    assert budget.unknown_pricing
    with pytest.raises(cli.argparse.ArgumentTypeError):
        cli.parse_budget("0.05l")


@pytest.mark.parametrize("mode", ["--question", "--manifest"])
@pytest.mark.parametrize("kind", ["explicit", "downloaded", "assets", "legacy", "bad-explicit"])
def test_metadata_selected_by_actual_cli(tmp_path, monkeypatch, mode, kind):
    spec = importlib.util.spec_from_file_location(
        "metadata_cli", Path(__file__).resolve().parents[2] / "scripts/run_agent_v2.py"
    )
    cli = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(cli)
    checkout = tmp_path / "checkout"
    root = tmp_path / "assets"
    relative = "ViFinBench/benchmark/document_metadata.json"
    fallback = checkout / relative
    fallback.parent.mkdir(parents=True)
    fallback.write_text('{"origin":"checkout"}')
    bundled = root / relative
    if kind in {"assets", "downloaded"}:
        bundled.parent.mkdir(parents=True)
        bundled.write_text('{"origin":"assets"}')
    explicit = tmp_path / "explicit.json"
    explicit.write_text('{"origin":"explicit"}')
    monkeypatch.setattr(cli, "ROOT", checkout)
    monkeypatch.setattr(cli, "ensure_assets", lambda: root)
    monkeypatch.setenv("OPENAI_API_KEY", "offline-test-key")
    args = ["cli", mode, "question or manifest"]
    if kind != "downloaded":
        args += ["--assets", str(root)]
    if kind in {"explicit", "bad-explicit"}:
        args += ["--metadata", str(explicit if kind == "explicit" else tmp_path / "missing.json")]
    monkeypatch.setattr(sys, "argv", args)
    selected = []

    class Selected(Exception):
        pass

    def resolver(metadata, *_):
        selected.append(metadata)
        raise Selected

    monkeypatch.setattr(cli, "DocumentResolver", resolver)
    if kind == "bad-explicit":
        with pytest.raises(ValueError, match="missing.json"):
            cli.main()
        assert selected == []
    else:
        with pytest.raises(Selected):
            cli.main()
        expected = explicit if kind == "explicit" else fallback if kind == "legacy" else bundled
        assert selected == [expected.resolve()]
    # A downloaded package cannot silently borrow checkout metadata.
    with pytest.raises(ValueError, match="Document metadata not found"):
        cli.select_metadata(tmp_path / "empty-package", downloaded=True)


def test_two_processes_share_empty_cache_and_survive_installer_exit(tmp_path, monkeypatch):
    data = b"pinned query payload"
    expected = hashlib.sha256(data).hexdigest()
    manifest = json.dumps(
        {"files": {"query.json": {"bytes": len(data), "sha256": expected}}}
    ).encode()
    archive = tmp_path / "runtime-assets.zip"
    with zipfile.ZipFile(archive, "w") as z:
        z.writestr("asset-manifest.json", manifest)
        z.writestr("query.json", data)
    (tmp_path / "runtime-assets.json").write_text(
        json.dumps(
            dict(
                version="race",
                manifest_sha256=hashlib.sha256(manifest).hexdigest(),
                archive_sha256=runtime_assets.sha(archive),
                archive_bytes=archive.stat().st_size,
            )
        )
    )
    received = threading.Event()
    release = threading.Event()
    requests = []

    class Handler(SimpleHTTPRequestHandler):
        def __init__(self, *args, **kw):
            super().__init__(*args, directory=tmp_path, **kw)

        def do_GET(self):
            requests.append(self.path)
            received.set()
            assert release.wait(15)
            super().do_GET()

        def log_message(self, *args):
            pass

    worker = r"""
import json, pathlib, sys, time
from vietnamese_financial_multi_agent.core import runtime_assets as a
root=pathlib.Path(sys.argv[1]); name=sys.argv[2]
a.__file__=str(root/'module.py')
original=a.installation_lock
from contextlib import contextmanager
@contextmanager
def observed(cache,version):
 (root/(name+'.attempt')).touch()
 with original(cache,version): yield
a.installation_lock=observed
(root/(name+'.waiting')).touch()
while not (root/'go').exists():time.sleep(.01)
target=a.ensure_assets()
for _ in range(30):
 assert a.sha(target/'query.json')==sys.argv[3]
 time.sleep(.01)
(root/(name+'.result')).write_text(json.dumps({'target':str(target),'sha256':a.sha(target/'query.json')}))
"""

    def wait_for(predicate):
        deadline = time.monotonic() + 15
        while not predicate():
            assert time.monotonic() < deadline, "process synchronization timed out"
            time.sleep(0.01)

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    monkeypatch.setenv("DACNTT_CACHE_DIR", str(tmp_path / "cache"))
    monkeypatch.setenv(
        "DACNTT_ASSET_URL", f"http://127.0.0.1:{server.server_port}/runtime-assets.zip"
    )
    processes = [
        subprocess.Popen(
            [sys.executable, "-c", worker, str(tmp_path), n, expected],
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
        )
        for n in ["a", "b"]
    ]
    try:
        wait_for(lambda: all((tmp_path / f"{n}.waiting").exists() for n in ["a", "b"]))
        (tmp_path / "go").touch()
        assert received.wait(15)
        wait_for(lambda: all((tmp_path / f"{n}.attempt").exists() for n in ["a", "b"]))
        release.set()
        for process in processes:
            output, _ = process.communicate(timeout=30)
            assert process.returncode == 0, output.decode(errors="replace")
        assert requests == ["/runtime-assets.zip"]
        results = [json.loads((tmp_path / f"{n}.result").read_text()) for n in ["a", "b"]]
        assert results[0] == results[1] and results[0]["sha256"] == expected
    finally:
        release.set()
        for process in processes:
            if process.poll() is None:
                process.kill()
                process.communicate()
        server.shutdown()
        server.server_close()
        thread.join()
    # Simulate an installer killed while owning the version lock.
    holder = subprocess.Popen(
        [
            sys.executable,
            "-c",
            "import pathlib,sys,time; "
            "from vietnamese_financial_multi_agent.core.runtime_assets import installation_lock; "
            "p=pathlib.Path(sys.argv[1]); "
            "exec(\"with installation_lock(p/'cache','race'):\\n (p/'held').touch()\\n time.sleep(60)\")",
            str(tmp_path),
        ]
    )
    try:
        wait_for(lambda: (tmp_path / "held").exists())
    finally:
        holder.kill()
        holder.wait(timeout=10)
    # New independent invocation succeeds after termination, with HTTP OFF.
    offline = subprocess.run(
        [sys.executable, "-c", worker, str(tmp_path), "offline", expected],
        capture_output=True,
        timeout=30,
    )
    assert offline.returncode == 0, offline.stdout + offline.stderr
    assert json.loads((tmp_path / "offline.result").read_text()) == results[0]
