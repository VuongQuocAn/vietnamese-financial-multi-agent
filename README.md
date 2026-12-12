# DACNTT — hỏi đáp báo cáo tài chính bằng EO

## Chạy web demo bằng Docker

1. Mở **Docker Desktop** ở chế độ Linux containers. Clone repo, mở thư mục vừa clone và bấm đúp **CHAY_DEMO.bat**. Khi web sẵn sàng, trình duyệt tự mở. Bạn có thể xem 7 PDF, đồ thị EF-EG và hội thoại mẫu Vicem Bao bì Bút Sơn gồm 5 lượt mà chưa cần key.
2. Để hỏi câu mới, bấm **CAU_HINH_API_KEY.bat**, nhập OpenAI key của bạn và chọn Lưu. Model mặc định là `gpt-4o-mini`. Nhập thêm Gemini key nếu muốn OCR PDF mới. Đợi lượt đang xử lý kết thúc rồi bấm lại **CHAY_DEMO.bat** để áp dụng key.
3. Bấm **DUNG_DEMO.bat** để dừng. Docker giữ PDF đã thêm và lịch sử trong volume của project. Mở lại bằng **CHAY_DEMO.bat**.

```powershell
git clone https://github.com/VuongQuocAn/vietnamese-financial-multi-agent.git
cd vietnamese-financial-multi-agent
.\CHAY_DEMO.bat
```

Máy chạy demo cần Docker Compose 2.24 trở lên và trình duyệt. Lần đầu cần Internet để build hai image, tải [kho truy xuất ViFinBench và LocalE5](https://github.com/VuongQuocAn/vietnamese-financial-multi-agent/releases/tag/eo-portable-assets-v1), [thư viện mẫu](https://github.com/VuongQuocAn/vietnamese-financial-multi-agent/releases/tag/eo-web-library-v1) và 7 PDF từ HNX. Backend kiểm SHA-256 trước khi dùng và dùng lại cache cho những lần sau.

Trên terminal, chạy `docker compose up -d --wait`, mở [web demo](http://127.0.0.1:3080) và dùng `docker compose down` để dừng. Nếu cổng 3080 bận, đặt `$env:DACNTT_PORT='3081'` trước khi chạy. Người dùng terminal có thể sao chép `.env.example` thành `.env`, điền key rồi chạy lại lệnh `up`.

**Tự kiểm.** Đính kèm `BBS_2025.pdf` và hỏi “Theo báo cáo tài chính năm 2025 của Công ty Cổ phần Vicem Bao bì Bút Sơn, doanh thu thuần của công ty là bao nhiêu?”. Giá trị đối chiếu là **450.474.531.227 VND**, bảng B02, trang PDF 7. Khi chat mới không đính kèm PDF, hệ thống tìm trong 41 báo cáo ViFinBench và citation mở nguồn JSON.

## Pipeline và CLI nghiên cứu

Pipeline từ bản benchmark `5e93724`: Coordinator → Evidence → Reasoning → Calculator khi cần → Verifier → Final có nguồn. Giữ prompt, guide MH/NR, routing, retrieval và tối đa một recovery. SH guide được lưu, chưa bật.

Web và Docker mặc định dùng **Hybrid H**. H giữ Coordinator của A và dùng bộ thực thi nhiều đầu ra khi kế hoạch xác nhận có nhiều kết quả. Mỗi kết quả giữ phép tính, bằng chứng và trạng thái kiểm chứng riêng. Khi H trả `blocked`, hệ thống giữ kết quả đó. H có thể gọi thêm model và tốn nhiều hơn A.

Để dùng **Runner A** trên web, đặt `DACNTT_WEB_RUNNER=langgraph` trong `.env`, chạy `docker compose up -d --wait` rồi kiểm tra trường `runner` ở [API health](http://127.0.0.1:3080/api/health). Đổi lại thành `hybrid` để dùng H. Mỗi lượt mới ghi `result.runner`. Các hội thoại mẫu đã lưu không được chạy lại.

CLI và benchmark thông thường vẫn mặc định dùng A (`--runner langgraph`), độc lập với cấu hình web. Thêm `--runner hybrid` để chạy H trên cùng dữ liệu. Dùng `--runner classic` trên CLI khi cần đối chứng. Thí nghiệm NR `--paired-guide` dùng classic và ghi runner vào `batch-lock.json`. Hai vế chia sẻ EO và bằng chứng ban đầu, sau đó chạy riêng với guide công thức tắt và bật.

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
