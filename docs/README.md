# Tài liệu DACNTT

## Pipeline và module đang phát hành

- [Cài đặt và CLI](../README.md): question/manifest dùng chung `scripts/run_agent_v2.py`.
- EO, Reasoning, Verifier, recovery và Final: `src/agents/eo_v2.py`, `EvidenceObligationAgent`.
- Nguồn, tọa độ và Calculator Decimal: `src/tools/eo_v2_evidence.py`, `DocumentResolver`, `EvidenceWorkspace`.
- Provider: `src/core/openai_adapter.py`; tải/cache: `src/core/runtime_assets.py`.

## Dữ liệu

- Catalog/EF-EG: `src/evidence/json_catalog.py`, `load_json_catalog`, `load_json_corpus_document`.
- Hybrid/E5: `src/tools/hybrid_retrieval.py`, `LocalE5`, `HybridChunkRetrieval`.
- Gói khóa bằng `src/core/runtime-assets.json`. Builder: `scripts/build_runtime_assets.py`.
- Guide giữ tại `src/agents/MH_EVIDENCE_GUIDE.md`, `NR_FORMULA_GUIDE.md`; SH guide lưu nhưng chưa nạp.

## Đánh giá

- [Hướng dẫn chấm SH/NR/MH](Huong_dan_cham_diem_SH_NR_MH.md).
- Freeze record: `configs/eo-frozen-release.json`.
- Scorer: `scripts/benchmark_scoring/`; cần judgments và raw artifacts ngoài Git.

## Hồ sơ lịch sử

Các tài liệu task khác mô tả thiết kế/đánh giá theo thời điểm, có thể thuộc prototype khác bản EO phát hành. Giữ nội dung nghiên cứu và liên kết tham chiếu; dùng README gốc để cài/chạy hiện tại.
