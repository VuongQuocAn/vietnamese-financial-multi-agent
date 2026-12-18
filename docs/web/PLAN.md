# DACNTT · Kế hoạch phát triển web

Bản bàn giao ngày 18/12/2026 · Owner An VQ · Tech Lead ChatGPT · Triển khai Codex local

## 1. Đọc đầu tiên khi mở phiên

**[WEB-07A](WEB-07A.md) · DONE**. Tech Lead đã nghiệm thu WEB-07. [FinTrace v1.0.0](https://github.com/VuongQuocAn/vietnamese-financial-multi-agent/releases/tag/v1.0.0) · [Trang CV](https://wonderful-sand-0384b3900.4.azurestaticapps.net/) · [Chat](https://fintrace-web-my.lemonplant-258975de.malaysiawest.azurecontainerapps.io/chat). Production Malaysia West, frontend và trang tĩnh từ `a2422f5`, API WEB-06E giữ nguyên. Portfolio Mode 0–1, AI chỉ Owner.

**Mốc trước phát hành** · [WEB-06E](WEB-06E.md) · Runtime `cb95beb`, Malaysia West. Trang giới thiệu dùng Azure Static Web Apps Free.

**Mục tiêu** là đưa trợ lý hỏi đáp báo cáo tài chính tiếng Việt từ bản Docker local lên web có thể dùng thực tế. Người dùng cần lần được từ từng kết luận về phép tính và nguồn gốc. Điểm nhận diện là các tác nhân có chuyển động riêng và không gian EF-EG dạng đám mây neuron 3D.

**GITHUB-SYNC-02 · FinTrace trên main** tập hợp bốn Goal đã hoàn tất. Đọc [hướng dẫn chạy](../../README.md), [quyết định](DECISIONS.md), [checkpoint WEB-03](WEB-03.md) và [kiểm kê skill](skills-manifest.json). Khi tiếp quản, so SHA của `origin/main` với lần chạy [CI trên main](https://github.com/VuongQuocAn/vietnamese-financial-multi-agent/actions/workflows/ci.yml?query=branch%3Amain). Trạng thái CI gắn với từng commit.

**Đã hoàn thành [WEB-05B](WEB-05B.md)** trên nhánh tính năng sau [WEB-05A](WEB-05A.md). [GITHUB-SYNC-03](GITHUB-SYNC-03.md) tập hợp các mốc từ WEB-04 đến WEB-05B để phát hành trên main. Xác minh kết quả trên Actions theo SHA. Mục tiêu là đồ án tốt nghiệp và portfolio cá nhân để nhà tuyển dụng và giảng viên trải nghiệm FinTrace. Giữ quy mô demo, không mở rộng thành SaaS thương mại.

| ID | Phạm vi | Trạng thái | Phụ thuộc |
|---|---|---|---|
| [WEB-00](WEB-00.md) · `2d328cf` | Môi trường Codex, skill, kiểm thử và bàn giao | DONE | GITHUB-SYNC-01 · 2599384 |
| [WEB-01](WEB-01.md) · `3209e87` | Thiết kế, giao diện chung, bộ icon động | DONE | WEB-00 và mốc GitHub bên dưới |
| [WEB-02](WEB-02.md) · `4bda2ec` | Sơ đồ tác nhân, trả lời có thuyết minh, truy vết nguồn | DONE | WEB-01 |
| [WEB-03](WEB-03.md) · `fc82907` | EF-EG dạng đám mây neuron | DONE | WEB-01, sự kiện và liên kết nguồn của WEB-02 |
| GITHUB-SYNC-02 | Tích hợp FinTrace vào main, README, ảnh demo và CI | DONE | WEB-00 đến WEB-03 |
| WEB-04 | Trích xuất PDF và OCR Luna song song | DONE | GITHUB-SYNC-02 |
| WEB-04A | Sửa độ chính xác của trích dẫn | DONE | WEB-04 |
| [WEB-05A](WEB-05A.md) | Chuẩn bị dịch vụ cloud | DONE | WEB-04A và storage |
| [WEB-05B](WEB-05B.md) · `7c3bd4c` | Account & Personal Workspace | DONE | WEB-05A |
| [GITHUB-SYNC-03](GITHUB-SYNC-03.md) | [Phát hành 5a2d2da](https://github.com/VuongQuocAn/vietnamese-financial-multi-agent/actions/runs/49977626314) | DONE | WEB-05B |
| [WEB-05C](WEB-05C.md) | Admin Console, quyền AI, quota và ngân sách · local | DONE | GITHUB-SYNC-03 |
| WEB-06 | Free Public Demo Deployment | TODO | WEB-05C |
| [WEB-06A](WEB-06A.md) | Azure Container Apps Consumption, chi phí sau Student | DONE | GITHUB-SYNC-03 |
| [WEB-06B](WEB-06B.md) | Docker Cloud, Guest độc lập, ACA, GHCR và giám sát | REVIEW | WEB-06A, WEB-06A.1 và WEB-05C |
| [WEB-06C](WEB-06C.md) | Phát hành công khai Azure Container Apps | REVIEW | WEB-06B |
| [WEB-06D](WEB-06D.md) | AI riêng cho Owner, OCR theo trang và phục hồi trên Portfolio | REVIEW | WEB-06C |
| [WEB-06D.1](WEB-06D1.md) | Chẩn đoán OCR, phục hồi và hỏi đáp theo phạm vi đã đọc | DONE | WEB-06D |
| [WEB-06E](WEB-06E.md) | Truy cập nhanh, Guest tĩnh và xử lý PDF trong hội thoại | DONE | WEB-06D.1 |
| [WEB-07](WEB-07.md) | Audit trải nghiệm và hoàn thiện portfolio | DONE | WEB-06E |
| [WEB-07A](WEB-07A.md) | Phát hành FinTrace v1.0.0 | DONE | WEB-07 |

Lịch trên là kế hoạch. Chỉ thực thi Goal đang được giao. Tài liệu này không cấp quyền chi tiền, push, merge hoặc mở dịch vụ ra Internet.

## 2. Mốc kỹ thuật phải bảo toàn

- Repo [VuongQuocAn/vietnamese-financial-multi-agent](https://github.com/VuongQuocAn/vietnamese-financial-multi-agent). Mốc gốc [2599384](https://github.com/VuongQuocAn/vietnamese-financial-multi-agent/commit/2599384778715fc3a4ae09f9cc1181686093ae78). Khi tiếp tục, đối chiếu HEAD thực tế và thay đổi chưa commit. Không reset về mốc cũ.
- Hybrid H mặc định Web/API. Runner A qua DACNTT_WEB_RUNNER=langgraph, đồng thời mặc định CLI và benchmark cũ. H bị BLOCKED thì không tự gọi lại A. Giữ QA V2 độc lập trên nhánh nghiên cứu.
- H đạt 19/32 FULL so với A 16/32 trên đợt tích hợp, cùng 8/12 trên câu mới. Không dùng các số này để quảng cáo độ chính xác tổng quát. Chưa mở lại nghiên cứu QA.
- Bảo toàn Docker Compose, dữ liệu demo, 7 PDF, benchmark khóa, bản nộp khoa và các thay đổi local của Owner. Kiểm tra riêng tài nguyên chỉ tồn tại ở máy local. Không đưa khóa, tài liệu riêng hoặc log thô lên Git.
- Bản gốc có lịch sử SQLite, diễn giải tối đa bốn lượt phù hợp, chọn model, upload, SSE tiến trình, xem nhanh citation, công thức và Graph Explorer bằng Three.js. SSE tiến trình khác với streaming token. Phải kiểm lại hành vi thực tế khi bắt đầu.
- Điểm vào chính gồm web/app/page.tsx, web/app/globals.css, web/components/{flow,citation-preview,graph-explorer,graph-scene}.tsx, src/web_demo.py, src/api/{metadata_service,preflight_jobs,extraction_sessions}.py và compose.yaml.

## 3. Quy trình giữ tiến độ xuyên phiên

Sau khi đưa bản bàn giao vào repo, dùng docs/web/PLAN.md làm bản chính. Nếu đã có tài liệu kế hoạch, hợp nhất có chủ đích và giữ tiến độ mới hơn. Thêm một dòng chỉ đường vào AGENTS.md phù hợp nếu Owner giao cập nhật hướng dẫn repo. Không ghi đè quy tắc sẵn có.

1. Đầu phiên đọc AGENTS.md, bản chính, checkpoint gần nhất và git status. Đối chiếu branch, SHA, diff, test và tiến trình còn chạy. Nêu ngắn gọn Goal hiện hành và bước tiếp theo.
2. Sau từng mốc có kết quả, trước batch tốn phí và trước khi dừng, cập nhật bảng trạng thái và checkpoint trên đĩa. Ghi cả việc chưa commit. Nếu bị tắt đột ngột, đối chiếu file thật trước khi chạy lại.
3. Với nhiều nhánh song song, dùng docs/web/WEB-XX.md cho từng Goal. Chỉ người tích hợp cập nhật bảng tổng. Khi kết thúc Goal, lưu thay đổi tài liệu cùng đợt bàn giao code và ghi SHA triển khai trong báo cáo.
4. Khi đổi phạm vi, ghi ngày, quyết định, lý do và mục bị thay thế. Không tự thêm lại yêu cầu đã bỏ. Nếu thiếu quyền hoặc bị chặn, ghi rõ phần còn làm được và phần chưa kiểm.
5. Phiên ChatGPT mới đọc bản mới nhất trên GitHub nếu đã đồng bộ. Nếu code còn local, gửi checkpoint mới nhất kèm SHA và báo cáo hoặc ZIP liên quan. Không suy diễn tiến độ local từ main.

### Cách tiếp tục

Đọc hướng dẫn ở gốc, mục 1–3 tại đây, sau đó mở checkpoint WEB-XX đang được giao. Chỉ đọc tiêu chí của Goal đó, quyết định liên quan và module cần sửa. Tạo WEB-XX.md khi bắt đầu Goal. Dùng `dacntt-checkpoint` để cập nhật tại chỗ. Đối chiếu SHA bằng `git log -1 -- docs/web/WEB-00.md` cho lần bàn giao WEB-00. Ảnh và kết quả chi tiết ở gói bàn giao ngoài Git.

## 4. Phạm vi và điều kiện nghiệm thu

### WEB-00 · Môi trường kỹ thuật Codex

Kiểm kê, chọn và kiểm thử skill, khôi phục ngữ cảnh độc lập, kiểm workspace, review mã, thử thiết kế và trình duyệt. Bàn giao bằng commit local và ZIP. Chi phí API AI dự án bằng 0 USD. Không sửa runtime, làm prototype, nghiên cứu OCR, push hay merge.

### WEB-01 · Thiết kế sản phẩm và icon động

- Rà kỹ năng sẵn có, ưu tiên ui-ux-pro-max, frontend-design và Playwright nếu dùng được. Đọc nguồn và ghi rõ kỹ năng thực sự áp dụng. Nghiên cứu cách các sản phẩm AI, tài liệu và fintech tổ chức tác vụ.
- So sánh ba prototype chạy được trên cùng câu hỏi, câu trả lời và nguồn. Thử hướng chat tối giản, phân tích tài chính nhiều dữ liệu và workspace tập trung bằng chứng. Lưu ảnh, đánh giá độ dễ đọc số, số thao tác mở nguồn, tính riêng và mobile. Chọn phương án tốt nhất, ghi lý do.
- Xây design tokens, kiểu chữ tiếng Việt, sáng/tối, landing page, chat, thư viện tài liệu, điều hướng graph và panel bên phải thích ứng. Bảo toàn URL cũ hoặc chuyển hướng hợp lệ. Mobile phải mở lại được lịch sử và tạo phiên mới.
- Thiết kế icon riêng cho Coordinator, Evidence, Reasoning, Calculator, Verifier và đầu ra Final. Gợi ý quỹ đạo, quét node, mạng neuron, ký hiệu toán học, khiên và trang giấy. Có trạng thái chờ, làm việc, chuyển giao, thành công, sửa lại và lỗi. Hỗ trợ giảm chuyển động. WEB-01 làm bộ hình và trạng thái mẫu, WEB-02 nối đầy đủ sự kiện thật.
- Nghiệm thu bằng ảnh trước/sau ở 390, 768, 1366 và 1920 px, kiểm bàn phím, focus, số dài và tương phản. Chạy typecheck, lint, build, kiểm luồng chat, PDF, upload, lịch sử và graph. Không để nút giả hoạt động như chức năng thật.

### WEB-02 · Agent và bằng chứng tương tác

- Theo Owner, trạng thái gọn trong chat và sơ đồ động mở rộng với nhánh EO, phụ thuộc, recovery, phát lại lịch sử, chọn nút và camera. Tách quan hệ dự kiến khỏi sự kiện thực. Không hiện suy luận nội bộ.
- Ba mức trả lời gồm ngắn gọn, tiêu chuẩn mặc định có thuyết minh và chi tiết. Được sửa backend presentation, giữ nguyên raw Final, quyền phát hành, đơn vị và toán hạng. Tên nguồn ngắn, không lộ mã nội bộ, mở PDF trong chat.
- Nối icon vào SSE theo run và lượt thử. Không tự phát hoạt ảnh Calculator khi không có phép tính. Xử lý đổi phiên, mất kết nối, sự kiện lặp, lỗi, PARTIAL và BLOCKED. Tách phản hồi đã xác minh khỏi nội dung đang xử lý.
- Nhấn trích dẫn mở đúng báo cáo và trang. Chỉ highlight ô khi tọa độ thực sự đủ chính xác. Nếu chỉ biết bảng hoặc trang, ghi rõ mức định vị. Liên kết từng toán hạng với nguồn và công thức.
- Kiểm thử bằng replay SH, MH, NR nhiều đầu ra, BLOCKED và recovery. Xác nhận đổi lượt không lẫn nguồn, reconnect không gửi lại câu hỏi, sai số liệu không bị che bởi giao diện. Đánh giá riêng câu hỏi tiếp nối có sử dụng đại lượng đã xác minh.

### WEB-03 · EF-EG Neural Cloud 3D

- Owner yêu cầu mở được đồ thị toàn cảnh ngay, không bắt chọn từng trang. Universe View bao quát kho doanh nghiệp và báo cáo, Company View theo doanh nghiệp, Report View hiển thị toàn bộ cấu trúc báo cáo, Evidence View tới bằng chứng chi tiết.
- Neural Cloud 3D dùng progressive loading, level of detail, cluster-based visualization và reasoning path visualization dựa trên trace đã ghi. Đã tích hợp ở `101f896`. Xem [bàn giao](WEB-03.md).

- Giữ Three.js và API cũ, bổ sung truy vấn phân cấp `/api/cloud`. Tạo chiều sâu, cụm neuron, cạnh mảnh, ánh sáng có chọn lọc, camera chuyển tiêu điểm mượt và nhãn theo mức zoom. Giữ chế độ đọc bảng nguồn.
- Toàn cảnh gom nhóm doanh nghiệp và báo cáo. Khám phá cho phép mở rộng lân cận, lọc, chọn node và xem PDF. Chế độ theo câu hỏi chỉ tô sáng đường bằng chứng thực sự được ghi nhận. Phân biệt nhóm trình bày với quan hệ nghiệp vụ. Không tạo cạnh giả.
- Tải theo vùng và mức chi tiết, giới hạn số nhãn và đối tượng, tạm dừng khi tab ẩn. Có chế độ nhẹ và danh sách thay thế cho thiết bị yếu hoặc thiếu WebGL.
- Nghiệm thu bằng video thao tác, số node/cạnh thật được vẽ, thời gian tải, FPS và bộ nhớ trên thiết bị ghi rõ. Kiểm chuyển báo cáo, quay lại nguồn và giải phóng tài nguyên.

### WEB-04 · Tự động xử lý tài liệu

- Ưu tiên trích xuất trực tiếp khi văn bản, hình học và cấu trúc đủ tin cậy. Web chỉ dùng `gpt-6-luna` cho Vision với `OPENAI_API_KEY`. Không đối chứng hay chuyển provider. Bảo toàn dữ liệu cũ.
- Xử lý song song từng trang với giới hạn RPM, TPM, ngân sách, retry và checkpoint. Tự tạo bằng chứng, EF-EG, chỉ mục truy xuất và cập nhật Neural Cloud. Chỉ xác nhận metadata khi thiếu căn cứ. Theo dõi từ hội thoại và thư viện, đánh dấu nguồn theo mức định vị xác minh được.
- Đo thời gian đến khi hỏi được, so mức 1, 4, 8, 12 khi phù hợp. Đánh giá BBS 2025 theo vị trí 163 ô số, 7 dấu gạch, ghi chú và thuyết minh riêng. Trần API 1 USD gồm cả chi phí chưa xác nhận. Xem [checkpoint](WEB-04.md).

### WEB-04A · Trích dẫn số liệu

Đối chiếu chỉ tiêu, kỳ, đơn vị và giá trị với đúng nguồn đã cấp trước khi xác minh. Bảo toàn từng ý, proof và hai phiên upload. Xem [checkpoint](WEB-04A.md).

### WEB-05A · Chuẩn bị dịch vụ cloud

Đã xác minh Supabase Free, Google OAuth và phiên đăng nhập thực. Đã kiểm quyền Hugging Face, chưa thử ghi. Giữ Docker local độc lập. Xem [checkpoint](WEB-05A.md).

### WEB-05B · Account & Personal Workspace

Google PKCE, Guest, lịch sử cá nhân, PDF, OCR, EF-EG, phản hồi và quota đã được kiểm tra trên loopback với Supabase thật. Giữ Docker Local độc lập. Chưa deploy. Xem [bằng chứng và cách chạy](WEB-05B.md).

### WEB-05C · Quản trị FinTrace

[WEB-05C](WEB-05C.md) đã triển khai trên nhánh riêng và kiểm tra với Supabase Free. Owner điều khiển quyền và ngân sách qua `/admin`. Sau bàn giao chỉ Owner có quyền, AI trả phí tắt cả ở máy chủ và trong ứng dụng. Chưa phát hành lên main.

### WEB-06 · Free Public Demo Deployment

[WEB-06A](WEB-06A.md) đã đánh giá Azure Container Apps Consumption. Checkpoint WEB-06A.1 ghi nhận provider đã đăng ký và có quota môi trường. [WEB-06B](WEB-06B.md) chuẩn bị Docker và [hướng dẫn vận hành](../../infra/aca/README.md). [WEB-06C](WEB-06C.md) đã mở bản Guest tại East Asia. [WEB-06D](WEB-06D.md) chuyển cả hai ứng dụng sang [FinTrace Malaysia West](https://fintrace-web-my.lemonplant-258975de.malaysiawest.azurecontainerapps.io) sau khi xác nhận OpenAI từ chối East Asia. Giữ Guest Demo, Portfolio và quyền AI riêng cho Owner.

## 5. Bàn giao cuối mỗi Goal

Ghi kết quả theo tiêu chí, file đã sửa, lệnh đã chạy, ảnh hoặc video, kết quả test, chi phí, giới hạn và bước tiếp theo. Phân biệt replay với live, local với GitHub, đã viết code với đã kiểm thực tế. Chỉ ghi DONE khi phạm vi đã giao được nghiệm thu bằng bằng chứng. Mục chưa xong phải xuất hiện trong checkpoint.

**Để sau** — Dashboard tài chính, so sánh doanh nghiệp, xuất Excel/PDF và tính năng quản trị nâng cao. Chưa chốt tên thương hiệu, hosting hoặc ngân sách dịch vụ.

## 6. Prompt tiếp tục phiên Codex

> Đọc AGENTS.md, docs/web/PLAN.md và checkpoint của Goal đang được giao. Đối chiếu HEAD, diff, artifact và job còn chạy. Nêu trạng thái thực, tiếp tục từ bước chưa hoàn thành, giữ nguyên quyết định còn hiệu lực và cập nhật checkpoint sau từng mốc. Không chạy lại batch đã hoàn tất. Nếu đây là lần khởi tạo kế hoạch và chưa được giao triển khai, chỉ đồng bộ tài liệu và báo trạng thái.
