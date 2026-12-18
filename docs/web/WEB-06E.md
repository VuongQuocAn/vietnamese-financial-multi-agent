# WEB-06E · Truy cập nhanh và xử lý PDF trong hội thoại

IN_PROGRESS · 18/12/2026. Gốc a410f3d, production trước thay đổi fcd7c9f, web 0000004 và API 0000005 tại Malaysia West. Đã đo từ 0/0 qua Azure ARM, FCP lạnh 26,96 giây, Guest sau click 37,95 giây. Một phép thử /api/health riêng trả HTTP 500 sau 46,09 giây. Log Next ghi nhận lỗi proxy socket hang up và ECONNRESET. Phép đo không tách được thời lượng kéo image.

## Quyết định

Dùng Azure Static Web Apps Free cho thư mục portfolio. Năm lượt mẫu rút gọn từ Guest công khai, ghi rõ không gọi AI. Trang chủ không gọi ACA. Sau thao tác mới thử GET health có giới hạn, không cookie, không heartbeat. Bản xem trước cho FCP 0,69 giây và 68 ms tới câu trả lời mẫu. Ở bước này ACA chưa có CORS cho health. Giữ nguyên Next, OAuth, cookie, upload và SSE tại Malaysia West, FastAPI nội bộ. Không đổi quyền hay hạn mức. Xem [quyết định](DECISIONS.md) và [quy trình ACA](../../infra/aca/README.md).

## Chat

Gộp phản hồi tại composer và thẻ tệp. Theo dõi byte gửi, sự kiện xử lý và tình trạng từng trang. Khi có câu hỏi, lưu cùng lượt đính kèm cuối và phạm vi tài liệu. Kiểm tra quyền và đặt hạn mức lúc nhận xử lý QA. Cần xác nhận riêng mỗi lượt dùng dữ liệu thiếu. Mất mạng trước khi tải xong tệp cuối có thể cần chọn lại tệp. Sau gián đoạn worker, kiểm tra trạng thái và tiếp tục có chủ đích. Không phát lại lượt có chi phí chưa rõ. Không có migration hay dịch vụ nền mới.

## Phát hành

Chỉ đưa năm tệp trong portfolio lên trang tĩnh bằng SWA CLI, kiểm tra đích Free và hostname. Token triển khai chỉ ở môi trường tiến trình con. Dùng workflow fintrace-images trên main, xác thực hai image private, khóa digest. Theo runbook Malaysia West, kiểm tra không có reservation, Isolate → Apply → Open. Giữ một writer, 0–1 replica. Khôi phục bằng cặp image từ lần phát hành 50203246580 sau khi kiểm tra trạng thái chờ, giữ dữ liệu và xác thực. Khi chỉ cần hoàn tác trang tĩnh, đổi liên kết về trang ACA hoặc phát hành lại thư mục đã kiểm chứng.

Tiếp theo kiểm tra bản phát hành thực tế trước khi chuyển liên kết CV. Bằng chứng phục vụ nghiệm thu lưu ngoài Git trong artifacts/DACNTT-WEB-06E.
