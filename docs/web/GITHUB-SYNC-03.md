# DACNTT-GITHUB-SYNC-03 · FinTrace

17/12/2026 · ICT · REVIEW tại thời điểm tạo ứng viên. [README](../../README.md) hướng dẫn chạy Local và Cloud. Kiểm tra [Actions của main](https://github.com/VuongQuocAn/vietnamese-financial-multi-agent/actions/workflows/ci.yml?query=branch%3Amain) theo SHA và biên bản trong `artifacts/DACNTT-GITHUB-SYNC-03.zip` để xác định kết quả sau push.

- 11:23 · `feature/dacntt-web-05b-personal-workspace` ở `014d8a7`. Local main và remote cùng `de8b680`. Không có thay đổi tracked, hai script cá nhân nằm ngoài phạm vi. `git rev-list --left-right --count origin/main...HEAD` trả `0 7`. Giữ chuỗi lịch sử, chỉ tích hợp bằng fast-forward.
- WEB-04 · `ee35ffe` và `d33e7ea` cho native, OCR từng trang, cache và chỉ mục. WEB-04A · `e7145ee` cho trích dẫn đúng ô. `48c4f1d` cho kiểm kê bộ nhớ. WEB-05A · `9711e82` cho cấu hình. WEB-05B · `7c3bd4c` và `014d8a7` cho tài khoản, dữ liệu riêng và giới hạn.
- 11:29 · Review tĩnh bảy commit và `git diff --check` đạt. Bổ sung README, ảnh thực từ WEB-05B, cấu hình mẫu và quy tắc loại tệp riêng. Migration tạo policy, bucket cần được tạo riêng. Không đổi thuật toán, không cấp quyền AI, không triển khai. Đăng nhập Google thật và phục hồi Supabase tham chiếu [WEB-05B](WEB-05B.md).
- 11:31 · Ứng viên 3b9e1fb đạt 365 kiểm thử Python, Ruff lint và review tài liệu. Ruff format yêu cầu xuống dòng ở ba đoạn cũ trong eo_v2.py. Đã đối chiếu AST giống hệt và bổ sung nhắc kích hoạt môi trường Python. Chi phí AI đợt này 0 USD.
- 11:36 · `583c56f` đạt 365 kiểm thử Python, Ruff trên 30 tệp, 16 kiểm thử Node, TypeScript, lint và build Cloud. Bộ mẫu tải mới từ GitHub Releases và HNX đạt SHA-256. Guest mở 7 PDF, 5 lượt phát lại và 3 phép tính. Đã xem PDF và đồ thị trong Chrome, thay hai ảnh minh họa bằng ảnh từ bộ mẫu công khai. Không gọi Google, Supabase thật hay AI. Kiểm tra PKCE dừng ở URL chuyển hướng.

Kiểm chứng ứng viên trên bản xuất Git sạch. Dùng kiểm thử Python, Node, lint, build, Compose, Guest, replay, PDF, đồ thị và fixture. Ghi kết quả theo SHA trong gói bàn giao, tách bằng chứng cũ khỏi kiểm thử lần này. Chỉ chuyển sang phát hành khi các kiểm tra đạt. Không tự khởi động WEB-06A.
