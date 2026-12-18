# WEB-07A · Phát hành FinTrace v1.0.0

**IN_PROGRESS · 18/12/2026 20:40 ICT.** Checkout Web, nhánh `feature/dacntt-web-07-product-refinement` tại `4ee170d` trước bản sửa phát hành. Main và origin/main ở `39b501c`, chưa có tag v1.0.0. Tech Lead đã nghiệm thu WEB-07. Gói nội bộ dự kiến `artifacts/DACNTT-WEB-07A.zip`.

- **Preflight.** Malaysia West, frontend 0000005 và API 0000006 ở 0 replica, giới hạn 0–1. SWA Free khớp bốn tệp phục vụ tại main. Giữ backend cũ, xác minh 100% traffic trên revision hiện hành, phục hồi trang tĩnh từ Git và frontend theo digest khi cần. Push main chỉ chạy CI, workflow image và deploy riêng.
- **Regression.** Lần đầu 402 pytest. Thêm một ca concurrent upload với SQLite và hai payload khác nội dung. 403/403 đạt, 20 Node, Ruff, typecheck, lint, build, Docker Compose Local và Cloud, 10 Playwright, review độc lập. Kiểm bằng fixture tài khoản và thao tác Admin. OpenAI chưa phát sinh.
- **Phạm vi.** Khắc phục lọc tệp trùng metadata, phản hồi tới muộn và lối về trang chủ từ Guest. Hạn chế nhầm phiên bản CSS/JS trên SWA. Thêm tham số thủ công `frontend_only` vào workflow image. Không dùng deploy cả cặp API và web cho bản này. Không thay database, thuật toán hoặc hạn mức.

Tiếp theo kiểm CI trên main rồi phát hành frontend theo digest bất biến trước SWA. Chỉ tạo tag sau nghiệm thu production và scale-to-zero.
