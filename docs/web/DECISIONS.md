# Quyết định DACNTT Web

## 12/12/2026 · WEB-00

- **Mốc tích hợp.** Owner chọn checkout main đã có lịch sử chứa `2599384778715fc3a4ae09f9cc1181686093ae78`. Checkout nghiên cứu cũ có nhiều thay đổi riêng và thiếu mốc này. Dùng `git merge-base --is-ancestor` để kiểm tra khi HEAD tiến lên. Không tạo bản sao hay tự đồng bộ các checkout.
- **Runner.** Theo GITHUB-SYNC-01, Web/API mặc định Hybrid H, A là lựa chọn tường minh qua `DACNTT_WEB_RUNNER=langgraph` và là mặc định CLI/benchmark cũ. Giữ BLOCKED để thấy thiếu bằng chứng. Không tự thử A. QA V2 vẫn ở `experiment/dacntt-qa-v2`. Số liệu ở PLAN mục 2 chỉ mô tả đợt tích hợp.
- **Phạm vi.** Roadmap web ở PLAN, từng Goal có một checkpoint, registry nghiên cứu vẫn ở planning. Owner cho phép tự kết luận WEB-00 và commit local. READY không mở WEB-01. Không đổi Compose, dữ liệu, bảy PDF, benchmark, bản nộp hoặc script riêng.
- **Skill.** Bốn quy trình riêng đặt trong `.agents/skills`. Skill công khai cài theo người dùng, khóa nguồn ở manifest để tránh đưa mã ngoài vào Git. Phiên thiếu skill vẫn đọc được checkpoint và hướng dẫn trực tiếp. Không đổi cấu hình quyền hay kích hoạt MCP để thử skill.
- **Kiểm thử.** Tách kho phiên tạm, chỉ đọc tài nguyên mẫu. Dùng Playwright với FastAPI TestClient cho GET khi không có backend HTTP. Đánh giá proxy, upload và SSE ở Goal có luồng tương ứng. Mẫu UI chỉ kiểm khả năng công cụ.

## 12/12/2026 · WEB-01

- Owner cho phép Goal Web tự chủ nghiệm thu theo bằng chứng. Quy trình nghiên cứu vẫn giữ cho QA. Tách nhánh `feature/dacntt-web-01-product-design` ngay trong checkout đã chọn để giữ nguyên mốc WEB-00. Không push hoặc merge.
- Hợp đồng câu trả lời, nguồn, SSE và dữ liệu do backend quyết định. Chỉ đổi lớp trình bày, fixture và replay nằm ngoài mã production.
- Chọn bố cục đọc của A, số và bằng chứng theo B, hình minh họa và sáu tác nhân của C. Dùng tên tạm FinTrace tập trung ở web/lib/brand.ts. Trang / giới thiệu, /chat làm việc, giữ URL cũ có session hoặc run bằng redirect. Không có truy vấn LLM khi vào trang.
- Giữ Next, React, Be Vietnam Pro, Lucide và Three.js hiện có. Tách CSS theo khu vực và dùng token chung, SVG và CSS cho chuyển động. Canvas trang chủ vẽ lại khi đổi bảng màu. Không thêm thư viện. Khi thiếu WebGL2 vẫn đọc được danh sách nút. Không dựng lại renderer.
- Khóa gửi khi chuyển phiên. Giữ nguyên nội dung và quyền phát hành theo API. Chỉ coi Verifier thành công khi sự kiện supported đi kèm kết quả complete. Không phát lại POST khi đọc kết quả lỗi, thử đọc lại GET một lần. Giới hạn khác của SSE và tracing theo roadmap WEB-02.

## 12/12/2026 · WEB-02

- Owner giao nhánh từ WEB-01 local 3209e87. Dùng sơ đồ động thay cho danh sách bước. Replay đọc lịch sử SSE của lượt, không chạy lại QA. Quan hệ thiết kế và sự kiện thực thi được ghi nhãn riêng.
- Cho phép sửa backend presentation và trường quan sát tương thích ngược. Tách bản đọc khỏi kết quả QA đã lưu, mặc định có thuyết minh và công thức dựa trên dữ liệu phát hành. Không thay đổi thuật toán hoặc quyền công bố. Dùng chỉ số nguồn ngắn, truy ngược về đúng phần tử trong mảng citation của lượt.
- Đồ thị toàn kho không cần chọn trang được đưa vào WEB-03, chưa triển khai tại đây.
- Chọn bố cục luồng có hướng của A, kết hợp hiệu ứng truyền tín hiệu từ B. SVG và CSS riêng cho số vai trò giới hạn. Ánh sáng theo bước, quan hệ phụ thuộc đọc từ dữ liệu. Cạnh dự kiến không chứng minh đã chạy. Thời gian phát lại là minh họa.
- Thêm reading khi đọc lượt. Website dùng chế độ Tiêu chuẩn với dữ liệu đã duyệt và bảng đối chiếu khi có. Ngừng tự gọi mô hình để viết lại sau Final và ngừng hỏi trạng thái định kỳ. Giữ POST /presentation cho khách yêu cầu riêng và giữ nguyên bản ghi cũ. GET không ghi dữ liệu.
- Dùng lại React-PDF. PDF định vị tới trang. Khi xác định được dòng hoặc ô, tô trực tiếp trên trích đoạn OCR. Không nội suy tọa độ. Liên kết EF-EG giữ phạm vi lượt, lần xử lý và vị trí nguồn.

