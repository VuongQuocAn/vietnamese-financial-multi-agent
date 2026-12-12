# DACNTT-WEB-01 · Sản phẩm và giao diện

**DONE · 12/12/2026** trên nhánh `feature/dacntt-web-01-product-design`. Mốc WEB-00 `2d328cf71cea07285d5750bb1f897cc29879a61c` vẫn ở main. Commit triển khai cuối `75277cafdbe60d6e44e4dbf41dc8831cf884f7fb`. Xem `git log -1 -- docs/web/WEB-01.md` để xác định commit bàn giao. Không còn thay đổi WEB-01 chờ commit sau khi ghi checkpoint. Hai script riêng của Owner ngoài Git giữ nguyên SHA-256. Không push, merge hoặc deploy.

## Nhật ký mốc

- **Baseline.** Dùng lại 9 PNG WEB-00. Next production cổng 3187, FastAPI 8000 kho tạm không khóa, 7 PDF demo. Qua HTTP mở 5 lượt BBS, trích dẫn, hai proof và graph tại 1920. Phép tính ở lượt 3 có route MH. Ảnh fixture-* mô phỏng UI, không phải QA live. 390 px không có nút tạo phiên nhìn thấy, thanh PDF lấn nội dung. Chat và tài liệu lệch màu, thông số token nổi ngang câu trả lời. SSE có cleanup nhưng kết quả đổi phiên có nguy cơ đến muộn.
- **Nghiên cứu.** CLI phát hiện 38 skill, gồm 4 ở repo. Truy vấn UX xác nhận Be Vietnam Pro, xử lý IME, focus và giảm chuyển động. Hai hướng OLED/Enterprise Gateway và Swiss Style được đối chiếu với ảnh sản phẩm. Không dùng kết quả tra cứu sai lĩnh vực cho tài liệu hoặc tài chính.
- **Chuẩn bị mẫu.** So sánh ba prototype cùng BBS 2025 trang 7, hoàn thiện đo baseline. Artifact dưới `artifacts/DACNTT-WEB-01/`. Tiếp theo chọn bố cục và triển khai design system. Còn kiểm thử trình duyệt, Docker, review, đóng gói. Chi phí 0 USD.
- **C–D.** Đã xem ba bản render và mobile. Chọn trục hội thoại A, số và phép tính B, tương tác tác nhân C. Xem decision.md trong ZIP. Bộ icon SVG và trạng thái TS đã qua 3 kiểm thử Node. Tiếp theo ghép landing và chat.
- **E–G.** Token dùng chung, font Be Vietnam Pro, FinTrace, SVG theo sự kiện, landing và chat đã ghép. Vòng 1 thấy composer rỗng trên mobile bị cao và nút về tin mới che giữa văn bản. Đã sửa cách đo và dời nút. Thêm đường tắt đến chứng minh từ lượt có phép tính.
- **H–J.** Thư viện dev mở 8 dòng, lọc bỏ dấu, chọn nhiều, mở PDF. Graph dev qua 12 tổ hợp vùng/kích thước. Tái hiện và sửa lỗi giữ highlight sau 503, thiếu WebGL2. Chưa thử mất context giữa phiên. Lần kiểm tra đầu có lỗi nullable progress và lint ref, đã sửa. Thay đổi web/ chưa commit. Bước tiếp theo kiểm tra production, replay, Docker và review trước khi đóng gói.
- **QA vòng 2.** Production trên 3187, FastAPI 8000, replay 8001. Kiểm bốn viewport, drawer và phím Tab. Lỗi scroll tự đóng preview, nút nhảy che nội dung và đổi phiên chậm đã được tái hiện. Sau sửa thử lại thành công cả khi HTTP 503 và POST trả muộn. Review độc lập chỉ ra thêm điều hướng nhiều PDF và mất lịch sử SSE khi giữ cùng lượt, đã sửa.
- **QA vòng 3.** Typecheck, lint, build, 3 tests Node, tải lên PDF trùng, đổi model, hai tệp vào chat, trước/sau trình duyệt, PDF trang 7, phép tính, SSE phát lại và Docker Compose cô lập 3191 đạt. Hai dịch vụ healthy. Trạng thái blocked, partial và technical_failure là mô phỏng UI. Còn tối ưu số liệu trong xem nhanh sau khi thấy phải cuộn ngang ở 1366. Tiếp theo quay walkthrough, xác minh lại và đóng gói.
- **Hoàn tất.** Mốc d1294ce ghép các khu vực. Mốc 4d46f6a hiển thị đủ hai năm ở xem nhanh. Hai mốc CSS cuối tách hàng tên tệp trên điện thoại, sửa độ ưu tiên CSS và kiểm lại bằng hình cùng vị trí DOM. Giữ mã nguồn trả lời và số liệu từ runtime. Không thêm dependency, cờ cấu hình, endpoint hoặc nhánh suy luận. Diff web từ WEB-00 gồm 36 tệp, +7.128/−3.427 dòng kể cả tái cấu trúc và CSS.

## Bằng chứng và giới hạn

- Gói `artifacts/DACNTT-WEB-01.zip` ngoài Git gồm patch từ WEB-00, tài liệu, 3 prototype độc lập, ảnh trước/sau, video và kiểm thử. Kiểm mục `test-results/release.json`, `manifest.sha256` và hướng dẫn `reproduce.md`. Không đưa kho tạm, log thô hoặc PDF vào gói.
- Typecheck, lint, build, 3 kiểm thử trạng thái, 9 chế độ Playwright và kiểm rủi ro graph đạt. Kiểm 390 × 844, 768 × 1024, 1366 × 768 và 1920 × 1080, focus và chuyển kích thước tới 360 px. Còn cảnh báo img, lockfile ngoài repo và Node đọc module TS khi test. Chưa kiểm WCAG đầy đủ, thiết bị thật, mất WebGL giữa phiên hoặc cài Compose từ máy trống.
- FastAPI thật qua Next và Docker dùng Hybrid H, không đổi A, QA V2, OCR hay EF-EG. Đọc 5 lượt, 2 nguồn, 2 phép tính BBS và PDF trang 7. POST câu hỏi mới không khóa trả 503. Luồng trả lời thành công dùng replay SSE 21 sự kiện. BLOCKED, PARTIAL, lỗi kỹ thuật và một số lỗi mạng là mô phỏng. Xác nhận metadata qua HTTP. Không gọi API AI, không chạy OCR mới, không đo accuracy. Chi phí dự án 0 USD.
- Trung vị 3 lượt chat trên Chromium local, JS đã giải mã 528 KiB, yêu cầu 33 → 29, CLS quan sát 0,272 → 0,004. JS thư viện tăng 18 KiB. Xem performance.md về điều kiện đo và giới hạn.

**Bước tiếp theo** — Chờ Owner giao WEB-02. Chưa bắt đầu Goal tiếp theo.
