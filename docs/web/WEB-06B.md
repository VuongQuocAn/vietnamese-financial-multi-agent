# WEB-06B · Chuẩn bị triển khai FinTrace

17/12/2026 ICT · REVIEW · **CONDITIONAL READY**. Đã kiểm tra trên Docker Desktop và Supabase Free. Chưa triển khai Azure. Chi phí Azure và OpenAI phát sinh trong task đều 0 USD.

## Phạm vi đã xác minh

Nhánh `feature/dacntt-web-06b-deployment-preparation` dựa trên `97933ee`, gồm WEB-05C, `e204752` và `5a2d2da`. GitHub main quan sát ở `65faa10` có cập nhật README riêng. Giữ cả hai lịch sử lúc tích hợp sau này. Checkpoint WEB-06A.1 vẫn là file local của Owner. Chưa push, merge, publish image, tạo identity, bật workflow hoặc thay đổi OAuth.

| Chỉ tiêu | Trước | WEB-06B |
|---|---:|---:|
| Dung lượng Docker web / API | 2,00 GB / 649 MB | 419 MB / 1,13 GB |
| Dung lượng nội dung nén web / API | 570,87 / 152,02 MB | 103,27 / 371,11 MB |
| Ghi thêm vào ổ API | 1,11 GB | 802 MB |
| Demo Day, từ ổ trống đến API sẵn sàng | 84,4 s ở 06A, đo lại 89,41 s | 11,91 s |
| Demo Day, đọc được 5 lượt mẫu / restart đến ready | 89,59 / 4,95 s | 12,24 / 6,08 s |
| Portfolio, API sẵn sàng / đọc được 5 lượt / restart | restart 10,8 s ở 06A | 15,77 / 16,08 / 10,31 s |
| Portfolio, web khởi động / restart | 4,92 / 5,00 s | 5,83 / 3,69 s |
| Trang chủ, FCP / LCP / CLS | 156 ms / 636 ms / 0,0014 | 480 ms / 480 ms / 0,0045 |
| API và Auth tự gọi lúc mở trang chủ | 0 API, 1 Auth | 0 |

Đo một lần với baseline và trung vị ba lần với mỗi cấu hình mới, ba lượt Chrome mỗi bản cho trang chủ. Cùng máy, giới hạn CPU/RAM theo profile, image đã có ở máy, có tác vụ khác dùng CPU. Đã quan sát web cold, FCP và API warm Demo Day chậm hơn. Không suy ra độ trễ ở Azure hoặc thời gian pull từ các số trên. Bảng chi tiết, RAM, CPU, từng lần đo và video trong gói bàn giao.

### Vì sao thay đổi

