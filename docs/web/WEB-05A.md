# DACNTT-WEB-05A · Chuẩn bị dịch vụ cloud

**DONE · READY cho WEB-05B · 15/12/2026 08:32 ICT**. Nhánh `chore/dacntt-web-05a-cloud-setup` từ `48c4f1d`, kế thừa `e7145ee`. Lấy SHA bàn giao bằng `git log -1 -- docs/web/WEB-05A.md`. Mốc main GitHub khi kiểm tra là `de8b680`. Thay đổi chỉ ở ba tài liệu. Hai script riêng của Owner vẫn chưa track, giữ nguyên hash. Không thay đổi runtime, dữ liệu nghiên cứu hay volume. Không push, merge, deploy hoặc gọi AI. Chi phí 0 USD.

## Mốc đã xác minh

- **08:09–08:12 · A/B.** Codex App xác thực được Supabase, GitHub và Hugging Face. Có một tổ chức Supabase Free. Tạo đúng một `fintrace-demo` ở Singapore, giá 0 USD/tháng. PostgreSQL 17.12 trả lời truy vấn. Kiểm ghi, policy và RLS trên bảng tạm rồi rollback. Đọc được lịch sử migration trống. Không tạo bảng nghiệp vụ.
- **08:18 · B/C.** Tạo bucket `fintrace-documents` và xác nhận private, chưa có object. Auth health, settings và Storage hoạt động qua HTTP từ checkout. Đọc lại Site URL `http://127.0.0.1:3080` và đúng một redirect `http://127.0.0.1:3080/auth/callback`. Google trả về `<project-url>/auth/v1/callback` của Supabase trước khi chuyển tiếp về local.
- **08:22 · C–F.** Google từ chối trình duyệt tự động. Đã chuyển sang Chrome cá nhân của Owner với `gcloud auth login --no-launch-browser`. CLI xác nhận tài khoản, tạo đúng một project FinTrace với `--no-enable-cloud-apis`, ACTIVE và billing tắt. Hugging Face CLI và plugin nhận cùng tài khoản Free. Hai Space công khai đọc được. Không thử ghi hoặc deploy. [Docker Space mới](https://huggingface.co/docs/hub/spaces-overview) cần gói trả phí dù CPU Basic miễn phí theo giờ. Để WEB-06 chọn phương án khác hoặc đánh giá lại khi điều kiện đổi.
- **08:30–08:32 · C/G.** Auth báo Google enabled. HTTP 302 đến Google đúng callback với phạm vi danh tính cơ bản. Owner thử qua Chrome cá nhân. SDK Supabase JS xác nhận phiên qua PKCE và getUser, sau đó signOut cục bộ. SQL xác nhận có danh tính Google đã đăng nhập và không còn phiên Google hoạt động. Cả hai tiến trình thử đã đóng. Không có route đăng nhập trong ứng dụng chính.

## Tiếp quản

1. Dùng plugin Supabase của App tìm đúng tên dự án, xác minh tổ chức và URL trước khi thao tác. Plugin thấy nhiều dự án. Dùng apply_migration sau khi duyệt SQL và kiểm lịch sử. Không đưa credential quản trị vào runtime. Không mặc định CLI Codex có cùng plugin. Không cần cài thêm Supabase CLI hoặc MCP riêng ở bước này.
2. Dùng gcloud ở `%LOCALAPPDATA%\FinTrace\google-cloud-sdk\bin\gcloud.cmd` cùng `CLOUDSDK_CONFIG=%LOCALAPPDATA%\FinTrace\gcloud-config`. Đọc lại project đang chọn và billing trước khi thay đổi. Owner quản lý Google Auth Platform qua Chrome cá nhân. Client secret chỉ ở kênh quản trị, không đưa vào Git. Dùng `hf auth whoami` và `gh auth status` để kiểm lại phiên CLI khi cần.
3. Gói `artifacts/DACNTT-WEB-05A.zip` có ma trận quyền, đề xuất, giới hạn, kiểm thử và patch. Docker Compose config đạt, daemon tắt. Chưa kiểm chính sách dữ liệu nhiều người, upload/download bucket, gửi SMTP ngoài nhóm hoặc quyền ghi Spaces. Không dùng smoke để kết luận chất lượng QA.

## Thiết kế đề xuất cho WEB-05B

Google PKCE và Guest chỉ đọc dữ liệu demo, email công khai chờ SMTP. Tách profiles theo auth.users, hội thoại, PDF, attempts, trang, proof, phản hồi và chi phí theo owner. Xác minh phiên ở FastAPI, RLS và đường dẫn riêng cho Storage. Cô lập Neural Cloud, truy xuất, SSE và cache. Giữ Hybrid H, Runner A, Luna, citation, kiểm chi phí và Docker local không bắt buộc dịch vụ cloud. Chi tiết trong `web-05b-proposal.md` của gói.

Tiếp theo là Owner xem xét giao WEB-05B. Chưa bắt đầu bước triển khai.
