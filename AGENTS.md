# Quy tắc làm việc của Codex

## Checkout làm việc duy nhất

- Với Web, dùng checkout Owner đã chọn có mốc ở `docs/web/PLAN.md`.
  Được mở feature branch tại đây khi thay đổi frontend lớn. Nghiên cứu
  tiếp tục ở checkout chính trên main.
- Không tự tạo Git worktree, clone hoặc checkout phụ.
- Nếu xung đột hoặc local edits khiến không thể thao tác an toàn, dừng ở
  `BLOCKED` và báo Project Owner.
- Không tự reset, stash, clean hoặc ghi đè thay đổi hiện có.

Áp dụng toàn repository. Tài liệu tiếng Việt; identifiers/tên code bằng tiếng Anh.
Python 3.11+, ưu tiên Modular Monolith. DACNTT là hệ thống nghiên cứu hỏi đáp
báo cáo tài chính đang phát triển thành sản phẩm web thực tế. Triển khai hiện
tại chạy local cho một người dùng. Đây không phải giới hạn cho các Goal sau.
Quy tắc Git, quyền hạn, bảo vệ dữ liệu và kiến trúc QA áp dụng cho cả hai phạm vi.

## A · Web Product Development

- Đọc `docs/web/PLAN.md` (roadmap), `WEB-XX.md` (checkpoint của Goal) và
  `DECISIONS.md` (quyết định) trong cùng thư mục. Goal thuần web không cần
  sửa registry nghiên cứu. Đối chiếu checkout, branch, HEAD, diff và status.
- Hybrid H mặc định Web/API. H BLOCKED không chuyển sang A. A mặc định
  CLI và benchmark cũ. QA V2 ở nhánh nghiên cứu. Giữ hợp đồng SSE, nguồn,
  quyền phát hành đáp án và các ranh giới ARCH-GUARD khi sửa giao diện.
- Khi Owner giao Goal tự chủ, chủ động chọn giải pháp, triển khai, kiểm thử,
  review, sửa lỗi và kết luận DONE khi đủ bằng chứng. Không tự bắt đầu Goal
  tiếp, push, merge, chi phí, xóa dữ liệu hay triển khai production ngoài quyền.
- Chọn skill theo việc. Dùng dacntt-project-context khi resume, workspace-manager
  khi có nhiều checkout, checkpoint sau mỗi mốc và release-check khi bàn giao.
  UI dùng frontend-design hoặc ui-ux-pro-max, React dùng hướng dẫn Vercel,
  lỗi dùng systematic-debugging và test liên quan. Khi được phép, chia việc
  độc lập theo file, ưu tiên reviewer riêng. Agent chính xác minh và tích hợp.
- UI cần kiểm desktop, tablet, mobile, bàn phím, focus, accessibility,
  sáng/tối, motion và reduced motion, hiệu năng. Dùng webapp-testing,
  xem trực tiếp ảnh render, so sánh trước/sau khi phù hợp. Kiểm typecheck,
  lint và build theo diff. Phân biệt mock, replay, HTTP, local, push và CI.

## B · Research / Benchmark / QA

Các quy trình planning, nghiệm thu Tech Lead, giới hạn vòng thử và ưu tiên
nghiên cứu dưới đây áp dụng cho task nghiên cứu, benchmark hoặc sửa QA.

## Research-First, Minimal Engineering, Low Codex Quota

Thứ tự ưu tiên:

1. Chất lượng thuật toán, Gemini Vision, extraction và Multi-Agent.
2. Grounding, provenance và độ chính xác dữ liệu tài chính.
3. Đánh giá thực nghiệm trên PDF scan thực tế.
4. Khả năng chạy và demo hệ thống.
5. Code cleanliness, testing và documentation ở mức vừa đủ.

Không mặc định tiêu chuẩn enterprise/production khi task không yêu cầu. Quy trình
này áp dụng cho công việc mới từ W-04; giữ nguyên evidence M0–M2/W-01–W-03.

## ARCH-GUARD-01 — Ranh giới kiến trúc Research MVP

