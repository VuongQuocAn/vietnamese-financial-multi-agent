---
name: dacntt-project-context
description: Khôi phục ngữ cảnh DACNTT khi mở phiên, resume hoặc đổi Goal web. Dùng để xác định mốc, quyết định còn hiệu lực và việc tiếp theo.
---

# Khôi phục DACNTT

1. Đọc AGENTS.md và phần đầu planning/current-status.md. Với web, lấy Goal được giao và trạng thái ở docs/web/PLAN.md. Mở đúng docs/web/WEB-XX.md gần nhất liên quan và các quyết định áp dụng trong docs/web/DECISIONS.md.
2. Đối chiếu `git branch --show-current`, `git rev-parse HEAD`, `git status -sb` và diff liên quan. Phân biệt SHA gốc, commit local, refs đã fetch và HEAD GitHub. Khi cần xác nhận remote dùng `git ls-remote origin refs/heads/main`.
3. Kiểm lại runner và giới hạn trong PLAN trước khi chọn module. Chỉ mở tiêu chí, báo cáo, đoạn source hoặc artifact trực tiếp cần thiết. Không nạp toàn bộ kho nghiên cứu.
4. Tóm tắt mục tiêu sản phẩm, Goal và trạng thái thực, bằng chứng còn thiếu, điều cần giữ và một bước tiếp theo. Nếu chưa được giao Goal mới, giữ nguyên phạm vi.
