# WEB-06E · Truy cập nhanh và xử lý PDF trong hội thoại

**DONE · 18/12/2026.** [Trang dùng cho CV](https://wonderful-sand-0384b3900.4.azurestaticapps.net/) phục vụ nội dung tĩnh. [Chat, OAuth và tài liệu](https://fintrace-web-my.lemonplant-258975de.malaysiawest.azurecontainerapps.io/chat) vẫn chạy trên Azure Container Apps Malaysia West. Giữ hai địa chỉ để người xem truy cập được mẫu khi cả hai container ngủ. GitHub About và README dẫn về trang tĩnh.

## Hiệu năng

Chrome 1920 × 1080 chưa có cache. Azure ARM xác nhận 0 replica cho cả hai app trước và sau khi mở trang tĩnh ở cả ba lượt. FCP trùng LCP, CLS bằng 0 ở ba lượt mới. Mốc Chat là lúc có thể chọn hội thoại. Thời gian từ lần bấm đầu tiên có cả lúc người đo đọc mẫu rồi chuyển sang ứng dụng.

| Lượt | FCP trang chủ | Bấm → mẫu | Bấm → health 200 | Bấm → Chat |
|---|---:|---:|---:|---:|
| ACA lạnh trước thay đổi | 26,956 s | Chưa có | Không đo riêng | 37,95 s |
| ACA nóng trước thay đổi | 0,516 s | Chưa có | Không đo riêng | 0,92 s |
| CV lạnh 1 | 0,720 s | 0,130 s | 59,000 s | 62,432 s |
| CV lạnh 2 | 0,968 s | 0,319 s | 62,438 s | 64,417 s |
| CV lạnh 3 | 0,560 s | 0,110 s | 56,391 s | 58,381 s |

Ở phiên cũ phải đợi Next có replica ngay cả để nhận HTML. TTFB lạnh 26,48 s. Lượt chẩn đoán riêng với bản cũ nhận HTTP 500 từ health sau 46,09 s. Console Next có lỗi socket hang up và ECONNRESET, chưa xác định bên ngắt đầu tiên. Không đủ log để tách thời gian cấp phát, kéo image và từng thành phần khởi động. Bản mới giữ được nội dung trong lúc đợi. Không thấy HTTP 500 ở ba chu kỳ thử. Tổng thời gian tới Chat lạnh chưa giảm rõ, nhưng thời gian chờ trước khi đọc được nội dung giảm mạnh.

Năm câu trả lời mẫu rút gọn từ Guest công khai, có số trang và phép tính. Không gọi AI hay đưa PDF lên trang tĩnh. Chỉ thao tác mở mẫu hoặc ứng dụng mới gọi health, tối đa bốn lần trong 115 giây. Next chỉ cấp CORS cho đúng origin trên GET health. Không chuyển credential. Không dùng heartbeat, không đổi OAuth, hạn mức hoặc ingress API. Tiết kiệm nhất khi chỉ xem trang chủ. Với giả định một lượt độc lập dùng web 600 giây và API 540 giây, khoảng 187 lần đánh thức mỗi tháng nằm trong phần compute miễn phí nếu còn nguyên hạn mức chung. Không có cam kết chi phí bằng 0.

## PDF và QA

Một lượt production dùng bản trích một trang scan từ trang 7 báo cáo BBS 2025. Tệp và câu hỏi xuất hiện trong Chat, thẻ gửi vào DOM sau 9 ms, HTTP 201 sau 1,23 s. Mở chi tiết, chuyển hội thoại, quay lại và tải lại giữa OCR. Lỗi cấu trúc bảng ở lần đọc chuẩn phục hồi được bằng chế độ lưới. Backend ghi 154 nút, 450 liên kết, 38 dữ kiện và 4 đoạn. Người dùng có thể mở nhật ký những pha quá nhanh để quan sát.

Hệ thống tự chạy đúng một QA Hybrid H khi tài liệu đủ. Đối chiếu doanh thu thuần 450.474.531.227 đồng tại dòng 10 cột 2025 trong PDF Viewer. Trích dẫn là trang 1 của tệp trích. SSE có 9 sự kiện, nối lại sau sự kiện đầu khớp 8 sự kiện còn lại. Hai lần OCR và một QA GPT-6 Luna cộng 0,00300395 USD theo sổ usage, không còn giữ chỗ. Không gọi lại báo cáo 54 trang. Đã đối chiếu nguyên payload và đường dẫn snapshot cũ, còn đủ 54 trang xác minh. Owner xác nhận Google Login, Admin và reload. Phiên Owner thử riêng đã đăng xuất.

Lượt chờ lưu theo hội thoại và phạm vi tài liệu khi máy chủ nhận tệp cuối. Xác nhận dữ liệu thiếu theo từng câu hỏi. Kiểm tra quyền và đặt ngân sách tại lúc nhận QA. Không tự phát lại lượt có phí chưa rõ. Nếu kết nối đứt trước khi tệp cuối đến máy chủ, có thể cần chọn lại tệp. Sau gián đoạn tiến trình, OCR có thể cần tiếp tục thủ công. Không bảo đảm chạy liên tục sau khi đóng trình duyệt. Không thay thuật toán tài chính, không thêm migration hoặc worker thường trực.

## Phát hành và kiểm tra

- [Runtime cb95beb](https://github.com/VuongQuocAn/vietnamese-financial-multi-agent/commit/cb95bebf2512a92512908200c1f3015050b27e34) · [CI](https://github.com/VuongQuocAn/vietnamese-financial-multi-agent/actions/runs/50209768842) có 402 Python, 20 Node, Ruff, typecheck, ESLint, Next build. Hai Playwright Cloud dùng fixture. Kiểm thử local đi qua proxy với multipart 20 MiB. Kịch bản lỗi, thu hồi quyền, nhiều tab, cache, native, xử lý trên 240 giây và Partial dùng môi trường kiểm thử. Không coi đây là đánh giá chất lượng tài chính diện rộng.
- [GHCR private](https://github.com/VuongQuocAn/vietnamese-financial-multi-agent/actions/runs/50209769049) qua Docker Local và Cloud ở lần chạy thứ ba. Lần đầu backend Local thoát mã 1, lần hai hủy khi Goal tạm dừng. [Isolate](https://github.com/VuongQuocAn/vietnamese-financial-multi-agent/actions/runs/50212052713) → [Apply](https://github.com/VuongQuocAn/vietnamese-financial-multi-agent/actions/runs/50212246296) → [Open](https://github.com/VuongQuocAn/vietnamese-financial-multi-agent/actions/runs/50212584774). API nội bộ fintrace-api-my--0000006, web fintrace-web-my--0000005. Portfolio 0–1 replica, Owner Only.
- Để cập nhật bản tĩnh, kiểm tra đúng hostname và gói Free, phát hành riêng năm tệp của portfolio bằng SWA CLI, không đưa token vào mã hoặc log. Nếu có lỗi, trả liên kết về ACA hoặc phát hành lại bản tĩnh đã xác minh. Khôi phục ACA bằng cặp digest của [lần phát hành 50203246580](https://github.com/VuongQuocAn/vietnamese-financial-multi-agent/actions/runs/50203246580) sau cô lập và kiểm tra lượt đang chờ theo [runbook](../../infra/aca/README.md). Không tự khôi phục đè dữ liệu.
- Gói bàn giao cục bộ DACNTT-WEB-06E.zip có số đo, nhận xét độc lập, patch, ảnh, hai prototype và hai video production. Video mô phỏng trong Chat được ghi nhãn riêng.