1. **LLM-independent:** Coordinator và Specialists hiểu câu hỏi, lập goals/DAG,
   chọn công cụ, truy xuất evidence và suy luận. Đổi Qwen/Gemini/GPT/model khác
   qua cấu hình/adapter hiện có, không sửa logic nghiệp vụ theo provider.
2. **Python deterministic:** Python chỉ điều phối thực thi, xử lý dependencies,
   gọi Tools/EF-EG, tính toán Decimal, kiểm tra định danh và provenance. Không dùng
   Regex, từ khóa hoặc if-else để quyết định ngữ nghĩa câu hỏi thay LLM.
3. **Một pipeline chính:** Coordinator → Specialists → Tools/EF-EG → M6 →
   Verified Ledger → M7. Không tạo pipeline, Agent, adapter hay framework song song.
   Khi thay implementation cũ, phải xem xét loại bỏ phần bị thay thế.
4. **Verification:** M6 kiểm chứng claims và bằng chứng; M7 chỉ tổng hợp claims
   đã kiểm chứng. Không thêm tầng kiểm chứng trùng lặp.
5. **Chống hardcode:** Không viết logic riêng theo QA ID, Gold, tên doanh nghiệp,
   câu hỏi mẫu hoặc cách diễn đạt cụ thể; không sửa từng câu benchmark để tăng
   accuracy. Cho phép canonical accounting mappings, chuẩn hóa định dạng, kiểm tra
   schema, provenance và phép tính deterministic.

Mọi task thay đổi runtime phải:

- Ưu tiên sửa/xóa code hiện có; hạn chế thêm file, helper, contract hoặc fallback.
- Báo cáo số file thay đổi, dòng code thêm/xóa và nhánh logic/cờ cấu hình thêm/bỏ.
  Giải thích từng abstraction mới; từ chối phần không cần thiết.
- Phân biệt lỗi implementation, model reasoning và thiếu evidence. Tests PASS
  không đủ nếu vi phạm ranh giới kiến trúc.
- Kiểm thử tập trung trên dữ liệu thật trong phạm vi/ngân sách được giao; tránh
  full CI hoặc vòng FIX/RETEST không cần thiết.

DONE cần chức năng hoạt động, đúng ranh giới kiến trúc và không tăng độ phức tạp
vô lý; vẫn cần Tech Lead nghiệm thu theo quy tắc bên dưới.

Sau ARCH-GUARD-01: freeze runtime `6b18102` → Pilot 45 theo Gold/rubric ViFinBench
→ RAG Baseline → thay đổi LLM → Ablation Study. Không tự mở vòng FIX mới để cải
thiện từng QA hoặc tự bắt đầu bước tiếp theo. Quy tắc mới không làm thay đổi kết
quả thực nghiệm đã lưu và không tự cấp phép sửa/refactor runtime hiện tại.

## Phạm vi, trạng thái và Git

1. Trước triển khai đọc task, `planning/current-status.md` và spec liên quan.
   Khi resume: AGENTS → current-status → handoff nếu cần → active task spec;
   kiểm tra Git/commit/checkpoint rồi chỉ đọc module/tài liệu cần thiết.
2. `planning/tasks.md` là nguồn trạng thái chính. Task ID bất biến; không đánh số
   lại/tái sử dụng; giữ lịch sử khi tách task bằng ID mới/hậu tố chưa dùng.
3. Chỉ dùng TODO, READY, IN_PROGRESS, BLOCKED, REVIEW, DONE. READY cần dependencies
   DONE và spec/inputs/criteria đủ, không tự cấp phép bắt đầu. Tối đa một active
   implementation task chính; không tự chuyển task hoặc mở rộng scope.
4. Mỗi task có output/acceptance criteria cụ thể; ưu tiên XS/S, chia M/L khi phù
   hợp. Không gộp nhiều module lớn hoặc refactor ngoài yêu cầu. Vấn đề ngoài scope
   không chặn chức năng chính: ghi chú/đề xuất, không tự triển khai.
5. Tuân thủ Offline → Online → Output và contracts/module boundaries được duyệt.
   Đọc architecture/module-boundaries/data-contracts khi đổi giao tiếp; không tự
   đổi pipeline, thêm agent hoặc suy đoán schema/quy tắc kế toán. Ghi TBD.
