# Vai trò và module

Đường CLI hiện hành được mô tả ở [pipeline.md](pipeline.md); hướng dẫn chạy ở [README](../README.md). Đây không phải danh mục tất cả prototype từng có.

| Vai trò | File, hàm/class | Đầu vào → đầu ra / bước nhận tiếp | Model hay chương trình |
|---|---|---|---|
| Launcher | [run_agent_v2.py](../scripts/run_agent_v2.py): `main`, `select_metadata`, `execute_case`, `Budget` | Câu hỏi/manifest, key, assets/budget → workspace/gateway/agent; ghi batch-lock, raw request/response, result, completion | Chương trình, cùng EO runtime cho hai mode |
| Tài nguyên | [runtime_assets.py](../src/core/runtime_assets.py): `ensure_assets`, `installation_lock`, `verify`, `install_assets` | Lock manifest + cache → root tài nguyên đã xác minh; khóa cài giữa process | Chương trình |
| Phạm vi báo cáo | [eo_v2_evidence.py](../src/tools/eo_v2_evidence.py): `DocumentResolver` | Metadata + câu hỏi + lựa chọn filing → catalog/snapshot báo cáo | Chương trình hỗ trợ Coordinator |
| Coordinator và EO | [eo_v2.py](../src/agents/eo_v2.py): `initialize` | Câu hỏi, filing options, guide tham khảo → route, kế hoạch EO, requirements/needs | Model đề xuất, backend kiểm/chuẩn hóa |
| Evidence | [eo_v2.py](../src/agents/eo_v2.py): `acquire`, `mh_evidence_preflight`, `recover`; [eo_v2_evidence.py](../src/tools/eo_v2_evidence.py): `EvidenceWorkspace` | Nhu cầu đọc/feedback → nguồn mở, context đã hiển thị, handles và trace → Reasoning/Verifier | Retrieval/render deterministic; model có thể lập truy vấn/nối dữ kiện |
| Catalog/EF-EG | [json_catalog.py](../src/evidence/json_catalog.py): `load_json_catalog`, `load_json_corpus_document`; [graph.py](../src/evidence/graph.py): `build_graph`, `validate_graph`; [graph_retrieval.py](../src/tools/graph_retrieval.py): `GraphRetrievalTools` | JSON pinned + fact/evidence/graph → catalog, lân cận đồ thị theo ID/snapshot → Evidence | Chương trình; cấu trúc/provenance không tự xác nhận nghiệp vụ |
| Hybrid retrieval | [hybrid_rag.py](../src/tools/hybrid_rag.py): `HybridRAGTool`; [hybrid_retrieval.py](../src/tools/hybrid_retrieval.py): `LocalE5`, `HybridChunkRetrieval` | Query + document/snapshot + index → chunks/locators, facts/evidence đã hydrate → workspace | E5 ONNX local, lexical và rank fusion |
| Reasoning | [eo_v2.py](../src/agents/eo_v2.py): `reasoning`, `context_message`, `bind_operand` | Câu hỏi, EO, context, feedback → candidate claims, sources, biểu thức/toán hạng hoặc missing | Model suy luận; backend bind định danh/nguồn |
| Calculator | [eo_v2_evidence.py](../src/tools/eo_v2_evidence.py): `calculate`, `result_unit` | Biểu thức + toán hạng đã bind → Decimal, đơn vị, proof → Verifier/aggregate | Chương trình |
| Verifier và phát hành | [eo_v2.py](../src/agents/eo_v2.py): `verify`, `nr_verification_payload`, `aggregate`, `aggregate_mh`, `aggregate_nr`, `snapshot` | Candidate + nguồn/proof → verdict; claim/requirement được backend nhận → Final/citation/published proof | Model kiểm nội dung; backend chọn dữ liệu phát hành/render |
| Gateway/provider | [llm_gateway.py](../src/core/llm_gateway.py): `SharedLLMGateway`; [openai_adapter.py](../src/core/openai_adapter.py): `OpenAISettings`, `OpenAIAdapter` | LLMRequest/schema → HTTP Chat Completions → response/schema/usage/cost/errors | Adapter chương trình; model mặc định gpt-4o-mini |

## Hợp đồng quan trọng

- EO giữ `goal`, `needs`, `requirements`, phạm vi filing và kiểu kết quả; backend thêm ID và trạng thái. Bảng/văn bản có thể được đọc trực tiếp, không bắt buộc mọi giá trị đi qua graph.
- Context hiển thị khác với toàn corpus có thể truy cập. Handle chỉ hợp lệ trong workspace tương ứng; backend giữ filing, trang, pointer, hash để audit.
- Candidate chưa phải Final. `calculator_proofs` phân biệt với `published_proofs`: tạo proof không đồng nghĩa proof đúng nghiệp vụ hoặc được phát hành.
- Guide [MH](../src/agents/MH_EVIDENCE_GUIDE.md) và [NR](../src/agents/NR_FORMULA_GUIDE.md) được đọc từ package; SH guide lưu nhưng không bật mặc định.
- `snapshot` dựng Final từ claim backend đang ghi verified; điều này không làm Verifier/backend thành bộ chứng minh ngữ nghĩa hoàn hảo.

`tests/unit` kiểm hợp đồng/công cụ offline. Chất lượng tài chính lấy từ [đánh giá nghiên cứu](evaluation.md), không suy từ test PASS.
