"""Read-only EF-EG projection. Keeps source identities and original directed edges."""

import json
import re
from collections import Counter, defaultdict
from dataclasses import dataclass
from functools import cached_property
from hashlib import sha256
from pathlib import Path

from ..accounting.context_resolution import ContextEvidence
from ..accounting.statement_resolution import resolve_statement_type
from ..evidence.graph import graph_id
from ..evidence.json_catalog import resolve_pointer
from ..evidence.refined_import import _reference, read_refined
from ..evidence.search import normalize_search


def digest(value):
    return sha256(json.dumps(value, sort_keys=True).encode()).hexdigest()[:24]


def stamp(path):
    info = path.stat()
    return info.st_size, info.st_mtime_ns


@dataclass(frozen=True)
class Report:
    bundle: Path
    refined: Path
    revision: str
    summary: dict


def source_location(page, pointer):
    """Only observed, normalized display coordinates for this exact page and pointer."""
    box = page.get("coordinates", {}).get(pointer)
    if (
        not isinstance(box, list)
        or len(box) != 4
        or not all(type(v) in (int, float) for v in box)
        or not (0 <= box[0] < box[2] <= 1 and 0 <= box[1] < box[3] <= 1)
    ):
        return None
    if not re.fullmatch(
        r"/blocks/[0-9]+/(text|table(?:/columns/[0-9]+|/rows/[0-9]+(?:/[0-9]+)?)?)", pointer
    ):
        return None
    if pointer.endswith("/text"):
        level = "block"
    elif pointer.endswith("/table"):
        level = "table"
    elif pointer.rsplit("/", 2)[1] == "rows":
        level = "row"
    else:
        level = "cell"
    return dict(bbox=box, level=level, geometry=page.get("geometry", {}))


def section_of(page, pin):
    context = [
        ContextEvidence(
            raw_text=b["text"],
            provenance=[_reference(page, pin, f"/blocks/{i}/text")],
            status="uncertain" if b.get("uncertain") else "resolved",
        )
        for i, b in enumerate(page["blocks"])
        if b.get("text")
    ]
    form = resolve_statement_type(context).statement_type
    if not form:
        codes = {(b.get("table") or {}).get("title") for b in page["blocks"]} & {
            "B01",
            "B02",
            "B03",
            "B09",
        }
        if len(codes) == 1:
            form = codes.pop()
    return form or f"Trang {page['page']}"