6. Bảo toàn thay đổi local. Kiểm tra Git trước sửa, chỉ stage file thuộc task.
   Chỉ commit/push/merge/tạo/xóa repo/đổi visibility khi được yêu cầu; không force
   push, ghi đè lịch sử hoặc tạo trùng repository.
7. Chức năng đúng + bằng chứng phù hợp + targeted validation đủ điều kiện REVIEW.
   Tech Lead review trước DONE; cần criteria/tests liên quan đạt và SHA/bằng chứng
   đã xác minh. BLOCKED ghi lý do/next action; REVIEW ghi phần chờ nghiệm thu.
   Khi Git và tài liệu mâu thuẫn, xác minh thực tế rồi cập nhật.

## Bảo vệ thiết yếu cho dữ liệu và local demo

- Giữ source provenance cho dữ liệu tài chính; không dùng dữ liệu giả như thật.
- Raw OCR JSON, JSONL, ảnh và log trong `data/raw/`, `data/processed/` là read-only.
  Nếu được giao di chuyển: không ghi đè đích, đối chiếu metadata/mẫu trước/sau.
  Kết quả mới ở vị trí riêng được giao; giữ JSON Colab, ánh xạ bên ngoài.
- Không hardcode/commit/leak secrets, API keys, `.env` thực tế, tài liệu riêng tư,
  dataset/Drive/OCR/PDF/ảnh/normalized/canonical hoặc đường dẫn cá nhân. Kiểm tra
  ignore/index/staged; chỉ bỏ khỏi index khi cần, giữ local. Báo dữ liệu/secrets
  trong lịch sử, không tự rewrite Git. Không ghi secrets vào log.
- Cấu hình bằng biến môi trường/đường dẫn tương đối; `.env.example` chỉ có mẫu
  không bí mật. Không cho truy cập file ngoài storage được cấu hình.
- Giới hạn upload PDF và số request để tránh lỗi/tốn tài nguyên; không tự chuyển
  API trả phí hoặc retry vô hạn. Mọi LLM qua Gateway chung, hỗ trợ đổi model,
  structured outputs và chi phí; không tạo implementation giả.
- Không tự thêm authentication/RBAC, enterprise frameworks, distributed controls,
  audit lớn, hàng chục security edge-case tests, bảo vệ trùng chức năng hoặc
  hardening public production khi task không yêu cầu. Giữ validations hiện có;
  không mở rộng task để xử lý rủi ro giả định ngoài phạm vi local demo.

## Kiểm thử và CI tối thiểu

- Mặc định 1–3 targeted tests cho logic chính nếu cần; một integration smoke cho
  luồng thực tế liên quan khi đổi chức năng. Docs-only không cần smoke.
- Lint/format file đã sửa nếu áp dụng; build frontend khi thay đổi ảnh hưởng build.
  Khi sửa planning, chạy `python scripts/check_planning.py`; dùng `.[dev]` khi cần.
  Chạy `git diff --check` trước bàn giao.
- Không bắt full unit/browser/regression suite mỗi task. Full regression chỉ khi
  thay đổi module chung có rủi ro lan rộng, chuẩn bị nghiệm thu milestone quan trọng
  hoặc Tech Lead yêu cầu cụ thể.
- Không viết hàng chục tests cho tình huống cực hiếm; không xóa tests hiện có để
  giảm số lượng. Chỉ giảm tests mới và tần suất chạy.
- CI mặc định Python 3.12, Ruff lint/format, planning checker và unit tests trọng
  tâm; frontend typecheck/build và browser smoke giới hạn khi có thay đổi liên quan.
  Không bắt matrix 3.11/3.12 cho mọi PR; full regression có thể chạy thủ công.
  Không tắt toàn bộ CI hoặc gọi smoke PASS là chất lượng tài chính.

## Engineering tests và research evaluation

Engineering smoke chỉ trả lời pipeline có chạy không. Research evaluation phải
đánh giá nhận diện PDF scan thực tế, độ đúng số liệu trích xuất, provenance đúng
trang/ô nguồn, QA grounded và lợi ích thực tế của Multi-Agent. Ưu tiên tài nguyên
cho đánh giá này trong task/ngân sách được giao. Không báo synthetic test PASS như
bằng chứng hệ thống đạt chất lượng tài chính.

