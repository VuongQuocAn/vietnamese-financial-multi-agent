---
name: dacntt-checkpoint
description: Cập nhật hoặc đọc lại checkpoint DACNTT Web khi pause, resume, bàn giao, đổi kiến trúc, có kết quả quan trọng hoặc trước batch dài hay tốn phí.
---

# Giữ tiến độ

Cập nhật tại chỗ docs/web/WEB-XX.md sau mỗi giai đoạn quan trọng, thay đổi kiến trúc hoặc kết quả kiểm thử, trước batch dài/tốn phí và khi pause hay bàn giao. Đồng bộ PLAN khi trạng thái đổi. Ghi lý do quyết định mới vào DECISIONS. Không trông chờ kịp lưu khi máy tắt đột ngột.

- Ghi thời điểm kèm múi giờ, Goal ID, giai đoạn, trạng thái, branch, HEAD quan sát được và thay đổi chưa commit của từng bên.
- Tóm tắt việc xong, còn lại, quyết định, lỗi hoặc giới hạn, lệnh và kết quả test, artifact tương đối, job còn chạy và chi phí API. Ghi rõ mục chưa xác minh.
- Chốt một hành động cụ thể tiếp theo. Với commit chứa chính checkpoint, dùng lệnh tra Git hoặc bản ghi SHA trong gói bàn giao.
- Khi resume, đối chiếu Git, file, kết quả và tiến trình thực tế với bản ghi. Xác minh PID đúng job trước khi tương tác. Không chạy lại phần đã xong hoặc tự tiếp tục batch trả phí.
