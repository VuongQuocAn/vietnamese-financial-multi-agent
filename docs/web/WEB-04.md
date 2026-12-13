# DACNTT-WEB-04 · Tự động xử lý tài liệu

**DONE · 13/12/2026 · feature/dacntt-web-04-parallel-ocr**. Mã triển khai `ee35ffed9ccee2e44b7864bf993734b31ba74cd4`, gốc `de8b6808c48377d2d58b1796420b025d9355ee48`. HEAD bàn giao là commit tài liệu kế sau mốc triển khai. Xem `test-results/release.json` trong `artifacts/DACNTT-WEB-04.zip` để đối chiếu SHA đầy đủ.

Upload mới dùng PDFium tại máy hoặc GPT-6 Luna. Một khóa OpenAI cho Vision và QA OpenAI. Bốn worker theo mặc định. BBS 2025 lên Ready sau 170,34 giây từ tạo tài liệu, có gián đoạn thủ công. Chi phí toàn nhiệm vụ 0,035628275 USD, không còn lượt đang chạy hoặc chưa xác nhận. Không cần gọi lại khi resume. PDF trang 7 có vùng ô, các trang thiếu tọa độ dùng nguồn ở mức trang và bảng trích xuất. Mở PDF trung vị 4,156 xuống 1,281 giây trên ba lượt cùng môi trường.

Mốc cuối đã kiểm tra ma trận độc lập 18/18, Docker, trình duyệt, chi phí và hai phiên bằng chứng. Phạm vi 163 ô số và 7 dấu gạch đạt. Các giới hạn ở trang 24, thuyết minh và trích dẫn câu hỏi trực tiếp còn hiệu lực. Xem `extraction-quality.md` và `independent-review.md` trong ZIP. Không đẩy nhánh lên GitHub, không nhập main, không triển khai dịch vụ. Bước tiếp theo dành cho Owner là xem xét nghiệm thu bản web local. WEB-05 chưa bắt đầu.

## Nhật ký

IN_PROGRESS · 13/12/2026 11:40 ICT · `feature/dacntt-web-04-parallel-ocr` · HEAD gốc `de8b6808c48377d2d58b1796420b025d9355ee48`. Một checkout web. Hai script riêng của Owner chưa track, giữ nguyên. Thay đổi tài liệu local chưa commit.

Đã xác minh main và mốc khởi đầu. Đang kiểm tra pipeline và API. Dự kiến trích xuất trực tiếp và Vision từng trang bằng `gpt-6-luna`. Chưa chạy OCR, QA hay kiểm thử mới. Chi phí và dự phòng 0 USD, còn 1 USD. Không có request đang chạy. Artifact ở `artifacts/DACNTT-WEB-04/`. Không chạy lại trang đã xong. Trước khi resume kiểm tra Git, sổ chi phí, tiến trình, cache và trạng thái thực tế.

Tiếp theo kiểm tra giá và quyền truy cập model, chốt hợp đồng trang và job.

### 11:49 ICT · Trước thử Vision

