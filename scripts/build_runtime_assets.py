"""Đóng gói đúng tài nguyên truy vấn đã khóa, không chứa Gold hoặc trace."""

import argparse
import hashlib
import json
import sqlite3
import zipfile
from pathlib import Path


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--assets", type=Path, required=True)
    parser.add_argument("--publication-manifest", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    root = args.assets.resolve()
    publication = json.loads(args.publication_manifest.read_bytes())
    published = {x["path"]: x for x in publication["files"]}
    files = {}

    def add(path, name=None, url=None):
        name = name or path.relative_to(root).as_posix()
        files[name] = dict(
            path=path, bytes=path.stat().st_size, sha256=digest(path), source_url=url
        )

    revision = "3a3a413fee083d554343ea300f068ff38dbd0e58"
    # Compare every byte to the anonymously verified public dataset snapshot.
    for name, item in published.items():
        if not name.startswith("refined/"):
            continue
        path = root / "ViFinBench" / name
        assert digest(path) == item["sha256"], name
        add(
            path,
            url=f"https://huggingface.co/datasets/azan100an/ViFinBench/resolve/{revision}/{name}",
        )
    metadata = root / "ViFinBench/benchmark/document_metadata.json"
    assert digest(metadata) == published["metadata/document_metadata.json"]["sha256"]
    add(
        metadata,
        url=f"https://huggingface.co/datasets/azan100an/ViFinBench/resolve/{revision}/metadata/document_metadata.json",
    )
    corpus = root / "artifacts/evidence/VFB-IMPORT-03/full-final"
    add(corpus / "catalog-index.json")
    index = json.loads((corpus / "catalog-index.json").read_bytes())
    for entry in index["documents"].values():
        for name in [
            "manifest.json",
            "graph.json",
            "canonical-facts.json",
            "document-evidence.json",
        ]:
            add(corpus / entry["bundle"] / name)
    for relative in [
        "artifacts/evidence/RAG-CHUNK-01/run-02",
        "artifacts/evidence/RAG-HYBRID-01/index-01",
    ]:
        for path in (root / relative).iterdir():
            if path.name in {
                "manifest.json",
                "vectors.npy",
                "lexical.sqlite",
            } or path.name.endswith(".chunks.jsonl"):
                add(path)
    hybrid = root / "artifacts/evidence/RAG-HYBRID-01/index-01"
    enc = json.loads((hybrid / "manifest.json").read_bytes())["encoder"]
    for name, expected in enc["file_sha256"].items():
        path = (
            root
            / "artifacts/models/huggingface"
            / ("models--" + enc["model"].replace("/", "--"))
            / "snapshots"
            / enc["revision"]
            / name
        )
        assert digest(path) == expected
        add(path, url=f"https://huggingface.co/{enc['model']}/resolve/{enc['revision']}/{name}")
    for name, item in files.items():
        if name.endswith("manifest.json") or name.endswith("catalog-index.json"):
            text = item["path"].read_text(encoding="utf-8")
            assert ":\\" not in text and "D:/DuAnCNTT" not in text, name
    with sqlite3.connect(hybrid / "lexical.sqlite") as db:
        assert all(
            not Path(row[0]).is_absolute() and ":" not in row[0]
            for row in db.execute("select distinct file from chunks")
        )
    manifest = dict(
        version="eo600-query-assets-v1",
        dataset=dict(repo="azan100an/ViFinBench", revision=revision),
        encoder=enc,
        files={
            name: {k: v for k, v in item.items() if k != "path"}
            for name, item in sorted(files.items())
        },
    )
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(args.output, "x", zipfile.ZIP_DEFLATED, compresslevel=6) as z:
        z.writestr("asset-manifest.json", json.dumps(manifest, ensure_ascii=False, indent=2))
        for name, item in sorted(files.items()):
            z.write(item["path"], name)
    lock = dict(
        version=manifest["version"],
        archive_sha256=digest(args.output),
        archive_bytes=args.output.stat().st_size,
        manifest_sha256=hashlib.sha256(
            json.dumps(manifest, ensure_ascii=False, indent=2).encode()
        ).hexdigest(),
        url="https://github.com/VuongQuocAn/vietnamese-financial-multi-agent/releases/download/eo-portable-assets-v1/runtime-assets.zip",
    )
    args.output.with_suffix(".manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    args.output.with_suffix(".lock.json").write_text(json.dumps(lock, indent=2), encoding="utf-8")
    print(
        json.dumps(
            dict(files=len(files), unpacked_bytes=sum(v["bytes"] for v in files.values()), **lock),
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
