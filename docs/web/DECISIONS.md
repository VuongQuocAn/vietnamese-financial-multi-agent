# Quyết định DACNTT Web

## 12/12/2026 · WEB-00

- **Mốc tích hợp.** Owner chọn checkout main đã có lịch sử chứa `2599384778715fc3a4ae09f9cc1181686093ae78`. Checkout nghiên cứu cũ có nhiều thay đổi riêng và thiếu mốc này. Dùng `git merge-base --is-ancestor` để kiểm tra khi HEAD tiến lên. Không tạo bản sao hay tự đồng bộ các checkout.
- **Runner.** Theo GITHUB-SYNC-01, Web/API mặc định Hybrid H, A là lựa chọn tường minh qua `DACNTT_WEB_RUNNER=langgraph` và là mặc định CLI/benchmark cũ. Giữ BLOCKED để thấy thiếu bằng chứng. Không tự thử A. QA V2 vẫn ở `experiment/dacntt-qa-v2`. Số liệu ở PLAN mục 2 chỉ mô tả đợt tích hợp.
- **Phạm vi.** Roadmap web ở PLAN, từng Goal có một checkpoint, registry nghiên cứu vẫn ở planning. Owner cho phép tự kết luận WEB-00 và commit local. READY không mở WEB-01. Không đổi Compose, dữ liệu, bảy PDF, benchmark, bản nộp hoặc script riêng.
- **Skill.** Bốn quy trình riêng đặt trong `.agents/skills`. Skill công khai cài theo người dùng, khóa nguồn ở manifest để tránh đưa mã ngoài vào Git. Phiên thiếu skill vẫn đọc được checkpoint và hướng dẫn trực tiếp. Không đổi cấu hình quyền hay kích hoạt MCP để thử skill.
- **Kiểm thử.** Tách kho phiên tạm, chỉ đọc tài nguyên mẫu. Dùng Playwright với FastAPI TestClient cho GET khi không có backend HTTP. Đánh giá proxy, upload và SSE ở Goal có luồng tương ứng. Mẫu UI chỉ kiểm khả năng công cụ.
