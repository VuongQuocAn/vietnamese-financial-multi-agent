# WEB-06C · Phát hành FinTrace

17/12/2026 ICT · IN_PROGRESS. Trên main từ `65faa10`, tích hợp bản chuẩn bị `44ffb7d` cùng WEB-05C và checkpoint WEB-06A.1. Giữ thay đổi README từ GitHub. Đã kiểm tra Azure ở East Asia, giới hạn một môi trường. Dự kiến chỉ dùng Consumption, tối đa một replica mỗi app, AI và job dài tắt. Cảnh báo ngân sách không phải trần chi tiêu. Dừng kiểm thử khi ước tính đạt 2 USD để giữ dư địa trước giới hạn 3 USD. Chưa mở ingress. Bước tiếp theo là kiểm tra quota core và quyền kéo image riêng.

18:15 ICT · East Asia đã tạo môi trường Consumption, chưa có app. API usage trả danh sách trống, tiếp tục đối chiếu khi cấp app cô lập. Đã lập liên kết OIDC và ngân sách tháng 5 USD với cảnh báo 20%, 60% và 100%. Không có quyền ghi cấp subscription cho workflow. Chuẩn bị kiểm tra image và CI. Không bật AI.

Cloud chỉ chuyển tạm PDF từ URL [HNX](https://www.hnx.vn/) trong manifest đã ghim để xem, giữ liên kết gốc và trích dẫn. Không có giấy phép tái phân phối riêng cho các bản gốc. Việc xem bản gốc phụ thuộc HNX. [Multilingual E5 Small](https://huggingface.co/intfloat/multilingual-e5-small) theo MIT, kèm [giấy phép](../../configs/E5-LICENSE.txt). Không phân phối snapshot thô qua endpoint công khai.

18:25 ICT · CI, Supabase health, OIDC Preflight và Docker Compose Local đạt. Hai package kiểm thử tạo bằng GITHUB_TOKEN của repo công khai có visibility public. Workflow đã chặn phát hành trước khi đưa asset lên GHCR. Chỉ có image trống tại tag visibility-check. Tách namespace phát hành, yêu cầu classic PAT có write:packages và kiểm lại quyền ẩn danh. AI vẫn tắt. Owner đã lưu callback, giữ localhost và Google External Testing. Bước kế tiếp là xác minh cả hai package private trước khi deploy cô lập.
