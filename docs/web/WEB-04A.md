# DACNTT-WEB-04A · Sửa nguồn cho câu trả lời tài chính

**DONE · 13/12/2026 13:07 ICT**. Đã xác minh bản sửa trong `src/agents/eo_v2.py`, blob `32843a8`. Xem SHA commit bằng `git log -1 -- docs/web/WEB-04A.md` hoặc `test-results/release.json` của `artifacts/DACNTT-WEB-04A.zip`. Không push hay merge.

Case A chọn tiêu đề ở bước suy luận. Verifier cũ xác nhận một ô không có trong tiêu đề. Gắn lại từ nhãn và cột đã cấp trước khi kiểm chứng, dẫn đúng trang PDF 7, dòng 3, cột 4 ở cả phiên cũ và lần QA mới trên phiên bb518176. Case B giữ P1 và hai nguồn. Không cập nhật ngược lịch sử. Mẫu 12 câu có 11 câu đúng, đúng và đủ nguồn 10 lên 11, nguồn hợp lệ 18/19 lên 19/19. Một câu AMC 2022 vẫn bị chặn. Giới hạn khôi phục tự động ở số tiền VND trực tiếp được xác định duy nhất, cần Verifier cho trường hợp nhiều số hoặc nhiều kỳ.

Bộ Python 352 đạt. Ruff lint đạt, ba khác biệt format cũ giữ nguyên. Reviewer độc lập đã kiểm lại các lỗi phát hiện ban đầu. Chrome, Docker, trình xem ô, Replay, Cloud và kiểm tra chéo snapshot đạt. Lượt trả phí đã kết thúc với 4 request, 0,001965600 USD, không có phí chưa rõ. Đã dừng dịch vụ thử. Tiếp theo là Owner xem xét bản bàn giao. WEB-05 và WEB-06 vẫn TODO.

## Nhật ký

**IN_PROGRESS · 13/12/2026 12:55 ICT**. Nhánh `feature/dacntt-web-04a-citation-correction`, gốc WEB-04 `d33e7ea0f0de35c5cba17a1bf273699ebd4022ef`. Một checkout, main và GitHub `de8b680`. Hai script riêng chưa track giữ nguyên. Thư mục `artifacts/DACNTT-WEB-04A` được Git bỏ qua. Dùng bản sao tài liệu, không ghi đè volume hoặc xử lý lại OCR.

Đã khóa 12 câu trong lock.json (SHA-256 cb89eea84b92f337c43a9ed99bf705fdfc1bec227595f41fb207d00a7ff00189) trước khi sửa. Case A có bảng T1 trong context nhưng Reasoning chọn D2. Verifier coi tiêu đề là chứng cứ, ledger và UI giữ nguyên. F20 khác chỉ tiêu dù cùng số. B dùng P1 với hai ô đúng. Đã tái hiện A bằng 3 request khớp, không gọi API. Đang kiểm tra replay và UI cũ. Chưa chi, giới hạn 0,10 USD, không có request trả phí.

Tiếp theo sửa liên kết trước bước xác minh bằng dữ liệu đã cấp. Giữ nguyên tính toán, runner và snapshot. Không chạy lại batch khi resume mà chưa xem sổ phí và trace.

### 12:58 ICT · Trước xác minh A

Đã xác nhận trực tiếp ảnh trang 7. Dòng mã 01 trùng số dòng 10 ở cả hai cột. A và B tái hiện đúng trước sửa, Chrome trước sửa đã kiểm chứng. Thay đổi chưa commit tại eo_v2.py để gắn nguồn trước Verifier. Chạy lại A và B trên bản sao phiên a462bce7. Chỉ chuyển một request xác minh A đã thay đổi sang API nếu trỏ đúng ô. B phát lại đúng request. Ngân sách thử 0,05 USD trong tổng 0,10. Chưa chi. Theo dõi A-id.txt, B-id.txt, live-A-sent, các tệp request/response và ab.log, không gửi lại nếu mất kết nối. Tiếp theo kiểm tra kết quả Verifier và review.

### 13:00 ICT · Sau khi ghim ô

A qua hai request khớp và một Verifier mới, chi 0,000572550 USD, hoàn tất đúng /blocks/2/table/rows/2/3. B khớp cả ba request, giữ P1 và hai ô. Không còn lượt chờ. Chi phí trang web thử có tính cả usage replay nên phải đối chiếu riêng. Reviewer đã tìm và kiểm tra lại các lỗi về dấu, đơn vị, văn bản, ô trống và nguồn MH giữ lại. Chrome và bộ replay sau sửa đang chạy. Tiếp theo hỏi mới duy nhất A trên phiên bb518176, cùng model, trần sổ 0,05 USD. Kiểm tra fresh-guard, fresh-id.txt và fresh.json khi resume.
