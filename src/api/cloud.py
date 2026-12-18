"""Bounded FinTrace views. All authorization and cache state live in one local app."""

import json
import sqlite3
from collections import OrderedDict, defaultdict
from concurrent.futures import ThreadPoolExecutor
from threading import RLock
from typing import Annotated, Literal
from uuid import UUID

from fastapi import HTTPException, Query, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from ..evidence.search import normalize_search
from .answer_reading import answer_reading
from .cloud_index import Partition, Report, digest, stamp
from .document_store import DocumentError, safe_path
from .report_assets import resolver_at


class CloudQuery(BaseModel):
    library: Literal["all", "personal", "public"] = "all"
    scope: Literal["universe", "company", "report", "evidence", "search"] = "universe"
    company: str | None = None
    kind: Literal["source_fact"] | None = None
    filing: str | None = None
    document: UUID | None = None
    attempt: UUID | None = None
    document_id: str | None = None
    snapshot_id: str | None = None
    version: str | None = None
    node: str | None = None
    run: UUID | None = None
    citation: int = Field(default=0, ge=0)
    section: str | None = None
    page: int | None = Field(default=None, ge=1)
    q: str = Field(default="", max_length=180)
    cursor: int = Field(default=0, ge=0, le=100_000_000)
    limit: int | None = Field(default=None, ge=1, le=512)
    edge_limit: int = Field(default=400, ge=1, le=2048)
    depth: int = Field(default=2, ge=1, le=3)


def totals(reports):
    unique = {(r["pin"]["document_id"], r["pin"]["snapshot_id"]): r for r in reports}
    return {
        key: sum(r.get(key, 0) for r in unique.values())
        for key in ("nodes", "edges", "texts", "tables", "facts", "pages")
    } | dict(reports=len(reports), snapshots=len(unique))


def window(total, cursor, limit):
    end = cursor + limit
    return dict(
        total=total, next=end if end < total else None, truncated=bool(cursor) or end < total
    )


def contains(parent, child):
    return dict(source=parent, target=child, relation="contains")


def overview(reports, company=None, cursor=0, limit=128):
    groups = defaultdict(list)
    for report in reports:
        groups[report["company"]].append(report)
    if company is not None and company not in groups:
        raise HTTPException(404, "Không tìm thấy doanh nghiệp.")
    scope = groups[company] if company is not None else reports
    shown = scope[cursor : cursor + limit]
    parents = []
    for key in dict.fromkeys(r["company"] for r in shown):
        group = groups[key]
        sample = group[0]
        parents.append(
            dict(
                id="company:" + key,
                kind="company",
                company=key,
                label=sample.get("ticker") or sample["name"],
                ticker=sample.get("ticker"),
                name=sample["name"],
                **totals(group),
            )
        )
    stats = totals(scope)
    return dict(
        scope="company" if company is not None else "universe",
        version=digest(reports),
        reports=len(scope),
        snapshots=stats["snapshots"],
        total_nodes=stats["nodes"],
        total_edges=stats["edges"],
        indexing=sum(r["status"] == "indexing" for r in scope),
        nodes=[*parents, *shown],
        edges=[contains("company:" + r["company"], r["id"]) for r in shown],
        **window(len(scope), cursor, limit),
    )


def outline(partition, query):
    facts = query.kind == "source_fact"
    source = (
        (partition.nodes[uid] for uid in partition.facts_at.values()) if facts else partition.blocks
    )
    term = normalize_search(query.q) if facts else ""
    blocks = [
        b
        for b in source
        if (not query.section or b["section"] == query.section)
        and (not query.page or b["page"] == query.page)
        and (not term or term in normalize_search(b["label"]))
    ]
    limit = query.limit or (25 if facts else 360)
    shown = blocks[query.cursor : query.cursor + limit]
    sections = list(dict.fromkeys(b["section"] for b in partition.blocks))
    if facts:
        nodes = [
            dict(
                n,
                pin=partition.pin,
                **{k: partition.summary[k] for k in ("company", "ticker", "year", "origin")},
            )
            for n in shown
        ]
        edges = []
    else:
        parents = [
            dict(id="section:" + name, kind="section", label=name, section=name)
            for name in dict.fromkeys(b["section"] for b in shown)
        ]
        nodes = parents + shown
        edges = [contains("section:" + b["section"], b["id"]) for b in shown]
    return dict(
        sections=sections,
        pages=sorted(partition.pages),
        nodes=nodes,
        edges=edges,
        **window(len(blocks), query.cursor, limit),
    )


