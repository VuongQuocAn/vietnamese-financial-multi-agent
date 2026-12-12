---
name: dacntt-workspace-manager
description: Kiểm kê checkout, worktree, local edits và nơi lưu artifact DACNTT trước khi thao tác Git hoặc khi nhiều bản source dễ nhầm.
---

# Chọn đúng workspace

- Đọc AGENTS.md. Chạy `git rev-parse --show-toplevel`, `git worktree list --porcelain`, `git status -sb`, `git rev-parse HEAD`, `git diff --stat` và `git diff --cached --stat`. Kiểm cả untracked. Danh sách worktree chỉ thuộc một kho Git.
- Đối chiếu origin đã ẩn thông tin xác thực và kiểm `git merge-base --is-ancestor <mốc-trong-PLAN> HEAD`. Dùng lại main đúng mốc. Nếu sai checkout hoặc thay đổi xung đột, báo vị trí tương đối và vướng mắc. Không tự chuyển nhánh, clone, prune, reset, stash, clean hay xóa.
- Phân biệt source đang sửa với release, bản nộp, benchmark khóa và artifact nghiên cứu. Không sao chép corpus. Kiểm `git check-ignore` trước khi lưu log, ảnh và kết quả dưới artifacts/DACNTT-WEB-XX/ hoặc dùng thư mục tạm riêng.
- Bàn giao số worktree, thay đổi có sẵn, phạm vi được ghi và vị trí evidence. Kiểm lại status sau thao tác.
