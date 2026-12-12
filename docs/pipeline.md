# Từ câu hỏi đến câu trả lời

Đây là luồng EO portable CLI đang phát hành. Cài đặt ở [README gốc](../README.md), tài nguyên ở [data.md](data.md). Các vai trò model dùng chung gateway trong một tiến trình Python cho mỗi QA, không phải các dịch vụ độc lập. `--workers` điều khiển số QA song song.

```mermaid
flowchart TD
    Q[Câu hỏi tự nhiên] --> L[Launcher: tài nguyên và metadata]
    L --> C[Coordinator: route và EO]
    C --> E[Thu thập và đọc bằng chứng]
    E --> R[Reasoning: candidate]
    R --> K[Calculator nếu cần]
    R --> V[Verifier]
    K --> V
    V --> A[Backend aggregate]
    A --> P{Cần sửa và còn lượt?}
    P -->|Không| F[Snapshot: Final và citation]
    P -->|Thiếu nguồn| E
    P -->|Đã có nguồn nhưng đọc sai| R
```

Nhánh sửa chịu giới hạn hiện hành, không phải vòng lặp vô hạn.

## Các bước thực thi

Web dùng `DACNTT_WEB_RUNNER=hybrid` theo mặc định. API tạo ObservedHybrid và gọi cùng execute_case với CLI. Hybrid giữ EO trước khi routing, kiểm tra nhiều đầu ra ở SH/NR, sau đó áp dụng OutputExecutor cho plan hợp lệ cùng filing. Executor dùng DAG, Decimal, Evidence Path và tối đa một lượt recovery. Chỉ kết quả đã duyệt có thể đi vào câu trả lời và citation. Không chạy lại A khi bị chặn. Cấu hình `langgraph` chọn ObservedAgent của A ngay từ đầu. CLI độc lập với biến này.

1. **Launcher — chương trình.** `scripts/run_agent_v2.py::main` dùng cùng executor cho question/manifest. Không có `--assets` thì tải gói đã khóa và xác minh cache. `select_metadata` ưu tiên file `--metadata` tường minh; assets có metadata thì dùng nó, assets cũ thiếu metadata thì dùng file checkout; gói tự tải phải dùng metadata trong gói. `DocumentResolver.shortlist` xác định filing ứng viên từ metadata.
2. **Coordinator — model và xử lý kế hoạch.** `EvidenceObligationAgent.initialize` gửi nguyên câu hỏi và filing ứng viên cho model chọn route SH/MH/NR và đề xuất nghĩa vụ bằng chứng (EO). Backend kiểm lựa chọn, chuẩn hóa/gộp EO, gán ID và giữ yêu cầu cần chứng minh. Một EO có thể bao gồm nhiều ý và quan hệ, không phải mỗi con số luôn là một EO.
3. **Evidence — công cụ và model khi cần.** `prepare`/`acquire` tìm nguồn theo nhu cầu EO, mở bảng/văn bản và ghi nguồn thực sự đã hiển thị. `EvidenceWorkspace` kết hợp tra bảng, lexical, hybrid và khi thích hợp duyệt EF-EG. Model evidence có thể lập truy vấn tiếp; không nhất thiết mỗi QA có request evidence. MH có `mh_evidence_preflight` trước khi trả lời để kiểm việc nối dữ kiện.
4. **Reasoning — model.** `reasoning` nhận câu hỏi, EO, context và phản hồi sửa. SH đề xuất đáp án tra cứu; MH viết claim và kết luận quan hệ; NR chọn biểu thức/toán hạng với chỉ tiêu, kỳ, giá trị và vai trò. Backend gắn lựa chọn với nguồn nội bộ; model không tự quyết giá trị tính cuối.
5. **Calculator — chương trình.** Với claim tính toán, backend bind toán hạng rồi gọi `eo_v2_evidence.calculate`: biểu thức số học giới hạn, tính bằng Decimal, giữ đơn vị và nguồn trong proof. Tính đúng biểu thức chưa chứng minh biểu thức trả đúng đại lượng câu hỏi.
6. **Verifier rồi aggregate.** `verify` nhận candidate, nguồn gắn claim và proof khi có; model kiểm ý/quan hệ, đối tượng, báo cáo, kỳ và đại lượng. `aggregate`, `aggregate_mh`, `aggregate_nr` áp dụng điều kiện backend và cập nhật claim/yêu cầu đã xác minh. Verdict supported riêng lẻ chưa đủ để mặc định toàn câu complete.
7. **Recovery và Final.** `run_answer` giới hạn một vòng recovery/QA. Nếu cần nguồn mới, `recover` truy tiếp; nếu context đã đủ nhưng candidate sai/thiếu, Reasoning nhận phản hồi để sửa rồi xác minh lại. `snapshot` dựng Final bằng chương trình từ `verified_claims`, khử trùng citation và gắn số `[1]`, `[2]`… Không có lượt LLM viết Final riêng sau Verifier.

| Trạng thái snapshot | Điều kiện |
|---|---|
| `complete` | Có claim đã xác minh, không còn EO pending |
| `partial` | Có claim đã xác minh nhưng còn EO pending; Final nêu phần thiếu căn cứ |
| `blocked` | Không có claim đã xác minh để phát hành |

Đây là trạng thái runtime, không phải điểm Gold. Model/backend vẫn có thể chấp nhận câu sai nguồn hoặc sai nghiệp vụ; xem [đánh giá](evaluation.md).

## Ví dụ SH đã chạy

Smoke public tại bản portable `b6433c3` dùng câu:

> Cổ tức, lợi nhuận được chia ghi nhận trong doanh thu tài chính năm 2023 của Mĩ thuật và Truyền thông là bao nhiêu?

Route thực tế SH. EO rút gọn sau xử lý, bỏ các trường theo dõi khác:

```json
{
  "id": 1,
  "result": "evidence",
  "needs": ["cổ tức, lợi nhuận được chia năm 2023"],
  "requirements": [{
    "description": "Cổ tức, lợi nhuận được chia ghi nhận trong doanh thu tài chính năm 2023 của Mĩ thuật và Truyền thông là bao nhiêu?",
    "filings": ["ADC_2023"],
    "section": ""
  }],
  "status": "verified"
}
```

Nguồn thực sự đọc: `ADC_2023`, trang 27, pointer `/blocks/8/table`:

| Chỉ tiêu | Năm 2023 | Năm 2022 |
|---|---:|---:|
| Cổ tức, lợi nhuận được chia | 90.000.000 | 75.000.000 |

Reasoning gắn source `T2` trong lượt này (handle cục bộ, không phải ID cố định toàn dataset). Verifier chấp nhận; backend đưa claim vào Final, status `complete`:

> Cổ tức, lợi nhuận được chia ghi nhận trong doanh thu tài chính năm 2023 của Mĩ thuật và Truyền thông là 90.000.000 VND. [1]

`[1] ADC_2023, trang 27`. Không gọi Calculator cho tra cứu này. Ba request model là coordinator, reasoning, verification; không suy rằng ví dụ chứng minh mọi câu đều dùng graph traversal. Hồ sơ gốc: `artifacts/evidence/EO-PORTABLE-CLI-PUBLISH-01/live/qa/result.json` trong bộ bàn giao local, không đóng kèm clone Git.

Implementation: [eo_v2.py](../src/agents/eo_v2.py), [eo_v2_evidence.py](../src/tools/eo_v2_evidence.py), [launcher](../scripts/run_agent_v2.py). Luồng public là hỏi đáp JSON có nguồn; không tự chạy OCR PDF, kiểm tra tuân thủ hoặc sinh Word chỉ vì repo còn các module nghiên cứu liên quan.
