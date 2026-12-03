# Kiểm thử chatbot search v2 — 03/12/2026

Phạm vi: sáu phần người dùng yêu cầu sau đánh giá chatbot: điều kiện tìm kiếm, ngữ nghĩa/typo, tốc độ, hỏi tiếp, đo chất lượng và UX/phản hồi.

## Bằng chứng tách theo lớp

| Lớp | Kết quả |
| --- | --- |
| Python | 199 tests: 197 đạt, 2 optional widget skip, 0 lỗi. Encoder/model trong unit tests là fixtures; không coi đây là 199 inference thật |
| Logic TypeScript | 30 checks cho parser/refinement, Damerau, proof ID, schema/revision/cache/single-flight và fallback khi semantic lỗi |
| API/database/queue/Chrome | 495 checks, gồm 82 search-v2 và 50 E2E; 59 bảng trong database dùng một lần |
| Provider trong integration | OMDb HTTP fixture/TMDB cache; không chứng minh vừa đồng bộ điểm/review thật |
| Embedding thật | E5 CPU/pinned revision, smoke +10 topic có nhãn riêng và benchmark hybrid; không Qwen trong các phép đo này |
| Website thật | 8 lượt CATALOG nhanh +1 lượt OLLAMA/Qwen thành công qua outbox/RabbitMQ/Node/Python/gateway |
| Chrome với database hiện tại | 4 lượt CATALOG, range/exclusion, giữ và xóa điều kiện, feedback lưu thật, typo, 390 px không tràn ngang, 0 pageerror, logout204 |
| Build | API/web TypeScript và Vite, Prisma generate, OpenAPI export đạt; warning chunk hls >500kB hiện có không làm build thất bại |
| Notebook | 10 code cells/44 files/41 Python sources, AST/hash/source khớp và output sạch; chưa chạy lại Colab |

## Chất lượng tìm kiếm

Bộ dữ liệu: 50 base cases có nhãn ×4 biến thể hoa/thường/không dấu/dấu câu =200. Đây là dữ liệu synthetic/curated cho regression, không phải 200 cuộc hội thoại người dùng hay đánh giá độc lập.

- 80 biến thể điều kiện: 80/80 đạt.
- 120 truy vấn xếp hạng: 40 tên chính xác,40 lỗi gõ,40 nội dung.
- Baseline top1 83.3%, top5 90.0%, MRR@5 0.8611.
- Hiện tại top1 90.8%, top5 97.5%, MRR@5 0.9278.
- Nhóm exact/typo: top5 đều100%; nhóm nội dung: top1 72.5%, top5 92.5%.
- Retrieval/parser p50 0.52ms, p95 35.09ms; đã có cache, không gồm auth/queue/Qwen/browser.

Smoke embedding riêng 10 topic tiếng Việt trên mô tả synthetic, encoder E5 thật: top1 8/10, top5 10/10; request thiếu key403, document-cache hits được kiểm. Hai phép đo dùng dữ liệu/cách xếp hạng khác nhau, không gộp thành một chỉ số.

Ngưỡng cosine0,78 và RRF60 hiện là baseline; chất lượng ngôn ngữ mở còn cần dữ liệu thật/negative examples lớn hơn. Chưa đo precision toàn catalog hay p95 dưới tải.

## Độ trễ qua API/queue thật

| Case | Trạng thái / chế độ thực | Tổng ms gồm polling | Xử lý sau claim ms |
| --- | --- | --- | --- |
| range-and-exclusion | SUCCEEDED / CATALOG | 929 | 63 |
| typo | SUCCEEDED / CATALOG | 959 | 33 |
| refine-playable | SUCCEEDED / CATALOG | 910 | 21 |
| refine-year | SUCCEEDED / CATALOG | 1157 | 30 |
| exclude-current | SUCCEEDED / CATALOG | 928 | 30 |
| semantic | SUCCEEDED / CATALOG | 1152 | 116 |
| semantic-cached | SUCCEEDED / CATALOG | 948 | 40 |
| fast-during-model | SUCCEEDED / CATALOG | 1341 | 35 |
| model-fallback | SUCCEEDED / OLLAMA | 10298 | 9559 |

Tám lượt nhanh: p50 959ms, p95 1341ms. Đây là mẫu nhỏ local, không phải SLA hoặc benchmark nhiều người.

Qwen thật: 10298ms; tra cứu nhanh gửi cùng lúc hoàn tất trong 1341ms, trước lượt model. Worker prefetch4 và khóa Qwen trong một worker giúp trường hợp này, chưa chứng minh không có head-of-line blocking khi nhiều lượt model lấp hết cửa sổ.

Semantic repeat có cacheHit=true; backend đọc metadata hiện hành trước khi dùng ranking cache. Chưa benchmark HTTP trên hàng chục nghìn phim/cache miss.