## WEB-03 · Phạm vi và danh tính

Mở mặc định ở cấp kho. Tổng EF-EG khử trùng theo tài liệu và snapshot. Giữ riêng từng bản truy cập và lần xử lý để đi đúng PDF. Tách lớp chứa, quan hệ nguồn, phép tính đã ghi và hạt nền. Chỉ gắn trích dẫn theo định danh chính xác. Giữ nguyên QA, Hybrid H và nguồn gốc EF-EG.

Chọn sợi cong của A, giữ cụm ổn định khi chọn như B và giãn theo topology cục bộ như C. Giữ WebGL2, OrbitControls và shader theo lô. Bố cục dọc đổi hướng khi viewport hẹp. Mở danh sách khi không có WebGL và thử lại sau mất context. Không thêm gói runtime.

Dùng chỉ mục SQLite tạm và cache 3 phân vùng tại server. Mở ngay tổng quan với số tạm khi chưa xong. Trên frontend, chỉ tính nhóm tổng hợp khi có dữ liệu. Báo cáo có OCR nhưng chưa có EF-EG cần chọn chuẩn bị cho đúng lần xử lý. Dùng lại đường lập chỉ mục cũ, tránh tạo tài sản QA từ truy vấn đọc.

Overlay đọc `answer_reading` đã phát hành và vị trí nguồn. Phép tính và kết luận là hai loại nút riêng. Thiếu ledger thì không gắn xác minh cho nội dung cũ. Giữ điều hướng về đúng hội thoại. Không tác động runner, thuật toán QA hoặc bằng chứng gốc.

## 13/12/2026 · DACNTT-GITHUB-SYNC-02 · FinTrace

