# WEB-03 · Khám phá EF-EG 3D

DONE · `feature/dacntt-web-03-neural-cloud` từ `4bda2ec842959a377ebc73281af31461045da3f4`. Đọc mốc cuối để tiếp tục. Bảo toàn hai script nghiên cứu riêng chưa track. Bằng chứng local ở `artifacts/DACNTT-WEB-03/`. Không chạy model, OCR hay benchmark. Chi phí API dự án 0 USD. Chưa push, merge hoặc triển khai.

### 13/12 09:35 ICT · Baseline và kiểm kê

Đã kiểm tra ancestry 2599384 → 2d328cf → 3209e87 → 55d5151 → 4bda2ec. Playwright tại screenshots/baseline và test-results/before.json xác nhận mục lục theo trang, lân cận hình quạt 106 draw calls trên SwiftShader. 41 bản corpus + 7 demo, 45 snapshot khác nhau. Đang đối chiếu bảng và cạnh. Chưa đo bản mới.

HEAD 4bda2ec · Chưa commit ngoài hai script riêng · M docs/web/DECISIONS.md, M docs/web/PLAN.md, ?? docs/web/WEB-03.md, ?? tests/unit/test_cloud.py

Tiếp theo — Thử ba bố cục và khóa giao tiếp giữa API, trình vẽ và lớp trích dẫn.

### 13/12 09:37 ICT · Nghiên cứu, prototype và chọn hướng

Đã xem hai khung hình demo Three.js drawrange trong Chromium và ba bản chạy tại work/studies. Chọn A với vị trí ổn định kiểu B và giãn nút cục bộ kiểu C. Giữ Three.js hiện có, shader GLSL, OrbitControls. Ba kiểm thử cloud.test.mjs qua sau khi thêm module. Kiểm kê inventory-census xác nhận 146.953 nút, 553.788 cạnh trên 45 snapshot. Chưa đo GPU vật lý.

HEAD 4bda2ec · Chưa commit ngoài hai script riêng · M docs/web/DECISIONS.md, M docs/web/PLAN.md, ?? docs/web/WEB-03.md, ?? src/api/cloud_index.py, ?? tests/unit/test_cloud.py, ?? web/lib/cloud.ts, ?? web/tests/cloud.test.mjs

Tiếp theo — Tích hợp renderer và kết nối dữ liệu theo phạm vi.

### 13/12 09:45 ICT · API, renderer, điều hướng và bằng chứng

API cloud và chỉ mục SQLite tạm qua 5 ca đầu. Lấy nút theo snapshot, trang, hash và pointer. ARM có nút bậc 1.137, kiểm kê ban đầu đối chiếu đủ 12 cửa sổ. Đã nối 4 cấp, nhóm dữ liệu, tìm kiếm, lân cận, PDF, overlay reading và điều khiển OrbitControls. TypeScript qua lần đầu. Chưa kiểm chứng trên trình duyệt sau tích hợp. Prototype có video, ghi số đo riêng tại prototypes/metrics.json.

HEAD 4bda2ec · Chưa commit ngoài hai script riêng · M docs/web/DECISIONS.md, M docs/web/PLAN.md, M src/web_demo.py, M web/components/graph-explorer.tsx, M web/components/graph-menu-link.tsx, M web/components/graph-scene.tsx, D web/components/report-outline.tsx, ?? docs/web/WEB-03.md, ?? src/api/cloud.py, ?? src/api/cloud_index.py, ?? tests/unit/test_cloud.py, ?? web/components/cloud-inspector.tsx, ?? web/components/use-cloud.ts, ?? web/lib/cloud-geometry.ts, ?? web/lib/cloud.ts, ?? web/tests/cloud.test.mjs

Tiếp theo — Hoàn thiện bộ lọc dữ kiện và soát bản build thật với seed replay.

### 13/12 10:00 ICT · Kiểm tra WebGL, hồi quy và giao diện

Đã sửa tên GLSL dự trữ, khôi phục dữ liệu khi tạo lại WebGL, đổi bố cục dọc, giảm payload bằng cách chỉ trả reading và khóa dẫn nguồn cần thiết. Không gắn xác minh cho legacy. Loại lần đo đầu do shader lỗi. Xác nhận lại WebGL mất và khôi phục bằng WEBGL_lose_context. Đã đối chiếu 699 chi tiết, 9 trích dẫn, 8 kết luận, 3 phép tính và 6 toán hạng. Hồi quy 12 nhóm đạt. Backend Compose cô lập Hybrid H, chi phí 0. Còn đo cuối và ghi hình.