class Partition:
    """One immutable graph. Resolve cells by (page, JSON pointer), never by value."""

    def __init__(self, report: Report, *, summary_only=False):
        self.report = report
        self.pin = pin = report.summary["pin"]
        manifest = json.loads((report.bundle / "manifest.json").read_bytes())
        pages, current = read_refined(
            report.refined, pin["filing"], manifest.get("projection_version")
        )
        if current != manifest or not self.matches(manifest):
            raise ValueError("manifest_mismatch")
        self.pages = {p["page"]: p for p in pages}
        self.hashes = {p["page"]: p["sha256"] for p in manifest["pages"]}
        graph = json.loads((report.bundle / "graph.json").read_bytes())
        if graph["version"] != "typed_ef_eg_v1" or graph.get("input_issues"):
            raise ValueError("graph_unavailable")
        self.nodes = {}
        self.anchors = {}
        self.blocks = []
        self.neighbors = defaultdict(list)
        self.locations = {}
        self.local_ids = {}
        self.facts_at = {}
        forms = (
            {}
            if summary_only
            else {
                p["page"]: section_of(p, source)
                for p, source in zip(pages, manifest["pages"], strict=True)
            }
        )
        for row in graph["nodes"]:
            uid, kind = row["node_id"], row["kind"]
            if uid in self.nodes:
                raise ValueError("duplicate_identity")
            self.nodes[uid] = item = dict(id=uid, kind=kind)
            if kind == "derived_metric":
                item["label"] = "Chỉ tiêu dẫn xuất"
                if row["reference"] != uid:
                    raise ValueError("metric_identity")
                continue
            identity = row.get("anchor") or row["reference"]
            if not self.matches(identity):
                raise ValueError("foreign_identity")
            key = identity
            if kind == "anchor":
                ref = identity["reference"]
                raw = ref["anchor"]
                p = raw["page"]
                page, pointer = p["page"], ref["source_pointer"]
                if (
                    p["source_ref"] != "json:sha256:" + self.hashes[page]
                    or (page, pointer) in self.anchors
                ):
                    raise ValueError("ambiguous_anchor")
                self.anchors[page, pointer] = uid
                if summary_only:
                    continue
                key = [
                    identity["document_id"],
                    identity["snapshot_id"],
                    page,
                    p["image"],
                    p["source_ref"],
                    raw["element_id"],
                    raw["table_id"],
                    raw["cell_id"],
                    raw["line_id"],
                    raw["observed_bbox"],
                    pointer,
                ]
            else:
                local = identity["local_id"]
                self.local_ids[uid] = local
                parts = local.split("/")
                page = int(parts[1])
                pointer = f"/blocks/{parts[3]}"
                if kind == "source_fact":
                    pointer += f"/table/rows/{parts[5]}/{parts[7]}"
                    self.facts_at[page, pointer] = uid
                elif kind in ("table", "text"):
                    pointer += "/" + kind
                    self.blocks.append(item)
                else:
                    raise ValueError("unsupported_kind")
            if graph_id(kind, key) != uid:
                raise ValueError("node_identity")
            self.locations[uid] = (page, pointer)
            value = resolve_pointer(self.pages[page], pointer)
            label = (
                (value.get("title") or f"Bảng · Trang {page}")
                if isinstance(value, dict)
                else str(value)
            )
            if kind == "source_fact":
                table = self.pages[page]["blocks"][int(parts[3])]["table"]
                row_data = table["rows"][int(parts[5])]
                col = int(parts[7])
                header = table["columns"][col] if col < len(table["columns"]) else ""
                label = " · ".join(x for x in (row_data[0], header, label) if x)
            item.update(
                label=" ".join(label.split())[:112] or "Ô trống", page=page, section=forms.get(page)
            )
        self.blocks.sort(key=lambda n: (n["page"], int(self.local_ids[n["id"]].split("/")[3])))
        for edge in graph["edges"]:
            src, dst = edge["source"], edge["target"]
            relation = edge["relation"]
            role = edge.get("operand_role")
            key = [src, dst, role] if relation == "used_in" else [src, dst]
            if (
                src not in self.nodes
                or dst not in self.nodes
                or relation not in {"associated_with", "from_source", "used_in"}
                or (not summary_only and graph_id(relation, key) != edge["edge_id"])
            ):
                raise ValueError("edge_identity")
            if not summary_only:
                self.neighbors[src].append((dst, edge))
                self.neighbors[dst].append((src, edge))
        if not summary_only:
            self.source_stats = self.page_stamps()
        counts = Counter(n["kind"] for n in self.nodes.values())
        self.summary = dict(
            report.summary,
            nodes=len(self.nodes),
            edges=len(graph["edges"]),
            pages=len(self.pages),
            facts=counts["source_fact"],
            tables=counts["table"],
            texts=counts["text"],
        )

    def matches(self, row):
        return all(row.get(k) == self.pin[k] for k in ("document_id", "snapshot_id"))

    def unchanged(self):
        return all(stamp(path) == key for path, key in self.source_stats.items())

    def page_stamps(self):
        root = self.report.refined.joinpath(*self.pin["filing"].split("_"))
        return {
            root / f"page_{page:04d}.json": stamp(root / f"page_{page:04d}.json")
            for page in self.pages
        }

    @cached_property
    def facts(self):
        result = {}
        payload = json.loads((self.report.bundle / "canonical-facts.json").read_bytes())
        for fact in payload["observations"]:
            if not self.matches(fact):
                raise ValueError("foreign_fact")
            local = fact["local_observation_id"]
            source = fact["sources"][0]["reference"]
            page = source["anchor"]["page"]["page"]
            pointer = source["source_pointer"]
            node = self.facts_at.get((page, pointer))
            if (
                not node
                or self.local_ids[node] != local
                or local in result
                or fact["source_metadata"]["artifact_sha256"] != self.hashes[page]
                or fact["value"]["raw_value"] != resolve_pointer(self.pages[page], pointer)
            ):
                raise ValueError("fact_source_mismatch")
            result[local] = dict(
                unit=fact["value"]["unit"],
                period=fact["context"]["period"],
                label=fact["context"]["raw_item_label"],
                column=fact["raw_header"],
            )
        return result

    def value(self, uid):
        page, pointer = self.locations[uid]
        return str(resolve_pointer(self.pages[page], pointer))

    def detail(self, uid):
        if uid not in self.locations:
            return {}
        page, pointer = self.locations[uid]
        source = self.pages[page]
        value = resolve_pointer(source, pointer)
        detail = dict(page=page, pointer=pointer)
        if location := source_location(source, pointer):
            detail["location"] = location
        parts = pointer.split("/")
        if not isinstance(value, dict):
            detail["value"] = str(value)
        if "table" not in parts:
            return detail
        block = source["blocks"][int(parts[2])]
        table = block["table"]
        detail.update(title=table.get("title"), columns=table["columns"])
        if "rows" in parts:
            parent = pointer.rsplit("/", 1)[0]
            row = resolve_pointer(source, parent)
            index = int(parts[-1])
            header = table["columns"][index] if index < len(table["columns"]) else ""
            detail.update(
                row=row,
                label=row[0],
                column=header,
                cell_nodes=[self.anchors.get((page, f"{parent}/{i}")) for i in range(len(row))],
            )
            if fid := self.facts_at.get((page, pointer)):
                detail.update({k: v for k, v in self.facts[self.local_ids[fid]].items() if v})
        elif isinstance(value, dict):
            detail["table_rows"] = [
                dict(
                    label=row[0] if row else "",
                    node=self.anchors.get((page, f"{pointer}/rows/{r}/0")),
                )
                for r, row in enumerate(table["rows"])
            ]
        return detail

    def search_rows(self):
        for uid, (page, pointer) in self.locations.items():
            item = self.nodes[uid]
            kind = item["kind"]
            if kind == "anchor":
                continue
            source = self.pages[page]
            raw = resolve_pointer(source, pointer)
            if kind == "table":
                text = " ".join(
                    [item["label"], *raw["columns"], *(" ".join(row) for row in raw["rows"])]
                )
            elif kind == "source_fact":
                text = (
                    item["label"]
                    + " "
                    + resolve_pointer(source, pointer.rsplit("/", 1)[0])[0]
                    + " "
                    + raw
                )
            else:
                text = raw
            yield (self.report.revision, uid, kind, item["label"], page, normalize_search(text))
