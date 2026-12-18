# WEB-06D.1 · Phục hồi OCR theo trang

**Hoàn thành xác minh production ngày 18/12/2026.** Từ 78997a4, triển khai lần đầu cc67491 và sửa liên kết Neural Cloud ở fcd7c9f. [FinTrace Malaysia West](https://fintrace-web-my.lemonplant-258975de.malaysiawest.azurecontainerapps.io) chạy Portfolio, API nội bộ 0000005, web 0000004, 0–1 replica, OCR tối đa bốn trang cùng lúc. Owner Only. Không thay quyền, ngân sách, hosting hay cơ sở dữ liệu.

## Kết quả trên tài liệu thực

- So khớp SHA-256 tệp tải lên, tệp gốc và ID nội dung. Trước sửa 50/54 trang, 92 lượt có usage, 42 lỗi, 0,082578185 USD. Không có raw response cũ trong snapshot. Các kết luận sau dựa trên ảnh và tái hiện, không suy ngược từng lần gọi trước.
- Trang 13 lệch chiều do tách số thứ tự ra khỏi nhãn. Trang 21–22 có mã biểu trên phần thuyết minh. Trang 44 bị đánh dấu chưa chắc ở bảng có tiêu đề nhiều tầng. Cả bốn phản hồi chẩn đoán hợp lệ về JSON và không bị cắt. Kiểm lại ba trang không gọi thêm, đọc lại một lần trang 44. Không bỏ qua ô chưa rõ, không điền số thiếu.
- Reviewer độc lập đối chiếu 40 số tiền, hai dấu gạch và 40 khung trang 13, cấu trúc văn bản trang 21–22 và 15 ô số trang 44. Thiếu một dòng tên đơn vị trong thân OCR trang 13 nhưng có trong metadata. Hai mã tham chiếu thuyết minh gây cảnh báo định dạng. Trang 21, 22, 44 có nguồn đến trang, không cam kết khung từng ô.
- Xác nhận năm báo cáo theo bìa, phân biệt với năm ký. Đọc lại bản riêng và so hash trước chuyển snapshot. Sau chuyển, 54/54 trang sẵn sàng trên đúng tài liệu, 50 cache cũ khớp từng byte. Giữ nguyên PDF và bản trước. Chỉ mục có 1.117 dữ kiện, 4.668 nút, 10.512 cạnh, 286 đoạn truy xuất.
- Năm lượt QA live với Luna theo bản khóa từ PDF. Bốn lượt trả đúng giá trị hoặc nội dung, một lượt bị chặn do bước kiểm chứng không đối chiếu được mã nội bộ với tên nguồn. Câu so sánh hai trang chỉ ghi chênh lệch dương, chưa diễn đạt chiều so sánh bằng lời. Không sửa thuật toán QA hoặc hỏi lại. Kiểm lại ba proof. Sau khi về 0 replica và cập nhật revision, năm lượt vẫn giữ nguyên, 9/9 nguồn mở được đoạn trích và đúng nút Neural Cloud. Đã đăng xuất riêng phiên Owner tạm.
- Tăng thêm 0,019315275 USD OpenAI gồm 0,004911700 chẩn đoán, 0,001176300 phục hồi và 0,013227275 QA. Azure Budget ghi nhận 0 USD lúc kiểm tra và ActualCost chưa có dòng chi phí, có độ trễ.

## Kiểm soát và hồi quy

Giữ cache đã xác minh, ghi lỗi, dấu vân tay chiến lược và nguyên nhân đổi cách đọc. Chặn chiến lược nội dung lặp, trang chưa rõ phí và xung đột. Partial Ready cần chọn chủ động. Chỉ lập chỉ mục phần đã xác minh, giữ số trang và phạm vi theo từng phiên bản. Kiểm lại trên bản sao thật 50 → 51 → 54 qua ba lần khởi tạo, không gọi Vision. Kiểm tra QA thiếu phạm vi bằng fixture. Không tự công bố bản thiếu lên tài khoản Owner.

[CI runtime](https://github.com/VuongQuocAn/vietnamese-financial-multi-agent/actions/runs/50203246629) qua 391 kiểm thử Python, 20 kiểm thử Node, lint, kiểm kiểu và build. [Docker Local, Cloud và private GHCR](https://github.com/VuongQuocAn/vietnamese-financial-multi-agent/actions/runs/50203246580) đạt. BBS replay 24 cache, kiểm lại citation WEB-04A, RLS, Guest, Admin, PDF, replay, SSE và trình duyệt desktop/mobile. [Cô lập](https://github.com/VuongQuocAn/vietnamese-financial-multi-agent/actions/runs/50204210951) → [áp dụng](https://github.com/VuongQuocAn/vietnamese-financial-multi-agent/actions/runs/50204363879) → [mở HTTPS](https://github.com/VuongQuocAn/vietnamese-financial-multi-agent/actions/runs/50204725043).

Rollback theo [runbook](../../infra/aca/README.md). Khi chỉ lỗi hiển thị, dùng lại cặp digest từ [bản cc67491](https://github.com/VuongQuocAn/vietnamese-financial-multi-agent/actions/runs/50200848321) sau cô lập và kiểm tra drain. Không đổi snapshot khi quay lui ứng dụng. Bản trước phục hồi được giữ riêng, không tự chuyển vì có thể ảnh hưởng lịch sử đã ghim. Bàn giao cục bộ DACNTT-WEB-06D1.zip chỉ có bằng chứng đã loại thông tin riêng.
