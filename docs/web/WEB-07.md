# WEB-07 · Trải nghiệm sản phẩm và portfolio

**DONE · 18/12/2026.** Tech Lead đã nghiệm thu. Xem [WEB-07A](WEB-07A.md) để theo dõi phát hành. Nhánh `feature/dacntt-web-07-product-refinement`, gốc `39b501c`, mã đã kiểm `f1a5ede5cd84ebab45e1efe4f5071458ab0b0553`. Bản công khai vẫn là WEB-06E, runtime `cb95beb`. Chưa push, merge hay triển khai.

## Các mốc kiểm tra

- **A · Production trước sửa.** Chrome sạch. Landing không đánh thức container. FCP/LCP 1.004 ms, mẫu sau 125 ms, health sau 62,788 giây. Với phiên Owner tạm, OCR và hỏi đáp một trang trích từ BBS 2025. Kiểm lại trang 5 bản gốc, dòng 100, số 203.054.141.595 đồng. Đã xóa đúng hội thoại và PDF thử, đối chiếu dữ liệu cũ và đăng xuất phiên tạm.
- **B · Audit.** Tái hiện mất lựa chọn mẫu và theme, cảnh báo thiếu PDF không tồn tại sau tải lại, nút Dừng AI chờ vô hạn, Replay vẫn chạy khi tạm dừng và đồ thị che điều hướng. Đã xem ảnh và video.
- **C · Thay đổi.** Giữ ngữ cảnh Guest, giải thích phép tính bằng ba bước. Dùng bản nháp và khóa yêu cầu hiện có để đối chiếu lần gửi khi mất phản hồi. Giới hạn thời gian chờ của Admin. Điều chỉnh tiêu điểm, chuyển động theo sự kiện, điều hướng và lối thoát WebGL. Không thêm dịch vụ, schema, cờ vận hành hoặc thay đổi Hybrid H, OCR, EF-EG.
- **D · Tích hợp.** 2 P0 về bản nháp và nguy cơ gửi lại, 6 P1, 6 P2 đã xử lý. 2 P3 để sau. Review độc lập phát hiện thêm ca tạo phiên chậm, mất Guest khi chuyển trang và thoát toàn màn hình, đều đã kiểm lại. 64 pytest, 20 Node, 6 Playwright, Ruff theo phạm vi, TypeScript, ESLint, build production và Docker Local/Cloud đạt. 28 tệp giao diện +505/−166 và một tệp kiểm thử +179/−10.
- **Bảo toàn.** OpenAI theo sổ ứng dụng 0,00187995 USD. Malaysia West, WEB-06E web 0000005 và API 0000006 đều về 0 replica, giới hạn 0–1. Dọn tài nguyên Docker của lượt thử. Bản nháp không khôi phục nội dung nhị phân. Chưa thử thay đổi trên production.

Gói `artifacts/DACNTT-WEB-07.zip` ngoài Git có báo cáo, patch, ảnh, video, số đo, điều kiện phát hành và SHA-256. Owner đã cho phép phát hành trong WEB-07A.
