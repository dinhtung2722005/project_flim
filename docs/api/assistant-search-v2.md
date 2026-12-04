# Chatbot search v2: bộ lọc, ngữ nghĩa và phản hồi

Cập nhật: 03/12/2026 — Asia/Saigon. Chạy tại E:\pj-Flim, giao diện http://localhost:3000/assistant.

## Những phần đã triển khai

| Phần | Hành vi |
| --- | --- |
| Điều kiện phức tạp | Năm chính xác/khoảng năm/trước/sau, nhiều thể loại, loại trừ thể loại/quốc gia/phim, chỉ phim đang phát được |
| Tìm kiếm | Tên/alias/từ khóa, Damerau cho lỗi gõ và đảo ký tự, kết hợp E5 đa ngôn ngữ khi cần tìm theo nội dung |
| Tốc độ | Câu hỏi xác định rõ đi nhánh Node CATALOG; giao diện ghi Tra cứu nhanh. Câu cần model giữ OLLAMA/Qwen |
| Hỏi tiếp | Giữ query và điều kiện từ parent; “chỉ lấy phim đang xem được”, “giữ thể loại nhưng đổi năm”, “bỏ phim này” |
| Đánh giá chất lượng | Benchmark 200 biến thể có nhãn, regression API/database/Chrome/queue và model/embedding thật riêng |
| UX/phản hồi | Bộ lọc đang áp dụng, lý do kết quả, chế độ/thời gian, Đúng ý/Không phù hợp và lý do phản hồi |

Ví dụ:
- Tìm phim Hàn hài sau 2020, không kinh dị.
- Tìm phim từ 2010 đến 2020.
- Tìm phim Hitpgi.
- Tìm phim về du hành thời gian.
- Chỉ lấy phim đang xem được.
- Giữ thể loại nhưng đổi năm 2024.
- Bỏ phim này.

Nếu có nhiều phim, hãy chọn card hoặc nói “phim thứ hai” trước khi hỏi về một phim. Tên đặt trong dấu ngoặc kép được ưu tiên như tên phim; “Tìm phim 1917” không tự biến thành bộ lọc năm.

## Cài và khởi động

Qwen local đã có hướng dẫn riêng trong assistant-local-model.md. E5 dùng CPU, không chiếm thêm VRAM của Qwen.

~~~powershell
npm.cmd run assistant:semantic:setup
npm.cmd run assistant:start:local
~~~

Setup embedding tải Torch CPU/model theo revision, smoke trước khi bật cấu hình. Khi đã cài, assistant:start:local dùng lại dependency/weights, phục vụ model embedding ở chế độ offline. Cold startup có thể lâu; readiness chờ sẵn sàng trước khi API/worker khởi động.

Cấu hình mẫu trong .env.assistant.example:
- ASSISTANT_FAST_PATH=false
- ASSISTANT_SEMANTIC_SEARCH=false
- ASSISTANT_SEMANTIC_ORIGIN=http://127.0.0.1:8011

Local hiện bật cả hai. Sau khi đổi cấu hình phải restart API/worker. Tắt semantic thì còn lexical/fuzzy; khi dịch vụ semantic lỗi, kết quả có notice về chế độ giảm chức năng, không gắn nhãn HYBRID_E5 giả.

Container pj-flim-assistant-semantic bind 127.0.0.1:8011, yêu cầu service key cho POST /rank, giới hạn CPU/RAM riêng. Key trong .local/assistant/semantic.env; không đưa vào browser, notebook hoặc Git. Dependency/weights trong .local/assistant/semantic-deps và embedding-models. Không dùng Colab để phục vụ HTTP cho website.

## Thuật toán và điều kiện dữ liệu