def citations(partition, result):
    pin = partition.pin
    mapping = {}
    for i, ref in enumerate(result.get("citations") or []):
        scope = ref.get("report") or result.get("report") or {}
        if (
            not partition.matches(ref)
            or ref.get("filing") != pin["filing"]
            or any(scope.get(k) != pin.get(k) for k in ("document", "attempt"))
            or scope.get("filing", pin["filing"]) != pin["filing"]
            or ref.get("page_sha256") != partition.hashes.get(ref.get("page"))
        ):
            continue
        pointer = ref.get("pointer")
        anchor = partition.anchors.get((ref["page"], pointer))
        # A released row has no graph node of its own. Navigate via its first cell
        # only after matching the entire ordered row on this exact pinned page.
        if not anchor and isinstance(ref.get("source_value"), list):
            first = partition.anchors.get((ref["page"], f"{pointer}/0"))
            if first and partition.detail(first).get("row") == ref["source_value"]:
                mapping[str(i)] = first
            continue
        if (
            anchor
            and ref.get("source_value") is not None
            and str(ref["source_value"]) == partition.value(anchor)
        ):
            mapping[str(i)] = anchor
    return mapping


def neighborhood(partition, query, store):
    mapping = {}
    run = None
    if query.run:
        row = store.run(str(query.run))
        result = row["result"] or {}
        mapping = citations(partition, result)
        if str(query.citation) not in mapping:
            raise HTTPException(409, "Nguồn không khớp phiên, trang hoặc vị trí đã ghim.")
        # Legacy prose links may locate a source but cannot certify a claim.
        ledger = result.get("outputs") or any(
            "verified_claims" in eo for eo in result.get("obligations", [])
        )
        run = dict(
            id=row["id"],
            session=row.get("session"),
            reading=answer_reading(row) if ledger else None,
            result=dict(
                report=result.get("report"),
                citations=[
                    {k: ref[k] for k in ("report", "filing", "page") if k in ref}
                    for ref in result["citations"]
                ],
            ),
        )
    selected = query.node or mapping.get(str(query.citation))
    if selected not in partition.nodes:
        raise HTTPException(404, "Không có nút này trong báo cáo.")
    seeds = list(dict.fromkeys([selected, *mapping.values()]))
    limit = query.limit or 100
    if len(seeds) > limit:
        raise HTTPException(422, "Giới hạn nút nhỏ hơn số nguồn được chọn.")
    # Stable BFS over adjacency, with original direction and relation retained on output.
    frontier = seeds
    visited = set(seeds)
    adjacent = []
    for _ in range(query.depth):
        found = []
        for key in frontier:
            for neighbor, _ in partition.neighbors[key]:
                if neighbor not in visited:
                    visited.add(neighbor)
                    found.append(neighbor)
        adjacent.extend(found)
        frontier = found
    capacity = limit - len(seeds)
    if not capacity and adjacent:
        raise HTTPException(422, "Cần thêm chỗ cho các nút lân cận.")
    ids = [*seeds, *adjacent[query.cursor : query.cursor + capacity]]
    visible = set(ids)
    edges = {}
    for key in ids:
        for neighbor, edge in partition.neighbors[key]:
            if neighbor in visible:
                edges[edge["edge_id"]] = {
                    k: v
                    for k, v in edge.items()
                    if k in {"source", "target", "relation", "operand_role"} and v is not None
                }
    page = window(len(adjacent), query.cursor, capacity)
    if len(edges) > query.edge_limit:
        page["truncated"] = True
    nodes = [dict(partition.nodes[uid], detail=partition.detail(uid)) for uid in seeds]
    nodes.extend(partition.nodes[uid] for uid in ids[len(seeds) :])
    return dict(
        selected=selected,
        nodes=nodes,
        edges=list(edges.values())[: query.edge_limit],
        citation_map=mapping,
        run=run,
        **page,
    )


