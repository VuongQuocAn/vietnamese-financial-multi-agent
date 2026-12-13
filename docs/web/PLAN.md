# DACNTT · Kế hoạch phát triển web

Bản bàn giao ngày 13/12/2026 · Owner An VQ · Tech Lead ChatGPT · Triển khai Codex local

## 1. Đọc đầu tiên khi mở phiên

**Mục tiêu** là đưa trợ lý hỏi đáp báo cáo tài chính tiếng Việt từ bản Docker local lên web có thể dùng thực tế. Người dùng cần lần được từ từng kết luận về phép tính và nguồn gốc. Điểm nhận diện là các tác nhân có chuyển động riêng và không gian EF-EG dạng đám mây neuron 3D.

**GITHUB-SYNC-02 · FinTrace trên main** tập hợp bốn Goal đã hoàn tất. Đọc [hướng dẫn chạy](../../README.md), [quyết định](DECISIONS.md), [checkpoint WEB-03](WEB-03.md) và [kiểm kê skill](skills-manifest.json). Khi tiếp quản, so SHA của `origin/main` với lần chạy [CI trên main](https://github.com/VuongQuocAn/vietnamese-financial-multi-agent/actions/workflows/ci.yml?query=branch%3Amain). Trạng thái CI gắn với từng commit.

**Goal tiếp theo** là WEB-04, chưa triển khai. Chỉ bắt đầu khi Owner giao việc. Dịch vụ vẫn chạy cục bộ.

| ID | Phạm vi | Trạng thái | Phụ thuộc |
|---|---|---|---|
| [WEB-00](WEB-00.md) · `2d328cf` | Môi trường Codex, skill, kiểm thử và bàn giao | DONE | GITHUB-SYNC-01 · 2599384 |
| [WEB-01](WEB-01.md) · `3209e87` | Thiết kế, giao diện chung, bộ icon động | DONE | WEB-00 và mốc GitHub bên dưới |
| [WEB-02](WEB-02.md) · `4bda2ec` | Sơ đồ tác nhân, trả lời có thuyết minh, truy vết nguồn | DONE | WEB-01 |
| [WEB-03](WEB-03.md) · `fc82907` | EF-EG dạng đám mây neuron | DONE | WEB-01, sự kiện và liên kết nguồn của WEB-02 |
| GITHUB-SYNC-02 | Tích hợp FinTrace vào main, README, ảnh demo và CI | DONE | WEB-00 đến WEB-03 |
| WEB-04 | OCR Luna song song và đối chứng Gemini | TODO | GITHUB-SYNC-02 và yêu cầu mới của Owner |
| WEB-05 | Tài khoản, dữ liệu nhiều người dùng và triển khai | TODO | Kiểm tích hợp các luồng đã chọn để phát hành |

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

### WEB-04 · OCR song song

- Tách provider OCR khỏi model QA. Giữ Gemini hoạt động trong lúc thử gpt-6-luna nhận ảnh. Bắt đầu một ảnh mỗi request, nhiều trang độc lập chạy đồng thời. Tôn trọng thứ tự phụ thuộc giữa nhận diện, trích xuất, kiểm tra và lập chỉ mục.
- Đo tuần tự và mức 4 request đồng thời, tăng lên 8 hoặc 12 nếu hạn mức, ngân sách và kết quả cho phép. Điều phối RPM/TPM, timeout, retry có giới hạn, checkpoint từng trang và ghép đúng thứ tự. Không ghi trùng hoặc tính phí lại trang đã hoàn tất khi resume nếu cache còn hợp lệ.
- Hiển thị thumbnail, tiến độ thực, lỗi từng trang và thao tác thử lại. Không tự chuyển tài liệu sang provider khác khi chưa có chính sách cho phép.
- Đối chứng BBS 2025, kiểm lại bộ tham chiếu 24 trang, 163 ô số và 7 dấu gạch trước khi dùng. Đo sai số theo ô, dấu, đơn vị, kỳ, hàng/cột, thời gian toàn báo cáo, tỷ lệ lỗi và chi phí. Khóa tiêu chí trước khi chạy. Chỉ đề xuất đổi mặc định khi có số liệu. Chưa có ngân sách live riêng cho Goal này.

### WEB-05 · Triển khai nhiều người dùng

- Thiết kế đăng nhập, chế độ khách giới hạn, quyền sở hữu theo tài khoản và cách ly session, PDF, graph, cache, SSE, lịch sử và ngân sách. Không công khai bản local dùng chung dữ liệu.
- Đánh giá PostgreSQL, lưu trữ file, hàng đợi bền vững, worker, giới hạn đồng thời và chi phí. Đo RAM, CPU, dung lượng và thời gian khởi động LocalE5/index trước khi chọn hosting.
- Kiểm thử hai tài khoản và khách, giới hạn chi phí, restart, backup/restore, tải đồng thời, HTTPS, monitoring và rollback. Chạy staging trước. Chỉ triển khai công khai khi được Owner cho phép.

## 5. Bàn giao cuối mỗi Goal

Ghi kết quả theo tiêu chí, file đã sửa, lệnh đã chạy, ảnh hoặc video, kết quả test, chi phí, giới hạn và bước tiếp theo. Phân biệt replay với live, local với GitHub, đã viết code với đã kiểm thực tế. Chỉ ghi DONE khi phạm vi đã giao được nghiệm thu bằng bằng chứng. Mục chưa xong phải xuất hiện trong checkpoint.

**Để sau** — Dashboard tài chính, so sánh doanh nghiệp, xuất Excel/PDF và tính năng quản trị nâng cao. Chưa chốt tên thương hiệu, hosting hoặc ngân sách dịch vụ.

## 6. Prompt tiếp tục phiên Codex

> Đọc AGENTS.md, docs/web/PLAN.md và checkpoint của Goal đang được giao. Đối chiếu HEAD, diff, artifact và job còn chạy. Nêu trạng thái thực, tiếp tục từ bước chưa hoàn thành, giữ nguyên quyết định còn hiệu lực và cập nhật checkpoint sau từng mốc. Không chạy lại batch đã hoàn tất. Nếu đây là lần khởi tạo kế hoạch và chưa được giao triển khai, chỉ đồng bộ tài liệu và báo trạng thái.
