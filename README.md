# FinTrace

**Hỏi đáp có dẫn nguồn trên báo cáo tài chính tiếng Việt**

FinTrace giúp người đọc lần theo một con số từ câu trả lời đến ô dữ liệu nguồn và trang báo cáo gốc. Với câu hỏi so sánh doanh thu hai năm, bạn có thể xem các giá trị đầu vào, phép tính, trích dẫn và trang PDF gốc trong cùng phiên làm việc.

![Trang chủ FinTrace với sáu vai trò trong quy trình hỏi đáp](docs/web/images/landing.jpg)

Đề tài DACNTT · **Khung đa tác nhân dựa trên yêu cầu bằng chứng cho hỏi đáp có dẫn nguồn trên báo cáo tài chính tiếng Việt.**

[Chạy thử](#chạy-thử-bằng-docker) · [Khám phá bản mẫu](#khám-phá-bản-mẫu) · [Kiến trúc](#kiến-trúc) · [Dữ liệu](#dữ-liệu-và-giới-hạn) · [Tài liệu kỹ thuật](docs/README.md)

## Chế độ sử dụng

Docker mặc định chạy **Local** cho một người, lưu lịch sử và tài liệu trên máy. **Cloud** dùng Google qua Supabase, cho phép khách xem lại ví dụ và người đã đăng nhập quản lý hội thoại, PDF riêng, cài đặt và đánh giá. Tác vụ AI trả phí trên Cloud mặc định tắt. Xem [cấu hình và giới hạn](docs/web/WEB-05B.md). Chỉ chạy trên máy tin cậy trong giai đoạn này.

## Chạy thử bằng Docker

Cần Git, Docker với Linux containers, Docker Compose từ 2.24 và Internet cho lần đầu. Trên Windows, mở Docker Desktop trước. Mỗi bản cài chạy cục bộ cho một người dùng.

```powershell
git clone https://github.com/VuongQuocAn/vietnamese-financial-multi-agent.git
Set-Location vietnamese-financial-multi-agent
Copy-Item .env.example .env
```

**Bạn có thể xem demo mà không cần API key.** Để hỏi câu mới hoặc đọc bản scan, điền `OPENAI_API_KEY` trong `.env`. Web dùng GPT-6 Luna cho OCR, độc lập với model chat. Các thao tác gọi nhà cung cấp có thể phát sinh phí. Giữ tệp này trên máy của bạn.

```powershell
docker compose up -d --build --wait
```

Mở [FinTrace](http://127.0.0.1:3080) khi hai dịch vụ đã sẵn sàng. Kiểm tra [trạng thái API](http://127.0.0.1:3080/api/health) nếu cần. Lần đầu backend tải mô hình truy xuất, chỉ mục, thư viện demo và PDF. Có thể xem tiến độ bằng `docker compose logs -f backend`.

| Thao tác | Cách làm |
|---|---|
| Cổng 3080 đã dùng | Đặt `$env:DACNTT_PORT = '3081'` trước khi chạy và mở cổng 3081 |
| Đổi cấu hình | Lưu `.env` rồi chạy `docker compose up -d --wait` |
| Dừng và giữ dữ liệu | `docker compose down` giữ volume thư viện và tài nguyên |
| Dùng Windows bằng chuột | Mở `CHAY_DEMO.bat`. Để đổi key, dùng `CAU_HINH_API_KEY.bat` rồi chạy lại. Dừng bằng `DUNG_DEMO.bat` |

## Khám phá bản mẫu

### 1. Đọc câu trả lời

Chọn **Mở trợ lý**, mở phiên mẫu của Vicem Bao bì Bút Sơn. Chọn lượt so sánh doanh thu thuần 2025 và 2024. Chuyển giữa **Ngắn gọn**, **Tiêu chuẩn** và **Chi tiết** để xem kết quả, phép tính và từng yêu cầu bằng chứng.

![Hội thoại mẫu với số liệu hai kỳ, công thức và chỉ số nguồn](docs/web/images/chat.jpg)

### 2. Phát lại luồng tác nhân

Chọn **Sơ đồ tác nhân** trong hội thoại để xem **Visual Multi-Agent**. Chọn một bước hoặc dùng nút phát lại để theo dõi tác nhân nào nhận yêu cầu, tìm nguồn, tính toán và kiểm chứng. Replay đọc sự kiện đã lưu, không gửi lại câu hỏi đến mô hình.

![Agent Flow đang dừng ở bước kiểm chứng](docs/web/images/agent-flow.jpg)

### 3. Đối chiếu số liệu

Bấm chỉ số nguồn bên cạnh một giá trị. **Evidence Viewer** hiển thị dòng và cột OCR, đồng thời mở đúng trang nếu có PDF. Ở mẫu BBS, bảng B02 trang 7 ghi 450.474.531.227 VND cho năm 2025 và 355.507.372.286 VND cho năm 2024. Chọn nguồn còn lại để so sánh ngay trên cùng trang.

![Đối chiếu ô doanh thu trong Evidence Viewer và báo cáo gốc](docs/web/images/evidence.jpg)

### 4. Khám phá Neural Cloud 3D

Mở **Đồ thị EF-EG** từ thanh điều hướng để xem toàn kho. Chọn doanh nghiệp, báo cáo, rồi chọn phần, bảng hoặc văn bản. Tìm theo mã, năm hoặc tên chỉ tiêu. Kéo để xoay, cuộn để thu phóng. Có danh sách thay thế khi WebGL không khả dụng.

![Toàn cảnh các cụm doanh nghiệp và báo cáo trong Neural Cloud 3D](docs/web/images/neural-cloud.jpg)

Từ Evidence Viewer, chọn **Khám phá EF-EG** để đi thẳng tới vị trí đã trích dẫn. **Đường lập luận** phân biệt toán hạng của Calculator và nguồn của kết luận đã xác minh. Các liên kết này lấy từ dữ liệu công bố của lượt hỏi. Chúng không mô tả mọi bước duyệt đồ thị của tác nhân.

![Hai ô doanh thu liên kết với phép tính và kết luận đã xác minh](docs/web/images/reasoning.jpg)

## Kiến trúc

Một chỉ tiêu có thể xuất hiện ở nhiều cột hoặc bảng với cùng giá trị. FinTrace giữ định danh tài liệu, phiên dữ liệu, trang và vị trí nguồn để phân biệt các ô. **Evidence Obligations (EO)** mô tả bằng chứng cần có cho từng phần của câu trả lời. **Đồ thị bằng chứng EF-EG** tổ chức liên kết giữa văn bản, bảng, dữ kiện và vị trí nguồn.

```mermaid
flowchart LR
    Q[Câu hỏi] --> C[Coordinator]
    C -->|Yêu cầu bằng chứng| E[Evidence]
    S[(Chỉ mục truy xuất và EF-EG)] --> E
    E --> R[Reasoning]
    R -->|Cần tính toán| K[Calculator]
    K --> V[Verifier]
    R -->|Kết luận trực tiếp| V
    V -->|Đã xác minh| F[Final và trích dẫn]
```

- **Hybrid H** mặc định trên Web/API. Khi kế hoạch cần nhiều kết quả, H giữ riêng bằng chứng, phép tính và trạng thái kiểm chứng cho từng đầu ra. Nếu H trả `blocked`, hệ thống không tự chuyển sang Runner A.
- **Runner A** là mặc định của CLI và benchmark thông thường. Đặt `DACNTT_WEB_RUNNER=langgraph` nếu muốn chọn A trên web. Đặt lại `hybrid` để dùng H. Kiểm tra trường `runner` trong API health.
- **Giao diện** dùng Next.js, React, TypeScript và Three.js/WebGL2. Trình duyệt nhận tiến trình qua SSE. API `/api/cloud` trả từng vùng theo nhu cầu. Tổng quan hiển thị quan hệ chứa. Các cạnh nghiệp vụ gốc nằm ở vùng bằng chứng. Hạt sáng mờ chỉ dùng để trang trí.
- **Máy chủ** dùng Python, FastAPI, LangGraph, SQLite và LocalE5 chạy trên CPU qua ONNX Runtime. Sau khi bắt đầu truy vấn toàn kho, chỉ mục trực quan hóa được tạo trong nền. Số đếm có thể tạm thời chưa đủ trong lúc lập chỉ mục.

## Dữ liệu và giới hạn

| Nguồn | Phạm vi |
|---|---|
| [Tài nguyên truy xuất ViFinBench và LocalE5](https://github.com/VuongQuocAn/vietnamese-financial-multi-agent/releases/tag/eo-portable-assets-v1) | 41 báo cáo của 15 doanh nghiệp. Nguồn nghiên cứu dùng JSON/OCR, có thể thiếu trang hoặc PDF gốc |
| [Thư viện demo](https://github.com/VuongQuocAn/vietnamese-financial-multi-agent/releases/tag/eo-web-library-v1) | 7 PDF tải từ HNX và 5 lượt hội thoại mẫu đã lưu |
| Đồ thị của bộ demo ban đầu | 48 báo cáo, 45 phiên dữ liệu sau khi loại trùng, 146.953 nút và 553.788 cạnh EF-EG |

Lần đầu cần truy cập GitHub Releases và HNX. Backend xác minh SHA-256 theo [manifest truy xuất](src/core/runtime-assets.json) và [danh sách PDF](configs/web-library.json). Nếu tải lỗi, kiểm tra kết nối và log rồi chạy lại. Docker giữ cache và dữ liệu phiên trong hai volume riêng. Không cần cài Codex, Python hay Node.js trên máy để chạy bằng Docker.

Khi tạo hội thoại mới, dùng **Chọn tài liệu** để đính kèm báo cáo cụ thể. Nếu không đính kèm, hệ thống tra cứu trong bộ báo cáo nghiên cứu. Bạn cũng có thể kéo một PDF vào hội thoại hoặc **Thư viện tài liệu**. Chỉ tải lên tài liệu được phép gửi đến nhà cung cấp. Trang cần Vision sẽ được gửi dưới dạng ảnh đến API OpenAI. Giới hạn mặc định là 50 MiB và 200 trang.

### Xử lý PDF mới

FinTrace kiểm tra lớp chữ và hình học từng trang. Trang đủ tin cậy được trích xuất tại máy. Trang scan hoặc có cấu trúc khó đọc được chuyển đến `gpt-6-luna`. Hệ thống lưu từng trang, yêu cầu xác nhận khi thiếu dữ liệu nhận diện và tự xây dựng bằng chứng, EF-EG cùng chỉ mục truy xuất. Chỉ hỏi đáp sau khi báo cáo sẵn sàng. Nếu một trang lỗi, mở chi tiết để tiếp tục. Khi chưa rõ một lần gọi đã bị tính phí hay chưa, chỉ thử lại trang đó sau khi kiểm tra chi phí.

Trong `.env`, `DACNTT_OCR_CONCURRENCY` mặc định 4, phạm vi 1–12. Điều chỉnh `DACNTT_OCR_RPM` và `DACNTT_OCR_TPM` theo hạn mức của dự án. `DACNTT_OCR_BUDGET_USD` mặc định 1 USD cho toàn bộ OCR của thư viện, lưu qua lần khởi động lại, tách khỏi chi phí QA. Không chuyển sang model khác nếu gọi Luna thất bại.

Trình xem đánh dấu vùng khi có tọa độ đáng tin cậy. Với bản scan thiếu căn cứ định vị, đối chiếu ô trích xuất và trang PDF gốc. Các cảnh báo đọc sai dấu, nhãn hoặc kỳ cần được kiểm tra trước khi dùng số liệu.

Bản local chưa có cách ly tài khoản. Không mở cổng demo ra Internet. Dữ liệu OCR có thể sai hoặc thiếu. Câu trả lời có thể chỉ hoàn thành một phần hoặc bị chặn khi thiếu bằng chứng. Hãy đối chiếu số liệu quan trọng với tài liệu gốc. Các ví dụ và replay minh họa cách hệ thống hoạt động, không phải ước lượng độ chính xác chung.

## Phát triển và nghiên cứu

- [Hướng dẫn CLI, cấu hình model và manifest](docs/fintrace-cli.md)
- [Kế hoạch web và mốc bàn giao](docs/web/PLAN.md) · [Quyết định kỹ thuật](docs/web/DECISIONS.md) · [Checkpoint Neural Cloud](docs/web/WEB-03.md)
- [Rubric SH, NR và MH](docs/Huong_dan_cham_diem_SH_NR_MH.md) · [GitHub Actions](https://github.com/VuongQuocAn/vietnamese-financial-multi-agent/actions)

Chạy kiểm thử cục bộ từ gốc repo với Python 3.12 trong môi trường ảo và Node.js 24. Kiểm thử đơn vị không cần key thật.

```powershell
python -m pip install -e ".[rag,dev,benchmark]"
python -m ruff check src tests/unit/test_answer_reading.py tests/unit/test_cloud.py tests/unit/test_web_observation.py
python -m pytest tests/unit
Set-Location web
npm ci
node --test tests/*.test.mjs
npm run typecheck
npm run lint
npm run build
```
