# WEB-06D · Vận hành Azure Container Apps

WEB-06B chỉ chuẩn bị source và kiểm tra đọc. Các lệnh dùng `Apply`, `Open` hoặc `Isolate` bên dưới dành cho lúc Owner **đã cho phép thay đổi Azure trong WEB-06C**. Chúng có thể phát sinh chi phí hoặc làm gián đoạn dịch vụ. Không tự chạy khi push. Chọn một kênh điều khiển duy nhất tại một thời điểm, PowerShell hoặc workflow thủ công.

## WEB-06D · Vùng đang vận hành

Nhóm fintrace-production giữ vị trí metadata East Asia. Cả ba tài nguyên phục vụ bản mới ở Malaysia West, gồm fintrace-env-my, fintrace-api-my và fintrace-web-my. Dùng `-Region malaysiawest` **cho mọi lệnh** với bản này. Actions đã chọn sẵn Malaysia West. Các ví dụ cấp mới bên dưới ghi lại quy trình cũ. Không tạo lại nhóm. Đặt `location=malaysiawest` nếu phải dựng lại môi trường bằng environment.bicep. Giữ một mình Consumption, kiểm tra quota môi trường và tên miền trước khi cấu hình OAuth.

OpenAI đã trả 403 unsupported_country_region cho truy vấn model từ East Asia. Giữ hai app cũ ở trạng thái Stopped với ingress nội bộ. Không bật AI ở đó. Khi chuyển vùng cần dừng AI, cô lập, kiểm tra drain và dừng cả hai app nguồn trước khi Apply. Xác minh chỉ một backend chạy, cập nhật Site URL và callback Supabase, kiểm tra metadata model từ chính backend rồi mới thử OCR. Nếu quay lui, không chạy hai vùng cùng lúc. Xem [checkpoint WEB-06D](../../docs/web/WEB-06D.md).

## Hệ thống và giới hạn

`Deploy.ps1` kiểm tra đúng subscription và gọi một cấu hình [Bicep](main.bicep) theo nhóm tài nguyên với [tham số đọc từ môi trường](production.bicepparam). Bicep chỉ khai báo môi trường Consumption theo vùng và hai app trong `fintrace-production`. Không dùng ACR, Log Analytics, IP riêng trả phí hay cấp quyền ARM cho ứng dụng. Không khai báo đích log. Khi gỡ lỗi hãy xem trạng thái revision, sự kiện nền tảng và log trực tiếp đã loại dữ liệu nhạy cảm.

| Profile | Next.js | FastAPI | Min / max mỗi app | Tác vụ dài | AI |
|---|---|---|---|---|---|
| Portfolio | 0,25 vCPU / 0,5 GiB | 1,5 vCPU / 3 GiB | 0 / 1 | Với `-EnableAi` và checkpoint | Chỉ Owner theo cấu hình bàn giao |
| DemoDay | 0,5 vCPU / 1 GiB | 1,5 vCPU / 3 GiB | 1 / 1 | Cho phép | Mặc định tắt |

