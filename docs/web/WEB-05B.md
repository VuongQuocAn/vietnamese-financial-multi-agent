# WEB-05B · Tài khoản và không gian cá nhân

DONE · feature/dacntt-web-05b-personal-workspace · gốc 9711e82.

Implementation `7c3bd4c8b500203b1aa2887daf0451e56968521f`, 59 tệp, +5293/−359 gồm SQL, kiểm thử, giao diện và định dạng. Chạy trên loopback. Chưa push, merge hoặc triển khai.

## Cách chạy

### Local

Theo [README](../../README.md), dùng `docker compose up --build`, mở `http://127.0.0.1:3080`. Không cần Supabase. Đảm bảo cổng không trùng bản Cloud. Giữ `FINTRACE_MODE=local`, không cấu hình các biến Cloud trong file Docker. SQLite, thư viện mẫu và upload thuộc máy local, không có phân quyền.

### Cloud trên máy phát triển

1. Dùng Python 3.12 với `requirements.lock.txt` và `python -m pip install --no-deps -e .`, Node 24. Chạy từ gốc repo. Chuẩn bị dữ liệu mẫu trong một thư mục mới bằng `python scripts/docker_demo.py --prepare-public-library artifacts/fintrace-public`. Lệnh kiểm SHA của gói và bảy PDF theo `configs/web-library.json`. Không chỉ vào thư viện Local, thư mục cá nhân hoặc dữ liệu dự án nghiên cứu.
2. Đối chiếu `supabase/migrations/20261215074650_personal_workspace.sql`. FinTrace đã áp dụng bản này, không chạy lại. Project mới cần bucket private `fintrace-documents`, áp dụng migration đúng một lần và cấu hình Google provider. Xem [hướng dẫn Google với Supabase](https://supabase.com/docs/guides/auth/social-login/auth-google).
3. Google Auth Platform dùng Web application, Data Access gồm `openid`, `userinfo.email` và `userinfo.profile`. Authorized redirect URI là `https://<project-ref>.supabase.co/auth/v1/callback`. Trong Supabase đặt Site URL `http://127.0.0.1:3080` và redirect chính xác `http://127.0.0.1:3080/auth/callback`.
4. Ở terminal backend đặt `FINTRACE_MODE=cloud`, `FINTRACE_PUBLIC_LIBRARY=artifacts/fintrace-public/library`, `WEB_ALLOWED_ORIGINS=http://127.0.0.1:3080`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` và `FINTRACE_SUPABASE_SECRET_KEY` qua kho bí mật của máy. Chạy `python scripts/run_web_demo.py --host 127.0.0.1 --port 8000`. Lần đầu cần tải tài nguyên truy xuất. Có thể chỉ định `--assets` tới bộ tài nguyên đã xác minh như trong kiểm thử.
5. Terminal frontend riêng, không kế thừa secret backend. Tại `web` đặt `NEXT_PUBLIC_FINTRACE_MODE=cloud`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` và `FINTRACE_SITE_URL=http://127.0.0.1:3080`. Giữ các biến khi build và start. Chạy lần lượt `npm ci`, `npm run build`, `node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3080`. Đổi mode cần build lại Next.
6. Truy cập `/chat` để xem ví dụ. Đăng nhập trong Chrome cá nhân. Không đưa mã xác thực, mật khẩu hay khóa vào chat. Trong Cloud, AI chỉ bật nếu Owner cấp phép, cấu hình `OPENAI_API_KEY` riêng cho backend và đặt `FINTRACE_AI_ENABLED=1`. Phí theo cấu hình Cloud ở `.env.example`, độc lập tùy chọn `--budget` của Local. Không dùng khóa trong build Next.

## Dữ liệu và phạm vi

- Auth xác thực Google qua PKCE. Next giữ cookie HttpOnly và chuyển Bearer cho API cùng nguồn, từ chối ghi sai Origin. FastAPI xác minh issuer, audience, role, expiry, sub và gọi Auth getUser. Chỉ danh tính đã xác minh chọn workspace. Không tin ID từ frontend.
- Guest chỉ đọc 7 tài liệu, 5 lượt mẫu và tài nguyên demo công khai. POST mở graph chỉ trả liên kết. Sau đăng nhập có hồ sơ, tùy chọn, lịch sử tìm kiếm theo tiêu đề, đổi tên, xóa, tài liệu, bộ lọc thư viện, feedback và hạn mức. Giữ Agent Flow, Calculator, PDF và replay.
- Postgres lưu profiles, conversations, messages, documents, feedback và usage. Các lần xử lý, trạng thái trang và khóa liên kết nằm trong payload của documents. Tệp gốc lưu một lần trong bucket riêng theo owner và UUID tài liệu. ZIP snapshot chứa OCR hợp lệ, kết quả theo attempt, EF-EG và chỉ mục. Không lưu signed URL. Backend kiểm quyền rồi trả byte, xác minh SHA-256 khi cần tải lại PDF.
- Một backend, mỗi tài khoản một workspace tạm. Nạp danh sách hội thoại rồi tải lượt và replay theo phiên được chọn. Mốc sự kiện chống trùng sau restart. Hàng đợi dở được tạm dừng. Tác vụ có phí chưa rõ giữ chỗ, không retry mù. Cache nhàn rỗi được thu hồi sau khoảng 15 phút. Đóng backend bình thường để dọn thư mục tạm.
- Khi xóa, chặn nếu worker đang chạy, ghi ý định xóa trước khi gỡ object và metadata, dọn cache, tìm kiếm và liên kết. Giữ nội dung trả lời đã lưu và báo nguồn bị xóa. Không dùng hash để chia sẻ tài liệu riêng giữa tài khoản.
- Giới hạn Cloud mặc định gồm 5 QA/ngày, 3 PDF, 20 MiB/tệp, 50 trang OCR/tháng, một QA và một OCR cho từng tài khoản. Tháng và ngày theo UTC, hiển thị giờ địa phương. Ngân sách chung 5 USD/tháng, giữ tối đa 0,05 USD mỗi QA mặc định. Không cho phép Sol trong Cloud. Cấu hình này không cấp quyền chi tiêu.

## Checkpoint ngày 15/12/2026 (ICT)

- 14:45 · A. Đã kiểm tra checkout, lịch sử, gói WEB-05A và luồng từ Next đến FastAPI. SQLite, kho PDF, luồng SSE, hàng đợi và chỉ mục Neural Cloud đều dùng chung trong chế độ local. Cloud cần tách theo chủ sở hữu trước khi gọi pipeline. Giữ Hybrid H, Runner A, Luna và kiểm chứng nguồn. Không dùng dữ liệu local tùy ý để cấp cho khách.
- 14:49 · D. Đã áp dụng 20261215074650_personal_workspace trên Supabase của FinTrace. Sáu bảng bật RLS, ghi qua backend và đọc theo chủ sở hữu. Không chạy lại migration. Đang tích hợp xác thực trên giao diện chính và kiểm thử với hai danh tính cô lập. WEB-05A đã thử OAuth riêng. Chưa xác nhận đăng nhập trên giao diện mới.

Không push, merge, deploy hay mở WEB-06. Không thay đổi tài khoản Owner. Chi phí cloud cố định 0 USD. Ngân sách AI riêng cho kiểm thử tối đa 0,10 USD, mặc định tắt. Không đưa thông tin xác thực vào Git hoặc gói bàn giao.

- 14:56 · C/E. Tích hợp PKCE, proxy cùng nguồn và FastAPI xác minh với Supabase Auth. Kho cá nhân khôi phục từ Postgres và Storage. Mỗi tài khoản có SQLite, hàng đợi, EF-EG và chỉ mục tìm kiếm riêng trong thư mục tạm. Khách đọc bản phát hành công khai đã kiểm tra.
- 14:59 · F–J. Đã tích hợp lịch sử, PDF, cài đặt, phản hồi, kiểm soát ngân sách và giao diện. Hai tài khoản thử nghiệm upload cùng PDF có hai bản độc lập. Đã dọn sau kiểm thử.
- 15:01 · K. Owner báo đã thử Google trên FinTrace chính thành công trong Chrome cá nhân. SQL tổng hợp xác nhận một danh tính Google vừa đăng nhập, một hồ sơ, một hội thoại và không còn phiên hoạt động. Không cần đăng nhập lại. 90 kiểm tra Supabase thật đạt.
- 15:02 · M. Review độc lập đã phát hiện rủi ro trùng seq khi mở lại replay, giữ chỗ khi chờ OCR, resume từ uploaded, lưu dữ liệu thừa và xử lý xóa dở dang. Đã sửa backend, đang kiểm tra tích hợp và hoàn thiện UI. Docker Compose local chạy được với bộ mẫu gắn ngoại tuyến.

- 15:04 · K. Trích trang 7 BBS 2025 từ bộ demo thành PDF một trang. OCR Luna, xác nhận metadata, chỉ mục và Hybrid H thật trả doanh thu thuần 450.474.531.227 VND, đúng ô năm 2025. Citation là trang 1 của tệp trích. Lập lại backend từ Supabase, mở lại PDF, replay, feedback, citation, đồ thị. Không thêm lượt AI. Tổng theo usage và bảng giá trong code là 0,001682575 USD.
- 15:09 · L. Kiểm tra trực tiếp Chrome 1366, 1920, 768, 390 và 360 px, sáng và tối. Video khoảng 105 giây dùng phiên thử cô lập, chỉ hiện hộp thoại trước đăng nhập và trạng thái sau xác thực. Không quay đăng nhập Google. Sửa cuộn khi mở đánh giá tiêu cực, ảnh 08 ghi nhận bản mới hơn video.
- 15:14 · K/M. 365 kiểm thử Python, 16 Node, typecheck, ESLint, Ruff và build đạt. Kiểm tra bổ sung gồm 32 mục API qua proxy, 38 mục chuỗi QA, 17 mục trình duyệt và HTTP, 16 mục phản hồi, phục hồi và xóa. 4 kiểm tra vòng đời stream có mô phỏng. Không cộng dồn với unit test. BBS A/B replay khớp, kiểm tra C–G trên ledger và trang. Đã dọn danh tính thử, object và usage thử. Không xóa hồ sơ hoặc hội thoại Owner.
- 15:17 · K. Docker Compose local chạy từ volume mới, dùng bộ cache phát hành chỉ đọc, hai service healthy. Kiểm tra bản phát hành trước khi khởi tạo bảng pinned_sessions. Docker và Guest đều mở 7 PDF, 5 lượt replay, 3 Calculator proof. Dọn container, image và volume tạo riêng cho đợt này.
- 15:19 · Bàn giao. Mã và hướng dẫn có trong nhánh local. Gói `artifacts/DACNTT-WEB-05B.zip` chứa patch từ `9711e82`, kiểm thử, đánh giá độc lập, ảnh, video, chi phí, manifest và cách tái lập. Đối chiếu SHA thực tế khi tiếp quản.

## Hạn chế trước WEB-06

Dùng một backend duy nhất. Không chạy nhiều replica hoặc dùng nhiều seed cho cùng một project, vì chỉ backend đang giữ quyền ghi được phục hồi giữ chỗ. Cold start tải snapshot theo tài khoản, snapshot lớn hoặc hỏng có thể làm chậm hoặc chặn đồng bộ. PDF gốc chỉ tải khi cần. Sau crash bất thường có thể còn dữ liệu tạm trên đĩa, phải bảo vệ host và xử lý cache trước khi triển khai. Không bảo đảm hủy một request AI đã gửi. Phải đối soát lượt chưa rõ phí và phân biệt chi phí theo token với hóa đơn. Không kiểm thử tải công khai hay chất lượng trên toàn bộ dataset. SMTP công khai và hosting chưa được cấu hình. Chưa chạy CI từ xa.

**Bước tiếp theo dự kiến** là DACNTT-GITHUB-SYNC-03 khi Owner giao. Không tự đồng bộ hoặc bắt đầu WEB-06.
