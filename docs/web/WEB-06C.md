# WEB-06C · FinTrace trên Azure Container Apps

17/12/2026 ICT · REVIEW · [Mở FinTrace](https://fintrace-web.ashymushroom-33817515.eastasia.azurecontainerapps.io) · [Hướng dẫn vận hành](../../infra/aca/README.md)

## Bản phục vụ

Tích hợp các mốc WEB-04 đến WEB-06B, checkpoint WEB-06A.1 và thay đổi README trên main. Bộ chạy Local qua Docker Compose đã mở được 7 báo cáo, 5 lượt, đọc Range và tạo phiên riêng khi không cấu hình Supabase. Không sửa thuật toán tài chính, không thực hiện đánh giá model.

- GHCR private, [publish và kiểm tra quyền pull](https://github.com/VuongQuocAn/vietnamese-financial-multi-agent/actions/runs/50043239692) từ `4e58d539b56a557834fd13bc9e23e6a588e3d15c`. Cấu hình hạ tầng chốt tại `293ed21`. Các thay đổi sau bản build chỉ liên quan triển khai và tài liệu.
- API `sha256:be32364073f58570c566f21d71e3d79e6c43ac8acec488bcc8b4b88700d41b5b`.
- Web `sha256:0076570f0fe4cf941aa6c4c5288035e54d948f969912949b222ba59648834be9`.
- Hai lần thử cấp package bằng token tự động tạo marker trống công khai. Workflow dừng trước khi có dữ liệu dự án. Hai package runtime tách biệt được xác minh private trước và sau khi đẩy. Đã gỡ secret ghi tạm khỏi production. Chỉ dùng token đọc cho runtime.
- [Preflight](https://github.com/VuongQuocAn/vietnamese-financial-multi-agent/actions/runs/50040286497), [Supabase health](https://github.com/VuongQuocAn/vietnamese-financial-multi-agent/actions/runs/50040529661) và [Open](https://github.com/VuongQuocAn/vietnamese-financial-multi-agent/actions/runs/50050328036) thành công. OIDC giới hạn repo và environment production trên main. Push không tự deploy. Health chạy thứ Hai và thứ Năm, không gọi Azure.

## Kiến trúc và phục hồi

East Asia, một môi trường WorkloadProfiles chỉ dùng Consumption. Quota đọc được 100 lõi, dùng 1 khi cả hai cùng chạy. Mỗi app 0–1 replica. Next 0,25 vCPU và 0,5 GiB dùng HTTPS công khai. FastAPI 0,75 vCPU và 1,5 GiB chỉ nhận kết nối nội bộ. Supabase Free giữ dữ liệu cá nhân với RLS và Storage riêng. AI và job dài tắt, không đưa khóa OpenAI lên Azure.

Lần thử Express trả 404 ở kết nối giữa hai app. Open tự đưa web về nội bộ. Chuyển môi trường tại chỗ giữ nguyên tên miền. [Apply](https://github.com/VuongQuocAn/vietnamese-financial-multi-agent/actions/runs/50049895882) đã áp cấu hình qua ARM nhưng bước kiểm tra sau đó báo lỗi khi revision cũ chưa dừng. Kiểm tra lại trên ARM xác nhận mỗi app chỉ còn một revision hoạt động, đúng digest và đủ probe. Đã thêm chờ hữu hạn và chạy Open thành công. Rollback dùng đúng cặp digest đã xác minh, không chọn bản Express `2813db8`. Chưa diễn tập quay về bản production cũ hơn.

Cloud chỉ chuyển tạm PDF từ URL [HNX](https://www.hnx.vn/) trong manifest đã ghim để xem, giữ liên kết gốc và trích dẫn. Không có giấy phép tái phân phối riêng cho các bản gốc. Việc xem bản gốc phụ thuộc HNX. [Multilingual E5 Small](https://huggingface.co/intfloat/multilingual-e5-small) theo MIT, kèm [giấy phép](../../configs/E5-LICENSE.txt). Không phân phối snapshot thô qua endpoint công khai.

## Nghiệm thu qua Internet

- TLS hợp lệ, HTTP 301 sang HTTPS, backend không truy cập trực tiếp được. Guest không có quyền quản trị, OCR, QA live hay dữ liệu riêng. Tài khoản tạm chỉ xem lịch sử của mình, gửi yêu cầu cấp quyền và đăng xuất được. Kiểm tra cấp, mã mời và thu hồi bằng giao dịch thử đã rollback.
- Owner xác nhận đăng nhập Google, tải lại, Admin và đăng xuất qua Chrome cá nhân. Giữ cả callback localhost và production. Google External – Testing, chưa thử Gmail bên ngoài. Xem [ngoại lệ với đăng nhập cơ bản](https://support.google.com/cloud/answer/15549945?hl=en).
- Chrome Guest ở 1920, 1366, 768 và 390 px. Hai theme, tác nhân, phát lại, tạm dừng, tua, 2×, 3 phép tính, nguồn, xem PDF, 7 Range 206, 5 luồng SSE nối lại chính xác, đồ thị WebGL2 đủ bốn chế độ. Trích dẫn thử tô sáng OCR và định vị PDF theo trang. Không suy ra độ đúng tài chính từ kiểm thử giao diện.
- Đo lạnh từ 0 replica. Phản hồi trang chủ 22,53 giây. FCP và LCP 22,97 giây, CLS 0,00083. Backend vẫn ngủ tới khi bấm demo. Health sau 37,48 giây và đủ 5 lượt sau 38,95 giây kể từ lúc bấm. Giao diện chuyển sang trạng thái khởi động và tự vào được. Khi ấm, phản hồi trang chủ 0,30 giây và vào Guest sau 1,95 giây. Với 3 phiên đồng thời, vào Guest sau 1,52–2,63 giây. Các số đo phụ thuộc mạng, cache và cấp phát của Azure.
- Chu kỳ ARM ghi nhận web/API lần lượt 0/0 → 1/0 → 1/1 → 1/0 → 0/0. Sau khi đóng phiên, API về 0 trong khoảng 346–369 giây, web trong khoảng 369–392 giây. Đo cách nhau khoảng 23 giây. Một lần đọc trực tiếp lịch sử lúc hệ thống đang ngủ không trả JSON. Lần kiểm tra sau khi cả hai về 0 lần nữa, GET health trả 500 rồi 200 khi thử lại, sau đó lịch sử tài khoản tạm vẫn nguyên vẹn và QA vẫn tắt. Mở Chat để hoàn thành bước kiểm tra sẵn sàng trước khi vào Admin.

## Vận hành Portfolio

Mỗi lượt độc lập ước tính web 600 giây và API 540 giây, gồm thời gian khởi động và chờ dừng quan sát được cộng hai phút sử dụng. Với [giá và grant Consumption](https://azure.microsoft.com/en-us/pricing/details/container-apps/) còn nguyên, khoảng 324 lượt như vậy mỗi tháng trong phần miễn phí. Dự toán 100 lượt gần 0 USD, 1.000 lượt khoảng 11,25 USD trước thuế nếu egress và các dịch vụ còn trong hạn mức. Không dùng credit Student trong phép tính. Cảnh báo 1, 3 và 5 USD không tự ngăn phát sinh phí.

Trước buổi demo nên mở Guest trước hoặc chuyển tạm DemoDay, giữ AI tắt nếu chỉ phát lại. Theo dõi thời hạn credential kéo image, nguồn HNX và khả năng Supabase Free tạm ngừng. Không dùng dịch vụ ping để giữ app thức. Các phép kiểm thử không bảo đảm SLA. Chờ Tech Lead nghiệm thu.