- `fintrace-web-my` nghe cổng 3000. Ingress chỉ mở HTTPS ra Internet sau bước Open. `fintrace-api-my` nghe cổng 8000. Ingress luôn nội bộ, cho phép HTTP từ tên ngắn [trong cùng môi trường](https://learn.microsoft.com/en-us/azure/container-apps/connect-apps). Next build và runtime dùng `BACKEND_URL=http://fintrace-api-my` ở Malaysia West. Next.js lưu rewrite khi build. Phải build lại đúng hostname nếu thay đổi vùng. Không đặt app không tin cậy chung môi trường. URL web công khai suy ra từ `defaultDomain` và dùng cho Origin, cookie, redirect.
- [Startup và liveness](https://learn.microsoft.com/en-us/azure/container-apps/health-probes) kiểm tra TCP. Readiness HTTP cho Next là `/readyz`, FastAPI là `/api/health`. Readiness Guest không chứng minh tài khoản hay AI hoạt động. Cooldown cấu hình 300 giây, thời gian giảm replica thực còn phụ thuộc nền tảng. Không dùng probe Next để gọi API.
- [Single revision](https://learn.microsoft.com/en-us/azure/container-apps/revisions) và max 1 không loại trừ hai revision giao nhau khi cập nhật. **Không cho hai writer cùng phục vụ.** Cô lập ingress frontend, chờ công việc xong rồi thay bản. Chỉ Open khi API có đúng một revision hoạt động. Không sửa cấu hình theo cách cuốn chiếu ngoài quy trình này.
- OCR trả về job ID. Trên Portfolio, mỗi lần gửi được giữ chỗ và kiểm tra lại quyền ở Supabase. Cache trang hợp lệ được ghi trước khi quyết toán. Khi [Azure giảm replica](https://learn.microsoft.com/en-us/azure/container-apps/scale-app) hoặc [thu hồi container](https://learn.microsoft.com/en-us/azure/container-apps/application-lifecycle-management), mở lại tài liệu để kiểm tra trạng thái và tiếp tục. Trang đang gửi mà chưa rõ phí phải được đối soát, không thử lại. QA gián đoạn không tự phát lại. Không có heartbeat giữ ứng dụng thức. Không bảo đảm chạy hết tác vụ nền nếu đóng trình duyệt. Min 1 trong Demo Day tránh scale-to-zero giữa tác vụ khi người dùng đóng tab. Không bảo vệ khỏi lỗi máy, thay revision hay hết credit. Thử phục hồi từ Supabase và xác nhận ledger trước khi chạy lại. Không tự gửi lại lần chưa rõ phí. AI còn cần quyền và ngân sách trong Admin. Min 1 có thể tốn tiền kể cả không có khách, nên trở lại Portfolio sau buổi demo.

## Owner chuẩn bị

1. Xác nhận quyền phân phối tài sản web, PDF, snapshot và model. Kiểm tra quyền với cả đường tải PDF công khai. GHCR phải **private**, gồm cả hai package. Không chuyển sang public chỉ vì source đã công khai. Kiểm lại chi phí lưu trữ và băng thông package trước khi publish.
2. Xác minh dự án Supabase, migration, RLS, private bucket, UUID Owner, AI tắt và ngân sách trong Admin. Công tắc Deployment và Admin độc lập. Không chạy lại migration đã áp dụng. Giữ một bản sao lưu phù hợp trước đổi schema.
3. Xác nhận tenant, subscription dự kiến, chính sách vùng, credit, cảnh báo chi phí và quyền cấp phát. Dùng `malaysiawest` cho FinTrace production. Không dùng đổi vùng để di chuyển nhóm tài nguyên hiện hữu.
4. Dùng Azure CLI đã đăng nhập và Bicep CLI tương thích với [bicepparam](https://learn.microsoft.com/en-us/azure/azure-resource-manager/bicep/parameter-files). Tại Windows chạy trong PowerShell từ thư mục gốc. Điền ID đã đối chiếu với Portal, không tự lấy subscription đang chọn làm đích. Không đưa credential vào câu lệnh, terminal log hoặc tệp tham số. Không dùng `--debug`.

```powershell
$env:AZURE_TENANT_ID = '<tenant-da-xac-minh>'
$env:AZURE_SUBSCRIPTION_ID = '<subscription-da-xac-minh>'
$deploy = './infra/aca/Deploy.ps1'
& $deploy -Region malaysiawest -Action Preflight
```

Preflight chỉ đọc. Kiểm tra trạng thái tài khoản, provider, vùng, policy có `listOfAllowedLocations`, quyền sở hữu nhóm qua tag và [quota môi trường](https://learn.microsoft.com/en-us/rest/api/resource-manager/containerapps/usages/list?view=rest-resource-manager-containerapps-2026-01-01). Không mô phỏng hết Azure Policy/RBAC. Quota đã dùng hết vẫn cho cập nhật đúng môi trường đã tồn tại. Cần xác minh Consumption cores, capacity và lớp ingress trực tiếp trên Azure.

### Tạo lần đầu sau khi xác nhận subscription

Chỉ tạo nếu chưa có. Chọn rõ WorkloadProfiles chỉ có Consumption. Express thiếu phân giải tên ngắn. Không chuyển sang Express nếu chưa xác minh lại đường dẫn nội bộ. Kiểm tra tài nguyên cùng tên và quyền sở hữu trước khi chạy. Bicep bỏ trống cấu hình log để không tạo workspace. Kiểm tra profile và quota trước khi Apply. Nếu API trả danh sách trống, chưa thể kết luận hạn mức. Dùng deployment cô lập tối thiểu để xác minh khả năng cấp phát.

```powershell
az group create --name fintrace-production --location eastasia --tags application=fintrace
az deployment group create -g fintrace-production --template-file infra/aca/environment.bicep
az containerapp env list-usages -n fintrace-env -g fintrace-production
```

## GitHub Actions và GHCR

- Ở repository cấu hình variable `SUPABASE_URL` và secret `SUPABASE_PUBLISHABLE_KEY` loại `sb_publishable_…`. Hai giá trị này được dùng trong bundle trình duyệt và kiểm tra sức khỏe. Nếu đặt lại tại environment production, giữ giống hệt repository. Kiểm tra sức khỏe định kỳ chỉ bật khi Owner đặt variable `FINTRACE_MONITOR=enabled` sau khi chuẩn bị RPC đọc. Không dùng server key cho build hoặc health.
- Tạo environment `production`, giới hạn nhánh main và bật duyệt của Owner nếu gói GitHub hỗ trợ. Nếu không thể bảo vệ môi trường, dùng kênh PowerShell và không cấp OIDC cho workflow. Tạo danh tính liên kết [OIDC](https://docs.github.com/en/actions/how-tos/secure-your-work/security-harden-deployments/oidc-in-azure) riêng, kiểm tra chính xác subject của repo và environment, issuer `https://token.actions.githubusercontent.com` và audience `api://AzureADTokenExchange`. Cần quyền đọc provider, policy và quota ở subscription, quản lý deployment và Microsoft.App tại đúng nhóm. Không cấp Owner hay quyền cấp role. Để giới hạn quyền ghi ở nhóm, Owner tạo trước `fintrace-production` đúng vùng với tag `application=fintrace` và tạo riêng môi trường Consumption qua Bicep trước khi Apply. Không gắn tag để chiếm nhóm đang dùng.
- Variable tại production là `GHCR_PULL_USER`. Khi phát hành cần secret `GHCR_PUBLISH_TOKEN` là classic PAT chỉ ghi/đọc package của Owner, không có repo hoặc delete. Theo dõi hạn dùng và xoay hoặc thu hồi khi không còn cần. Không sử dụng ở runtime. Secrets gồm `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`, `GHCR_READ_TOKEN`, `FINTRACE_SUPABASE_SECRET_KEY` và tùy chọn `OPENAI_API_KEY`. Dùng [classic PAT chỉ có read:packages](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry) của tài khoản có quyền đọc đúng hai package cho ACA, cấp SSO nếu cần. Theo dõi ngày hết hạn, kiểm tra pull sau xoay khóa. `GITHUB_TOKEN` của workflow không dùng làm credential lâu dài trên ACA.
- Trên main chạy `fintrace-images.yml` để kiểm tra. Chỉ chọn publish sau khi đã rà quyền riêng tư. Ghi lại SHA đầy đủ, hai digest `sha256:…`, vùng, thiết lập và phiên bản secret trong kho bảo mật. Kiểm tra lại trạng thái private trên cả hai package. Workflow `deploy-aca.yml` chạy thủ công từng thao tác. Apply và Open kiểm tra có job `publish` thành công trên main cho SHA và digest đúng tag SHA của cả hai image. Chọn cùng nguồn, digest, vùng, profile và cờ AI trong cả hai lượt. Không thể xác minh lịch sử đã bị dọn hoặc tag bị thay thì dùng bản phát hành đã lưu và kiểm chứng riêng qua PowerShell.

## Phát hành và kiểm tra

Trong PowerShell đặt biến trong phiên cô lập trước khi Apply. Hai digest phải đến từ bản build đã xác minh, cùng SHA và đúng repo của Owner.

```powershell
$env:FINTRACE_API_IMAGE = 'ghcr.io/<owner>/fintrace-runtime-api@sha256:<digest-api>'
$env:FINTRACE_WEB_IMAGE = 'ghcr.io/<owner>/fintrace-runtime-web@sha256:<digest-web>'
$env:GHCR_PULL_USER = '<tai-khoan-doc-package>'
$env:SUPABASE_URL = 'https://<project-ref>.supabase.co'
foreach ($key in 'GHCR_READ_TOKEN','SUPABASE_PUBLISHABLE_KEY','FINTRACE_SUPABASE_SECRET_KEY') {
    Set-Item "Env:$key" ([Net.NetworkCredential]::new('',(Read-Host $key -AsSecureString)).Password)
}
& $deploy -Region malaysiawest -Action Apply -Profile Portfolio -Drained
```

Apply cần môi trường có sẵn, triển khai Incremental và giữ cả hai app nội bộ. Khi có stack, phải cô lập trước và xác nhận `-Drained`. Gọi lại với cùng bộ tham số tái sử dụng tài nguyên. Nếu thiếu quyền hoặc provisioning lỗi, kiểm tra Deployment operations ở Portal rồi sửa tại chỗ. Không xóa nhóm, môi trường, bucket hoặc volume để thử lại.

1. Kiểm tra FQDN dự kiến, app revisions, registry pull, trần CPU/RAM, secret references, probes, AI tắt và không còn writer cũ. Nếu revision cần thêm thời gian, kiểm tra lại trước Open.
2. Cấu hình Site URL là HTTPS công khai của frontend, thêm chính xác `https://<web-fqdn>/auth/callback` vào danh sách redirect của Supabase. Giữ Google redirect về `https://<project-ref>.supabase.co/auth/v1/callback`. Owner đăng nhập bằng Chrome cá nhân. Không dùng URL có `.internal.` cho OAuth.
3. Khi đã xác nhận quyền công khai, chạy `& $deploy -Region malaysiawest -Action Open -Profile Portfolio`. Script kiểm tra digest, profile, revision, trạng thái cổng, rồi mở riêng frontend. Nó kiểm tra URL HTTPS `/readyz` và `/api/health` với tối đa ba GET cho health khi lỗi tạm thời. Đây là lần cố ý đánh thức backend. Nếu mở mới và smoke lỗi, script cố đưa frontend về nội bộ. Nếu quy trình bị hủy, timeout hoặc gặp lỗi, kiểm tra ngay trạng thái ingress trong Portal. Khi cần, chạy Isolate và thử từ mạng ngoài. Không coi restore là chắc chắn.
4. Xác minh backend không truy cập công khai, HTTP public chuyển HTTPS, cookie Secure, PKCE, Guest khi dịch vụ cá nhân lỗi, 7 PDF, Replay, Calculator, EF-EG, Range, SSE reconnect và giới hạn upload. Kiểm tra cold start sau khi cả hai replica về 0, Landing không đánh thức API. Đối chiếu usage, GHCR và chi phí thực trước chia sẻ. Không dùng AI trả phí cho smoke mặc định.
5. Đóng phiên chứa credential sau vận hành. Dùng `Remove-Item` trên đúng biến môi trường nếu cần giữ terminal. Khi thay riêng secret mà template không đổi, [khởi động lại revision](https://learn.microsoft.com/en-us/azure/container-apps/manage-secrets) bị ảnh hưởng khi đang cô lập, rồi kiểm tra lại. Không ghi giá trị vào lịch sử phát hành.

## Đổi profile và rollback

1. Dừng AI trong Admin. Báo thời gian bảo trì, kiểm tra các job, kết quả và snapshot. Chạy `& $deploy -Region malaysiawest -Action Isolate`. Thử từ mạng ngoài để chắc URL cũ đã bị chặn, chờ kết nối và tác vụ còn lại hoàn tất. Xác nhận các khoản phí chưa rõ vẫn giữ nguyên. Không xác minh được trạng thái an toàn thì chưa Apply.
2. Ví dụ chuyển sang buổi demo với AI tắt, sau khi đã dừng nhận việc và xác nhận không còn job.

```powershell
& $deploy -Region malaysiawest -Action Apply -Profile DemoDay -Drained
# Đối chiếu trạng thái và digest trước Open
& $deploy -Region malaysiawest -Action Open -Profile DemoDay
```

Nếu được phép trả phí, nhập khóa riêng qua `Read-Host -AsSecureString` vào `OPENAI_API_KEY`, thêm `-EnableAi` ở **cả hai** lệnh Apply và Open cho Portfolio hoặc DemoDay và chỉ bật trong Admin khi ngân sách hợp lệ. Tại GitHub, dùng environment secret của production và đánh dấu enable_ai tương ứng. Secret được giữ khi tắt cờ, backend chỉ nhận biến khóa khi cờ bật. Thiếu secret đã cấu hình thì Apply dừng. Muốn quay lại Portfolio, lặp lại Isolate, drain, Apply và Open với `-Profile Portfolio`, giữ `-EnableAi` cho AI Owner. Muốn ngắt ở deployment thì bỏ cờ ở cả hai bước. Để ngắt ngay không cần triển khai, chọn Dừng AI khẩn cấp trong Admin. Luôn truyền cùng `-Region malaysiawest` ở mọi bước nếu đã chọn vùng dự phòng.

3. Khi lỗi, Isolate và chờ drain như trên. Chọn đúng cả hai digest trước đó, đối chiếu khả năng đọc schema hiện tại, cấu hình và secret cũ còn hiệu lực. Áp lại cặp image bằng Apply và Open theo thứ tự, ưu tiên khóa AI. Không đổi traffic sang backend cũ khi backend mới còn ghi. Nếu không tương thích DB, giữ cô lập để Owner xử lý. Không tự rollback bằng cách xóa dữ liệu hay hạ migration.

### Đã xác minh ở WEB-06B

Bicep CLI 0.50.24 biên dịch template và tham số giả. PowerShell 5.1 kiểm tra lifecycle mô phỏng gồm chặn cập nhật khi còn public, chặn thiếu drain, áp lại cùng profile, chặn writer thứ hai, sai AI và đưa ingress về nội bộ khi smoke lỗi. Actionlint 1.7.12 kiểm tra workflow. Azure CLI chạy Preflight chỉ đọc ở hai vùng. Chưa chạy deployment, OIDC, publish, ingress hay rollback thật trên Azure.

## Giám sát và phục hồi Supabase Free

[Supabase có thể tạm dừng dự án ít hoạt động trong 7 ngày](https://supabase.com/docs/guides/platform/free-project-pausing). Mục tiêu của kiểm tra là phát hiện lỗi để Owner xử lý. Không dùng vòng lặp giữ thức, không bảo đảm dự án luôn chạy.

1. Sau khi được phê duyệt ở WEB-06C, kiểm tra chưa có RPC cùng tên tùy biến, đọc và áp dụng [health.sql](health.sql) một lần trên đúng dự án. Hàm invoker trả số 1, không đọc bảng người dùng. Trong WEB-06B chỉ chạy trong giao dịch đã rollback.
2. Kiểm tra hai biến Supabase ở repository như trên. Từ Actions chạy thủ công `supabase-health.yml`. GET trực tiếp qua PostgREST và Auth, không gọi ACA, OpenAI hoặc Storage. Đăng ký [thông báo khi Actions lỗi](https://docs.github.com/en/actions/concepts/workflows-and-actions/notifications-for-workflow-runs) và kiểm tra địa chỉ nhận. Chỉ sau khi thử thành công mới bật `FINTRACE_MONITOR=enabled` cho lịch thứ Hai và thứ Năm 02:23 UTC. Đặt lại biến thành `disabled` để ngừng kiểm tra định kỳ.
3. Lịch chỉ chạy trên nhánh mặc định, có thể trễ. [GitHub có thể tắt lịch sau 60 ngày repo public không hoạt động](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/disable-and-enable-workflows). Kiểm tra lần thành công gần nhất trước buổi demo. Không coi im lặng là bằng chứng khỏe.
4. Khi lỗi, kiểm tra Dashboard, trạng thái nền tảng, khóa publishable, RPC và quyền. Nếu Paused, chọn Restore trên đúng dự án ngay trong thời hạn Dashboard hiển thị. Nếu đã quá hạn, kiểm tra lựa chọn xuất backup và phục hồi dự án mới với Owner. Lưu bản sao riêng cho file Storage. Không tự ghi đè. Khi đổi project ref, cập nhật URL, khóa, OAuth và build lại web. Kiểm tra thủ công Auth, dữ liệu riêng, Storage, Admin và quyền trước khi cho phép AI. Guest công khai tiếp tục dùng bộ mẫu riêng.

[GitHub hiện miễn phí lưu trữ và băng thông Container Registry](https://docs.github.com/en/billing/concepts/product-billing/github-packages). Kiểm lại chính sách và hạn dùng token trước phát hành. Trạng thái 404 trong API package cũng có thể do thiếu quyền. Workflow thử tạo image trống trước, từ chối phát hành nếu không xác minh được private. Owner kiểm tra trong UI cả hai tên trước publish và xác nhận không có package public.