INDEX_ERRORS = (OSError, ValueError, TypeError, KeyError, IndexError, DocumentError)


class CloudIndex:
    """One temporary SQLite search projection and a small per-app LRU of neighborhoods."""

    def __init__(self, demo, documents):
        self.demo = demo
        self.documents = documents
        self.lock = RLock()
        self.catalog_lock = RLock()
        self.worker = ThreadPoolExecutor(max_workers=1, thread_name_prefix="graph-summary")
        self.cache = OrderedDict()
        self.summaries = {}
        self.db = sqlite3.connect("", check_same_thread=False)
        self.db.execute("CREATE TABLE hits(revision,id,kind,label,page,body)")
        self.db.execute("CREATE INDEX by_report ON hits(revision)")
        self.manifest = (documents.public_store or documents).root.parent / "library-manifest.json"

    def close(self):
        self.worker.shutdown(wait=True, cancel_futures=True)
        self.db.close()

    def describe(self, resolver, filing, doc=None, attempt=None, alias=None):
        if filing not in resolver.metadata:
            raise HTTPException(404, "Không có báo cáo này.")
        entry = resolver.index[filing]
        if entry["bundle"] != filing or not filing.replace("_", "").isalnum():
            raise ValueError("bundle")
        bundle = resolver.corpus / filing
        if not bundle.resolve().is_relative_to(resolver.corpus.resolve()):
            raise ValueError("directory")
        identity = dict(
            filing=filing, document_id=entry["document_id"], snapshot_id=entry["snapshot_id"]
        )
        meta = resolver.metadata[filing]
        name = meta.get("company_name") or "Chưa rõ doanh nghiệp"
        year = meta["fiscal_year"]
        ticker = meta["ticker"]
        if doc:
            identity.update(document=doc["id"], attempt=attempt)
            if ticker == "DOC" + doc["id"].replace("-", "").upper():
                ticker = alias.split("_")[0] if alias else None
        company = ticker or "local-" + digest(identity)
        label = f"{ticker or name} · {year}"
        summary = dict(
            id="report:" + digest(identity),
            kind="report",
            label=label,
            pin=identity,
            name=name,
            company=company,
            ticker=ticker,
            year=year,
            scope=meta.get("statement_scope") or "unknown",
            origin="demo" if alias else "upload" if doc else "corpus",
            status="indexing",
        )
        if doc:
            summary.update(
                filename=doc.get("display_name") or doc["filename"],
                processing_state=doc["_attempts"][attempt]["job"]["state"],
                pdf=self.documents.scope(doc["id"]) == "personal"
                or (
                    self.documents.root_for(doc["id"]) / "documents" / doc["id"] / "original.pdf"
                ).is_file(),
            )
        files = [bundle / f for f in ("manifest.json", "graph.json", "canonical-facts.json")]
        revision = digest((summary, [stamp(f) if f.is_file() else None for f in files]))
        summary["revision"] = revision
        return Report(bundle, resolver.refined, revision, summary)

    def local(self, doc, attempt):
        if attempt not in doc["_attempts"] or doc["_attempts"][attempt]["job"]["state"] not in {
            "completed",
            "partial",
        }:
            raise HTTPException(409, "Phiên chưa có dữ liệu nguồn.")
        root = safe_path(self.documents.root_for(doc["id"]), "eo", doc["id"], attempt)
        if not (root / "corpus/catalog-index.json").is_file():
            raise HTTPException(409, "Phiên chưa có chỉ mục EF-EG.")
        resolver = resolver_at(root)
        (filing,) = resolver.metadata
        entries = json.loads(self.manifest.read_bytes()) if self.manifest.is_file() else []
        alias = next(
            (
                r["alias"]
                for r in entries
                if (r["document"], r["attempt"], r["filing"]) == (doc["id"], attempt, filing)
            ),
            None,
        )
        return self.describe(resolver, filing, doc, attempt, alias)

    def pinned(self, query):
        if query.library not in (
            "all",
            self.documents.scope(str(query.document) if query.document else None),
        ):
            raise HTTPException(404, "Không có báo cáo trong thư viện này.")
        if not query.filing:
            raise HTTPException(422, "Cần chỉ định báo cáo.")
        report = (
            self.local(self.documents.load(str(query.document)), str(query.attempt))
            if query.document
            else self.describe(self.demo.resolver, query.filing)
        )
        if any(
            getattr(query, k) is not None and str(getattr(query, k)) != v
            for k, v in report.summary["pin"].items()
        ):
            raise HTTPException(409, "Báo cáo khác phiên đã ghim.")
        return report

    def build(self, report):
        rev = report.revision
        try:
            part = Partition(report, summary_only=True)
            rows = list(part.search_rows())
            with self.lock, self.db:
                if rev in self.summaries:
                    self.db.executemany("INSERT INTO hits VALUES (?,?,?,?,?,?)", rows)
                    self.summaries[rev] = dict(part.summary, status="ready")
        except INDEX_ERRORS:
            with self.lock:
                if rev in self.summaries:
                    self.summaries[rev] = dict(report.summary, status="unavailable")

    def sync_document(self, identifier, attempt):
        """Publish one completed upload without enumerating the research corpus."""
        with self.catalog_lock:
            doc = self.documents.load(identifier)
            if (
                doc["state"] != "completed"
                or (doc.get("latest_result") or {}).get("attempt_id") != attempt
            ):
                return
            report = self.local(doc, attempt)
            with self.lock, self.db:
                for rev, row in list(self.summaries.items()):
                    if row["pin"].get("document") == identifier and rev != report.revision:
                        del self.summaries[rev]
                        self.cache.pop(rev, None)
                        self.db.execute("DELETE FROM hits WHERE revision=?", (rev,))
                if report.revision in self.summaries:
                    return
                self.summaries[report.revision] = report.summary
            self.build(report)

    def refresh(self):
        # The mounted local document store is the visibility boundary. Enumerate latest
        # published attempts only. Explicit deep links may open an older pinned attempt.
        with self.catalog_lock:
            resolver = self.demo.resolver
            reports = [self.describe(resolver, f) for f in resolver.metadata]
            pending = []
            for identifier in self.documents.visible():
                try:
                    doc = self.documents.load(identifier)
                except DocumentError:
                    continue
                latest = doc.get("latest_result")
                status = doc["state"]
                if latest and status in ("partial", "completed"):
                    try:
                        reports.append(self.local(doc, latest["attempt_id"]))
                        continue
                    except (HTTPException, *INDEX_ERRORS):
                        status = "unindexed"
                pending.append(
                    dict(
                        document=identifier,
                        scope=self.documents.scope(identifier),
                        label=doc.get("display_name") or doc["filename"],
                        status=status,
                        attempt=latest["attempt_id"] if latest and status == "unindexed" else None,
                    )
                )
            reports.sort(
                key=lambda r: (
                    r.summary["company"],
                    -int(r.summary["year"]),
                    r.summary["origin"],
                    r.summary["id"],
                )
            )
            with self.lock, self.db:
                for rev in self.summaries.keys() - {r.revision for r in reports}:
                    del self.summaries[rev]
                    self.cache.pop(rev, None)
                    self.db.execute("DELETE FROM hits WHERE revision=?", (rev,))
                for report in reports:
                    if report.revision not in self.summaries:
                        self.summaries[report.revision] = report.summary
                        self.worker.submit(self.build, report)
                return [self.summaries[r.revision] for r in reports], sorted(
                    pending, key=lambda d: d["document"]
                )

    def partition(self, report):
        with self.lock:
            part = self.cache.get(report.revision)
            if part is not None:
                self.cache.move_to_end(report.revision)
        if part is not None and part.unchanged():
            return part
        part = Partition(report)
        with self.lock:
            self.cache[report.revision] = part
            if len(self.cache) > 3:
                self.cache.popitem(last=False)
        return part

    def search(self, query, reports, partition=None):
        term = normalize_search(query.q)
        if not term:
            raise HTTPException(422, "Nhập nội dung cần tìm.")
        limit = query.limit or 25
        by_revision = {r["revision"]: r for r in reports}
        summaries = [
            r
            for r in reports
            if term in normalize_search(" ".join([r["label"], r["name"], r.get("filename", "")]))
        ]
        result = summaries[query.cursor : query.cursor + limit]
        offset = max(0, query.cursor - len(summaries))
        remaining = limit - len(result)
        if partition:
            # A pinned attempt can outlive the current library entry. Never expose
            # its rows in the global index after reprocessing or metadata changes.
            found = [row[:5] for row in partition.search_rows() if term in row[-1]]
            found.sort(key=lambda r: (r[2] != "source_fact", r[2] != "table", r[4], r[1]))
            rows = found[offset : offset + remaining]
            total = len(found)
        else:
            with self.lock:
                condition = (
                    "instr(body,?) AND revision IN (" + ",".join("?" for _ in by_revision) + ")"
                )
                total = self.db.execute(
                    "SELECT count(*) FROM hits WHERE " + condition, (term, *by_revision)
                ).fetchone()[0]
                rows = self.db.execute(
                    "SELECT revision,id,kind,label,page FROM hits WHERE "
                    + condition
                    + " ORDER BY kind='source_fact' DESC,kind='table' DESC,revision,page,id LIMIT ? OFFSET ?",
                    (term, *by_revision, remaining, offset),
                ).fetchall()
        for revision, uid, kind, label, page in rows:
            if revision not in by_revision:
                raise HTTPException(409, "Kho tài liệu đã thay đổi.")
            report = by_revision[revision]
            result.append(
                dict(
                    id=uid,
                    kind=kind,
                    label=label,
                    page=page,
                    pin=report["pin"],
                    company=report["company"],
                    ticker=report["ticker"],
                    year=report["year"],
                    origin=report["origin"],
                )
            )
        stats = totals(reports)
        return dict(
            nodes=result,
            edges=[],
            scope="search",
            indexing=sum(r["status"] == "indexing" for r in reports),
            total_nodes=stats["nodes"],
            total_edges=stats["edges"],
            **window(len(summaries) + total, query.cursor, limit),
        )

    def query(self, q):
        if bool(q.document) != bool(q.attempt) or (
            not q.filing and (q.document or q.document_id or q.snapshot_id)
        ):
            raise HTTPException(422, "Thiếu định danh phiên.")
        if q.kind and (q.scope != "search" or not q.filing):
            raise HTTPException(422, "Chọn báo cáo để liệt kê dữ kiện.")
        if q.scope in ("report", "evidence") or q.kind:
            report = self.pinned(q)
            part = self.partition(report)
            result = (
                neighborhood(part, q, self.demo.store)
                if q.scope == "evidence"
                else outline(part, q)
            )
            return dict(
                result,
                scope=q.scope,
                report=dict(part.summary, status="ready"),
                version=report.revision,
                total_nodes=part.summary["nodes"],
                total_edges=part.summary["edges"],
            )
        if q.scope == "search" and q.filing:
            part = self.partition(self.pinned(q))
            return dict(
                self.search(q, [dict(part.summary, status="ready")], part),
                version=part.report.revision,
            )
        reports, pending = self.refresh()
        if q.library != "all":
            reports = [
                r for r in reports if self.documents.scope(r["pin"].get("document")) == q.library
            ]
            pending = [r for r in pending if r["scope"] == q.library]
        if q.scope == "search":
            return dict(self.search(q, reports), version=digest((digest(reports), pending)))
        if q.scope == "company" and not q.company:
            raise HTTPException(422, "Chưa chọn doanh nghiệp.")
        result = overview(
            reports, q.company if q.scope == "company" else None, q.cursor, q.limit or 128
        )
        return dict(
            result,
            version=digest((result["version"], pending)),
            pending=pending[:128] if q.scope == "universe" else [],
            pending_count=len(pending),
        )


def cloud(request: Request, query: Annotated[CloudQuery, Query()]):
    try:
        result = request.app.state.cloud.query(query)
    except INDEX_ERRORS as exc:
        raise HTTPException(409, "Thiếu dữ liệu hoặc định danh EF-EG không khớp nguồn.") from exc
    if query.version is not None and query.version != result["version"]:
        raise HTTPException(409, "Phiên dữ liệu đã thay đổi. Hãy tải lại.")
    return JSONResponse(result, headers={"Cache-Control": "private, no-store"})