Đã kiểm tra giá chuẩn ở [OpenAI](https://developers.openai.com/api/docs/models/gpt-6-luna), quyền model HTTP 200. 8 test adapter và 1 test metadata đạt. Sổ phí bền vững tại live/documents-store/ocr-costs.sqlite3 dưới thư mục artifact. Chưa chi. Thử duy nhất trang bìa BCC 2025 demo đã kiểm tra SHA, PNG 150 dpi, high, 10.000 token ra, dự phòng 0,008 USD. Không có lô khác. Tiêu chí BBS giữ cố định theo M2-09, sai vị trí không tính đúng, chấm 163 số và 7 dấu gạch, 6 ô thuyết minh riêng.

### 11:55 ICT · Trước BBS 2025

BCC 2025 trang bìa demo đã xác minh SHA. Luna live 1 request, 3.227 token vào, 230 ra, 4,016 s, 0,0005183 USD đã biết. Không có lệnh chờ. Scheduler thử ngoại tuyến 2/2 đạt, gồm gián đoạn, tài liệu trùng và hoàn thành khác thứ tự. Frontend build đạt. API tạm 8000, web 3101, dữ liệu mới live, sổ phí trong live/documents-store. Trần OCR của sổ này 0,85 USD đã bao gồm BCC, QA tách tối đa 0,05 USD. Giữ phần còn lại dự phòng. Chưa chạy QA.

Tiếp theo upload bằng Chrome đúng PDF công khai có hash M2-09, chưa có tài liệu trong thư viện. Xử lý 4 trang đồng thời, 150 dpi, recovery 200 dpi. Đọc progress.jsonl, live-id.txt, sổ phí và trạng thái API trước khi tiếp tục, không phát lại upload đã nhận.

### 11:57 ICT · Sau lô BBS

Upload live thành công. 23/24 trang hợp lệ, 24 request BBS gồm một recovery trang 9. Trang 24 gặp PermissionError trước khi gửi, xác nhận không có request trang đó trong sổ, không có cache. Tổng đã biết 0,023541875 USD kể cả BCC. Không có request đang chạy. Video upload lưu tại footage, script lỗi đọc tên sau khi đóng tệp. Tiếp theo chỉ thử lại trang 24 từ giao diện, theo dõi việc tạo chỉ mục và điều tra lỗi khóa tệp.

### 12:00 ICT · BBS v1 sẵn sàng

Sau khi thử riêng trang 24, 23 trang lấy cache. 24 trang Luna, 0 native. BBS từ tạo tài liệu đến ready 170,34 giây gồm thời gian điều tra lỗi tệp. Pha thao tác 67,58 + 47,49 giây. Tự nhận diện, tạo EF-EG, truy xuất và Cloud (42 mục). 26 request OCR tính cả BCC, 85.945 token vào, 27.447 ra, tổng 0,024464675 USD, không còn dự phòng đang chạy. Bốn bảng chính khớp giá trị 163/163, dấu gạch 7/7, còn nhãn ký tự lẫn bảng chữ cái trang 6, thiếu form trang 9, nghi vấn dấu trang 24. Đánh giá sâu hơn trước bàn giao.

Tiếp theo một câu hỏi thật qua Hybrid H trên tài liệu đã ghim, gpt-4o-mini theo cấu hình QA, trần 0,05 USD. Kiểm tra qa-id.txt và sổ QA trước khi tiếp tục. Không gửi lại nếu đã có lượt.

### 12:05 ICT · Đối chiếu QA

Hybrid H mới trả đúng 450.474.531.227 VND, trích dẫn tiêu đề trang 21 chưa phải bằng chứng mức ô. QA dừng ở 0,001271850 USD, không có lượt đang chạy. Tiếp theo kiểm tra luồng khác cần phép tính hai kỳ trên B02 và kiểm chứng tọa độ trực tiếp, cùng trần cũ. Xem qa2-id.txt và API trước khi gửi. Không yêu cầu tính lại QA đã hoàn thành.

### 12:09 ICT · Trước phục hồi có mục tiêu

QA 2 trả 94.967.158.941 đồng, dẫn đúng hai ô dòng 3 B02 trên PDF trang 7. Tổng QA 0,003882600 USD. OCR 0,024464675 USD. 0 đang chạy. Kiểm tra trước bằng quy tắc dùng chung phát hiện đúng ba trang có vấn đề cần đọc lại, 6 lẫn bảng chữ cái, 9 thiếu loại biểu mẫu dù in rõ, 24 nghi dấu âm tách rời. Giữ bản đầu cùng mọi trích dẫn. Sau review đã xử lý gián đoạn request, lệnh dừng, dữ liệu phiên, đơn vị và chữ bị che. Kiểm thử 18 đạt.

Tiếp theo tạo lần xử lý mới, chỉ dùng Luna cho trang có tín hiệu lỗi, dựng lại chỉ mục cho PDF upload này. Không gọi QA mới. Không phát lại lệnh reprocess khi resume.

### 12:10 ICT · Đọc lại có kiểm soát

Ba request phục hồi đã kết thúc. OCR 0,028491575 USD, QA 0,003882600 USD. Trang 24 hai lần khác dấu, giữ chuỗi không chuẩn hóa và cảnh báo. Trang 6 vẫn lẫn hệ chữ. Trang 9 in ngược, bản 250 dpi vẫn có đoạn không chắc. Phiên bb518176 còn partial. Chỉ tiếp tục phiên này với thay đổi chung về kiểm tra chữ Latin và hướng đọc cho trang văn bản mâu thuẫn biểu mẫu. Dự kiến 22 trang cache, 2 request mới, không truyền reference.

### Sau phục hồi và kiểm tra tích hợp

Trên nhánh feature/dacntt-web-04-parallel-ocr, gốc de8b680. BBS bb518176 hoàn tất. 22 trang cache ở lượt cuối, 2 lần gọi mới. 24 trang scan, thuyết minh 9–24, 31 bảng, 665 quan sát, 2.517 nút, 6.358 cạnh và 134 đoạn truy xuất. Phiên a462bce7 của hai lần QA vẫn đọc được. Đã kiểm tra lại hai toán hạng từ bảng hạng 2 ở phiên mới và cả hai trích dẫn ở phiên cũ. Dấu tách rời trang 24 chưa giải quyết. Không dùng số này để tính. Trang 6 đã đúng nhãn 421b, trang 9 nhận B09 sau quay 180°. Đối chiếu theo vị trí đạt 163/163 số, 7/7 dấu gạch, 30/30 dấu âm, 6/6 ô kiểm tra riêng trang 14. Có 83 quan sát xung đột trong thuyết minh. Câu hỏi trực tiếp đúng số nhưng dẫn tiêu đề ở trang 21. Phép trừ đúng hai ô trang 7.

Không còn request. Đã khóa sổ, 31 OCR và 6 QA, 143.096 token vào và 34.193 ra, 0,035628275 USD, dự phòng và chi phí chưa biết đều bằng 0. Không gửi lại. Xem costs.csv, native/post-recovery.json, media/walkthrough.mp4 và pincheck.log trong thư mục artifact. Đã tắt hai máy chủ thử và dừng Compose thử, giữ volume.

Bộ Python chạy 339 đạt, sau đó thêm một ca đọc lại có xoay, 5/5 kiểm thử lịch xử lý và 11/11 kiểm thử quan sát, Cloud và chỉ mục đạt. Ma trận độc lập chạy lại 18/18, chặn mạng. Ruff lint, 16 kiểm thử Node, TypeScript, ESLint, production build và Docker Compose đạt. Chrome kiểm tra 7 tài liệu cũ, 147 request không lỗi. Restart backend lúc trích xuất và dựng graph trên PDF native tổng hợp 60 trang giữ đủ trang, hỏi được sau khi xác nhận metadata. Chưa thử ngắt mạng provider thật giữa lúc tính phí.

Tiếp theo kiểm tra bản vá, hash tệp riêng và gói ZIP. Giữ WEB-05 ở TODO.