- [Next standalone](https://nextjs.org/docs/app/api-reference/config/next-config-js/output) chạy bằng node không đặc quyền. Chỉ mang standalone, public và static sang tầng chạy. Giữ các ranh giới tải PDF và đồ thị theo nhu cầu. Không lấy Admin hoặc phiên người dùng khi vào trang chủ. Kiểm tra phiên khi mở workspace hoặc người dùng chủ động đăng nhập.
- API Cloud UID 10001 chứa gói truy vấn, model, snapshot và thư viện công khai đã kiểm SHA. Dữ liệu lấy từ nguồn đã định trong bước build. Ràng buộc quyền phân phối áp dụng cả với PDF hiển thị qua web. Chỉ dùng GHCR private sau rà soát của Owner. Local giữ dependency đầy đủ và volume riêng. Giữ nguyên logic Hybrid H, Calculator, Verifier, EF-EG và OCR.
- Tại baseline, chuẩn bị gói truy vấn mất 30,76 s, seed và 7 PDF thêm 54,62 s. Cloud đọc gói cục bộ, vẫn giải nén và kiểm tính toàn vẹn. Không tải GitHub hoặc HNX khi khởi động. Model và chỉ mục truy xuất nạp khi cần. Ở bài thử Docker chặn toàn bộ mạng, EF-EG hoàn thành sau 10,26 s từ lần truy vấn đồ thị đầu tiên.
- Process có cổng TCP, web trả `/readyz`, API trả `ready` qua `/api/health` và Guest đọc được các mẫu là các mốc riêng. Giao diện chờ có giới hạn 60 s, chỉ tự thử lại GET. Không gắn nhãn AI sẵn sàng theo health. AI cần DemoDay, khóa máy chủ, quyền, cờ Admin, kiểm tra ngân sách và giữ chỗ hợp lệ.

## Quyền, tác vụ và giới hạn

Khi Auth lỗi, giữ cookie nếu chưa xác định hết phiên. Chỉ dùng kho công khai khi chọn xem mẫu. Proxy bỏ cookie và Authorization, chặn ghi ngoại trừ POST dựng đồ thị chỉ đọc. FastAPI kiểm tra độc lập. Cloud cấu hình sai phải dừng. Khách không có đường gọi AI trả phí. Giới hạn mỗi phút theo worker là 1.200 cho Guest theo địa chỉ kết nối, 1.500 cho tài khoản, 8 thao tác truy cập và 30 hoặc 90 lần ghi tùy quyền. Nhiều khách có thể chung địa chỉ proxy. Bộ đếm mất khi restart, không chặn được mọi bot hoặc chi phí đánh thức app.

Portfolio đặt `FINTRACE_JOBS_ENABLED=0` và `FINTRACE_AI_ENABLED=0`. DemoDay bật job với một replica luôn chạy và vẫn tắt AI mặc định. OCR trả ID sau khi lưu trạng thái, chạy tách khỏi request. Gián đoạn yêu cầu xem lại trạng thái và tiếp tục chủ động. Không tự gửi lại trang hoặc QA khi phí chưa xác định. Giữ reservation để đối soát. SSE cá nhân có heartbeat, luân phiên kết nối ở 180 s và dùng Last-Event-ID. Xem [giới hạn ingress ACA](https://learn.microsoft.com/en-us/azure/container-apps/ingress-overview). Một replica vẫn có thể bị thay thế. Dừng nhận việc và chờ hoàn tất trước đổi profile.

## Nghiệm thu và điều kiện phát hành

- 380 Python, 16 Node, Ruff, typecheck, ESLint, build, Local Compose, Cloud Docker, Bicep, Actionlint và mô phỏng vòng đời PowerShell đạt. Hai và ba khách đồng thời đọc PDF Range, SSE và đồ thị. Xem ảnh ở 1920, 1366, 768, 390 px. Admin UI dùng dữ liệu giả lập. Guest vào `/admin` thực bị chuyển về `/chat`.
- FastAPI xử lý PDF tổng hợp 20 MiB, từ chối thêm 1 byte. Mô phỏng Luna hai luồng 247,29 s, refresh sau 241 s giữ ID. Thử ngắt socket SSE, phát tiếp phần còn lại và mở lại lịch sử. Có kiểm tra khôi phục bằng dữ liệu mô phỏng sau gián đoạn, chưa thử mất máy giữa cuộc gọi có tính phí.
- Tài khoản Supabase tạm đã kiểm tra cách ly và khôi phục hội thoại khi tạo lại ứng dụng với ổ trống. SQL thực kiểm quyền, mã mời, thu hồi, hết hạn, budget, settlement và Emergency Stop trong giao dịch rollback. Đã dọn tài khoản thử, còn một tài khoản và AI tắt. Mất Auth 403, 503, timeout, mất kết nối được mô phỏng. Không pause dự án thật.
- Hai vùng East Asia và Malaysia West còn quota môi trường 0 dùng / 1 giới hạn tại lần đọc. Cần kiểm tiếp năng lực cấp phát, cores, pull GHCR private, OIDC, DNS nội bộ, TLS, health, PKCE bằng Chrome cá nhân, RLS/Storage, Range, SSE, tải lên, scale 0 và chi phí trên Azure. Chưa đo SLA, hóa đơn hay chất lượng mô hình.
- 100 lượt rời nhau, mỗi lượt cả hai app Portfolio hoạt động 600 s gồm chờ và idle, dùng khoảng 60.000 vCPU-s và 120.000 GiB-s. Khoảng 300 lượt theo giả định này chạm [hạn mức compute miễn phí](https://azure.microsoft.com/en-us/pricing/details/container-apps/) nếu không dùng chung và còn trong ngưỡng request. Kiểm tra thêm egress, registry, Supabase và Actions. Budget Azure gửi cảnh báo, không bảo đảm hóa đơn 0 USD.

**Bước tiếp theo duy nhất** là Owner và Tech Lead duyệt [điều kiện WEB-06C, chuyển profile và rollback](../../infra/aca/README.md) trước khi cho phép tích hợp và triển khai.
