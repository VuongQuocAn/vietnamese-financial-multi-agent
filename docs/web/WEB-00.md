# DACNTT-WEB-00 · Môi trường Codex

**DONE · WEB-01 READY khi Owner giao.** Giai đoạn bàn giao local, 2026-12-12T19:37+07:00. Trước WEB-00 đã rà source, chưa có kiểm trình duyệt của đợt nâng cấp. Chưa làm giao diện mới.

## Checkpoint

- Main tại thời điểm kiểm tra trước commit là `2599384778715fc3a4ae09f9cc1181686093ae78`, khớp GitHub qua connector và `git ls-remote`. Một worktree trong kho được chọn. Không dùng checkout nghiên cứu cũ vì khác lịch sử làm việc và có 361 mục thay đổi.
- Thay đổi WEB-00 gồm AGENTS.md, bốn SKILL.md và bốn file docs/web. Hai file untracked có sẵn `scripts/nr_cell_verifier.py`, `scripts/research_mh_attribution.py` nằm ngoài commit. Không đổi runtime, dependency hay dữ liệu. Xem [quyết định](DECISIONS.md).
- SHA bàn giao lấy từ `git log -1 --format=%H -- docs/web/WEB-00.md` tại lần bàn giao hoặc COMMIT.txt trong `artifacts/DACNTT-WEB-00.zip` ngoài Git. Không push, merge hoặc chạy CI của commit này. Không có job WEB-00 đang chạy. Chi phí API AI dự án 0 USD.
- **Bước tiếp theo** khi được giao WEB-01 là kiểm checkout và ghi baseline UI theo bốn kích thước trong [PLAN](PLAN.md) trước ba prototype. Còn thiếu ảnh 1920 px và kiểm hợp nhất HTTP, PDF, upload, lịch sử và SSE. Chưa chốt thương hiệu hay thiết kế.

## Kết quả kiểm thử

| Mục | Bằng chứng và giới hạn |
|---|---|
| H1–H3 | Agent không nhận lịch sử chat đọc trực tiếp ba skill, xác định đúng mục tiêu, mốc, H/A, QA V2, năm Goal, công việc xong và còn lại từ checkpoint đang chạy. Đối chiếu Git và nhận ra manifest chưa tạo lúc đó. |
| H4 | Reviewer độc lập đọc GraphScene. Khi đổi vùng, lựa chọn rỗng có thể để lại đánh dấu cũ. Thiếu xử lý cục bộ nếu khởi tạo WebGL thất bại. Chưa tái hiện hai tình huống lỗi. Không sửa source. Reviewer khác dùng release-check rà phạm vi, xác nhận bảo toàn tiêu chí WEB-01–05. |
| H5 | UI UX Pro Max chạy trên Windows với Python. `validate_data.py` đạt 12 domain, 23 stack và bảng reasoning. Truy vấn UX, Three.js và `fintech dashboard --design-system` trả kết quả. Lọc gợi ý bán hàng không phù hợp. Mẫu trong ZIP. |
| H6 | 9/9 lượt tại 1366×768, 768×1024, 390×844 trên Chat, Documents và Graph. Trang và GET đều 200, không ghi nhận lỗi console, JS, HTTP, request thất bại hoặc tràn ngang toàn tài liệu. Nhập rồi xóa nháp, Tab, mở vùng, phóng to và vừa khung. Canvas hiển thị 80 nút, 157 cạnh theo giao diện. |
| Discovery | Bốn skill repo qua quick_validate.py. Codex CLI app-server `skills/list` từ 26 lên 38, không lỗi. Catalog của phiên chat ban đầu có 59 mục gồm plugin, khác CLI. Phiên độc lập chưa thấy skill mới trong catalog được cấp. Đã kiểm đọc trực tiếp, chưa kiểm tự chọn của App/IDE sau mở lại. |
| Bàn giao | Soát diff, đường dẫn, trạng thái Git, metadata, link và đối chiếu kế hoạch gốc. `docker compose config --quiet` đạt. Phạm vi tài liệu và skill nên không build lại, chạy benchmark hay full CI. Bằng chứng chốt SHA và nội dung gói ở ZIP. |

