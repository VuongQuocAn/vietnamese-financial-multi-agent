# DACNTT — hỏi đáp báo cáo tài chính bằng EO

Pipeline từ bản benchmark `5e93724`: Coordinator → Evidence → Reasoning → Calculator khi cần → Verifier → Final có nguồn. Giữ prompt, guide MH/NR, routing, retrieval và tối đa một recovery. SH guide được lưu, chưa bật.

## Cài và hỏi trên Windows PowerShell

Cần Python 3.12 (hỗ trợ từ 3.11), Internet và API key OpenAI.

```powershell
git clone https://github.com/VuongQuocAn/vietnamese-financial-multi-agent.git
Set-Location vietnamese-financial-multi-agent
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install ".[rag,dev,benchmark]"
$env:OPENAI_API_KEY = '<điền key của bạn>'
.\.venv\Scripts\python.exe scripts/run_agent_v2.py --question 'Cổ tức, lợi nhuận được chia ghi nhận trong doanh thu tài chính năm 2023 của Mĩ thuật và Truyền thông là bao nhiêu?' --workers 1 --budget 0.05
```

CLI tự tải khoảng 155 MB, xác minh SHA-256 rồi dùng cache ở `%LOCALAPPDATA%\DACNTT\eo600-query-assets-v1` (máy khác: `~/.cache/DACNTT`). Cần khoảng 1 GB cho giải nén, thêm chỗ cho venv. Retrieval dùng E5 ONNX CPU. Lần sau kiểm tra và dùng lại cache. Đổi vị trí bằng `DACNTT_CACHE_DIR`. `--assets <root>` vẫn dùng bộ tài nguyên benchmark có sẵn và bỏ qua tải gói.

Gói tài nguyên public: [GitHub Release eo-portable-assets-v1](https://github.com/VuongQuocAn/vietnamese-financial-multi-agent/releases/tag/eo-portable-assets-v1). CLI tải tự động qua URL Release mặc định; chỉ cần điền key như quickstart. Gói 154.834.069 byte có SHA-256 `6ef83e21ba120e200a45c9940d0c6e93b366b92f270ee091c88c8045803f3431`. Tải lỗi/checksum sai không tạo READY; chạy lại để tải mới. Gói không có Gold, QA, PDF hoặc hồ sơ chấm điểm. Hai CLI dùng chung cache được phối hợp bằng khóa theo phiên bản.

Ví dụ từ trace đối chứng: `Cổ tức, lợi nhuận được chia ... năm 2023 ... 90.000.000 VND. [1]`. Citation trong `qa/result.json` trỏ đến `ADC_2023`, trang 27, dòng doanh thu tài chính. Đây là nguồn JSON, chưa xác minh lại ảnh PDF.

## Cấu hình và output

Mặc định chỉ cần `OPENAI_API_KEY`. Có thể dùng `.env` tại gốc source. Hai biến tùy chọn:

- `DACNTT_LLM_MODEL`: mặc định `gpt-4o-mini`.
- `OPENAI_BASE_URL`: mặc định `https://api.openai.com/v1`, HTTPS Chat Completions tương thích structured outputs.

Model thay thế phải hỗ trợ schema hiện hành. Khi chưa có đơn giá model/provider, vẫn ghi token và model thực tế; USD là `null`/unknown và không thể kiểm soát trần USD. Cấu hình mặc định tính cached input và kiểm ngân sách trước request.

Output mặc định: `artifacts/evidence/AGENT-V2-05-LIVE/<run-id>/`. `qa/result.json` chứa Final, citation, proof, trạng thái, usage; các `*-request.json`/`*-response.json` lưu raw đã loại bí mật. `--output` nhận thư mục mới. Final có thể partial/BLOCKED khi thiếu bằng chứng; lỗi kỹ thuật/schema hiện ở terminal và lưu hồ sơ.

## Manifest

Tạo `batch.json`: `{"selected":[{"id":"example-01","type":"SH","question":"Cổ tức, lợi nhuận được chia ghi nhận trong doanh thu tài chính năm 2023 của Mĩ thuật và Truyền thông là bao nhiêu?"}]}`.

```powershell
.\.venv\Scripts\python.exe scripts/run_agent_v2.py --manifest batch.json --workers 1 --budget 0.10
```

Hai chế độ dùng chung runtime. Manifest tối đa 90 ID duy nhất; Coordinator tự route. `--budget` nhận số USD thuần, ví dụ `0.05`. Giữ guide mặc định để tương ứng benchmark; paired/pilot là công cụ nghiên cứu lịch sử.

## Tài liệu và kiểm thử

[Pipeline/module/dữ liệu/đánh giá](docs/README.md). [Rubric SH/NR/MH](docs/Huong_dan_cham_diem_SH_NR_MH.md). Freeze record: `configs/eo-frozen-release.json`. Đây chưa phải kết quả benchmark mới.

```powershell
.\.venv\Scripts\python.exe -m pytest tests/unit
```

Không đưa API key, cache, corpus hay raw trace vào Git.
