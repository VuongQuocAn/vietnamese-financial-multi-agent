# Quản lý dung lượng local

Từ gốc checkout, chạy bằng Python 3.12 và Git. Dùng khi checkpoint và khi
release theo [quy tắc dự án](../../AGENTS.md).

| Lệnh | Hành vi |
|---|---|
| `python scripts/project_storage.py` hoặc thêm `audit` | Tổng byte logic theo thư mục, dung lượng trống, số file có thể dọn |
| `python scripts/project_storage.py cleanup --dry-run` | Liệt kê đường dẫn, tương đương `dry-run` hoặc `cleanup` |
| `python scripts/project_storage.py cleanup --apply` | Kiểm tra lại và chỉ xóa cache đủ điều kiện |
| `python scripts/project_storage.py verify` | Kiểm kê lại, mã thoát 1 nếu vẫn còn ứng viên |

Dừng phiên build hoặc test của mình trước khi dọn. Kiểm kê bỏ qua Git metadata,
checkout con và liên kết. Tổng logic có thể đếm lặp hardlink. Chênh lệch dung
lượng trống tính trên cả ổ, có thể bị ảnh hưởng bởi ứng dụng khác.

Chỉ xét file thường được Git bỏ qua, không có hardlink khác. Danh sách cho phép
gồm bytecode trong `__pycache__` ở gốc, src, scripts và tests, ba cache pytest,
cache Ruff dạng số, `web/tsconfig.tsbuildinfo` và pack webpack trong
`web/.next/cache/webpack`. Kiểm tra lại định danh, thời điểm, kích thước và
đường dẫn. Nếu có lỗi, xem số file bỏ qua và chạy lại kiểm kê. Thư mục trống
có thể còn lại. Không chạy công cụ song song với quá trình thay đổi cây thư mục.

Giữ môi trường Python, node_modules, output đang phục vụ, model, dữ liệu, OCR,
SQLite, raw API và ZIP. Công cụ không nhận thư mục đích bên ngoài. Không tự
lập lịch dọn. Quyền dọn nhiều checkout của đợt STORAGE-CLEANUP-03 chỉ áp dụng
một lần.

## Kết thúc Goal

1. Tách tệp tạm khỏi dữ liệu cần giữ theo TASK-ID. Ghi checkpoint đủ để resume.
2. Tạo manifest SHA-256 cho từng file trong gói trừ chính manifest. Kiểm tra CRC
   bằng `python -m zipfile -t artifacts/TASK-ID.zip` và đối chiếu từng hash.
   Kiểm `git apply --check` tại mốc gốc hoặc với index tạm chứa cây gốc.
3. Kiểm tra các đường dẫn runtime, script và replay. Tự bỏ bản giải nén và
   trung gian thuộc Goal khi đã xác minh. Giữ ZIP chính thức và mọi bằng chứng
   ngoài gói còn cần thiết. Báo dung lượng ZIP, dung lượng trống và phần chưa dọn.