- Owner cho phép đồng bộ trực tiếp lên `main` cho riêng đợt này. Lịch sử nối tiếp từ `2599384` qua WEB-00 `2d328cf`, WEB-01 `3209e87`, WEB-02 `4bda2ec` đến WEB-03 `101f896` và bàn giao `fc82907`. Tích hợp fast-forward để giữ các mốc, không đưa nhánh QA V2 vào bản web.
- Web/API giữ Hybrid H, CLI và benchmark cũ dùng Runner A. Khi H bị chặn, hệ thống giữ trạng thái đó. Không đổi thuật toán QA, bộ tính toán, bộ kiểm chứng hay trình tạo EF-EG.
- [README](../../README.md) hướng dẫn chạy Docker, xem lại hội thoại mẫu và truy nguồn. Giữ [CLI nghiên cứu](../fintrace-cli.md) riêng. Máy mới lấy tài nguyên từ GitHub Releases và HNX. Chỉ mục Neural Cloud được tạo từ dữ liệu có sẵn khi mở đồ thị. Không cần thư mục nghiên cứu hay skill để chạy.
- [CI](../../.github/workflows/ci.yml) giữ kiểm thử Python và CLI, thêm Ruff cho `src` cùng các test web mới, kiểm thử Node, typecheck, ESLint và build. Kiểm tra Docker và trình duyệt dùng dữ liệu demo cùng replay, không đánh giá độ chính xác của câu hỏi mới. Khi bàn giao, tra [kết quả theo SHA](https://github.com/VuongQuocAn/vietnamese-financial-multi-agent/actions/workflows/ci.yml?query=branch%3Amain).
- WEB-00, WEB-01, WEB-02 và WEB-03 đã hoàn tất. WEB-04 là Goal kế tiếp, chưa bắt đầu. Không triển khai dịch vụ công khai trong lần đồng bộ này.

## 13/12/2026 · WEB-04

Quyết định Owner thay thế kế hoạch cũ. Web ưu tiên PDF gốc và dùng duy nhất GPT-6 Luna (`gpt-6-luna`) cho OCR cần Vision. Bỏ đối chứng Gemini. Giữ khả năng đọc artifact trước đây, không OCR lại corpus. Model chat độc lập. Tách dữ liệu chạy mới theo nội dung và lần xử lý. Chỉ điều phối viên chính được phép chi từ ngân sách chung 1 USD. Không push, merge hoặc triển khai dịch vụ.

Chọn 4 worker mặc định, giới hạn từ 1 đến 12. Giữ kết quả theo trang. Nếu đã gửi mà chưa rõ chi phí, lưu cận trên và không tự gửi lại trang đó. Trang thiếu chặn QA toàn tài liệu. Khi đủ trang, lập chỉ mục và kiểm tra truy xuất trước khi công bố theo phiên. Tọa độ chỉ hiển thị khi có căn cứ. Giữ giá trị chưa rõ dấu ở dạng gốc. Giới hạn thuyết minh và bằng chứng nằm trong [kết quả WEB-04](WEB-04.md).

## 13/12/2026 · WEB-04A

Gắn nguồn trực tiếp trước Verifier. Cần duy nhất một tọa độ từ nhãn và kỳ đã nêu, trong đúng báo cáo và dữ liệu đã cấp, rồi mới đối chiếu số, dấu, đơn vị và hệ số. Giữ nguyên lịch sử, proof Calculator, runner và model. Không mở rộng sang thiết kế tài khoản hoặc triển khai công khai. Xem [kết quả](WEB-04A.md).

## 15/12/2026 · WEB-05A

- Dùng Supabase Free cho Auth, PostgreSQL và Storage riêng tư. Truy cập quản lý qua plugin, runtime chỉ dùng quyền người dùng. Giữ Docker local hoạt động độc lập. Chưa triển khai schema hoặc giao diện mới.
- Ưu tiên Google và Guest cho WEB-05B. [SMTP mặc định](https://supabase.com/docs/guides/auth/auth-smtp) chỉ gửi cho thành viên nhóm với hạn mức hiện tại hai thư/giờ. Hoãn email công khai đến khi có kênh gửi phù hợp.
- Google Cloud chỉ phục vụ OAuth. Dùng Chrome cá nhân và gcloud tách cấu hình, giữ billing tắt. Không cần Drive hoặc Gmail. Không ghi credential vào tài liệu hay source.
- [Spaces](https://huggingface.co/docs/hub/spaces-overview) yêu cầu gói trả phí để tạo Docker Space CPU Basic mới. WEB-06 phải đánh giá lại điều kiện tài khoản hoặc chọn nơi chạy backend miễn phí khác. Chưa deploy. Xem [checkpoint](WEB-05A.md).

## 15/12/2026 · WEB-05B

- Giữ Local làm mặc định. Cloud yêu cầu cấu hình riêng ở Next và FastAPI, không được dùng chung kho Local. Guest xem mẫu. Tài khoản Google xác thực qua [Supabase Auth](https://supabase.com/docs/guides/auth/social-login/auth-google). Giữ email công khai ngoài giao diện trong khi chưa có SMTP.
- Điều chỉnh lựa chọn WEB-05A về quyền runtime. FastAPI dùng Auth getUser với khóa công khai và JWT của người dùng. Sau xác minh, adapter phía server dùng quyền ghi cho dữ liệu cá nhân và worker, gắn owner cố định vào truy vấn và đường dẫn. PostgreSQL và Storage chỉ cho người dùng đọc dữ liệu của chính mình. [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security) không thay thế kiểm tra ở API có đặc quyền.
- Mỗi project chạy một backend. Supabase lưu dữ liệu bền vững. SQLite và chỉ mục trong workspace tạm được phục hồi theo chủ sở hữu. Tách khóa giữ chỗ QA và OCR, ngân sách tháng chung, AI mặc định tắt. Giữ nguyên thuật toán nghiên cứu và dữ liệu demo công khai. Xem [WEB-05B](WEB-05B.md).

## 17/12/2026 · DACNTT-GITHUB-SYNC-03

Giữ nguyên chuỗi từ SYNC-02 qua WEB-05B bằng fast-forward. Compose là cách chạy Local. Cloud dùng hai môi trường tách biệt vì Next cần cấu hình công khai khi build, còn FastAPI giữ khóa đặc quyền. Giữ nguyên thuật toán và migration. Đối chiếu [checkpoint phát hành](GITHUB-SYNC-03.md) và kết quả CI theo SHA.

## 17/12/2026 · WEB-06A

Đề xuất hai Container App Consumption trong cùng môi trường, Next HTTPS công khai và một FastAPI nội bộ. Portfolio dùng min 0 cho Guest, khóa job dài. Demo Day giữ backend min 1 khi có tác vụ. Ưu tiên East Asia sau khi xác nhận quota môi trường và core. Không thay đổi Azure hay runtime. Xem [kiểm tra, chi phí và điều kiện triển khai](WEB-06A.md).

## 17/12/2026 · WEB-05C

Owner cố định bằng UUID đã xác minh ngoài migration. Không có API đổi Owner. Phân tách quyền QA và OCR, quyền đọc tài liệu cũ vẫn còn sau thu hồi. Thay ba biến quota cá nhân bằng cấu hình trong DB. Giữ công tắc bắt buộc của deployment và trần ngân sách tháng. Admin không được truy xuất nội dung riêng từ bảng quản trị.

Giữ chỗ và đối soát bằng ledger WEB-05B. Khóa giao dịch chung bảo vệ cả hai nhóm ngân sách và tổng. Xác minh lại trước mỗi lần gọi model. Giữ phí chưa rõ tới khi đối soát. Dừng khẩn cấp đổi phiên bản để chặn tab cũ bật lại AI. Xem [ma trận, cấu hình, kiểm thử và rollback](WEB-05C.md).

## 17/12/2026 · WEB-06B

Chọn Next standalone, FastAPI Cloud cài tối thiểu và thư viện mẫu đã kiểm SHA trong image riêng. Landing không gọi phiên hoặc API. Chỉ chờ có giới hạn khi mở workspace, cho xem công khai chủ động nếu dịch vụ cá nhân gián đoạn. Portfolio khóa tác vụ dài. DemoDay dùng một replica thường trực và hai chốt AI độc lập. Bicep có một bộ tham số dùng chung cho PowerShell và Actions thủ công. Owner duyệt quyền phân phối, GHCR private và mở HTTPS sau kiểm tra. Xem [bằng chứng và giới hạn](WEB-06B.md).

## 17/12/2026 · WEB-06C

Tạo môi trường riêng trước khi cấp app. Giới hạn danh tính liên kết GitHub ở production và quyền ghi app trong nhóm FinTrace. Kiểm tra cả hai package private trước khi đẩy dữ liệu. Cloud dùng nguồn HNX theo yêu cầu và kiểm tra SHA trước khi chuyển cho trình xem, không phân phối lại PDF trong image. Giữ Local và thuật toán nghiên cứu.

Tại East Asia, chỉ định rõ WorkloadProfiles với duy nhất Consumption bằng API 2026-07-01. [Express](https://learn.microsoft.com/en-us/azure/container-apps/express-overview) thiếu service discovery tích hợp. Trên môi trường thử, tên ngắn không phân giải và gọi FQDN riêng từ container web trả 404. Quy trình Open đã tự cô lập lại web. Chuyển tại chỗ giữ nguyên domain, rồi xác minh API chỉ nhận lưu lượng nội bộ. Dùng [tên app trong cùng môi trường](https://learn.microsoft.com/en-us/azure/container-apps/connect-apps) cho Next. Không đặt workload ngoài FinTrace ở đây.

ARM có thể báo triển khai xong trước khi revision cũ ngừng hoạt động. Chờ hữu hạn và chỉ mở khi còn đúng một revision API hoạt động, hai digest khớp, cả hai probe sẵn sàng. Chỉ dùng cặp digest đã qua nghiệm thu Internet khi quay lui. Xem [báo cáo phát hành](WEB-06C.md).

## 17/12/2026 · WEB-06D

**Dùng Malaysia West cho cả hai app.** [Microsoft](https://learn.microsoft.com/en-us/azure/reliability/regions-list) đặt East Asia tại Hong Kong. Từ chính container API tại đó, yêu cầu thông tin model trả 403 unsupported_country_region. Malaysia nằm trong [danh sách hỗ trợ của OpenAI](https://help.openai.com/en/articles/7947663-chatgpt-and-openai-api-supported-countries-and-territories). Owner đã duyệt đổi URL. [Azure yêu cầu tạo lại tài nguyên khi chuyển vùng](https://learn.microsoft.com/en-us/azure/container-apps/relocate-region). Dùng lại nhóm, quyền triển khai, registry và Supabase. Cô lập và dừng hẳn cả hai app cũ. Kiểm tra trực tiếp ở backend Malaysia West nhận 200. Tên nội bộ mới phải khớp cả lúc build Next.js lẫn runtime.

**Giữ Portfolio 0–1 replica.** [Quy tắc scale](https://learn.microsoft.com/en-us/azure/container-apps/scale-app) dựa trên lưu lượng HTTP không đảm bảo hoàn tất công việc nền lúc người dùng rời trang. [Ingress](https://learn.microsoft.com/en-us/azure/container-apps/ingress-overview) giới hạn thời gian phản hồi. Trả job riêng, lưu tiến độ và cache đã kiểm chứng vào Supabase. Đóng luồng SSE theo chu kỳ để trình duyệt nối lại theo mã sự kiện. Không tạo worker, dịch vụ trả phí hay heartbeat giả. Job gián đoạn có thể cần mở lại tài liệu và tiếp tục. Không tự gửi lại tác vụ chưa rõ phí.

**Tách quyền và chi phí.** Backend kiểm tra danh tính, chế độ AI và quyền trước khi sử dụng. Admin có thể tắt toàn bộ, chỉ bật cho Owner hoặc mở thêm cho người đã được duyệt. Đổi quyền không cần đổi revision. Giữ ngân sách theo từng lần gửi OCR bằng giao dịch PostgreSQL, ràng buộc duy nhất theo trang, tối đa bốn trang đồng thời. Không thay đổi EF-EG hay Hybrid H. Xem [bằng chứng WEB-06D](WEB-06D.md).

## WEB-06D.1 · Phục hồi OCR và giới hạn bằng chứng

Giữ định danh cache cho trang đã xác minh. Kiểm SHA, tài liệu, trang và trạng thái trước khi tái sử dụng. Chỉ ghép số thứ tự vào nhãn nếu cột mã và toàn bộ các hàng khớp. Khi mã biểu và nội dung mâu thuẫn, chỉ nhận văn bản thuyết minh nếu cấu trúc đoạn và bố cục ảnh cùng ủng hộ. Lưu mã lỗi, dấu vân tay và lý do chuyển chiến lược. Không lưu phản hồi thô trong snapshot.

Chỉ công bố phạm vi chưa đủ sau thao tác chủ động. Giữ trang PDF gốc và phiên bản truy xuất của từng câu trả lời. Nêu trang thiếu trong ngữ cảnh, yêu cầu xác nhận đủ phạm vi khi lập kế hoạch và kiểm chứng. Không công bố kết luận thiếu nguồn. Phục hồi tạo phiên bản mới khi có thêm trang hợp lệ. Giữ giới hạn gửi, quyền và đối soát cũ. Không thêm dịch vụ hoặc thay đổi cơ sở dữ liệu.

## WEB-06E · Điểm vào công khai, xử lý riêng theo hội thoại

Chọn trang tĩnh Free tách khỏi hai container có thể ngủ. Không chuyển OAuth sang miền này. Chỉ GET health chia sẻ trạng thái sẵn sàng cho đúng origin, không cho cookie. Mở mẫu đầy đủ bằng tham số Guest để tránh hiện lịch sử trên máy đã đăng nhập. Không đặt PDF hay vết gọi nội bộ trên CDN.

Giữ một backend ghi. Câu hỏi kèm PDF lưu ở lượt chờ cùng hội thoại và phạm vi tài liệu. Gắn khóa yêu cầu trước khi gửi, kiểm tra quyền và ngân sách trước QA. Xác nhận từng lượt nếu dùng tài liệu thiếu. SSE chỉ truyền trạng thái, không dùng kết nối lại để gửi lại thao tác trả phí. Không thêm migration, thay thuật toán tài chính hoặc bật AI công khai.

## WEB-07 · Chuyển tiếp Guest và gửi tài liệu khi kết nối gián đoạn

Giữ trang giới thiệu tĩnh. Chỉ kiểm tra health khi chọn vào ứng dụng, mẫu hoặc thư viện. Khách có thể ở lại xem ví dụ, mở đúng một trong năm lượt demo công khai và giữ giao diện trong tab. Liên kết nội bộ của phiên khách giữ chế độ công khai qua tải lại. Muốn trở về tài khoản cần thao tác rõ ràng.

Trong cùng tab, lưu bản nháp, tên tệp và khóa yêu cầu để đối chiếu với lịch sử. Không lưu PDF trong bộ nhớ phiên. Khi chưa rõ tệp đã nhận, yêu cầu kiểm tra lại, chọn tệp còn thiếu và chủ động gửi. Mất phản hồi khi đổi cấu hình Admin cũng cần đối chiếu trạng thái. Không tự lặp thao tác ghi.

Replay theo sự kiện đã ghi và dừng được. Minh họa tĩnh chỉ giải thích thao tác trên hai ô mẫu. Giữ nguyên thuật toán tài chính, điều kiện xác minh và cấu hình vận hành. Chỉ phát hành sau khi Tech Lead duyệt.