HEAD 4bda2ec · Chưa commit ngoài hai script riêng · M docs/web/DECISIONS.md, M docs/web/PLAN.md, M src/web_demo.py, M web/app/graph/graph.css, M web/components/graph-explorer.tsx, M web/components/graph-menu-link.tsx, M web/components/graph-scene.tsx, D web/components/report-outline.tsx, M web/lib/api.ts, ?? docs/web/WEB-03.md, ?? src/api/cloud.py, ?? src/api/cloud_index.py, ?? tests/unit/test_cloud.py, ?? web/components/cloud-inspector.tsx, ?? web/components/use-cloud.ts, ?? web/lib/cloud-geometry.ts, ?? web/lib/cloud.ts, ?? web/tests/cloud.test.mjs

Tiếp theo — Kiểm tra lại cả 4 viewport, thao tác, bộ nhớ và tải mô phỏng trên bản đã sửa.

### 13/12 10:15 ICT · Hiệu năng và trình duyệt

Trên Chromium headless SwiftShader và index đã chuẩn bị, Toàn kho có 205 nút đại diện và 190 đường. Mốc vẽ đầu 515,3 ms, 3 draw calls. Ở BBS, tổng payload API giải nén 793,48 → 40,59 KiB. Mô phỏng 100 / 500 / 1.000 báo cáo đạt 46,6 / 44,9 / 46,8 FPS khi xoay. Không suy ra GPU vật lý. Bản cũ không vẽ 3D ở trang mặc định. Sau 100 vòng chỉ có một canvas, listener ổn định từ vòng 10, heap 9,045 → 10,090 MiB từ vòng 10 đến 100. Chưa kết luận độ ổn định dài hạn.

Qua 36 trạng thái hình ảnh trên 390, 768, 1366, 1920 ở hai giao diện, 8 nhóm kiểm tra phục hồi và 12 nhóm hồi quy. Đã kiểm phím, chọn trên canvas, pinch và zoom mô phỏng, mất và phục hồi WebGL, lỗi 409, yêu cầu cũ, PDF, replay, chuyển trích dẫn và quay về đúng lượt. Bằng chứng ở `test-results/`, `screenshots/`, `videos/` trong gói.

### 13/12 10:15 ICT · Rà soát độc lập

Đã rà source, ảnh, video và JSON gốc. Đã xử lý lỗi shader, thiếu nhãn sau phục hồi, query thiếu filing và nguy cơ gắn nhãn xác minh cho lượt legacy. BBS trang 7 khớp hai anchor riêng, đã đối chiếu 9 trích dẫn của 5 lượt lưu. Đoạn quay thật 132,2 giây 1080p gồm cả tab mở từ Chat và mô phỏng mobile. Khi màn hẹp, mở Chi tiết để xem đủ kết quả. Chưa thử 1.000 PDF thực hoặc live QA. Tìm kiếm toàn kho và PDF có thể chậm khi máy bận.

### 13/12 10:15 ICT · Xác minh cuối

HEAD triển khai `101f896a391530a125df96babeb66d869aa871e0`. 15 tệp +4.435/−2.434 gồm source và kiểm thử. Bỏ mục lục riêng cũ. Nhánh hiển thị, truy vấn, cache, fallback và đường lập luận nằm trong web và API riêng. Không thêm cờ cấu hình hay dependency runtime. Không thay Hybrid H, runner A, Gold, OCR, benchmark hoặc dữ liệu nghiên cứu.

47/47 Python, 12/12 Node, typecheck, lint, production build, git diff --check và Compose cô lập qua proxy, browser đạt. Ruff lint đạt. Ruff format đạt 3 tệp mới. Đối chiếu phần Ruff muốn thay ở `src/web_demo.py` giống hệt nền, giữ định dạng cũ ngoài phạm vi. Một cảnh báo LangGraph và cảnh báo Next bỏ lock ở thư mục cha. Không chạy GitHub Actions. Đã dừng các server thử và hạ project Compose riêng.

Trước commit bàn giao chỉ còn PLAN, DECISIONS, checkpoint này và hai script riêng. SHA bàn giao nằm trong `test-results/release.json` để tránh tự tham chiếu. Gói `artifacts/DACNTT-WEB-03.zip` gồm source.patch, tài liệu tiếng Việt và manifest SHA-256. Không còn hạng mục triển khai WEB-03 đang chờ. WEB-04 và WEB-05 chưa bắt đầu.

Tiếp theo — Owner xem `videos/walkthrough.webm` để quyết định giao WEB-04.
