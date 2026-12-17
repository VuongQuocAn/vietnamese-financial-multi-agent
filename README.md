# FinTrace

**Hỏi đáp có dẫn nguồn trên báo cáo tài chính tiếng Việt**

FinTrace giúp người đọc lần theo một con số từ câu trả lời đến ô dữ liệu nguồn và trang báo cáo gốc. Với câu hỏi so sánh doanh thu hai năm, bạn có thể xem các giá trị đầu vào, phép tính, trích dẫn và trang PDF gốc trong cùng phiên làm việc.

![Hội thoại FinTrace ở chế độ khách với ba kết quả và bốn nguồn](docs/web/images/guest.jpg)

**Thử ngay** · [Docker Local](#chạy-thử-bằng-docker) · [Xem mẫu](#khám-phá-bản-mẫu) · [Kiến trúc](#kiến-trúc) · [OpenAI](#openai-và-chi-phí) · [Supabase và Google](#cloud-với-supabase-và-google) · [Khắc phục lỗi](#khắc-phục-lỗi)

## Chọn chế độ

| Mục tiêu | Cách chạy | Dữ liệu và quyền |
|---|---|---|
| Xem demo, phát lại 5 lượt hỏi hoặc dùng trên máy cá nhân | **Local** bằng Docker Compose | Một người dùng, SQLite và volume Docker. Xem mẫu miễn phí, không cần Supabase hoặc API key |
| Thử tài khoản và không gian riêng trên máy phát triển | **Cloud** với dự án Supabase của bạn | Khách chỉ xem dữ liệu công khai. Sau đăng nhập Google có lịch sử, tìm kiếm, quản lý PDF, phản hồi và hạn mức riêng. AI mặc định tắt |

Đây là nguyên mẫu nghiên cứu DACNTT về hỏi đáp đa tác nhân theo yêu cầu bằng chứng. Bài toán là tìm đúng chỉ tiêu, kỳ và đơn vị trong các báo cáo có bố cục khác nhau, rồi kiểm tra được từng số liệu trong câu trả lời. Chạy trên máy tin cậy. Chưa có dịch vụ web công khai.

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

Bạn có thể kiểm tra câu trả lời ngay trên hai cột của B02. Lấy 450.474.531.227 trừ 355.507.372.286 được **94.967.158.941 đồng**. Mở Chi tiết để xem toán hạng và kết quả do Calculator ghi lại.

### 2. Phát lại luồng tác nhân

Chọn **Sơ đồ tác nhân** trong hội thoại để xem **Visual Multi-Agent**. Chọn một bước hoặc dùng nút phát lại để theo dõi tác nhân nào nhận yêu cầu, tìm nguồn, tính toán và kiểm chứng. Replay đọc sự kiện đã lưu, không gửi lại câu hỏi đến mô hình.

![Agent Flow đang dừng ở bước kiểm chứng](docs/web/images/agent-flow.jpg)

### 3. Đối chiếu số liệu

Bấm chỉ số nguồn bên cạnh một giá trị. **Evidence Viewer** hiển thị dòng và cột OCR, đồng thời mở đúng trang nếu có PDF. Ở mẫu BBS, bảng B02 trang 7 ghi 450.474.531.227 VND cho năm 2025 và 355.507.372.286 VND cho năm 2024. Chọn nguồn còn lại để so sánh ngay trên cùng trang.

![Đối chiếu ô doanh thu trong Evidence Viewer và báo cáo gốc](docs/web/images/citation.jpg)

### 4. Khám phá Neural Cloud 3D

Mở **Đồ thị EF-EG** từ thanh điều hướng để xem toàn kho. Chọn doanh nghiệp, báo cáo, rồi chọn phần, bảng hoặc văn bản. Tìm theo mã, năm hoặc tên chỉ tiêu. Kéo để xoay, cuộn để thu phóng. Có danh sách thay thế khi WebGL không khả dụng.

![Toàn cảnh các cụm doanh nghiệp và báo cáo trong Neural Cloud 3D của tài khoản thử có thêm một PDF](docs/web/images/neural.jpg)

Từ Evidence Viewer, chọn **Khám phá EF-EG** để đi thẳng tới vị trí đã trích dẫn. **Đường lập luận** phân biệt toán hạng của Calculator và nguồn của kết luận đã xác minh. Các liên kết này lấy từ dữ liệu công bố của lượt hỏi. Chúng không mô tả mọi bước duyệt đồ thị của tác nhân.

![Hai ô doanh thu liên kết với phép tính và kết luận đã xác minh](docs/web/images/reasoning.jpg)

## Kiến trúc

Một chỉ tiêu có thể xuất hiện ở nhiều cột hoặc bảng với cùng giá trị. FinTrace giữ định danh tài liệu, phiên dữ liệu, trang và vị trí nguồn để phân biệt các ô. **Evidence Obligations (EO)** mô tả bằng chứng cần có cho từng phần của câu trả lời. **Đồ thị bằng chứng EF-EG** tổ chức liên kết giữa văn bản, bảng, dữ kiện và vị trí nguồn.

```mermaid
flowchart LR
    UI[Next.js] -->|HTTP| API[FastAPI]
    API -->|Câu hỏi| C[Coordinator]
    API -->|PDF| P[Trích xuất native hoặc OCR]
    P --> T[Kiểm tra trang và lập chỉ mục]
    T --> S
    C -->|Yêu cầu bằng chứng| E[Evidence]
    S[(Chỉ mục truy xuất và EF-EG)] --> E
    E --> R[Reasoning]
    R -->|Cần tính toán| K[Calculator]
    K --> V[Verifier]
    R -->|Kết luận trực tiếp| V
    V -->|Đã xác minh| F[Final và trích dẫn]
    F -->|SSE| UI
    API --> L[(SQLite Local)]
    API --> B[(Supabase Cloud)]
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

Trình xem đánh dấu vùng khi có tọa độ đáng tin cậy. Với bản scan thiếu căn cứ định vị, đối chiếu ô trích xuất và trang PDF gốc. Khi sửa liên kết trích dẫn số tiền, hệ thống chỉ chọn trong các ô bằng chứng đã cấp trước khi kiểm chứng. Các cảnh báo đọc sai dấu, nhãn hoặc kỳ cần được kiểm tra trước khi dùng số liệu.

Bản local chưa có cách ly tài khoản. Không mở cổng demo ra Internet. Dữ liệu OCR có thể sai hoặc thiếu. Câu trả lời có thể chỉ hoàn thành một phần hoặc bị chặn khi thiếu bằng chứng. Hãy đối chiếu số liệu quan trọng với tài liệu gốc. Các ví dụ và replay minh họa cách hệ thống hoạt động, không phải ước lượng độ chính xác chung.

## OpenAI và chi phí

- **Local** · Để trống `OPENAI_API_KEY` nếu chỉ xem mẫu. Để hỏi mới hoặc OCR qua Vision, đặt khóa của bạn trong `.env` ở gốc repo rồi chạy `docker compose up -d --wait`. Chỉ cần một khóa có quyền dùng các model được chọn. Cấu hình mặc định trong [mẫu môi trường](.env.example) dùng `DACNTT_LLM_MODEL=gpt-4o-mini` cho QA và `gpt-6-luna` cho Vision. Không đưa khóa vào frontend, ảnh hoặc Git. Xem [cách bảo vệ khóa OpenAI](https://help.openai.com/en/articles/5112595-best-practices-for-api-key-safety).
- **Ngân sách Local** · QA mặc định 0,05 USD cộng dồn trong kho local. Khi chạy Python trực tiếp có thể đặt `--budget`. OCR có ngân sách riêng. `FINTRACE_AI_ENABLED` chỉ điều khiển Cloud.
- **Cloud** · Chỉ bật khi đồng ý trả phí bằng cách cấp `OPENAI_API_KEY` và đặt `FINTRACE_AI_ENABLED=1` ở backend. Kiểm tra bảng giá và hạn mức tài khoản trước khi bật. Chi phí ước tính trong ứng dụng có thể khác hóa đơn. Không tự thử lại yêu cầu chưa rõ trạng thái tính phí.

| Biến môi trường backend Cloud | Mặc định | Phạm vi |
|---|---:|---|
| `FINTRACE_MONTHLY_USD` | 5 | Ngân sách chung mỗi tháng |
| `FINTRACE_QA_USD` | 0.05 | Khoản giữ trước cho một câu hỏi |
| `FINTRACE_QA_DAILY` | 5 | Câu hỏi mỗi ngày mỗi tài khoản |
| `FINTRACE_DOCUMENT_LIMIT` | 3 | PDF mỗi tài khoản |
| `FINTRACE_PDF_MB` | 20 | MiB mỗi PDF |
| `FINTRACE_OCR_MONTHLY` | 50 | Trang OCR mỗi tháng mỗi tài khoản |

Hạn mức ngày và tháng theo UTC. Mỗi tài khoản chạy tối đa một QA và một OCR cùng lúc.

![Mức sử dụng trên tài khoản kiểm thử WEB-05B khi tắt AI](docs/web/images/usage.jpg)

## Cloud với Supabase và Google

Dùng một dự án Supabase riêng và một backend duy nhất. Các lệnh dưới đây chạy trên PowerShell từ thư mục repo mới, với Python 3.12 và Node.js 24. Giữ Docker Local ở cổng khác hoặc dừng bằng `docker compose down`. Compose mặc định chỉ build giao diện Local.

### 1. Chuẩn bị cơ sở dữ liệu

1. Bật Data API cho schema `public`. Trong Storage tạo bucket **private** tên `fintrace-documents`. Cho phép `application/pdf` và `application/zip`, đặt giới hạn đủ cho cả PDF và snapshot OCR. Migration chỉ tạo policy cho Storage. Tránh policy khác mở quyền đọc toàn bucket.
2. Dùng SQL Editor chạy toàn bộ [migration Personal Workspace](supabase/migrations/20261215074650_personal_workspace.sql) đúng một lần trên dự án mới. Nếu đã áp dụng, kiểm tra phiên bản trước khi tiếp tục.
3. Trong Table Editor kiểm tra RLS trên `profiles`, `conversations`, `messages`, `documents`, `feedback` và `usage`. Policy `read_own` giới hạn đọc theo chủ tài khoản. Kiểm tra `fintrace_read_own` trên `storage.objects` đối chiếu thư mục chủ sở hữu và đường dẫn tài liệu. Mọi thao tác ghi đi qua backend. Xem [quyền Storage](https://supabase.com/docs/guides/storage/security/access-control) và [các loại khóa](https://supabase.com/docs/guides/getting-started/api-keys).

### 2. Kết nối Google OAuth

1. Mở [Google Auth Platform](https://console.cloud.google.com/auth/overview) trong trình duyệt cá nhân, chọn dự án của bạn. Khai báo Branding, Audience và thêm tài khoản thử nếu đang ở Testing. Trong Data Access chọn `openid`, `.../auth/userinfo.email` và `.../auth/userinfo.profile`.
2. Trong Clients tạo **Web application**. Đặt JavaScript origin là `http://127.0.0.1:3080`. Dán đúng callback mà Supabase hiển thị vào **Authorized redirect URIs**, thường là `https://<project-ref>.supabase.co/auth/v1/callback`.
3. Trong Supabase Authentication bật Google, nhập Client ID và Client Secret tại cấu hình provider. Tắt đăng nhập ẩn danh, email và các provider khác nếu chỉ chấp nhận Google. Guest của FinTrace không tạo tài khoản.
4. Trong URL Configuration đặt Site URL `http://127.0.0.1:3080` và thêm `http://127.0.0.1:3080/auth/callback` vào Redirect URLs. Giữ nguyên scheme, host và cổng ở cả hai terminal. [Hướng dẫn Google của Supabase](https://supabase.com/docs/guides/auth/social-sign-in/auth-google).

### 3. Terminal backend

Cài phụ thuộc và tạo thư viện mẫu mới một lần. Lệnh chuẩn bị kiểm tra SHA-256. Chỉ dùng thư viện công khai riêng cho khách.

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.lock.txt
python -m pip install --no-deps -e .
python scripts/docker_demo.py --prepare-public-library artifacts/fintrace-public
```

Khi mở terminal mới, kích hoạt lại `.\.venv\Scripts\Activate.ps1`. Mỗi lần chạy, cấp khóa bí mật backend qua kho bí mật hoặc nhập tại terminal bằng lệnh bên dưới. Không lưu vào biến `NEXT_PUBLIC_*`. Giữ `.env` Local tách biệt vì launcher Python cũng đọc tệp này.

```powershell
$env:FINTRACE_MODE = 'cloud'
$env:FINTRACE_PUBLIC_LIBRARY = 'artifacts/fintrace-public/library'
$env:WEB_ALLOWED_ORIGINS = 'http://127.0.0.1:3080'
$env:SUPABASE_URL = Read-Host 'Project URL'
$env:SUPABASE_PUBLISHABLE_KEY = Read-Host 'Publishable key'
$env:FINTRACE_SUPABASE_SECRET_KEY = [System.Net.NetworkCredential]::new('', (Read-Host 'Supabase secret key' -AsSecureString)).Password
$env:FINTRACE_AI_ENABLED = '0'
python scripts/run_web_demo.py --host 127.0.0.1 --port 8000
```

### 4. Terminal frontend

Mở terminal riêng từ gốc repo, chỉ nhập hai giá trị công khai của cùng dự án. Giữ biến khi build và start. Build lại khi thay đổi chế độ hoặc cấu hình công khai.

```powershell
Set-Location web
$env:NEXT_PUBLIC_FINTRACE_MODE = 'cloud'
$env:NEXT_PUBLIC_SUPABASE_URL = Read-Host 'Project URL'
$env:NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = Read-Host 'Publishable key'
$env:FINTRACE_SITE_URL = 'http://127.0.0.1:3080'
$env:BACKEND_URL = 'http://127.0.0.1:8000'
npm ci
npm run build
node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3080
```

Mở [hội thoại](http://127.0.0.1:3080/chat) ở chế độ khách. Kiểm tra 7 PDF và 5 lượt mẫu. Đăng nhập Google bằng trình duyệt cá nhân để thử lưu hội thoại, đăng xuất và kiểm tra khách không thấy nội dung riêng. Next quản lý PKCE và cookie HttpOnly. API xác minh danh tính qua Supabase Auth. Sau khi khởi động lại, backend khôi phục hội thoại và chỉ mục theo tài khoản, tải PDF riêng khi cần. Tác vụ dở có thể cần tiếp tục thủ công. Xem [phạm vi đã kiểm tra và giới hạn phục hồi](docs/web/WEB-05B.md).

## Khắc phục lỗi

| Triệu chứng | Kiểm tra |
|---|---|
| Backend chưa healthy | Đọc `docker compose logs --tail 60 backend`, kiểm tra dung lượng và kết nối GitHub Releases, HNX. Giữ nguyên kiểm tra SHA và volume khi thử lại |
| PDF chưa sẵn sàng | Xem trang lỗi, dữ liệu cần xác nhận, quyền model và ngân sách trước khi tiếp tục. Với Cloud kiểm tra MIME, kích thước và policy của bucket |
| Sai redirect, lỗi 403 hoặc trở về Guest | Đối chiếu hai callback khác nhau ở bước 2. Tránh trộn `localhost` với `127.0.0.1`, bỏ dấu `/` cuối Site URL, kiểm tra test user và build lại Next |
| Cloud không khởi động | Kiểm tra biến ở cả hai terminal, migration và thư viện mẫu sạch. Không trỏ thư viện khách vào dữ liệu người dùng |
| Đồ thị chưa đủ nút | Chờ chỉ mục hoàn thành. Dùng danh sách nếu trình duyệt thiếu WebGL2 |

Chưa kiểm thử tải công khai hoặc nhiều replica. Bảo vệ thư mục tạm của backend vì có thể còn dữ liệu sau sự cố. Chưa có bảo đảm về độ chính xác cho báo cáo mới.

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