## Quota và tài liệu tối thiểu

- Chỉ đọc code/tài liệu cần thiết; không đọc lại hàng loạt tài liệu không đổi.
  Ưu tiên sửa nhỏ, trực tiếp; tái sử dụng contracts, tránh abstraction/validation
  trùng lặp, framework/tooling hoặc thư viện AI lớn chưa cần.
- Không chạy lại lệnh PASS nếu không có lý do mới; không polling/chờ CI nhiều vòng.
  Một run thành công đúng implementation SHA đủ bằng chứng engineering trong phạm
  vi đó. Phân biệt kết quả local, CI và benchmark.
- Không benchmark, Gemini live calls hoặc xử lý dataset lớn ngoài task/ngân sách.
- Mỗi task chỉ cần status, implementation SHA đã xác minh (hoặc chưa commit),
  thay đổi chính, tests thực sự đã chạy và đúng một next action. Giữ registry là
  nguồn chính; handoff ngắn nếu cần resume. Dashboard chỉ cập nhật khi số đếm/trạng
  thái thay đổi; current-status/spec chỉ cập nhật thông tin cần cho công việc đó.
  Không bắt buộc lặp nội dung ở mọi tài liệu hoặc viết validation report dài.
- Không tạo nhiều vòng review/checkpoint hình thức; không gọi code không chạy được
  là checkpoint ổn định. Báo cáo ngắn, kết thúc khi đạt criteria REVIEW; không tự
  nghiệm thu DONE hoặc bắt đầu task khác.

## Storage Hygiene & Artifact Lifecycle Policy

- Trước Goal có thể tạo nhiều dữ liệu, chạy `python scripts/project_storage.py audit`.
  Cảnh báo khi ổ chứa checkout còn dưới 15 GiB. Ưu tiên dùng lại corpus, model,
  index và cache. Chỉ chọn mẫu cần thử, tránh nhân bản cả bộ dữ liệu.
- Dùng `artifacts/temporary/TASK-ID/` cho dữ liệu tạm, giữ riêng dữ liệu độc bản
  ở `artifacts/preserved/TASK-ID/` hoặc đường dẫn chuẩn đang được tham chiếu.
  Checkpoint ghi đường dẫn, SHA và trạng thái, không sao chép workspace.
- Đóng gói tối thiểu thành `artifacts/TASK-ID.zip`. Giữ một bản bàn giao chính thức.
  Kiểm CRC, manifest SHA-256 và khả năng áp dụng patch trên đúng mốc nếu có.
  Chỉ thu ảnh cần cho tiêu chí UI và trạng thái quan trọng. Task ngoài UI không
  mặc định cần video hay ảnh.
- Sau xác minh, tự dọn thư mục giải nén thử, bản export, cache build và dữ liệu
  trung gian do chính Goal tạo nếu đã xác nhận phạm vi, không còn phụ thuộc,
  dữ liệu riêng hoặc file đang dùng. Không tích lũy worktree thử. Giữ các giới hạn
  Git ở trên. Không tự xóa file Owner, dữ liệu trả phí hoặc độc bản, kể cả khi
  có ZIP chưa bao phủ chúng.
- Khi checkpoint và bàn giao, kiểm tra dung lượng còn lại, ghi kích thước artifact
  cuối và những tệp tạm chưa dọn cùng lý do. Xem [hướng dẫn](docs/web/STORAGE.md).

## FinTrace từ WEB-05B

- Local và Docker mặc định độc lập Supabase. Cloud dùng thư viện mẫu riêng và đúng một backend cho project. Xem `docs/web/WEB-05B.md`.
- Kiểm tra phiên bản migration trên project trước khi áp dụng. Không phát lại migration đã có. Dữ liệu riêng, SSE, tìm kiếm, PDF, snapshot và usage phải theo danh tính được Auth xác minh.
- Chỉ backend giữ secret. Thử Google bằng Chrome cá nhân của Owner. Dùng danh tính thử nghiệm riêng để kiểm RLS, không mượn dữ liệu tài khoản thật. Hạn mức chạy AI theo từng Goal.
