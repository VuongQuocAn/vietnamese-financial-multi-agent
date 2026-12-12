---
name: dacntt-release-check
description: Chọn và xác minh kiểm thử trước bàn giao DACNTT theo diff thực tế của tài liệu, skill, cấu hình, web hoặc runtime. Dùng khi đánh giá sẵn sàng phát hành.
---

# Kiểm tra bàn giao

Đọc Goal và tiêu chí. Xem `git status -sb`, diff cả staged, untracked và `git diff --check`. Soát đường dẫn, dữ liệu riêng, secrets và dependency mới. Chỉ stage đúng phạm vi. Chọn kiểm tra theo rủi ro.

| Thay đổi | Kiểm tra |
|---|---|
| Tài liệu | Liên kết, quyết định, trạng thái. Nếu sửa planning chạy checker của repo. |
| Skill hoặc cấu hình | Validate metadata, tham chiếu và script. Kiểm discovery qua catalog thật, thử một tác vụ và kiểm quyền. Compose đổi thì kiểm config. |
| Frontend | Trong web chạy npm run typecheck, lint, build theo scripts thực tế. Thử trình duyệt, keyboard, viewport, console và network theo luồng đổi. |
| Python/API | Ruff check và format --check trên file sửa, pytest mục tiêu, smoke API, replay offline liên quan và kiểm provenance. |
| Phát hành | Đối chiếu lock, Compose và dependency. Dùng checkout sạch đã có nếu được phép. Khi đã push, kiểm GitHub Actions đúng SHA. |

Phân biệt smoke, replay và live. Không tự cấp ngân sách, tạo checkout, build Docker hoặc chạy benchmark cho thay đổi tài liệu. Trước khi kết luận, báo phần đã chạy, phần bỏ qua, rủi ro, SHA local, trạng thái push và CI.
