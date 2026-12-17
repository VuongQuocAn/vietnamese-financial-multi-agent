# WEB-06A.1 · Đăng ký Microsoft.App và kiểm tra quota

**READY** · 17/12/2026, ICT · Nhánh local `docs/dacntt-web-06a-readiness` tại `e204752`. Cập nhật kết luận về provider và quota của [WEB-06A](WEB-06A.md).

- 12:32 · Azure CLI và ARM khớp tenant và subscription mặc định Azure for Students, Enabled, quyền Owner. MCP cũng nhận diện đúng subscription. Provider ban đầu NotRegistered. Chỉ chạy `az provider register --namespace Microsoft.App --wait` với subscription đã xác minh.
- 12:33:41 · CLI trả mã 0, provider show xác nhận Registered. ARM kiểm lại Registered. Không đăng ký provider khác.
- 12:33–12:34 · [Usages](https://learn.microsoft.com/en-us/rest/api/resource-manager/containerapps/usages/list?view=rest-resource-manager-containerapps-2026-01-01) phiên bản 2026-01-01 và 2026-07-01 trùng nhau. Azure Policy cho phép cả bốn vùng. [Danh mục workload profile](https://learn.microsoft.com/en-us/rest/api/resource-manager/containerapps/available-workload-profiles/get?view=rest-resource-manager-containerapps-2026-07-01) trả Consumption ở cả bốn vùng.

| Vùng | Đã dùng / hạn mức trước | Đã dùng / hạn mức sau | Còn lại |
|---|---:|---:|---:|
| East Asia | 0/0 | 0/1 | 1 |
| Malaysia West | 0/0 | 0/1 | 1 |
| Indonesia Central | 0/0 | 0/1 | 1 |
| Korea Central | 0/0 | 0/1 | 1 |

Đối chiếu `ManagedEnvironmentCount` từ biên bản WEB-06A. Hạn mức xuất hiện sau đăng ký mà không cần yêu cầu tăng quota. Bằng chứng phù hợp với quota chưa được khởi tạo khi provider chưa đăng ký. Microsoft không trả nguyên nhân nội bộ. Không mở ticket, không có yêu cầu chờ xét duyệt.

Ưu tiên **East Asia**, dự phòng Malaysia West. Giá trị 4 core / 8 GiB trong danh mục Consumption mô tả profile. [Quota Consumption Cores](https://learn.microsoft.com/en-us/azure/container-apps/quotas) áp dụng cho từng môi trường. Sau khi được phép tạo môi trường mới có thể xác minh capacity thực, core còn lại cho Portfolio (1 vCPU) và Demo Day (2 vCPU), ingress và khả năng khởi động replica.

Không tạo tài nguyên, thay đổi billing/RBAC, chạy Docker hoặc AI, sửa runtime, push hay merge. Chi phí của bước này 0 USD. Owner không cần thao tác thêm cho quota. Chờ giao WEB-06B riêng.
