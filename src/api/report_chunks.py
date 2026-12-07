"""Structure-preserving chunk projection used by the existing DACNTT hybrid index.
Reused from scripts/project_rag_chunks.py in the research checkout.
"""

import hashlib
import json
from collections import Counter, defaultdict

from ..evidence.json_catalog import resolve_pointer

VERSION = "rag-structure-v1"
TEXT_LIMIT = 2000


def encode(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()


def digest(value):
    return hashlib.sha256(encode(value)).hexdigest()


def require(condition, message):
    if not condition:
        raise ValueError(message)


def content(blocks):
    # Bảng không pad/shift/truncate; payload JSON giữ cả title và hàng lệch cột.
    return "\n\n".join(
        json.dumps(b["table"], ensure_ascii=False, sort_keys=True)
        if b["type"] == "table"
        else b["text"]
        for b in blocks
    )


def chunk_id(chunk):
    return "chunk:sha256:" + digest({k: v for k, v in chunk.items() if k != "chunk_id"})


def project_document(manifest, pages, evidence, facts):
    """Nhóm theo heading/type blocks, không phân loại ngữ nghĩa B09 bằng keyword."""
    doc, snapshot = manifest["document_id"], manifest["snapshot_id"]
    records = {r["local_evidence_id"]: (i, r) for i, r in enumerate(evidence)}
    require(len(records) == len(evidence), "duplicate_evidence_identity")
    fact_groups = defaultdict(list)
    for i, fact in enumerate(facts):
        ref = fact["sources"][0]["reference"]
        page = ref["anchor"]["page"]["page"]
        block = int(ref["source_pointer"].split("/")[2])
        fact_groups[(page, block)].append(
            dict(
                observation=dict(
                    document_id=doc, snapshot_id=snapshot, local_id=fact["local_observation_id"]
                ),
                catalog_selector=f"/observations/{i}",
                payload_sha256=digest(fact),
                value_selector=ref,
            )
        )
    chunks = []
    for page in pages:
        pending, heading = [], None

        def flush(page, heading):
            nonlocal pending
            if not pending:
                return
            blocks = [page["blocks"][i] for i in pending]
            members = []
            linked_facts = []
            for bi, block in zip(pending, blocks, strict=True):
                local = f"page/{page['page']}/block/{bi}"
                index, record = records[local]
                members.append(
                    dict(
                        evidence_ref=dict(
                            document_id=doc,
                            snapshot_id=snapshot,
                            local_id=local,
                            kind=record["kind"],
                        ),
                        catalog_selector=f"/records/{index}",
                        payload_sha256=digest(record),
                        source_selector=record["sources"][0]["reference"],
                        source_metadata=record["source_metadata"],
                        resolution_issues=record.get("resolution_issues", []),
                        structural_issues=record.get("structural_issues", []),
                        block_index=bi,
                        block=block,
                    )
                )
                linked_facts.extend(fact_groups[(page["page"], bi)])
            chunk = dict(
                chunking_version=VERSION,
                document_alias=manifest["document_alias"],
                document_id=doc,
                snapshot_id=snapshot,
                chunk_type="table" if blocks[0]["type"] == "table" else "text_section",
                source_page=page["page"],
                pdf_page=None,
                heading_ref=heading,
                members=members,
                fact_refs=linked_facts,
                content=content(blocks),
                content_sha256=hashlib.sha256(content(blocks).encode()).hexdigest(),
                missing_pages=manifest["missing_pages"],
                pdf_verified=False,
                financial_fact_verified=False,
            )
            chunk["chunk_id"] = chunk_id(chunk)
            chunks.append(chunk)
            pending = []

        for bi, block in enumerate(page["blocks"]):
            if block["type"] in {"heading", "table"}:
                flush(page, heading)
            elif pending and len(content([page["blocks"][i] for i in [*pending, bi]])) > TEXT_LIMIT:
                flush(page, heading)
            if block["type"] == "heading":
                heading = dict(source_page=page["page"], source_pointer=f"/blocks/{bi}/text")
            pending.append(bi)
            if block["type"] == "table":
                flush(page, heading)
        flush(page, heading)
    return chunks


def validate_document(chunks, manifest, pages, evidence, facts):
    """Replay toàn bộ nội dung, identities, metadata, cell selectors và SourceFacts."""
    by_page = {p["page"]: p for p in pages}
    pins = {p["page"]: p for p in manifest["pages"]}
    expected = [(p["page"], i) for p in pages for i in range(len(p["blocks"]))]
    covered, fact_ids, record_ids, ids = [], [], [], []
    counts = Counter()

    def source_value(source):
        require(
            (source["document_id"], source["snapshot_id"])
            == (manifest["document_id"], manifest["snapshot_id"]),
            "source_identity_mismatch",
        )
        ref = source["reference"]
        page = ref["anchor"]["page"]
        require(page["source_ref"] == "json:sha256:" + pins[page["page"]]["sha256"], "bad_pin")
        counts["source_pointers"] += 1
        return resolve_pointer(by_page[page["page"]], ref["source_pointer"])

    for chunk in chunks:
        require(chunk["chunk_id"] == chunk_id(chunk), "chunk_digest_mismatch")
        require(chunk["source_page"] in by_page, "unknown_page")
        require(chunk["document_alias"] == manifest["document_alias"], "alias_mismatch")
        require(chunk["missing_pages"] == manifest["missing_pages"], "missing_page_metadata")
        require(chunk["pdf_page"] is None and not chunk["pdf_verified"], "pdf_not_verified")
        blocks = []
        for member in chunk["members"]:
            page, bi = chunk["source_page"], member["block_index"]
            require(member["block"] == by_page[page]["blocks"][bi], "block_content_mismatch")
            record = resolve_pointer({"records": evidence}, member["catalog_selector"])
            require(digest(record) == member["payload_sha256"], "evidence_payload_mismatch")
            require(member["source_metadata"] == record["source_metadata"], "metadata_mismatch")
            require(member["source_selector"] == record["sources"][0]["reference"], "selector")
            require(
                member["evidence_ref"]
                == dict(
                    document_id=record["document_id"],
                    snapshot_id=record["snapshot_id"],
                    local_id=record["local_evidence_id"],
                    kind=record["kind"],
                ),
                "evidence_identity_mismatch",
            )
            value = source_value(record["sources"][0])
            block = member["block"]
            require(
                value == (block["table"] if block["type"] == "table" else block["text"]),
                "evidence_source_mismatch",
            )
            if block["type"] == "table":
                require(len(chunk["members"]) == 1, "split_or_mixed_table")
                require(value == record["source_metadata"]["original_table"], "table_metadata")
                cells = record["structure"]["cells"]
                require(
                    [(c["row"], c["col"], c["text"]) for c in cells]
                    == [
                        (r, c, text)
                        for r, row in enumerate([value["columns"], *value["rows"]])
                        for c, text in enumerate(row)
                    ],
                    "table_cells_mismatch",
                )
                counts["table_cells"] += len(cells)
                counts["ragged_tables"] += bool(record["source_metadata"]["ragged_row_indices"])
                for source, cell in zip(record["member_sources"], cells, strict=True):
                    require(source_value(source) == cell["text"], "cell_selector_mismatch")
            covered.append((page, bi))
            record_ids.append(record["local_evidence_id"])
            blocks.append(block)
        require(chunk["content"] == content(blocks), "render_content_mismatch")
        require(
            chunk["content_sha256"] == hashlib.sha256(chunk["content"].encode()).hexdigest(),
            "content_hash_mismatch",
        )
        if chunk["heading_ref"]:
            heading = chunk["heading_ref"]
            require(heading["source_page"] == chunk["source_page"], "heading_crosses_page")
            resolve_pointer(by_page[chunk["source_page"]], heading["source_pointer"])
        for link in chunk["fact_refs"]:
            fact = resolve_pointer({"observations": facts}, link["catalog_selector"])
            require(digest(fact) == link["payload_sha256"], "fact_payload_mismatch")
            require(
                link["observation"]
                == dict(
                    document_id=fact["document_id"],
                    snapshot_id=fact["snapshot_id"],
                    local_id=fact["local_observation_id"],
                ),
                "fact_identity_mismatch",
            )
            require(link["value_selector"] == fact["sources"][0]["reference"], "fact_selector")
            value = source_value(fact["sources"][0])
            require(value == fact["value"]["raw_value"], "fact_value_mismatch")
            ref = link["value_selector"]
            require(
                (ref["anchor"]["page"]["page"], int(ref["source_pointer"].split("/")[2]))
                in covered[-len(blocks) :],
                "fact_wrong_chunk",
            )
            for source in fact["sources"][1:]:
                source_value(source)
            fact_ids.append(fact["local_observation_id"])
        ids.append(chunk["chunk_id"])
        counts[chunk["chunk_type"]] += 1
    require(covered == expected, "block_coverage_or_order_mismatch")
    require(sorted(record_ids) == sorted(r["local_evidence_id"] for r in evidence), "evidence_loss")
    require(sorted(fact_ids) == sorted(f["local_observation_id"] for f in facts), "fact_loss")
    require(len(ids) == len(set(ids)), "duplicate_chunk_id")
    require(chunks == project_document(manifest, pages, evidence, facts), "rebuild_not_stable")
    return dict(counts, chunks=len(chunks), blocks=len(covered), facts=len(fact_ids))