## Regression và bảo mật

- Khoảng năm, quốc gia, nhiều thể loại và loại trừ áp dụng trước ranking.
- Phim thiếu thông tin cần cho điều kiện loại trừ không được coi là đáp ứng. Gỡ/sửa phim và proof/session/version vẫn bị kiểm lại.
- Fixture hơn1000 phim mới không làm mất phim cũ được tìm đích danh.
- Parent cùng owner; ordinal không đổi số khi candidate bị ẩn; browser không được tự cấp fastPlan/executionMode/candidate IDs.
- Phản hồi chỉ owner/session hợp lệ trên run SUCCEEDED, DTO sai422, khác owner404, pending/cancelled409; cùng giá trị idempotent, UP xóa reason khi không gửi.
- Semantic service cần key, loopback, không fetch URL trong metadata; response ID/revision/score giả bị từ chối. Vector cache invalidated theo text hash, giới hạn dung lượng và single-flight.
- Model gửi kind=movie bị reject nghiêm ngặt. Tool observation trả schema/literal enum và field error an toàn, không input/ctx/prompt/credential để model sửa trong một repair round; max4model/6tool/120s giữ.
- CATALOG được ghi/hiển thị đúng cho nhánh không chạy Qwen; không đổi engine để che model lỗi.

## Artifacts và schema

Evidence riêng tư: .local/assistant/upgrade2/live.json, browser.json, benchmark-hybrid.json, semantic-live.json, desktop.png, mobile.png. Backend: .local/assistant/tests/backend-result.json. Không commit runtime/weights/keys.

Migration additive movie-assistant-search-v2.sql đã áp dụng local, thêm assistant_runs.user_feedback/constraint; không thêm bảng/quyền. Prisma đã đồng bộ. OpenAPI 126 operations/98 paths; endpoint mới PUT /api/v1/assistant/runs/{id}/feedback. Rerun migration idempotent; schema remains59tables.

Notebook SHA-256: b4eea11eca61aca50b1067394ca34bba2be117e64108c8a57a5aaf16d35384ef. Chỉ static/source sync, không nghiệm thu lại Colab.

## Giới hạn còn mở

Chưa có ANN/vector index bền/indexing worker; hiện scan tập công khai và cache exact scoring. Chưa có cá nhân hóa riêng tư, search web, tự học feedback, tổng hợp body review bằng AI, neural reranker, real-user quality/load/HA/production acceptance. Không dùng các phép thử này để chuyển toàn bộ AG/REC/EXT thành DONE.

[Runbook và thuật toán](../api/assistant-search-v2.md).

## Regression lời chào — bổ sung 03/12/2026
Người dùng gửi ảnh “hi” nhận EMPTY/Chưa tìm thấy phim. Đã sửa phân loại trước bộ lọc, thêm HELP evidence riêng, giữ ngữ cảnh qua lượt xã giao và điều chỉnh UI.

- Logic TypeScript: 177 checks đạt; lời chào Việt/Anh có/không bộ lọc và ngữ cảnh, cảm ơn/tạm biệt/khả năng, câu ghép chào+tìm, tên Hello và tên Hi trong ngoặc kép.
- Backend/E2E cuối: 733 checks đạt, gồm 240 search-v2/50 E2E qua Chrome, RabbitMQ quorum queue và Python CATALOG thật trên database fixture dùng một lần; 59 bảng. Provider trong integration vẫn fixture, không phải Qwen inference.
- Kiểm riêng xã giao khi ASSISTANT_FAST_PATH=true và false với cấu hình OLLAMA: claim/complete engine CATALOG, chỉ một bước search_help, đúng một nguồn HELP, không search_catalog và không trả “Chưa tìm thấy”.
- Query/bộ lọc/thứ tự hai phim được giữ qua hi và cảm ơn. Chọn phim bị ẩn sau lượt chào bị chặn AGENT_CONTEXT_CHANGED; khác owner bị404.
- Chrome trên website/database local hiện tại: 7/7 lượt SUCCEEDED. Hi với bộ lọc năm1901 vẫn chào đúng; hỏi khả năng; browse → Xin chào → phim thứ hai đúng Harry Potter → refine playableOnly → cảm ơn. Nhãn Phản hồi nhanh, ẩn feedback/chip lọc ở lời chào. 0 pageerror,390px không tràn ngang,logout204.
- Build API/web TypeScript/Vite đạt. API được khởi động lại với mã mới. Không đổi Python hoặc notebook và không dùng kết quả này làm nghiệm thu Colab/Qwen/production.

Artifacts riêng tư: .local/assistant/greetings/browser.json, greeting-desktop.png, conversation-mobile.png; .local/assistant/tests/backend-result.json. Các con số ở phần đầu tài liệu ghi lần nghiệm thu search-v2 trước bản sửa này.
