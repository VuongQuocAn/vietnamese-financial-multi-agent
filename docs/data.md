# Dữ liệu và tài nguyên truy vấn

## ViFinBench và JSON nguồn

[ViFinBench public](https://huggingface.co/datasets/azan100an/ViFinBench) có ba nhóm SH/MH/NR, mỗi nhóm 200 QA trong full. Nhãn benchmark giữ theo manifest kể cả khi Coordinator route khác. Gold/rubric chỉ phục vụ hậu kiểm; gói CLI không chứa QA hoặc Gold.

Gói phát hành khóa JSON tại revision `3a3a413fee083d554343ea300f068ff38dbd0e58`, E5 tại `614241f622f53c4eeff9890bdc4f31cfecc418b3`. Không lấy latest để thay số liệu đã pin. Trang JSON có `blocks`, phần `text` hoặc `table` với `columns`/`rows`; metadata mô tả ticker, năm, doanh nghiệp, alias và phạm vi báo cáo.

Ví dụ nguồn: `ADC_2023`, trang 27, `/blocks/8/table`. Cùng số ở dòng/kỳ/báo cáo khác không mặc nhiên chứng minh cùng khẳng định. JSON provenance/hash trang không phải xác nhận độc lập rằng OCR/PDF đã đúng toàn bộ.

## Catalog và EF-EG

[refined_import.py](../src/evidence/refined_import.py) chuẩn bị record/manifest từ JSON; [json_catalog.py](../src/evidence/json_catalog.py) nạp catalog và kiểm pin nguồn. [Script import](../scripts/import_vifinbench_refined.py) phục vụ chuẩn bị/retrieval smoke; CLI dùng tài nguyên đã chuẩn bị, không import lại corpus mỗi lần hỏi.

Bundle báo cáo gồm `manifest.json`, `canonical-facts.json`, `document-evidence.json`, `graph.json`; `catalog-index.json` chọn đúng bundle/document/snapshot. Fact giữ giá trị chuẩn hóa và provenance; evidence giữ văn bản/cấu trúc bảng. Loader đối chiếu lại JSON pinned.

[EF-EG](../src/evidence/graph.py) chứa reference để giải về record thật:

| Node kind | Nội dung |
|---|---|
| `source_fact` | Reference observation của canonical fact |
| `text`, `table` | Reference text/table evidence |
| `anchor` | Địa chỉ và metadata nguồn |
| `derived_metric` | Reference metric khi graph có lineage tương ứng |

Cạnh lưu theo chiều `source → target`: `from_source` từ fact/text/table tới anchor; `associated_with` từ fact tới text/table có liên kết nguồn; `used_in` từ toán hạng tới metric, có operand role. Graph validation kiểm identity/binding/cấu trúc và quality metadata; association không tự chứng minh quan hệ nghiệp vụ trong câu hỏi.

`EvidenceWorkspace.traverse` gọi `GraphRetrievalTools` khi mở rộng từ source đã chọn, dùng `associated_with`/`from_source`. `lookup`, `section_tables`, render bảng/văn bản và hybrid vẫn đọc trực tiếp record/JSON. EF-EG không phải bước bắt buộc chứng minh mọi đáp án.

## Chunk và hybrid index

- Projection/chunk giữ document/snapshot, payload hash, evidence selectors để quay về catalog/nguồn.
- Index có `manifest.json`, `lexical.sqlite`, `vectors.npy`. [HybridChunkRetrieval](../src/tools/hybrid_retrieval.py) kết hợp lexical/dense E5 bằng rank fusion; kiểm file hash và alignment vector/chunk.
- Encoder `intfloat/multilingual-e5-small`, ONNX CPU và tokenizer đúng revision/hash của index. Retrieval dùng model local đã đóng gói.
- Điểm truy xuất cao hoặc graph hợp lệ không thay việc kiểm đúng đối tượng, kỳ, dòng/cột và quan hệ.

## Release và cache

[Release eo-portable-assets-v1](https://github.com/VuongQuocAn/vietnamese-financial-multi-agent/releases/tag/eo-portable-assets-v1) cung cấp `runtime-assets.zip`: **154.834.069 byte**, SHA-256 `6ef83e21ba120e200a45c9940d0c6e93b366b92f270ee091c88c8045803f3431`.

[Lock trong package](../src/core/runtime-assets.json) pin gói/manifest; [builder](../scripts/build_runtime_assets.py) giữ hash, kích thước và revision nguồn. Gói có 1.701 payload file, khoảng 794 MB giải nén: JSON/refined + metadata, catalog/EF-EG, projection/chunks, hybrid index, tokenizer và ONNX. Không có Gold, QA, raw trace, ảnh hoặc PDF. Gói là Release asset, không phải blob lớn trong Git.

[Loader](../src/core/runtime_assets.py) tải vào vùng tạm, kiểm hash/kích thước gói và từng file rồi mới công bố cache/READY. Khóa theo phiên bản giữa process giúp tiến trình tới sau dùng bản hợp lệ, không xóa tài nguyên tiến trình trước đang đọc. Tải dở/cache hỏng có thể chạy lại; khóa OS được giải phóng nếu installer bị ngắt.

Mặc định cache: `%LOCALAPPDATA%/DACNTT/eo600-query-assets-v1` trên Windows, hoặc `~/.cache/DACNTT/eo600-query-assets-v1` khi không có LOCALAPPDATA. Cấu hình vị trí/`--assets` xem [README](../README.md); `--metadata` tường minh sai phải báo lỗi. Không sửa cache để thử đáp án hoặc gán tài nguyên khác revision cho benchmark cũ.