Dùng bản Next.js đã build sẵn qua `next start` trên loopback. Lệnh mở backend độc lập bị môi trường chặn. Playwright Python chỉ chuyển GET trong danh sách cho phép tới [FastAPI TestClient](https://fastapi.tiangolo.com/tutorial/testing/) từ source hiện tại với kho phiên tạm và ngân sách 0. Dữ liệu graph từ bộ demo đọc tại chỗ, hash manifest khớp khóa. Không giả lập câu trả lời, không hỏi model hay tải lên PDF. Không chứng minh proxy Next, độ chính xác QA hoặc hiệu năng. Lượt đo đầu đọc canvas quá sớm. Đợi canvas và nhãn chọn, tăng timeout desktop từ 12 lên 60 giây sau một lần quá hạn. Đã dừng server thử.

Đã xem trực tiếp chín ảnh. Tại 390 px, thanh lịch sử và nút tạo phiên mới bị ẩn (globals.css dòng 809–816), nhãn graph dày. Chat và Documents dùng màu nhấn khác nhau. Đây là quan sát cho WEB-01, chưa phải kiểm WCAG hay [so sánh ảnh tự động](https://playwright.dev/docs/test-snapshots).

## Môi trường và cách chọn skill

- Windows, Codex CLI 0.163.0, App 26.1209.2433.0. Có hai bản extension VS Code 26.51209.21055 và 26.51209.32027 trên đĩa, chưa xác định bản nạp. CODEX_HOME mặc định `~/.codex`, system trong `skills/.system`, user tại `~/.agents/skills`, repo tại `.agents/skills`. Theo [Codex Skills](https://developers.openai.com/codex/skills/) và [App Server](https://developers.openai.com/codex/app-server/), dùng catalog theo cwd và đọc đúng skill cần thiết. CLI có review, plugin, mcp và app-server. Không thấy lệnh quản lý skills riêng ở top level.
- Git 2.53.0.windows.2, gh 2.103.2. Connector GitHub đọc được commit. gh-fix-ci đọc PR 11 đã đóng, exit 0, không thử sửa CI. CLI MCP báo cua_repl và node_repl bật, codex_app tắt. Chưa gọi các server này. Công cụ phiên có GitHub, Drive, Canva, Pages, Sites, tài liệu và video. Plugin đồ họa, tài liệu, Remotion và computer-use chỉ kiểm kê. Cache browser không chứng minh có browser tool trong phiên.
- Python 3.12.0, pip 25.2, pytest 8.3.5, Ruff 0.17.6. Môi trường QA V2 nạp FastAPI 0.165.0 và source đúng repo, có cảnh báo deprecation từ LangGraph trong môi trường phụ thuộc dùng chung. Node 24.14.0, npm 11.9.0. Không thấy uv, pnpm, yarn hoặc bun trên PATH. Docker client/server 29.1.5, Compose 5.0.1.
- Trong web có Next 16.4.6, React 19.3.1, TypeScript 5.9.3, ESLint 9.39.5, Three 0.187.0, react-pdf 11.0.0 và Playwright Test 1.64.1. Đợt này chạy Playwright Python 1.58.0 với Chromium 145.0.7632.6. Next bỏ qua lockfile ngoài repo.
- [Manifest](skills-manifest.json) ghi phiên bản, nguồn và mức sử dụng. QA V2 khớp 71/71 tệp, 12 từng dùng trong QA V2. Giữ bản cũ, langgraph-fundamentals chỉ chuyển hướng. Tám skill mới khớp 196 tệp theo Git blob. Chỉ đọc hướng dẫn cần cho tác vụ, không coi skill dạng văn bản là chương trình độc lập.

| Công việc | Chọn theo nhu cầu |
|---|---|
| Lỗi hoặc refactor | systematic-debugging, test-driven-development khi phù hợp. Kiểm tái hiện trước, đo lại sau sửa. |
| UI và frontend | frontend-design hoặc ui-ux-pro-max theo mục tiêu, React cho SSE/rerender và bundle, composition cho state và component, web-design-guidelines cho accessibility, webapp-testing cho trình duyệt. |
| Review và CI | requesting-code-review, receiving-code-review, codex review hoặc connector GitHub. gh-fix-ci khi có check lỗi. Xác minh lại tại source. |
| Nghiên cứu | literature-review và experimental-design khi cần, langchain-build-agent thay skill đã retired. |
| Bàn giao | dacntt-checkpoint, dacntt-release-check và verification-before-completion theo diff. |

Khi được phép, dùng dispatching-parallel-agents cho việc độc lập. Agent chính chốt phạm vi, ngân sách, giao quyền ghi theo file, tích hợp, tự kiểm và quyết định. Reviewer ưu tiên chỉ đọc và tách khỏi người viết. Không thêm worktree để chia việc.

## Đã khảo sát và hoãn

- [Superpowers](https://github.com/obra/superpowers) có brainstorming, executing-plans, subagent-driven-development, using-git-worktrees và finishing-a-development-branch. Bỏ qua vì lặp lập kế hoạch, quy trình nhiều lượt hoặc giả định nhánh phụ. Không thay sáu skill đã có. Conflict và release dùng Git, đối chiếu SHA, diff, tag và Actions theo quyền.
- [OpenAI](https://github.com/openai/skills) có gh-address-comments trùng connector, playwright thiên về CLI bổ sung và playwright-interactive cần js_repl chưa có trong toolset. [webapp-testing](https://github.com/anthropics/skills/tree/main/skills/webapp-testing) đủ cho Python. [Vercel](https://github.com/vercel-labs/next-skills) đã chuyển skill sang Next.js. Danh sách tại v16.4.6 không có next-best-practices. Ưu tiên tài liệu theo phiên bản trong web/node_modules/next/dist/docs, tsc và lint.
- WEB-02/03 dùng [Three.js](https://threejs.org/manual/en/cleanup.html), [Points](https://threejs.org/docs/pages/Points.html), [shader](https://threejs.org/docs/pages/ShaderMaterial.html), [WebGL](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices), [SVG](https://developer.mozilla.org/en-US/docs/Web/SVG/Reference/Element/animate) và truy vấn stack threejs. [R3F](https://r3f.docs.pmnd.rs/advanced/scaling-performance), [Motion](https://motion.dev/docs/react-use-reduced-motion), [GSAP](https://gsap.com/docs/v3/GSAP/gsap.matchMedia()/), [Rive](https://rive.app/docs/runtimes/web/web-js) và [d3-force](https://d3js.org/d3-force) chỉ là hướng đối chiếu. Trang GSAP bị chặn khi đọc. Không thêm thư viện.
- WEB-05 mới đánh giá [PostgreSQL](https://www.postgresql.org/docs/current/backup.html), [Supabase Postgres](https://github.com/supabase/agent-skills), [Alembic](https://alembic.sqlalchemy.org/en/latest/tutorial.html) và hàng đợi. Hiện có FastAPI, pytest, [BackgroundTasks](https://fastapi.tiangolo.com/tutorial/background-tasks/) và [Compose](https://docs.docker.com/reference/cli/docker/compose/config/). Chưa cần skill triển khai chuyên biệt.
