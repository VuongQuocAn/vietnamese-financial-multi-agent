# WEB-05C · Quản trị FinTrace

17/12/2026 · DONE trên `feature/dacntt-web-05c-admin-console`, nền `e204752`. Chưa push, merge hay triển khai. AI trả phí tắt ở cả deployment và cơ sở dữ liệu. Chi phí AI bổ sung 0 USD.

## Vận hành

Mở [FinTrace](http://127.0.0.1:3080/chat), đăng nhập Google bằng tài khoản Owner đã cấu hình, chọn ảnh tài khoản → **Quản trị FinTrace** hoặc mở [/admin](http://127.0.0.1:3080/admin). Dùng đúng host `127.0.0.1`. Docker Local chạy độc lập, không dùng chức năng quản trị Cloud.

- **Giảng viên hoặc nhà tuyển dụng** có thể xem Guest ngay. Nếu cần tương tác, vào **Mã mời → Tạo mã mời**. Chọn hạn mã và thời hạn quyền riêng. Ưu tiên QA trong 24 giờ, bỏ OCR nếu chỉ xem báo cáo có sẵn. Sao chép ngay và chuyển riêng. Người nhận đăng nhập → **Quyền truy cập AI → Nhập mã mời → Kích hoạt**. Thu hồi mã chưa dùng trong danh sách. Nếu đã dùng, thu hồi quyền của tài khoản.
- **Yêu cầu truy cập** hiển thị lời nhắn. Xét duyệt, chọn QA, OCR, 24 giờ, 7 ngày, 30 ngày hoặc không giới hạn và điều chỉnh quota. Người dùng xem kết quả trong tài khoản. Chuyển lại cửa sổ hoặc tải lại để cập nhật. Mỗi tài khoản chỉ có một yêu cầu chờ và cách hai lần gửi ít nhất 5 phút.
- **Người dùng** cho phép tìm, lọc, gia hạn, tạm khóa hoặc thu hồi. Thời hạn mới tính từ lúc lưu. Sau tạm khóa, chỉ Owner cấp lại. Sau khi hết hạn hoặc thu hồi, tài khoản vẫn đọc được lịch sử, có thể xin lại hoặc dùng một mã hợp lệ khác.
- **Phản hồi** chỉ hiển thị đánh giá và nội dung người dùng đã gửi. Xem theo thời gian, trạng thái, đánh dấu đã xử lý. Sửa góp ý sẽ mở lại trạng thái.
- **Ngân sách → Chỉnh cấu hình** lưu ngân sách USD, quota mặc định và công tắc. Muốn dùng AI thật phải chủ động cấu hình khóa riêng của backend, `FINTRACE_AI_ENABLED=1`, khởi động lại backend rồi bật AI và từng chức năng. Thao tác này có thể phát sinh phí. Cấp quyền không tự bật AI. Quota mặc định áp dụng cho Owner và lần cấp mới, không thay thế hạn mức đã cấp riêng.
- **Dừng AI khẩn cấp → Dừng ngay** khóa việc gửi lệnh mới. Trạng thái lưu trong DB. Cấu hình từ tab cũ bị từ chối, cần tải lại trước khi lưu. Lệnh đã gửi cho provider có thể vẫn tính phí. Muốn chỉ chặn người dùng ngoài Owner, dùng **Tạm dừng AI công khai**. Guest vẫn đọc demo.

## Ma trận phân quyền

| Khả năng | Guest | User | Được duyệt | Owner |
|---|---|---|---|---|
| 7 PDF công khai, 5 lượt trả lời mẫu, nguồn, phép tính, Replay, biểu đồ EF-EG | Có | Có | Có | Có |
| Hồ sơ, lịch sử, PDF riêng đã lưu, phản hồi cho lượt cá nhân | Không | Của mình | Của mình | Của mình |
| Xin quyền hoặc dùng mã một lần | Không | Có, trừ tạm khóa | Không | Không |
| QA trực tiếp | Không | Không | Khi được cấp QA | Theo cấu hình |
| Thêm PDF và OCR | Không | Không | Khi được cấp OCR | Theo cấu hình |
| Quản trị, ngân sách và thống kê toàn hệ thống | Không | Không | Không | Có |

PDF đọc được bằng bộ trích xuất cục bộ chỉ cần quyền tải lên và còn chỗ. Chuyển sang Vision cần thêm mọi điều kiện AI trả phí. Không phát quyền từ hồ sơ, địa chỉ email hay metadata Google.

## Quyết định kiến trúc

- Tái sử dụng phiên Supabase SSR, xác thực Auth ở FastAPI. Next kiểm tra `/api/access` trước khi mở Admin. FastAPI kiểm tra UUID đã xác thực và phân tách từng nhóm lệnh. RPC kiểm lại Owner trong PostgreSQL. Admin chỉ có danh bạ, số liệu, trạng thái và góp ý. Không có API quản trị để mở nội dung riêng, PDF hoặc trace.
- Mở rộng 6 bảng hiện có bằng cột `feedback.handled` cùng 5 bảng mới `ai_settings`, `ai_grants`, `ai_requests`, `ai_invites`, `ai_audit`. RLS đóng quyền truy cập trực tiếp của trình duyệt. Chỉ backend đặc quyền được gọi RPC. View danh bạ riêng chỉ chiếu trường cần thiết. Mã ngẫu nhiên 192 bit, chỉ lưu SHA-256, dùng một lần bằng UPDATE có điều kiện, không ghi mã vào URL hoặc audit.
- Một backend, một worker. Hạn mức theo phút trong bộ nhớ gồm 1.200 lượt Guest/địa chỉ kết nối, 1.500 lượt/tài khoản đã xác thực, 30 lượt ghi User hoặc 90 khi đã duyệt, 8 lần gửi quyền/mã. SSE chỉ tính lúc mở. Proxy có thể dùng chung địa chỉ cho nhiều Guest. Hạn mức ngắn hạn mất khi restart. Quota AI và khoản giữ trong DB vẫn còn.
- Mốc ngày/tháng theo UTC. Mặc định 5 QA/ngày, 30 trang OCR/tháng, 3 PDF, 20 MiB/PDF. Trần dung lượng backend `FINTRACE_PDF_MB` vẫn áp dụng. Mỗi tài khoản có tối đa một QA và một OCR đang giữ chỗ, một tác vụ cho mỗi loại.

| Ngân sách ước tính | Ngày | Tháng |
|---|---:|---:|
| Chung cho mọi người ngoài Owner | 0,20 | 2,00 |
| Owner | 0,30 | 3,00 |
| Tổng | 0,50 | 5,00 |

Owner và trần tổng là lựa chọn mặc định cho bản demo. Trần tháng còn chịu `FINTRACE_MONTHLY_USD`, mặc định 5 USD. Cảnh báo ở 80%. Kể cả Owner phải còn đủ ngân sách trong nhóm lẫn tổng.

PostgreSQL khóa giao dịch chung cho kiểm tra và giữ chỗ. Chi phí dùng Decimal và numeric. QA giữ tối đa `FINTRACE_QA_USD` (mặc định 0,05 USD) cho cả lượt. Gateway kiểm từng lần gửi, gồm điều phối, suy luận, xác minh, phục hồi và retry. OCR giữ trước cho toàn bộ trang cần Vision, 3 lần × 0,014 USD/trang. Với 0,20 USD còn nguyên chỉ đủ giữ tối đa 4 trang Vision mỗi đợt. Hạn mức trang theo tháng không bảo đảm xử lý được một PDF dài trong ngày.

Đối soát usage nhận được rồi giải phóng phần thừa. Khi timeout, phản hồi không đủ usage hoặc khởi động lại giữa chừng, giữ phần chưa xác định kể cả sang kỳ mới. Không tự phát lại yêu cầu chưa rõ phí. Hệ thống ngừng gửi tiếp nếu mất kết nối xác minh, mất quyền hoặc lượt qua ngày UTC. Kiểm tra mục **Ngân sách** và đối chiếu hóa đơn trước khi can thiệp. Chưa có đối soát tự động với hóa đơn OpenAI. Lịch sử quản trị hiển thị tối đa 200 bản ghi ưu tiên chi phí chưa rõ, biểu đồ và tổng lấy trực tiếp từ ledger. Đây là giới hạn ở ứng dụng, chi phí thực tế có thể khác.

## Supabase và rollback

Đã áp dụng `20261217055343_ai_access_control.sql` và `20261217060026_admin_stop_and_directory.sql` sau WEB-05B trên `fintrace-demo`. Không chạy lại. Owner được gắn ngoài migration sau khi đối chiếu duy nhất một UUID Auth có email đã xác minh, danh tính Google và hồ sơ tương ứng.

Với cài đặt mới, chạy các tệp trong `supabase/migrations` theo thứ tự. Xác minh UUID đích trong Auth qua kênh quản trị tin cậy rồi dùng SQL Editor với quyền quản trị. Thay placeholder bằng UUID đã đối chiếu. Phải cập nhật đúng một dòng. Không để UUID thật trong mã nguồn.

```sql
update public.ai_settings s set owner_id=u.id
from auth.users u
where s.singleton and s.owner_id is null
  and u.id = '<UUID_OWNER_DA_XAC_MINH>'::uuid
  and u.email_confirmed_at is not null and u.deleted_at is null
  and exists (select from auth.identities i where i.user_id=u.id and i.provider='google');
```

Khi cần quay về WEB-05B, tắt AI ở deployment, dừng backend và sao lưu các bảng quản trị với `feedback.handled`. Chạy hai tệp `supabase/rollback` theo thứ tự ngược trong cùng giao dịch, khôi phục source tương ứng và đồng bộ lịch sử migration trước khi triển khai lại. Rollback bỏ cấu hình, mã mời, quyền, audit và dấu đã xử lý. Giữ dữ liệu gốc, ledger, PDF và nội dung phản hồi. WEB-05B không có kiểm soát cấp quyền mới, tiếp tục tắt AI ở deployment.

## Xác minh và giới hạn

- 377 kiểm thử Python, 16 kiểm thử Node, Ruff check, TypeScript, ESLint và Next production build đạt. Docker Local và Guest đã mở 7 PDF, 5 lượt replay trong một phiên mẫu, trích dẫn, 3 chứng minh phép tính và đồ thị. Volume tạm và image thử đã dọn.
- Supabase thật dùng hai danh tính Auth tạm và PDF tổng hợp. Đã thử RLS, API, trình duyệt gửi yêu cầu, Owner thao tác qua backend/RPC với UUID đã xác minh, thu hồi trong phiên, tranh chấp ngân sách và mã, dừng khẩn cấp, phục hồi khoản giữ. Số tiền và lượt QA là dữ liệu kiểm thử. Đã dọn dữ liệu tạm. Không tự động đăng nhập Google của Owner.
- Playwright dùng giao diện thật với phiên và API mô phỏng cho các trạng thái quản trị, dùng câu trả lời phát lại. Kiểm tra sáng/tối, 390/768/1366/1920 px, focus và Escape. Video dùng mã giả. Agent Replay, PDF Viewer, phép tính và Neural Cloud dùng dữ liệu demo công khai. Không chạy benchmark hoặc gọi AI trả phí.
- Đã review độc lập và sửa các điểm ghi trong báo cáo bàn giao. Supabase Advisor báo INFO về RLS không có policy trên bảng chỉ dành cho server, và WARN về kiểm tra mật khẩu rò rỉ chưa bật. Giữ cấu hình Auth hiện tại.
- Đủ điều kiện chuyển sang **chuẩn bị WEB-06B** khi được giao riêng. Cần kiểm tra hostname OAuth, secret và vận hành một backend tại môi trường triển khai thực. Chưa chứng minh bằng hóa đơn thật, phiên Google Owner trên trình duyệt hoặc hạ tầng công khai.
