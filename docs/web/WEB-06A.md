# WEB-06A · FinTrace trên Azure Container Apps Consumption

**CONDITIONAL READY** · 17/12/2026, ICT. Có thể chuẩn bị mã và kiểm thử cục bộ của WEB-06B khi được giao. **Chưa đủ điều kiện tạo môi trường**. API quota báo giới hạn môi trường bằng 0 ở cả bốn vùng ứng viên và `Microsoft.App` chưa đăng ký. Chưa tạo tài nguyên, thay đổi quyền hoặc billing, triển khai, chạy AI trả phí hay bắt đầu WEB-06B.

[Kiến trúc](#kiến-trúc) · [Đo Docker](#đo-docker) · [Chi phí](#chi-phí) · [Sau tốt nghiệp](#post-student-deployment-strategy) · [Kế hoạch](#kế-hoạch-web-06b)

## Cơ sở quyết định

| Câu hỏi | Trả lời |
|---|---|
| Có đưa FinTrace lên Azure được không? | Kiến trúc tương thích ở mức thiết kế. Quyền và loại subscription phù hợp. Phải mở được quota môi trường, xác minh core và thử ingress thực trước khi công khai. |
| Nên chạy ở đâu? | **East Asia** (Hong Kong) trước, **Malaysia West** dự phòng. Cùng dùng một môi trường Consumption, hai ứng dụng và một URL HTTPS. |
| Website có thể duy trì gần 0 USD không? | Có trong mô hình portfolio ít truy cập. Khoản miễn phí hằng tháng của ACA được tính theo subscription. PAYG vẫn có thể bị tính phí nếu vượt mức. |
| Có dùng được cho ngày bảo vệ không? | Nên giữ nóng hai ứng dụng trong khung giờ demo, thử lại đăng nhập và dữ liệu trước đó. Bản Local là phương án dự phòng khi mất mạng. |
| Phần nào đã chạy thật? | Azure CLI, Azure MCP, truy vấn ARM và giá công khai, hai cấu hình Docker với Cloud Guest, PDF, SSE replay, Calculator và EF-EG. Chưa đo máy chủ Azure hoặc gọi AI thật. |

Bản đo lấy từ Git archive của [`5a2d2da`](https://github.com/VuongQuocAn/vietnamese-financial-multi-agent/commit/5a2d2dacb7c687e8fe7b77ab161c641eda4405f0). Lúc bắt đầu, GitHub main ở `65faa10`, đi trước một commit, một tệp ngoài runtime. Không cập nhật main. Trước khi làm WEB-06B cần đối chiếu lại nguồn build. [README](../../README.md), [WEB-05A](WEB-05A.md), [WEB-05B](WEB-05B.md) và [SYNC-03](GITHUB-SYNC-03.md) mô tả nền tảng hiện có.

### Azure chỉ đọc

- CLI 2.94.1 tái sử dụng phiên có sẵn. Định danh trong token khớp tenant mặc định. Một Azure for Students đang Enabled, spending limit On, vai trò Owner cấp subscription. Không có resource group hay tài nguyên ARM tại thời điểm kiểm tra. Kết quả quyền không vượt qua Azure Policy, quota hoặc thiếu capacity.
- Codex tìm thấy Azure MCP trong cấu hình người dùng. `subscription_list` và `group_list` trả HTTP 200. Một tiến trình mới `npx --offline -y @azure/mcp@latest server start --read-only` bắt tay thành công, trả phiên bản 3.0.3, 67 công cụ và đọc được subscription. Có thể tái sử dụng nếu đăng nhập còn hiệu lực. Cấu hình có sẵn dùng `@latest` không ép read-only. Lần kiểm tra này chỉ gọi thao tác đọc, không cài thêm hoặc sửa cấu hình chung. Để tái lập chặt hơn, dùng cờ read-only và ghim phiên bản sau khi rà bản cập nhật. Xem [Azure MCP](https://learn.microsoft.com/en-us/azure/developer/azure-mcp-server/tools).
- Số dư và ngày hết hạn nằm trong biên bản bàn giao cục bộ, tách khỏi Git. Đối chiếu Microsoft.Consumption lots và events theo billing profile, Cost Management từ ngày 1 đến 17/12 và usageDetails. Truy vấn tháng ban đầu bị 429, truy vấn theo khoảng ngày trả HTTP 200 với danh sách rỗng. Không cộng trùng sự kiện cấp tiền. Dữ liệu chi phí có độ trễ.
- Azure Policy giới hạn `indonesiacentral`, `indiasouthcentral`, `malaysiawest`, `eastasia`, `koreacentral`. Singapore không nằm trong danh sách. Ấn Độ South Central không xuất hiện trong metadata managedEnvironments, API usages báo NoRegisteredProviderFound. Bốn vùng còn lại có dịch vụ trong metadata, nhưng `ManagedEnvironmentCount` đều là **used 0, limit 0**. East Asia cho cùng kết quả với các API 2024-03-01, 2026-01-01 và 2026-07-01. Đây là giá trị khi provider chưa đăng ký. Chưa biết kết quả sau đăng ký. Không suy ra rằng mỗi vùng được cấp 0 CPU.
- Chọn East Asia dựa trên vị trí gần Việt Nam và giá thấp hơn Malaysia West. Chưa đo RTT từ mạng người dùng, chưa xác minh khả năng cấp phát. Nếu cần chuyển vùng, đo đường truyền tới cả ứng dụng và Supabase, xem lại giá. Indonesia Central và Korea Central là lựa chọn tiếp theo nếu được cấp quota.
- `Microsoft.App`, `Microsoft.OperationalInsights`, `Microsoft.ContainerRegistry`, `Microsoft.Storage`, `Microsoft.Network`, `Microsoft.Insights` và `Microsoft.ManagedIdentity` đều NotRegistered. Metadata East Asia có registry, workspace, VNet và storage account. Phương án cơ sở dùng mạng do ACA quản lý, không cần tự tạo các dịch vụ phụ đó. Chỉ đăng ký `Microsoft.App` khi được phép. [Quickstart Microsoft](https://learn.microsoft.com/en-us/azure/container-apps/get-started) cũng đăng ký OperationalInsights cho đường chạy có Log Analytics. Với logs destination none, kiểm tra dependency thực của template trước khi thêm provider.
- [Quota ACA](https://learn.microsoft.com/en-us/azure/container-apps/quotas) tách số môi trường theo vùng khỏi core theo từng môi trường. Sau đăng ký cần kiểm tra lại limit ≥ 1 và remaining ≥ 1. Nếu vẫn 0, yêu cầu quota qua Portal/Support hoặc chọn vùng được phép có quota. Sau khi được phép tạo môi trường, đọc **Managed Environment Consumption Cores**. Cần ít nhất 1 vCPU cho Portfolio, 2 cho Demo Day, cộng dư địa nếu các revision cùng tồn tại. Hiện chưa có môi trường để đọc quota core. RAM theo [cặp vCPU/GiB của Consumption](https://learn.microsoft.com/en-us/azure/container-apps/containers). Không có bằng chứng về một hạn mức RAM riêng của tài khoản.

## Kiến trúc

```mermaid
flowchart TB
    U["Người xem · một URL HTTPS"] --> W
    subgraph ACA["East Asia · một môi trường Consumption"]
      W["Next.js · ingress public · 3000"] -->|"HTTPS nội bộ /api · SSE · PDF"| B["FastAPI · ingress internal · 8000 · tối đa 1"]
      B --> E["Ổ tạm · seed công khai, ONNX, EF-EG, cache từng tài khoản"]
    end
    W -->|"PKCE và phiên"| S["Supabase Free · Auth, Postgres RLS, Storage private"]
    S <-->|"OAuth"| G["Google"]
    B -->|"Xác minh danh tính, lưu và khôi phục"| S
    B -.->|"Chỉ khi bật và còn hạn mức"| O["OpenAI"]
    H["GitHub Actions · sau khi được phép"] --> R["GHCR · hai image theo digest"]
    R -.-> W
    R -.-> B
```

| Cách tổ chức | Ưu điểm | Đánh đổi |
|---|---|---|
| A · một app, hai container | Một revision, một ingress. Next gọi `127.0.0.1:8000`. Đường kết nối này đã được mô phỏng bằng namespace mạng chung của Docker | Mỗi lần xem trang đầu có thể đánh thức cả hai. Readiness chung có thể chờ ONNX và PDF. Cập nhật giao diện cũng tác động backend |
| **B · hai app cùng environment** | Landing có thể tải trước. Người xem CV không cần đánh thức FastAPI. Tách tài nguyên và phát hành frontend độc lập, vẫn chỉ có một URL public | Cần cấu hình địa chỉ nội bộ lúc build, theo dõi hai revision, thử độ trễ, header và SSE qua hai ingress. Có hai lần khởi động nếu mở thẳng Chat |

**Chọn B**. Dùng FQDN HTTPS mặc định của frontend, tắt HTTP không an toàn. Bật HTTP ingress internal cho API, target 8000. Next gọi `https://<api-fqdn-internal>` qua cổng HTTPS của ingress, trình duyệt chỉ thấy `/api/*` cùng nguồn. Không hardcode tên miền trước khi có environment. Mạng [giữa các app cùng environment](https://learn.microsoft.com/en-us/azure/container-apps/connect-apps) giữ traffic nội bộ. Internal ingress không thay thế xác thực. Không mở cổng FastAPI công khai. Giữ `web/proxy.ts` xóa bearer/cookie do trình duyệt gửi vào API và chỉ chèn phiên đã kiểm tra. Xác minh lại host gốc sau ingress vì `canPost` so sánh cả Host lẫn Origin. Không tin tùy ý header forwarded.

| Cấu hình | Frontend | Backend | Replica min/max mỗi app | Cách dùng |
|---|---|---|---|---|
| Portfolio · mức nhỏ nhất đã thử | 0,25 vCPU · 0,5 GiB | 0,75 vCPU · 1,5 GiB | 0/1 | Guest, replay và tra cứu. Tắt AI và nhận job dài mới khi backend có thể về 0 |
| Demo Day | 0,5 vCPU · 1 GiB | 1,5 vCPU · 3 GiB | 1/1 trong khung demo | Dành thêm RAM cho PDF và workspace. Giữ nóng backend đến khi hàng đợi rỗng. Bật AI cần quyết định chi phí riêng |

Cặp nhỏ là mức đã đo với bộ mẫu và cache ấm. Trước khi dùng cho OCR thật, đo lại ít nhất 1 vCPU/2 GiB, một tài khoản và một job. Đặt HTTP concurrency mục tiêu ban đầu 10 frontend, 3 backend, kiểm tra lại bằng đo thực. Tham số scale không tự chặn yêu cầu. Đặt giới hạn thực ở ứng dụng và trả 429 kèm Retry-After khi đầy. Chỉ một process FastAPI có quyền ghi. `maxReplicas=1` áp dụng từng revision. Không cho hai revision backend cùng chạy với cùng dữ liệu. Dừng nhận việc, đợi hoàn tất, xác nhận revision cũ dừng rồi mới cho bản mới nhận ghi, chấp nhận cửa sổ bảo trì ngắn. Tránh canary backend ghi song song.

## Đo Docker

Hai image Linux build từ bản xuất sạch. Backend dùng [Dockerfile](../../Dockerfile) nguyên trạng. Frontend dùng bản sao [Dockerfile Next](../../web/Dockerfile) trong thư mục tạm, chỉ đổi cấu hình build Cloud, URL loopback và khóa giả. Mỗi app bị giới hạn CPU/RAM. Chạy cùng network namespace để thử đường `localhost`. Không dùng Supabase thật, OAuth mới hay AI live. Mẫu cgroup v2 mỗi 0,5 giây, CPU tính từ chênh lệch usage_usec, working set xấp xỉ memory.current trừ inactive_file. Theo dõi khởi động qua timestamp Docker, log Uvicorn và HTTP. Đây là hai lượt kiểm tra chức năng, không phải p95 hay SLA Azure.

| Số đo | Demo Day, không cache | Portfolio, có cache |
|---|---:|---:|
| Backend sẵn sàng | 84,40 giây đến log startup complete | 10,77 giây đến HTTP health 200 |
| Next | 1,32 giây đến log ready từ lệnh chạy riêng | 4,72 giây đến HTTP landing từ lệnh chạy frontend |
| Guest gồm landing, health và session sau startup | 0,68 s | 0,46 s |
| Chat và 5 lượt | 0,43 s | 0,76 s |
| SSE replay, obligations và 3 Calculator proof | 0,14 s | 0,37 s |
| 7 PDF Range 206 và 5 nguồn với ảnh | 0,46 s | 0,81 s |
| Neural Cloud gồm lập chỉ mục, công ty, báo cáo, bảng, lân cận và tìm kiếm | 6,85 s | 9,78 s |
| Hai phiên đồng thời, thời gian cả nhóm | 1,42 s | 2,16 s |
| Ba phiên đồng thời, thời gian cả nhóm | 1,95 s | 4,39 s |
| 6 trang scan, render thật và chờ Vision mô phỏng | 5,58 s | 7,74 s |
| CPU frontend / backend cao nhất theo mẫu, vCPU | 0,502 / 1,264 | 0,284 / 0,814 |
| RAM working set cao nhất frontend / backend, MiB | 96 / 836 | 89 / 480 |
| Đỉnh cgroup gồm file cache frontend / backend, MiB | 97 / 1.516 | 97 / 499 |
| CPU trung bình sau truy vấn, frontend / backend | 0,004 / 0,014 | 0,002 / 0,010 |
| RAM trung bình sau truy vấn, frontend / backend, MiB | 84 / 662 trong 45 s | 78 / 309 trong 20 s |

- Trước request, cấu hình lớn dùng khoảng 54/262 MiB và 0,002/0,005 vCPU. Bộ nhớ đồ thị còn giữ sau khi nghỉ, không quay ngay về mức ban đầu. Cuối mô phỏng OCR, API giảm về 663/306 MiB ở hai cấu hình. Không có OOM. Đỉnh ngắn có thể vượt mức CPU danh nghĩa do chu kỳ điều tiết. Monitor cùng cgroup có overhead và bắt đầu sau lệnh start. Hai cấu hình khác cả tài nguyên và cache nên không thể quy toàn bộ chênh lệch cho một yếu tố.
- QA đọc sự kiện và kết quả đã lưu. Phép trừ BBS đúng 94.967.158.941 đồng. Đồ thị có 48 báo cáo, 146.953 nút và 553.788 cạnh. Mỗi client chạy hai vòng hội thoại, SSE, ảnh nguồn, bằng chứng và PDF. Đây là client HTTP Guest, chưa mô phỏng ba tài khoản riêng. Render thật trang 5–10 BBS 2025 bằng hàm native và hai luồng trong process phụ cùng cgroup, chờ giả 0,5 giây/trang. Không thực hiện nhận dạng, lập chỉ mục mới hay đo thời gian OpenAI.
- Hai lần POST multipart 20 MiB dữ liệu giả qua Next nhận 401 khi chưa đăng nhập. Đây là kiểm tra giới hạn proxy và quyền. Cần kiểm tra PDF hợp lệ của tài khoản trên Azure. Restart dùng lại filesystem container, đọc lại được bộ mẫu và replay. Phục hồi tài khoản qua Supabase dựa vào [bằng chứng WEB-05B](WEB-05B.md). Tạo replica mới phải chịu mất ổ tạm.

### Image, ổ tạm và cold start

| Thành phần | Kết quả local |
|---|---:|
| Next / FastAPI, danh sách image Docker | 2,00 GB / 649 MB |
| Next / FastAPI, dung lượng ảo container khi đo | 1,43 GB / 1,60 GB, backend đã có 1,11 GB dữ liệu ghi mới |
| Docker inspect Size (containerd) | 569.670.495 / 152.017.713 byte cho Next / API |
| Runtime ZIP, seed ZIP, 7 PDF tải lần đầu | 154,83 + 10,18 + 95,90 = 260,91 MB payload |
| Tổng nhận eth0 lúc backend đã ready, trước test | khoảng 307 MB, gồm overhead mạng |
| /assets và /state | 901,39 MB và 201,79 MB |
| ONNX lượng tử hóa / thư mục model | 118,35 MB / khoảng 130 MiB |
| graph.json / canonical-facts / document-evidence | 287,02 / 240,79 / 131,25 MB |
| vectors.npy / lexical.sqlite / chunks trong kho | 14,51 / 10,36 MB và các tệp JSONL |
| PDF / SQLite phiên demo | 95,90 / 2,31 MB |

Không cộng dung lượng image, layer chia sẻ, file con và thư mục cha. Docker inspect và docker image ls hạch toán khác nhau. Chưa đo kích thước truyền GHCR. Phần tải asset hoàn tất sau 32,4 giây. Sau đó backend mới lấy seed và HNX. Khởi động bởi [docker_demo.py](../../scripts/docker_demo.py) có thể thất bại nếu URL đổi, thiếu file, chặn outbound hoặc SHA khác. Máy local giữ cache qua restart. Khi scale về 0 phải giả định replica mới **không còn cache**.

- [Ổ tạm theo replica](https://learn.microsoft.com/en-us/azure/container-apps/storage-mounts) cho 0,25 / 0,5 / 0,75 / 1,5 vCPU lần lượt 1 / 2 / 4 / 8 GiB. Phân bổ 4 GiB ở backend Portfolio có khoảng trống với bộ mẫu, chưa chứng minh đủ khi thêm nhiều snapshot. Theo dõi dung lượng trống trước giải nén, chặn upload mới khi không đủ chỗ. Không đặt dữ liệu gốc duy nhất trên ổ tạm.
- Tạo image Next đa giai đoạn với standalone output, giữ static và public, kiểm tra PDF worker và font. Chuẩn bị ONNX, chỉ mục, thư viện demo tại build hoặc một lần lúc khởi động, kiểm SHA, tránh 9 lượt tải Internet ở mỗi lần scale-out. Chỉ đóng gói tài nguyên đủ quyền phân phối. Nếu PDF HNX hoặc model không được phép phân phối lại, giữ tải có kiểm tra từ nguồn hợp lệ. Không đưa dữ liệu người dùng vào image. Với seed đóng gói, copy vào thư mục ghi mới để SQLite tạo WAL, đặt READY sau kiểm tra. Giữ riêng thư viện Guest. Dùng Supabase làm nguồn dữ liệu bền vững duy nhất, chưa cần Azure Files.
- [Cloud launcher](../../scripts/run_web_demo.py) đọc `FINTRACE_PUBLIC_LIBRARY` trong Cloud. Với Docker hiện tại phải trỏ đến `/state/library`, `DACNTT_CACHE_DIR=/assets`. Nếu dùng lệnh prepare riêng, chỉ chạy trên thư mục mới. Tránh tải lại vô điều kiện hoặc âm thầm lấy nhầm thư viện local.
- Dự trù cảm nhận người dùng khi chạy mã hiện tại là vài giây đến hàng chục giây cho frontend và khoảng 1–2 phút hoặc hơn cho API tải lại. Khi seed đã có sẵn, lấy 10–30 giây làm mục tiêu API ban đầu. Đây là khoảng lập kế hoạch. Thời gian Azure có thể dài hơn vì phân bổ replica, pull image, tốc độ HNX và cold start không đồng thời. Chỉ xác nhận sau nhiều lần scale từ 0.

### Trải nghiệm khi mở từ CV

1. Render ngay logo, câu hỏi BBS, ảnh bằng chứng, nút xem mẫu và liên kết GitHub từ frontend. Gắn nhãn rõ dữ liệu mẫu. Hạn chế prefetch Chat và không gọi API từ trang đầu chỉ để kiểm tra. Khi Next chưa trả HTML, chính frontend chưa thể hiển thị animation. Cần tối ưu kích thước image trước.
2. Khi người xem chọn mở demo, hiện chuyển động ngắn từ biểu tượng FinTrace đến ô trích dẫn, hỗ trợ reduced motion và thông báo aria-live. Trong lúc đợi cho đọc câu trả lời lưu sẵn trong trang. Không hiển thị phần trăm tự tạo.
3. Chỉ lúc người dùng đang chờ, kiểm tra health bằng GET có timeout và backoff tối đa 5 lần sau 2, 5, 10, 20 và 40 giây, tổng thời gian tối đa 100 giây. Hủy khi đã ready, đổi trang hoặc tab ẩn. 502/503/504 trong lần mở đầu là dấu hiệu có thể đang khởi động. Không suy ra chắc chắn. Nếu lỗi quyền, cấu hình, checksum hoặc hết hạn chờ, hiển thị trạng thái cụ thể, nút thử lại và mẫu tĩnh. Không phát lại POST QA/OCR tự động.

### Tác vụ lâu, SSE và tính bền vững

- [HTTP ingress ACA](https://learn.microsoft.com/en-us/azure/container-apps/ingress-overview) có timeout 240 giây. Không giữ một POST tới khi OCR xong. Trả ID sớm, tách tải tài liệu và cập nhật trạng thái. SSE đã có `id`, heartbeat, `Last-Event-ID` và `after` trong [FastAPI](../../src/web_demo.py), [EventSource](../../web/app/chat/use-chat.ts) kết nối lại. Next tắt nén. Kiểm tra buffering, proxy timeout và sự kiện terminal qua hai ingress. Cho nối lại stream từ seq cuối, lấy snapshot trạng thái khi mất stream, không tạo run thứ hai. Thử đóng kết nối sau 60 giây và vượt 240 giây.
- [Scale theo HTTP](https://learn.microsoft.com/en-us/azure/container-apps/scale-app) không thấy đầy đủ công việc bên trong process. Không dựa vào heartbeat hoặc tab đang mở để giữ OCR. **Portfolio min 0 chỉ an toàn cho Guest và tác vụ ngắn đã lưu**. Tắt AI cùng khả năng nhận job nền mới, kể cả upload tự khởi động native. `FINTRACE_AI_ENABLED=0` một mình không phải khóa cho toàn bộ tác vụ nền.
- Khi cần OCR hoặc QA mới, chuyển backend min 1 trước khi nhận việc. Lưu yêu cầu và hạn mức, checkpoint từng trang đã hoàn thành vào kho bền vững, đối chiếu snapshot sau khi ghi. Trước khi hạ min về 0 phải khóa nhận việc, chờ không còn queued/running/waiting_document hoặc job OCR, đối soát phí và đẩy snapshot cuối. Nếu cần OCR tự do 24/7 với min 0, phải có cơ chế điều phối bền vững và đánh thức lại theo công việc. Phương án này chưa nằm trong bản đề xuất tối giản.
- Min 1 vẫn có thể bị restart. [Personal Workspace](../../src/api/personal_workspace.py) khôi phục dữ liệu từ Postgres và Storage, chuyển việc dở sang paused/interrupted. Kiểm tra lại trên replica mới, cả mất giữa hai bước ghi. Phần chưa checkpoint có thể mất. Với yêu cầu chưa rõ nhà cung cấp đã thu phí hay chưa, giữ reservation, đối soát rồi mới resume. Không cam kết xử lý liên tục hoặc đúng một lần.
- Giới hạn 20 MiB ở backend Cloud. `WEB_MAX_UPLOAD_BYTES=20971520` tại build Next cho phép thêm 65.536 byte multipart theo [next.config.ts](../../web/next.config.ts). Kiểm PDF hợp lệ đúng 20 MiB, quá 1 byte, mạng chậm, giới hạn bucket, ZIP snapshot và quyền owner. Cần thử 2–3 tài khoản thật tách biệt trước khi cho upload công khai.

## Chi phí

Tra cứu ngày 17/12/2026 ICT. Giá bán lẻ USD trước thuế. Dùng **26.000 VND/USD** làm giả định lập kế hoạch, không phải tỷ giá giao dịch. Nguồn [giá ACA](https://azure.microsoft.com/en-us/pricing/details/container-apps/), [quy tắc tính phí](https://learn.microsoft.com/en-us/azure/container-apps/billing) và [Retail Prices API East Asia](https://prices.azure.com/api/retail/prices?%24filter=serviceName%20eq%20%27Azure%20Container%20Apps%27%20and%20armRegionName%20eq%20%27eastasia%27%20and%20priceType%20eq%20%27Consumption%27). Gói có bản trích giá, dữ liệu CSV và bộ tính lại.

| Meter | East Asia | Malaysia West |
|---|---:|---:|
| vCPU-giây active | 0,000024 | 0,000028 |
| vCPU-giây idle đủ điều kiện | 0,000003 | 0,000004 |
| GiB-giây active hoặc idle | 0,000003 | 0,000004 |
| Triệu yêu cầu Standard | 0,40 | 0,468 |

Consumption có 180.000 vCPU-giây, 360.000 GiB-giây và 2 triệu yêu cầu mỗi subscription mỗi tháng dương lịch. Hạn mức áp dụng theo gói dịch vụ, kể cả PAYG khi còn chính sách này. Không cấp riêng cho mỗi app và không phụ thuộc vào 100 USD Student. Giả định không có workload khác dùng chung grant. Replica min 0 khi đang chạy tính giá active kể cả thời gian chờ về 0. Chỉ min > 0, đang ở mức min, không xử lý HTTP, CPU dưới 0,01 vCPU và nhận dưới 1.000 byte/s cùng các điều kiện của Microsoft mới có thể hưởng giá idle.

### Giả định cho bảng dự toán

- Mỗi lượt tách biệt đánh thức frontend, 60% mở demo cần API. Mỗi lượt frontend gồm 10 giây cold start, 140 giây sử dụng và 300 giây chờ scale-down. Mỗi lần gọi API tương ứng 30 + 120 + 300 giây. Đây là mô hình sau tối ưu seed. Thời gian tính tiền thực phải đo. 300 giây là giả định dựa trên thông số scale, không bảo đảm chính xác trên HTTP. Không dựa vào chỉnh cooldown ngắn hơn để đạt ngân sách. Phiên chồng lấn dùng chung replica có thể rẻ hơn, bot có thể làm đắt hơn.
- Mỗi lượt 100 yêu cầu ngoài, trung bình 10 MB egress Azure, tối đa 15 GB/tháng ở bảng này. [Bandwidth](https://azure.microsoft.com/en-us/pricing/details/bandwidth/) có 100 GB outbound Internet đầu tháng miễn phí theo điều kiện áp dụng, sau đó giả định 0,12 USD/GB cho bậc đầu Asia. Dữ liệu vào Azure và liên lạc trong cùng environment không tạo thêm khoản egress Internet trong mô hình. Upload từ Azure sang Supabase là outbound, cần cộng khi cho upload. Supabase egress tính riêng.
- [GHCR public](https://docs.github.com/en/billing/concepts/product-billing/github-packages) hiện miễn phí, [pull ẩn danh](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry) không cần đặt PAT trên Azure. Dùng repo công khai, runner chuẩn và kiểm tra giới hạn GitHub trước build. Không ACR, ổ persistent, private endpoint, NAT, domain mua thêm, profile Dedicated hoặc tính năng trả phí tùy chọn. Chọn [logs destination none](https://learn.microsoft.com/en-us/azure/container-apps/log-options), không thu phí Log Analytics trong mô hình. Dùng log stream khi cần, metrics sẵn có, không ghi nội dung PDF, bearer, cookie hay query OAuth. Nếu bật ingest, lưu log, alert trả phí hoặc registry riêng phải lập lại dự toán.
- [Supabase Free](https://supabase.com/pricing) giả định nằm trong 500 MB database, 1 GB Storage và 5 GB egress thường. Guest dùng seed riêng nên không tải 7 PDF từ Supabase mỗi phiên. Theo dõi snapshot theo tài khoản. Ba tệp 20 MiB/người có thể nhanh chóng sử dụng 1 GB nếu kèm OCR/ZIP. Khi vượt hạn mức có thể bị hạn chế. Không tự chuyển gói trả phí.
- Với các cặp RAM bằng 2 lần vCPU, số vCPU-giây mỗi lượt là `450 × (0,25 + 0,75 × 0,60) = 315`. Compute USD bằng `max(0, 315 × lượt − 180000) × 0,000030`. Chia phí FE/BE theo tỷ lệ sử dụng sau khi trừ grant chung. Đây là phân bổ dự toán, hóa đơn thực phụ thuộc thứ tự dùng grant.

### Giai đoạn B · Post-Student, không còn credit

| Lượt/tháng | Giờ FE / BE gồm chờ | FE USD | BE USD | GHCR | Ổ bền | Egress | Log | Supabase | Tổng USD | VND |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 0 | 0 / 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | **0** | 0 |
| 30 | 3,75 / 2,25 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | **0** | 0 |
| 100 | 12,5 / 7,5 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | **0** | 0 |
| 300 | 37,5 / 22,5 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | **0** | 0 |
| 1.000 | 125 / 75 | 1,4464 | 2,6036 | 0 | 0 | 0 | 0 | 0 | **4,05** | 105.300 |

Không có phí yêu cầu ở các dòng trên. Mỗi dòng tách thời gian cold / sử dụng / chờ bằng số lượt FE nhân (10/140/300) giây và lượt BE nhân (30/120/300) giây. Ví dụ 100 lượt có 1.000/14.000/30.000 giây FE và 1.800/7.200/18.000 giây BE. API AI **tách riêng**, 0 USD khi tắt hoặc replay. Nếu bật, dùng số token và bảng giá model thực tế, không lấy credit Azure bù OpenAI.

Ngưỡng theo mô hình là **571 lượt** chưa phát sinh compute, khoảng **677 lượt** dưới 1 USD. Nếu tất cả mở Chat, ngưỡng giảm còn 400 và 1.000 lượt thành 8,10 USD. Nếu thời gian mỗi lần tăng lên 600 giây, ngưỡng còn 428 và 1.000 lượt thành 7,20 USD. Với 100 lượt thông thường, mức 3 USD chỉ bị vượt khi dùng trên 280.000 vCPU-giây hoặc có phí phụ. Website bị bot giữ nóng, ứng dụng bị đặt min 1, grant dùng chung hoặc bật logging là các nguyên nhân cần kiểm tra trước. Ưu tiên tắt gọi API tự động, giảm request từ crawler và giữ trang đầu gọn.

### Giai đoạn A · Azure for Students

Tính từng kịch bản độc lập, tháng 30 ngày. Tiền hạ tầng dưới đây cũng là giá PAYG nếu dùng cùng cấu hình. Tiền túi Student cho phần Azure đủ điều kiện dự kiến 0 khi còn đủ credit và spending limit On. Hết credit có thể dẫn đến ngừng dịch vụ.

| Kịch bản | Cấu hình | USD trước credit | VND tham khảo | Nếu có đủ 100 USD và chưa hết hạn |
|---|---|---:|---:|---|
| Không truy cập | Portfolio | 0 | 0 | Không tiêu credit trong mô hình |
| 10 lượt/ngày | Portfolio, 300 lượt | 0 | 0 | Tương tự |
| 50 lượt/ngày | Portfolio, 1.500 lượt | 8,775 | 228.150 | 11,40 tháng về toán học, bị chặn bởi ngày hết hạn |
| Bảo vệ 8 giờ liên tiếp | Demo Day, 2 vCPU và 4 GiB | 0 | 0 | 57.600 vCPU-s và 115.200 GiB-s, nếu hết grant cần 1,728 USD |
| 24/7, mỗi app một replica active | Demo Day, 720 giờ | 150,12 | 3.903.120 | Khoảng 20,3 ngày từ đầu tháng với grant còn nguyên |

Nếu giữ cấu hình nhỏ cả tháng ở giá active, 1 vCPU và 2 GiB tổng cộng tốn **72,36 USD** sau grant. Nếu cả hai replica Demo Day luôn đạt điều kiện idle, mức tham khảo 45,036 USD/tháng. Không dùng giá idle để cam kết chi phí. Trường hợp 1.000 lượt/tháng và 4,05 USD/tháng cho khoảng 24,7 tháng lý thuyết với 100 USD, không kéo dài thời hạn ưu đãi. Không cộng lại grant nhiều lần cho tháng vừa chạy Portfolio vừa tổ chức demo.

## Post-Student Deployment Strategy

### Chuyển đổi trước khi hết Student

Microsoft [cho phép nâng Azure for Students lên PAYG](https://learn.microsoft.com/en-us/azure/cost-management-billing/manage/upgrade-azure-subscription). [Điều kiện Student](https://azure.microsoft.com/en-us/pricing/offers/ms-azr-0170p) và [hướng dẫn khi bị vô hiệu hóa](https://learn.microsoft.com/en-us/azure/cost-management-billing/manage/azurestudents-subscription-disabled) yêu cầu liên hệ Azure Support trong trường hợp hết credit hoặc hết hạn. Không áp dụng máy móc quy trình dành cho Free Account hoặc Students Starter. Không có bảo đảm được giữ phần credit chưa dùng khi nâng sớm.

- [ ] Trước hạn 30 ngày hoặc khi còn 20% credit, xem Education Hub và Cost Management. Kiểm tra thời hạn email trường, quyền vào tenant, GitHub, Google Cloud và Supabase. Duy trì phương thức khôi phục tài khoản hợp lệ. Phân biệt quyền Owner tài nguyên và quyền billing.
- [ ] Mở yêu cầu Billing/Subscription Management nếu Portal không có đường nâng phù hợp. Xác nhận bằng văn bản việc nâng **trên subscription hiện hữu**, ngày hiệu lực, số dư, phương thức thanh toán, tenant, subscription ID, tài nguyên và khả năng giữ FQDN. Không tự tạo subscription mới để thay thế. Chỉ Owner chấp nhận điều khoản, xác minh danh tính và cấp phương thức thanh toán.
- [ ] Lưu cấu hình không bí mật, digest image, revision, provider, quota, biến môi trường theo tên, FQDN và danh sách redirect. Sao lưu Postgres và object Storage theo quyền vào nơi riêng bảo mật. Kiểm tra phục hồi trước thay đổi. Đặt min 0, tắt AI và dừng nhận job sau khi đã hoàn tất công việc.
- [ ] Nếu nâng tại chỗ, app, environment, cấu hình và FQDN **dự kiến giữ được khi các tài nguyên đó giữ nguyên**. Chưa thực hiện chuyển đổi. Microsoft không cam kết trong tài liệu trên rằng mọi tài khoản Students sẽ giữ nguyên ID, URL hay không gián đoạn. Nếu phải tạo lại môi trường, giả định URL thay đổi, kiểm lại OIDC, RBAC, secrets, site URL, callback, CORS và đường dẫn trên CV. Không dựa vào khả năng di chuyển liên subscription chưa được xác nhận.
- [ ] Sau chuyển đổi, xác minh quyền, quota, giá, grant dùng chung, budget, endpoint, TLS, đăng nhập, Guest, RLS, PDF, SSE và khôi phục. Khôi phục dịch vụ từ digest đã kiểm tra nếu cần. Supabase độc lập với Azure, dữ liệu đã đồng bộ vẫn phụ thuộc tình trạng Supabase và bản sao lưu. Dữ liệu tạm có thể mất. Nếu để Student bị vô hiệu hóa, site có thể ngừng phục vụ trước khi được hỗ trợ. Không dựa vào việc Azure giữ tài nguyên vô hạn.

### Sau thời gian dài không truy cập

[Chính sách Supabase Free](https://supabase.com/docs/guides/platform/free-project-pausing) xét hoạt động cơ sở dữ liệu trong 7 ngày. Xem trang đầu và dùng Guest có thể không tạo truy vấn Supabase. Theo hướng dẫn hiện hành, thời hạn khôi phục trong Studio là một năm từ khi pause. Không lấy thời hạn này thay cho backup. Theo dõi email thông báo và kiểm tra Dashboard trước buổi demo. Nếu bị pause, Owner chọn Resume project rồi xác minh Auth, RLS và tệp. Không dùng ping, cron hoặc monitor để tạo truy cập giả.

Nếu Supabase gián đoạn, giữ mẫu tĩnh và Guest từ seed công khai. Phiên có cookie cũ có thể lỗi vì cần Auth. Cung cấp nút mở mẫu độc lập hoặc hướng dẫn mở cửa sổ riêng tư. Không tự chuyển dữ liệu riêng sang Guest. Để hạn chế thao tác quản trị, giữ lịch nhắc cá nhân trước hạn, chỉ kiểm tra khi có cảnh báo hoặc trước khi gửi CV và demo. Rủi ro còn lại gồm thay đổi quyền email trường, OAuth đang Testing, credential mất hiệu lực, image bị xóa, digest thiếu, nguồn HNX đổi, hết quota và tab SSE mở lâu.

### Ngăn chi phí ngoài ý muốn

1. [Azure Budget](https://learn.microsoft.com/en-us/azure/cost-management-billing/costs/tutorial-acm-create-budgets) đề xuất 3 USD/tháng cho Portfolio, thông báo thực tế tại 30%, 70%, 100% và dự báo 100% nếu hỗ trợ. Theo dõi cả subscription và nhóm tài nguyên. Budget **chỉ cảnh báo**. Dữ liệu có thể trễ 8–24 giờ và ngân sách được đánh giá theo ngày. [Spending limit](https://learn.microsoft.com/en-us/azure/billing/billing-spending-limit) Student đang bật có thể vô hiệu hóa dịch vụ khi hết credit. Không coi đó là hạn mức tự chọn cho PAYG hay cho OpenAI.
2. Giữ max 1 cho mỗi app, tắt các endpoint thử, không tự prefetch API hoặc duy trì SSE sau terminal. Giới hạn gợi ý cho Guest là 30 request API/phút/IP, 3 thao tác đồ thị nặng/phút/IP và 2 stream đồng thời. Tách quota tệp tĩnh, PDF Range và sự kiện nối lại. Chỉ dùng địa chỉ client từ proxy tin cậy. Với tài khoản, thêm giới hạn theo owner. Hạn chế theo process bị đặt lại khi replica mất. Bot vẫn có thể đánh thức frontend. robots.txt không phải kiểm soát truy cập.
3. Đặt `FINTRACE_AI_ENABLED=0` và không cung cấp khóa OpenAI cho Portfolio. Tắt AI vẫn giữ Guest Demo. Demo có phép dùng AI mới đặt trần ứng dụng, ví dụ `FINTRACE_MONTHLY_USD=1`, `FINTRACE_QA_USD=0.05`, `FINTRACE_QA_DAILY=3`, `FINTRACE_DOCUMENT_LIMIT=2`, `FINTRACE_PDF_MB=20`, `FINTRACE_OCR_MONTHLY=10`, `DACNTT_OCR_CONCURRENCY=2`. Giữ kiểm tra reservation chung cho QA/OCR, giới hạn một job mỗi loại/tài khoản và đối soát lần chưa rõ phí. Kiểm chứng chặn cả endpoint resume. Ước lượng token và cap ứng dụng không phải cam kết về hóa đơn nhà cung cấp.
4. Nếu vượt dự toán, ưu tiên tắt tiếp nhận tác vụ mới, giữ nội dung tĩnh, drain backend rồi tắt truy cập động khi cần. Có thể nối cảnh báo với Action Group và automation có quyền tối thiểu sau khi đánh giá độ trễ, quyền và chi phí. Không tạo trong giai đoạn này. Không tự tắt container giữa lúc OCR hoặc coi min 0 là khóa ngăn bị đánh thức.
5. Với Pay-As-You-Go, **không có hard cap 0 USD trong thiết kế này**. Nếu Owner tuyệt đối không thể chấp nhận phí ngoài dự kiến, không duy trì endpoint PAYG công khai liên tục. Dùng Local khi cần và chỉ mở Azure trong khoảng đã kiểm soát sau khi được phép.

## Kế hoạch WEB-06B

### Bắt buộc trước khi công khai

| Vị trí dự kiến | Việc cần làm và cách nghiệm thu |
|---|---|
| `infra/aca/main.bicep` và tệp tham số mẫu mới | Một environment Consumption, hai app, logs none, ingress và probe tường minh, min/max theo profile. Đọc quota trước. Không mặc định tạo ACR, Log Analytics hoặc tài nguyên trả phí |
| `Dockerfile`, `scripts/docker_demo.py`, `.dockerignore` | Build backend Linux, giữ dependencies lock, chuẩn bị seed có version, xác minh hash. Chạy được trên ổ trống và sau restart. Chỉ dùng nguồn công khai đã cấp quyền, không snapshot volume cá nhân |
| `web/Dockerfile`, `web/next.config.ts`, `web/.dockerignore` | Truyền cấu hình public lúc build. Loại bỏ giả định DNS Compose `backend:8000` khi chạy ACA. Kiểm proxy SSE, Range, upload và timeout. Build Local hiện có phải tiếp tục dùng được |
| `.env.example`, `web/lib/account-server.ts`, `web/proxy.ts`, `web/app/auth/*` | Mẫu cấu hình tách hai môi trường, kiểm Host/Origin, cookie Secure, PKCE, callback lỗi và session cũ. Chỉ sửa logic nếu tích hợp thực cho thấy cần thiết |
| `web/app/page.tsx`, `web/app/chat/*`, `web/lib/api.ts` | Landing không đánh thức backend. Mẫu tĩnh, thông báo đang khởi động và retry GET có giới hạn. Kiểm tra trình duyệt bằng network log |
| `src/web_demo.py`, `src/api/cloud_auth.py`, `src/api/personal_workspace.py`, `src/api/document_jobs.py` | Tách health nhẹ, chặn tạo job dài khi min 0, giới hạn rate/concurrency, drain khi dừng, kiểm snapshot và recovery. Giữ nguyên Hybrid H, EO, EF-EG, OCR và phép tính |
| `.github/workflows/deploy-aca.yml` mới | Chạy thủ công qua environment có phê duyệt, chỉ từ SHA đã qua CI, OIDC cho Azure với quyền giới hạn, `GITHUB_TOKEN` quyền packages:write cho GHCR. Ghim SHA và digest, tránh hai lần deploy đồng thời |
| `tests/unit`, `web/tests` và runbook deployment | Test cấu hình, auth, guest, reconnect, restart, quota và tắt AI. Đo nhiều lần cold start và tiêu thụ sau khi scale về 0, rollback thử trước khi chia sẻ URL |

### Cấu hình và thứ tự triển khai đề xuất

1. Owner giao WEB-06B riêng. Xác minh provider, quota, policy, chi phí, quyền GHCR và quyền phân phối asset. Sau khi được phép, tạo môi trường, kiểm tra core, dựng backend chưa nhận việc và lấy FQDN nội bộ để cấu hình build Next. Đặt tên frontend ổn định. Xác định FQDN công khai trước khi bật đăng nhập.
2. Backend `FINTRACE_MODE=cloud`, `FINTRACE_PUBLIC_LIBRARY=/state/library`, `DACNTT_CACHE_DIR=/assets`, `WEB_ALLOWED_ORIGINS=https://<frontend-fqdn>`, `SUPABASE_URL` và `SUPABASE_PUBLISHABLE_KEY` của project hiện tại. `FINTRACE_SUPABASE_SECRET_KEY` là secret reference chỉ ở backend. `OPENAI_API_KEY` chỉ được cấp khi Owner cho phép. Không dùng nguyên file .env trong pipeline. Không bật log chứa cookie hoặc dữ liệu yêu cầu.
3. Next build và start với `NEXT_PUBLIC_FINTRACE_MODE=cloud`, `NEXT_PUBLIC_SUPABASE_URL` và `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. `BACKEND_URL` gắn vào rewrites lúc build. `FINTRACE_SITE_URL=https://<frontend-fqdn>` khi chạy, không có dấu / cuối. Không truyền server key vào build. Mỗi lần đổi endpoint nội bộ phải kiểm lại rewrites đã build.
4. Trong Supabase giữ private bucket `fintrace-documents` cho PDF và ZIP, RLS sáu bảng, policy Storage theo owner và RPC phía server. Không chạy lại migration WEB-05B. Sau khi được duyệt, đặt Site URL production và allowlist `https://<frontend-fqdn>/auth/callback`, giữ loopback nếu cần. [Google OAuth](https://supabase.com/docs/guides/auth/social-sign-in/auth-google) tiếp tục trả về `https://<project-ref>.supabase.co/auth/v1/callback`. Rà origin HTTPS, test users và trạng thái Audience. Owner thao tác bằng Chrome cá nhân khi cần.
5. [Probes](https://learn.microsoft.com/en-us/azure/container-apps/health-probes) ban đầu cho backend dùng HTTP `/api/health` cổng 8000, startup mỗi 5 giây tối đa 36 lần, readiness mỗi 5 giây, timeout 3 giây, 3 lần lỗi. Liveness TCP mỗi 30 giây, 3 lần lỗi. Frontend dùng TCP 3000 startup và HTTP đường nhẹ riêng cho readiness, không gọi backend hoặc Supabase. Health không được làm phát sinh yêu cầu AI hoặc đánh thức app khác. Bảo đảm health public không lộ cấu hình nội bộ.
6. [GitHub Actions](https://learn.microsoft.com/en-us/azure/container-apps/github-actions) chỉ triển khai sau preflight. Smoke theo thứ tự landing khi API ngủ, Guest 7 PDF và 5 replay, auth thật với tài khoản thử, cô lập hai người dùng, PDF đúng giới hạn, SSE nối lại, OCR fixture, restart mất cache, kiểm tra Supabase và scale-to-zero. Không cấp quota paid để thử mặc định.
7. [Rollback revision](https://learn.microsoft.com/en-us/azure/container-apps/revisions) giữ digest, tham số không bí mật, tham chiếu secret cũ còn hiệu lực. FE quay lại bản trước sau kiểm health. Backend dừng ghi, đợi job kết thúc và snapshot, dừng revision lỗi, phục hồi một bản tương thích với DB. Không rollback bằng xóa bucket, chạy lại schema hoặc mở hai writer. Nếu thay đổi không tương thích, giữ Guest với AI tắt và xử lý thủ công.

### Xử lý lỗi và việc có thể để sau

| Triệu chứng | Kiểm tra đầu tiên |
|---|---|
| Không tạo được environment | Chính sách vùng, đăng ký Microsoft.App, quota count, sau đó capacity. Không tăng quota mù |
| Landing chậm, API 502/503 | Pull GHCR, CPU, log startup, checksum và probe. Kiểm tra Next đang dùng FQDN đúng |
| Đăng nhập vòng lặp hoặc 403 | Hai callback, Site URL, Host/Origin, cookie Secure, Supabase có bị pause không |
| PDF 413, SSE ngắt, OCR dở | Kích thước từng lớp, timeout, seq, reservation và snapshot. Tránh gửi lại yêu cầu có phí |
| Có phí khi tưởng app ngủ | Xem replica theo thời gian, frontend prefetch, bot, SSE, tác vụ giám sát, revision cũ, grant đã được sử dụng và dịch vụ phụ |

Có thể để sau khi vận hành thử gồm cache lazy theo báo cáo, giảm thêm kích thước image, đo nhiều vùng và tự động hóa phản ứng ngân sách. Không thêm dịch vụ nền chỉ để chống cold start.

### Checkpoint

17/12/2026 ICT · Kiểm tra chỉ đọc bắt đầu 11:59, đo Docker 12:02–12:08, dọn container và image thử rồi tắt Docker Desktop. Nhánh `docs/dacntt-web-06a-readiness` từ `5a2d2da`. Trước khi làm không có diff tracked, hai script riêng nằm ngoài index. Không đổi runtime hay tài khoản. Dữ liệu đo, các phản hồi đã lược thông tin định danh và bảng chi phí nằm trong `artifacts/DACNTT-WEB-06A.zip`. Chi phí Azure và OpenAI của WEB-06A đều 0 USD. Bước tiếp theo là Owner quyết định cho phép xử lý provider và quota trong WEB-06B.