1. DTO kiểm kiểu, giới hạn và danh sách điều kiện; parser phân tích câu rõ ràng bằng metadata thể loại của database. Khoảng năm mâu thuẫn yêu cầu làm rõ, không tự nới điều kiện.
2. API dựng fastPlan/searchState từ message và parent của đúng owner. Client không được tự gửi fastPlan, executionMode hoặc candidateTitleIds.
3. Outbox/RabbitMQ vẫn vận chuyển run. Worker thực hiện fast-results bằng Node hoặc gọi Python/Qwen; cả hai đi qua lease, session, tool/proof và complete validator.
4. Catalog áp dụng publication và mọi hard filter trước ranking. Không còn chỉ lấy 1000 phim xuất bản gần nhất: truy vấn tập đủ điều kiện của catalog.
5. Tên/alias khớp rõ được ưu tiên. Fuzzy hỗ trợ thay/thiếu/đảo ký tự; lexical còn đọc synopsis, thể loại và người tham gia.
6. Khi cần ngữ nghĩa, CPU E5 mã hóa query và metadata công khai, lấy cosine; hợp nhất lexical/semantic bằng reciprocal rank fusion với hằng số 60, ưu tiên exact name. Ngưỡng cosine hiện 0,78, cần hiệu chỉnh tiếp trên catalog/câu hỏi thực tế.
7. Backend kiểm lại facts/version/publication/filter ở complete và GET, rồi dựng câu trả lời. Model không tự viết điểm, tạo ID hay xuất URL video.

