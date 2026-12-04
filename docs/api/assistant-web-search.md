# Chatbot: tìm web khi thiếu dữ liệu

Triển khai 04/12/2026 tại E:\pj-Flim. Nguồn đầu tiên: Wikipedia tiếng Việt và tiếng Anh qua MediaWiki Action API, không cần API key. Đây là fallback metadata giới hạn, không phải trình duyệt web tổng quát hoặc công cụ đọc/tóm tắt review.

## Cách dùng

1. Mở /assistant và đăng nhập.
2. **Tìm thêm trên Wikipedia khi thiếu dữ liệu** bật mặc định theo yêu cầu ngày04/12. Không cần bật thủ công; bỏ chọn để chỉ dùng kho. API default allowExternalSearch=true, false vẫn được tôn trọng và không thừa kế từ parentRunId.
3. Nhập tên rõ, ví dụ **Tìm phim Interstellar**. Kho nội bộ được tra trước. Nếu đã có kết quả phù hợp, không tìm web chỉ để tăng số kết quả.
4. Kết quả ngoài hiển thị thành phần riêng: tên, mô tả ngắn, ngôn ngữ, link bài/phiên bản và thời điểm truy xuất. Khả năng xem trên website chưa được xác minh; không có nút Xem hoặc localTitleId giả.
5. Mặc định tránh tiết lộ nội dung: chỉ tải tên/mô tả ngắn, không lấy đoạn giới thiệu. Bỏ tùy chọn tránh tiết lộ ở lượt mới nếu muốn đọc đoạn giới thiệu tối đa 700 ký tự.

Ví dụ body gửi POST /api/v1/assistant/runs, với Bearer/session và Idempotency-Key như API hiện có:

~~~json
{
  "message": "Tìm phim Interstellar",
  "allowExternalSearch": true,
  "avoidSpoilers": false,
  "limit": 5
}
~~~

## Điều kiện fallback

- allowExternalSearch không bằng false (default=true) và ASSISTANT_WEB_SEARCH không bằng false; không cần cấu hình key mới. Khi false, capabilities.webSearch=false và API không gọi nguồn ngoài.
- Truy xuất nội bộ thực sự rỗng, hoặc một phim đã chọn thiếu synopsis/credit theo câu hỏi. Không coi synopsis bị ẩn do avoidSpoilers=true là thiếu dữ liệu để tìm thêm.
- Tên trong dấu ngoặc kép hoặc yêu cầu rõ “Tìm phim Tên phim” được xem là tra theo tên. Nếu search evidence cùng query ghi hasTitleMatch=false (không exact/title/fuzzy), cho tìm ngoài dù có ứng viên gần nghĩa; UI ghi rõ các kết quả nội bộ chưa khớp tên.
- Khi model chọn EMPTY nhưng tools đã tìm thấy TITLE, không cho lựa chọn đó ép tìm web, trừ trường hợp thiếu khớp tên được chứng minh bằng search evidence như trên. Lời chào, FAQ, yêu cầu làm rõ, episode/playback, rating/review và gợi ý tương tự không dùng fallback này.
- Có từ khóa phim tối thiểu do backend lấy từ planner, tên public của phim đang chọn hoặc tên được trích dẫn. Không gửi nguyên hội thoại. Câu chứa email, URL, số điện thoại/chuỗi số dài hoặc dấu hiệu credential/thông tin riêng tư bị chặn gửi ra nguồn.
- Giữ yêu cầu “trong kho”/playableOnly ở phạm vi local. Wikipedia chỉ hỗ trợ đối chiếu tên, năm và loại ở bản này; có bộ lọc thể loại/quốc gia/khoảng năm/loại trừ thì trả SKIPPED thay vì âm thầm bỏ điều kiện.
- Không lấy điểm IMDb/Metascore từ Wikipedia thay OMDb, không tự nhập metadata/video vào database catalog.

## Luồng backend

~~~text
run + outbox -> RabbitMQ -> worker -> CATALOG hoặc Python/Qwen
 -> tools/evidence nội bộ -> validateCompletion
 -> nếu thiếu dữ liệu và consent: WikipediaSearchClient (ngoài transaction)
 -> kiểm lại session/lease/generation và evidence hiện hành
 -> lưu selection + options.webResult -> polling trả nội dung đã kiểm
~~~

Nhánh ngoài do Node.js điều phối sau khi model/tra cứu nội bộ hoàn tất. Không đưa đoạn Wikipedia vào prompt Qwen hoặc cho Qwen tự chọn URL. Backend dựng câu trả lời có nguồn; nếu cấu hình Gemini, metadata/intro giới hạn được chuyển như dữ liệu không tin cậy để diễn đạt. Nhiều mục trùng tên vẫn hỏi rõ thay vì ghép nguồn. Xem [Gemini](assistant-gemini.md).

Không thêm tool/queue/table hoặc quyền database mới. Snapshot web nằm trong JSON options của run, theo retention 7 ngày đang có; hết hạn hiển thị thì polling ẩn nội dung và yêu cầu hỏi mới. Mỗi lần GET chỉ đọc snapshot, không gọi lại Wikipedia.

Call mạng không giữ khóa row/transaction: người dùng vẫn hủy được. Sau fetch, completion kiểm lại quyền và dữ liệu; phim bị ẩn hoặc lease đổi thì không lưu câu trả lời cũ. Hủy không cam kết hard-kill request tới provider đã gửi, nhưng chặn worker ghi kết quả sau đó.

## Provider, nguồn và ngân sách

