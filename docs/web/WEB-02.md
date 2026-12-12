# DACNTT-WEB-02 · Sơ đồ, thuyết minh và nguồn

**DONE · 12/12/2026**. Nhánh `feature/dacntt-web-02-ai-experience` từ `3209e8738cf63deecef4150e9c5ee53cad2fe8a1`. Chỉ một checkout. Hai script riêng ngoài Git giữ nguyên. Chưa push, merge, deploy hoặc dùng API AI. WEB-03 chỉ cập nhật yêu cầu.

## Checkpoint

- **Khôi phục và audit.** Đối chiếu AGENTS, PLAN, DECISIONS, WEB-01, manifest, ảnh và video. raw Final của lượt so sánh có hai kết quả và chuỗi nguồn nội bộ. Web thật đã tự gọi compose khi đủ điều kiện. Replay cũ ghi thẳng result, không có presentation. Lời giải cũ chỉ so tập số trích dẫn, không đủ để làm nguồn dữ liệu thay cho claim.
- **Hợp đồng.** GET trả thêm reading ngoài result. Số trích dẫn 1-based tra mảng gốc theo từng lượt. Dùng verified_claims và proof đã phát hành, giữ quan hệ toán hạng nhiều nguồn. SSE seq toàn kho nên không coi khoảng trống là mất sự kiện. Lượt BBS có 21 sự kiện, hai EO chạy lần lượt, hai lần Calculator nằm giữa start và end của Verifier. Dựng lại trạng thái từ tiền tố sự kiện. Phân biệt đường dẫn dự kiến, quan sát và kết quả đã phát hành.
- **Khởi đầu · 21:42 ICT.** PLAN, DECISIONS, web/lib/api.ts và checkpoint chưa commit. Các phần backend presentation, viewer và hai mẫu đang làm riêng. Chưa kiểm thử tích hợp. Bằng chứng ở `artifacts/DACNTT-WEB-02/`, kho làm việc tạm trong work không đóng gói. Bước tiếp theo kiểm chứng adapter sự kiện và dựng sơ đồ.
- **Prototype.** A chia nhánh theo hướng đọc, B bố trí theo quỹ đạo. Chọn A với tín hiệu chuyển của B. Lưu HTML tương tác, 18 ảnh, hai video 1080p và so sánh trong thư mục bàn giao.
- **Sơ đồ.** Compact trong lượt đang chạy, mở rộng bằng dialog, pan/zoom/fit, điều hướng bước, nguồn, EO, đầu ra, vòng bổ sung và phát lại theo seq. Kiểm thử hợp nhất sự kiện, thiếu bước, lặp và từ chối đạt. 8 kiểm thử Python về observation và Hybrid đạt.
- **Trả lời.** GET trả reading, web dùng ngay bảng và phép tính xác định từ dữ liệu phát hành. POST /presentation vẫn có cho khách cần lời văn của mô hình. Bỏ tự soạn qua mô hình và polling. Audit 98 bản ghi lưu, giữ 103 kết luận, 35 phép tính, 59 toán hạng. Không đánh giá lại độ đúng tài chính.
- **Trích dẫn và PDF.** Liên kết số theo lượt, trỏ từng toán hạng, xem trước và mở trình đọc ngay trong chat. Chỉ tô ô trong dữ liệu OCR. PDF đến trang vì không có tọa độ. Kiểm tra riêng với fixture PDF đạt.
- **Tích hợp · 21:57 ICT.** Typecheck, lint, build, 8 kiểm thử Node đạt lần đầu sau khi bổ sung kiểu answer cho verified_claims. Chưa commit. Bước tiếp theo kiểm tra Chromium trên replay khóa API và PDF thật, sửa theo ảnh và kiểm tra lại.
- **Kiểm thử · 22:10 ICT.** 66 kiểm thử Python, 9 kiểm thử Node, typecheck, lint, build đạt. Chromium đã đối chiếu 21 bước thật trong replay, điều khiển, hover, từng ô OCR, trang 7 → 8 → 7 và trường hợp bỏ PDF. Kiểm tra phục hồi đa vòng, sự kiện trùng, kết nối lại, chuyển phiên và lỗi bằng fixture. Đã sửa mất bước khi mở nguồn, cạnh trùng, đích quay lại, toàn màn hình và huy hiệu lỗi. Compose trên loopback với image backend và cache đã ghim đạt qua cả HTTP và Chromium. Không đánh giá cài mới.
- **Review.** Reviewer độc lập xem code, ảnh, 15 ví dụ và video đầu. Phím phải làm mất tọa độ dọc. Đã sửa và kiểm tra lại bằng Chromium. Điều chỉnh cột số liệu màn hình hẹp. Strict replay H trên SH, MH, NR khớp cả 15 request ở mỗi phía. Đang kiểm tra video cuối và gói bàn giao.

- **Xác minh cuối.** Implementation `55d5151cd277452d9dbf4e5cb1181cc374c4b5bb`, 25 tệp +4.430/−1.401 gồm 2 tệp src +354/−17. Không thêm thư viện hay cờ cấu hình. Thêm quan sát theo đầu ra, đọc presentation và lựa chọn giao diện, bỏ nhánh tự gọi diễn giải và polling. Giữ API soạn lời tùy chọn. Đối chiếu 15 ví dụ, 39 lần đổi chế độ và 13 lần sao chép. Tám cấu hình Chromium 1366, 1920, 768 và 390 px ở cả hai theme. Video 1920 × 1080 dài 110,68 giây được kiểm tra lại sau sửa. Reviewer xác nhận đóng lỗi P2. Handoff SHA, tree và danh mục kiểm tra patch nằm trong `test-results/release.json` của ZIP. Git diff check đạt.

## Phạm vi nghiệm thu

Dùng dữ liệu đã lưu, fixture, strict replay và PDF demo. Không dùng mô hình live, benchmark 600 câu hoặc thiết bị di động thật. Độ trễ replay minh họa, chi phí API phát sinh 0 USD. Giữ nguyên các hạn chế trả lời gốc, gồm lượt chỉ có một kỳ dù hỏi hai kỳ và lượt dùng số dư cuối kỳ. Trạng thái đã duyệt của hệ thống không bảo đảm mọi câu đều đúng tài chính. Không tự sửa kết luận. Ảnh nguồn và PDF chỉ có khi tài liệu còn khả dụng.

Bàn giao ngoài Git tại `artifacts/DACNTT-WEB-02.zip`, gồm video, hai mẫu, ảnh, ví dụ đọc được, báo cáo, script, patch và manifest. Việc tiếp theo duy nhất là Owner xem bản demo. Không bắt đầu WEB-03.