E5: intfloat/multilingual-e5-small, revision 614241f622f53c4eeff9890bdc4f31cfecc418b3, vector 384 chiều; query:/passage:, chuẩn hóa L2, tối đa 512 tokens, CPU. Theo [model card chính thức](https://huggingface.co/intfloat/multilingual-e5-small). Không gửi body review hoặc lịch sử xem riêng tư cho embedding/LLM.

Phim không có năm không đáp ứng khoảng năm. Với điều kiện loại trừ, phim thiếu trường phân loại cần thiết cũng không được coi là đã xác nhận đáp ứng. Có notice giải thích điều này. Phim có metadata công khai chưa có video vẫn được tìm bằng câu thông thường; chỉ yêu cầu đang xem được mới áp dụng readiness gate.

Các điều kiện đang hỗ trợ: kind, year, yearFrom, yearTo, genre, genres (AND), excludeGenres, country, excludeCountries, excludeTitleIds, playableOnly. Genre dùng slug của catalog; country dùng ISO hai chữ. OR giữa các thể loại, lọc theo điểm và ngắn hơn chưa có hợp đồng hard filter đầy đủ; không coi đây là điều kiện đã được bảo đảm.

## Cache và khả năng phục vụ

Vector cache: LRU 4096 entry theo model revision + hash text; sửa metadata tạo key mới. Ranking cache: tối đa 100 entry, TTL 60 giây, key gồm query, ID và văn bản của tập ứng viên sau lọc hiện hành. Có single-flight cho request trùng.

Mỗi lần tìm vẫn đọc tập phim công khai hiện tại. Cache không quyết định quyền hiển thị; ID từ semantic service phải nằm trong tập ứng viên, score/revision/schema được kiểm tra. Trả về không dùng metadata cache để bỏ qua version guard.

Worker prefetch 4 để luồng Node nhanh có thể đi cùng lượt model; Qwen được serialize trong worker và Python giữ giới hạn inference một lượt. Đây là tối ưu local có giới hạn, chưa phải triển khai nhiều replica/HA hoặc SLA tải.

Index embedding hiện là cache trong RAM và exact dense scoring trên tập đủ điều kiện; chưa có ANN/vector index bền hoặc indexing worker. Truy vấn lớn vẫn có chi phí đọc catalog và encode cache miss; cần benchmark và thiết kế indexing trước khi mở rộng catalog lớn.

## Hợp đồng API

Create/poll/cancel run giữ đường dẫn cũ. filters={} xóa điều kiện, bỏ filters thì kế thừa parent. UI chỉ gửi lại bộ lọc khi người dùng đổi/xóa; khi hỏi tiếp sẽ kế thừa điều kiện đã phân tích ở server.

Kết quả bổ sung:
- appliedFilters, notices, retrieval.method/query/cacheHit.
- cards[].matchReasons.
- engine phản ánh đúng CATALOG hoặc OLLAMA.
- durationMs là thời gian xử lý sau claim; totalDurationMs gồm chờ hàng đợi tới khi hoàn tất.
- userFeedback là null hoặc phản hồi đã lưu.

PUT /api/v1/assistant/runs/{id}/feedback:

~~~json
{"rating":"DOWN","reason":"NOT_RELEVANT"}
~~~

rating: UP/DOWN; reason tùy chọn: NOT_RELEVANT, WRONG_FILTER, MISSING_DATA, TOO_SLOW, OTHER. Không nhận comment tự do hoặc owner từ client. Chỉ owner còn phiên hợp lệ được ghi trên run SUCCEEDED, chưa hết hạn. Gửi lại cùng giá trị là idempotent; khác owner trả 404, run chưa hoàn tất trả 409, DTO sai trả 422.

Feedback lưu ở assistant_runs.user_feedback; không thay updated_at của run để giữ thời gian hoàn tất. Hết retention/xóa run thì feedback theo run. Chưa tự huấn luyện model hoặc điều chỉnh trọng số từ feedback.

Migration bổ sung: docs/design/sql/movie-assistant-search-v2.sql, được gọi bởi db:assistant. Không thêm bảng/quyền: 59 bảng, thêm cột/constraint. Swagger hiện 126 operation/98 paths.

## Kiểm thử và giới hạn nghiệm thu

~~~powershell
npx.cmd ts-node --project apps/api/tsconfig.json tests/assistant-search-logic.test.ts
npm.cmd run benchmark:assistant:search -- --semantic
npm.cmd run test:assistant
~~~

test:assistant cần cấu hình database kiểm thử; có thể bật PJ_FLIM_TEST_ASSISTANT_E2E=true để chạy Chrome/queue trên database dùng một lần. Python dùng unittest discover với requirements-test; không cài embedding runtime vào kernel Colab của người dùng.

[Báo cáo kiểm thử](../testing/assistant-search-v2-2026-12-03.md) phân biệt fixtures, embedding/Qwen thật và website local. Benchmark 200 biến thể là dữ liệu thử có nhãn, không phải 200 cuộc trò chuyện người dùng. Notebook chỉ được đóng gói/source-check trong lượt này.

Chưa triển khai cá nhân hóa riêng tư, search web, tổng hợp body review bằng AI, neural reranker, ANN/index bền, tự học feedback, load/HA hoặc production.

## Lời chào và câu xã giao — sửa lỗi 03/12/2026
Trước đây “hi” đi vào tìm phim; khi có bộ lọc kế thừa, planner coi mọi câu là SEARCH. Hiện conversationTopic trong packages/assistant/src/conversation.ts nhận diện toàn bộ câu chào/cảm ơn/tạm biệt/hỏi khả năng bằng mẫu giới hạn. conversationPlan chạy trước searchPlan và độc lập ASSISTANT_FAST_PATH. Kết quả đi qua queue/lease/search_help/proof/complete như cũ, engine CATALOG, không cần Qwen hoặc E5 cho lời chào.

Các HELP article chat-greeting/chat-thanks/chat-goodbye/chat-capabilities có nội dung do server định nghĩa; truy vấn chat-* chỉ lấy đúng article, không ghép hướng dẫn khác. HELP thông thường không xếp hạng những article xã giao này. Giao diện dùng Phản hồi nhanh, không hiện bộ lọc/UP-DOWN trên lượt xã giao. Nguồn HELP vẫn được xác minh.

Parent xã giao giữ searchState và candidateTitleIds đã do server xác thực; không dùng HELP selection rỗng để xóa danh sách phim. Lượt tiếp theo kiểm lại owner, hết hạn, giới hạn độ sâu và tình trạng công khai của toàn bộ ứng viên; phim ẩn không làm đổi số thứ tự hoặc trở thành lựa chọn hợp lệ.

Ví dụ thử:
- hi / Xin chào bạn! → lời chào.
- Bạn có thể làm gì? → giới thiệu phạm vi hỗ trợ.
- Tìm phim Sunshine → hi → cảm ơn → Nội dung phim thứ hai: giữ đúng thứ tự.
- Sau lời chào, Chỉ lấy phim đang xem được giữ query/bộ lọc tìm trước đó.
- Hi, tìm phim Hitpig: parser bỏ lời chào trước yêu cầu tìm rõ.
- Tìm phim Hello / Tìm phim "Hi": vẫn tìm tên phim.

Đây là router xã giao có giới hạn, không phải huấn luyện lại model hoặc bảo đảm hiểu mọi cách diễn đạt. Câu chưa khớp tiếp tục theo luồng tìm kiếm/model hiện có. Không đổi Python/notebook, database migration, hợp đồng API hoặc quyền.
