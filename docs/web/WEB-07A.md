# WEB-07A · Phát hành FinTrace v1.0.0

**DONE · 18/12/2026** · [Portfolio](https://wonderful-sand-0384b3900.4.azurestaticapps.net/) · [Chat](https://fintrace-web-my.lemonplant-258975de.malaysiawest.azurecontainerapps.io/chat) · [Release](https://github.com/VuongQuocAn/vietnamese-financial-multi-agent/releases/tag/v1.0.0)

## Phạm vi và kiểm tra trước phát hành

- Tech Lead đã nghiệm thu WEB-07. Tích hợp bằng fast-forward từ `39b501c` qua `f1a5ede` và `4ee170d` tới [bản ứng dụng a2422f5](https://github.com/VuongQuocAn/vietnamese-financial-multi-agent/commit/a2422f5f8faf45f87a00722de8123087f0a9b8cd). Commit chốt tài liệu giữ nguyên mã ứng dụng.
- Đối chiếu Git, quyền GitHub, Azure for Students, Supabase và khả năng phục hồi. Bốn tệp SWA công khai trước triển khai khớp Git `39b501c`. Frontend cũ 0000005, API 0000006, cả hai 0 replica. Đã chuẩn bị phương án phục hồi theo digest và static từ Git.
- Kiểm thử 402 Python như WEB-06E, bổ sung một ca đồng thời cùng khóa và xung đột nội dung. Kết quả 403/403, 20 Node, 10 Playwright với fixture, Ruff theo phạm vi, TypeScript, ESLint, build, Docker Compose Local và Cloud đạt. Review độc lập và kiểm diff, đường dẫn, mẫu secret trước push. [CI ứng dụng](https://github.com/VuongQuocAn/vietnamese-financial-multi-agent/actions/runs/50307125822) và [publish web](https://github.com/VuongQuocAn/vietnamese-financial-multi-agent/actions/runs/50307128489) đạt.
- Sửa lối về trang chủ từ Guest, tệp trùng metadata, phản hồi đến muộn và thứ tự đối chiếu khi phục hồi. Không tự gửi lại câu hỏi. Bản nháp nằm trong sessionStorage, sau reload cần kiểm tra và chọn lại tệp thiếu. Hai tab cùng khóa đã kiểm với FastAPI và SQLite, giả lập worker và phí. Thao tác thay đổi quyền, mã mời và timeout Admin dùng fixture.

## Triển khai và nghiệm thu

GHCR private. Dùng tham số thủ công `frontend_only`. Giữ 100% traffic cũ tới khi revision mới trả 200 ở `/readyz` và `/api/health` và đọc được thư viện. Chuyển frontend mới lên 100%, trở lại Single. Triển khai SWA Free cuối cùng, kiểm lại byte bốn tệp công khai và URL CSS/JS theo phiên bản.

| Thành phần | Revision | SHA-256 image |
|---|---|---|
| fintrace-web-my | 0000006 | `849b883e57445000035c0ef251ab4815863f791cce001bc874712f7d180f8061` |
| fintrace-api-my nội bộ, giữ nguyên | 0000006 | `94ab0e28ec16bbc9dca2409cddd02b560f24c9bcd88d2e9310b3fe330307b50a` |

- Năm mẫu chuyển đúng lượt và theme. Kiểm công thức, trích dẫn, PDF, Replay, bảy tài liệu, đồ thị, fallback khi thiếu WebGL2 và điều hướng di động. Trong cùng trình duyệt có phiên Owner, 42 lượt đọc dữ liệu trên hành trình Guest đều ở chế độ công khai. Không thấy lịch sử cá nhân hay Admin. Owner xác nhận Google Login, reload và Admin từ Chrome cá nhân.
- Bản trích một trang BBS 2025 có xác nhận metadata, một OCR và một QA thật sau chuyển phiên và tải lại. Trích dẫn khớp dòng 100 trên trang 5 bản gốc, 203.054.141.595 VND. Sổ usage ghi 0,00161675 USD. Nhãn phục hồi có thể hiện thoáng qua ở lần đọc chuẩn. Không dùng nhãn để tính số lần gọi. Đây là kiểm tra chức năng trên một ca.
- Dọn đúng tệp và hội thoại thử, đăng xuất riêng phiên tạm. Các fingerprint tài liệu ban đầu, tập ID hội thoại và cấu hình AI khớp. Chỉ kiểm metadata báo cáo 54 trang đã hoàn tất. Giữ nguyên model, quyền, billing, database và chế độ Chỉ Owner.
- Sau kiểm tra ban đầu, Azure xác nhận cả hai app về 0. Ba lần mở trang CV giữ 0/0, FCP và LCP 820, 544 và 576 ms, CLS bằng 0. Từ khi bấm Khám phá demo, mẫu hiện sau 89 ms, health trả 200 sau 63,568 s, Chat dùng được sau 65,584 s. Vòng đời sau khi đóng tab được kiểm qua Azure control plane, không gọi giữ nóng.

Gói nội bộ `artifacts/DACNTT-WEB-07A.zip` gồm biên bản, ảnh đã chọn, hướng dẫn, ước tính chi phí riêng với số liệu ghi nhận, cách phục hồi và SHA-256. Không đính kèm gói này lên GitHub.
