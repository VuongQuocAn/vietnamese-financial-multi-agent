# WEB-06D · AI cho Owner trên Azure Portfolio

17/12/2026 · REVIEW · [FinTrace](https://fintrace-web-my.lemonplant-258975de.malaysiawest.azurecontainerapps.io) · [Admin](https://fintrace-web-my.lemonplant-258975de.malaysiawest.azurecontainerapps.io/admin#budget)

## Phát hành

Từ main 14f8152, tích hợp feature/dacntt-web-06d-production-ai tại d75ea33. Migration 20261217132909 đã áp dụng một lần. Tên tệp khớp lịch sử Supabase. Không chạy lại. Giữ sổ usage, dữ liệu hiện có và hai script riêng của Owner.

- East Asia từ chối model với HTTP 403 unsupported_country_region. Owner duyệt chuyển cả hệ thống sang Malaysia West và đổi URL. Giữ nhóm tài nguyên, quyền GitHub, Supabase và GHCR Private. Hai app cũ đã cô lập và dừng, chỉ giữ để dự phòng cho Guest. Không dùng proxy. Không đổi billing hay trạng thái xuất bản Google.
- 7065bba tách đích triển khai và chặn hai ingress cùng mở. Open lần đầu ở Malaysia tự cô lập sau lỗi 500. 3d97760 sửa đích rewrite khi build Next.js. Backend mới xác nhận gpt-6-luna trả 200 cho truy vấn thông tin model.
- Image [b989e9a](https://github.com/VuongQuocAn/vietnamese-financial-multi-agent/actions/runs/50072741012) dùng lượt cuối để thử hướng đọc ngược cho trang văn bản không có bảng khi khối OCR vẫn chưa chắc chắn, không bỏ kiểm tra hay tăng số lượt. Không thay EF-EG, Hybrid H hay benchmark.
- Cấu hình [45c6d5a](https://github.com/VuongQuocAn/vietnamese-financial-multi-agent/actions/runs/50076408452) cấp web 0,25 vCPU / 0,5 GiB, API 1,5 vCPU / 3 GiB sau hai lần thoát mã 137 khi lập chỉ mục ở 1,5 GiB. Giữ Consumption 0–1 cho từng app. [Open](https://github.com/VuongQuocAn/vietnamese-financial-multi-agent/actions/runs/50076926675) chỉ sau khi kiểm tra snapshot, digest và một writer. Làm theo [hướng dẫn triển khai](../../infra/aca/README.md) với `-Region malaysiawest`.

## Quyền và ngân sách

Backend dùng danh tính đã xác thực và dữ liệu quyền từ Supabase. Owner chọn tắt toàn bộ, chỉ Owner hoặc Owner cùng người đã duyệt. Mặc định bàn giao Chỉ Owner. Bật người ngoài cần cả chế độ phù hợp và quyền riêng. Khi cần, dùng Dừng AI khẩn cấp, chờ đối soát yêu cầu đã gửi, rồi kiểm tra các quyền trước khi mở lại. Chốt deployment độc lập. Chỉ API tham chiếu secret OpenAI. Token publish được giữ theo yêu cầu.

Owner có 30 lượt QA/ngày, 300 trang OCR/tháng, 20 PDF, 20 MiB/tệp. Hạn mức ngày/tháng bằng USD lần lượt là 0,30/3 cho Owner, 0,20/2 cho người được duyệt, 0,50/5 cho tổng. Từng lần gửi Vision, kể cả retry, phải giữ tiền và xác minh quyền. Tối đa bốn trang đồng thời. Đối soát theo usage, chưa rõ phí thì giữ lại và khóa gửi lại. Hạn mức phía ứng dụng không bảo đảm trần hóa đơn của nhà cung cấp.

## Bằng chứng production

- Owner xác nhận Google và Admin trên URL mới. Tài khoản Google ngoài đăng nhập thành công trước chuyển vùng. Scope chuyển hướng gồm email và profile. Phiên kiểm thử tự động là phiên Supabase tạm đã được Owner cho phép. Không tự động hóa đăng nhập Google.
- Guest có 7 báo cáo và 5 replay. Kiểm tra từ chối upload, tạo lượt QA và truy cập Admin. Danh tính thử nhận mã QA một lần vẫn bị chặn ở Chỉ Owner. Khi mở chế độ duyệt, quyền QA không cấp OCR. Thu hồi chặn phiên đang mở. Emergency Stop khóa cả Owner.
- BBS 2025 mới, 24/24 trang Vision. 23 trang đã lưu qua lần thay revision. Trang 9 nhận dạng B09 sau xoay 180°. Khi tiến trình bị dừng, mở lại và tiếp tục lập chỉ mục từ 24 trang cache. 665 quan sát, 2.519 nút, 6.369 cạnh, 136 đoạn truy xuất. Không bảo đảm worker vẫn hoạt động sau khi đóng tab. Có thể cần bấm Tiếp tục.
- Ba đợt OCR tổng 138,23 giây đo theo các khoảng reservation, 31 lần có usage với chi phí 0,029901660 USD. Lần lập chỉ mục cuối 23,018 giây. Từ bấm upload đến Ready 27 phút 52 giây tính cả sửa lỗi và triển khai. Chưa đo lại toàn luồng từ đầu trên cấu hình cuối.
- Giao diện chat chạy Hybrid H với gpt-6-luna. Doanh thu thuần 2025 là 450.474.531.227 VND. Tăng 94.967.158.941 VND so với 355.507.372.286 VND năm 2024. Kiểm tra đúng hai ô doanh thu trang 7, Calculator, PDF Viewer, đường suy luận Neural Cloud và nối lại SSE. Chi phí QA 0,004251325 USD. Đây là hai ca thực tế, không đánh giá lại chất lượng chung.
- Tổng xác định 0,034152985 USD. Còn 0,008 USD chưa xác định của một yêu cầu tại East Asia. Owner cho phép một lần upload mới tại Malaysia West, không tự retry yêu cầu cũ. Sau khi tính khoản giữ còn 0,457847015 USD ngân sách thử. Chi phí do ứng dụng ước tính từ usage.
- Python 384 test đạt ở bản đầu. Sau sửa OCR, 15 test tác vụ tài liệu đạt và [CI](https://github.com/VuongQuocAn/vietnamese-financial-multi-agent/actions/runs/50072739772) đạt. Frontend 18 test, lint, typecheck, build, Docker Local và kiểm tra image private đạt. Fixture mô phỏng quá 240 giây, gián đoạn, 429, quota và kỳ kế toán. Bản ghi review và video trong gói DACNTT-WEB-06D.zip.

## Phục hồi và bàn giao

API fintrace-api-my--0000003 và web fintrace-web-my--0000002. Ngừng truy cập sau 21:38 ICT. ARM xác nhận API về 0 lúc 21:45:16, cả hai về 0 lúc 21:45:57. Mở lại qua HTTPS lúc 21:46:02, health trả 500 tạm thời rồi ready lúc 21:47:10. Trình duyệt mới khôi phục cùng phiên Supabase, hai lượt chat, phép tính, nguồn và PDF trang 7. Reload không sinh request AI mới, đối chiếu toàn bộ sổ usage không đổi. Đã gỡ đúng hội thoại và tệp thử, giữ sổ, đăng xuất riêng phiên tạm. Owner QA/OCR sẵn sàng, Guest bị chặn truy cập dữ liệu riêng.

Budget hiển thị 0 USD lúc 21:42, chưa có dòng ActualCost cho nhóm, không kết luận hóa đơn cuối. Với giả định WEB-06C và grant còn nguyên, cấu hình mới ước tính 187 lượt độc lập mỗi tháng trong phần miễn phí. Cần tính lại nếu thời gian sử dụng thay đổi.

Tiếp theo, Tech Lead nghiệm thu WEB-06D.