- Chỉ HTTPS tới vi.wikipedia.org/w/api.php và en.wikipedia.org/w/api.php; không lấy origin từ user/env/model. Không follow redirect hoặc fetch URL của kết quả, không gửi cookie/JWT/key của website.
- Tối đa 2 request/run: tìm tiếng Việt, chuyển tiếng Anh khi không có kết quả hợp lệ. Lỗi nguồn/429/timeout không đổi ngôn ngữ để thử vượt giới hạn.
- Tối đa 3 kết quả; chỉ namespace bài viết, loại trang định hướng/nhạc phim/film score/game/tiểu thuyết/nhân vật/tập riêng. Đối chiếu token tên, năm và loại theo mô tả; kết quả có thể thiếu hoặc nhiều bản phim trùng tên.
- Timeout 4,5 giây/request; giới hạn body 128 KiB theo byte đọc được sau giải nén. User-Agent nhận diện ứng dụng và repo.
- Tối đa 2 request tra cứu đồng thời và 200 request provider/ngày UTC mỗi API process. Cache tối đa 100 query; FOUND 15 phút, EMPTY 60 giây, không cache lỗi mạng. Key gồm policy/query/năm/loại/spoiler. Đây không phải quota phân tán hoặc bảo đảm SLA.
- Snapshot có policyVersion=wikipedia-v1; kill switch, policy mismatch hoặc expiry sẽ ẩn nguồn cũ. Raw intro không được dùng làm embedding/training hoặc đưa sang Colab trong tính năng này.
- Giữ link bài, revision và nguồn tác giả; UI ghi Wikipedia/CC BY-SA 4.0 và chỉ rõ đoạn bị rút gọn. Văn bản nguồn là dữ liệu không tin cậy, render plain React text; không HTML/model instructions.

## Hợp đồng response

GET /assistant/capabilities thêm webSearch boolean và webSearchProvider=WIKIPEDIA. Engine CATALOG/OLLAMA vẫn mô tả nhánh xử lý nội bộ, không được đổi nhãn vì có thêm web.

AssistantResult.webSearch là trường tùy chọn, gồm provider, policyVersion, status, reason tùy chọn, retrievedAt, expiresAt, textHidden, answerUsed và results. Một nguồn phù hợp được trích trực tiếp vào answer với [1]; khi tránh spoiler chỉ dùng mô tả ngắn. Khi nhiều mục cùng tên, giữ nguồn tách biệt và hỏi thêm năm/tên, không ghép thành một câu trả lời. Nguồn hết hạn/lỗi không được dùng tạo answer. Trạng thái:

| Status | Ý nghĩa |
| --- | --- |
| FOUND | Có nguồn tham khảo hợp lệ; không khẳng định phim có trên website |
| EMPTY | Hoàn tất tìm giới hạn nhưng chưa có nguồn phù hợp |
| UNAVAILABLE | Lỗi provider, timeout, hết quota hoặc quá số request đồng thời |
| SKIPPED | Thiếu từ khóa an toàn hoặc điều kiện chỉ local/bộ lọc chưa hỗ trợ |
| EXPIRED | Snapshot hết hạn hoặc policy/URL không còn hợp lệ |
| DISABLED | Kill switch đang tắt tìm nguồn ngoài |

Mỗi reference có id, title, description, excerpt, url, revisionUrl, language, retrievedAt, updatedAt nullable; availableOnPlatform và localTitleId đều null. Không gán retrievedAt làm ngày xuất bản; updatedAt lấy timestamp revision, không phải ngày phim phát hành.

kind=EMPTY vẫn mô tả kết quả catalog khi có nguồn ngoài; UI dùng webSearch.status và phần nguồn riêng. Lỗi web không biến run hợp lệ thành FAILED hoặc xóa câu trả lời nội bộ. Khi catalog source thay đổi, cảnh báo AGENT_CONTEXT_CHANGED vẫn ưu tiên và không trả snapshot web đi kèm.

## Kiểm tra và giới hạn

Chạy npm.cmd run test:assistant:web cho provider/cache/privacy/unit. Bộ npm.cmd run test:assistant gồm hồi quy HTTP/DB; bật PJ_FLIM_TEST_ASSISTANT_WEB_BROWSER=true để có Chrome mobile trên database fixture. Credential test đọc qua biến môi trường riêng; không đưa vào command/log/source.

Build backend/frontend và OpenAPI phải khớp DTO/response. Có smoke provider thật riêng với Interstellar; không coi tests fixture hoặc nhãn engine OLLAMA trong API test là inference model thật. Báo cáo [kiểm thử](../testing/assistant-web-search-2026-12-04.md).

Giới hạn: chưa search toàn Internet/DDGS/Brave, đọc bài tùy URL, tổng hợp review, claim citations ở mức từng câu hoặc đánh giá relevance quy mô lớn. Wikipedia có thể thiếu tên Việt/description hoặc metadata chính xác; không dùng làm nguồn phát video, lịch phát hành “mới nhất” hoặc chứng nhận độ đúng. WEB/HYBRID/AUTO đầy đủ vẫn thuộc roadmap AG12–AG14.

Nguồn kỹ thuật chính thức: [MediaWiki Search](https://www.mediawiki.org/wiki/API:Search), [Info](https://www.mediawiki.org/wiki/API:Info), [TextExtracts](https://www.mediawiki.org/wiki/Extension:TextExtracts), [API access policy](https://www.mediawiki.org/wiki/Wikimedia_APIs/Access_policy), [User-Agent](https://foundation.wikimedia.org/wiki/Policy:Wikimedia_Foundation_User-Agent_Policy/en).
