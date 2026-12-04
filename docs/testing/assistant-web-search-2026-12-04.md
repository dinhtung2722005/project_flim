# Kiểm thử chatbot web fallback — 04/12/2026

Phạm vi: Wikipedia vi/en theo consent khi catalog thiếu metadata; không thay notebook hoặc chạy nghiệm thu Qwen mới. Source tại E:\pj-Flim, không commit/push trong lượt triển khai này.

## Kết quả

| Kiểm tra | Kết quả và phạm vi |
| --- | --- |
| Build backend/frontend | Đạt; warning chunk hls.js có sẵn, không phải lỗi web fallback |
| Provider/privacy/cache unit | 88 checks đạt bằng HTTP fixture; có case film score sau smoke live |
| API/DB/Chrome/queue hồi quy | 927 checks đạt trên database fixture dùng một lần; 107 web checks gồm 6 Chrome mobile assertions, 56 E2E qua RabbitMQ/Node worker/Python CATALOG/Chrome |
| Provider thật riêng | Interstellar: FOUND khi tránh spoiler và khi đọc intro; độ dài intro lần lượt 0/700 ký tự |
| Website local thật | Chrome + API + worker + Wikipedia thật: tên Moonrise Kingdom trong ngoặc kép, engine CATALOG; nguồn web FOUND, đúng 1 link bài phim (đã loại bài film score), intro 700 ký tự và 0 pageerror. Phiên test được đóng sau kiểm |
| Swagger | DTO allowExternalSearch, capability và WebSearch/WebReference response đã xuất vào OpenAPI; không thêm endpoint/table |

Các số kiểm tra thuộc những lần chạy riêng, không cộng thành một lần inference/model benchmark. API test có nhãn OLLAMA kiểm hợp đồng bằng fixture, không chứng minh Qwen đã inference trong lượt này.

## Các trường hợp đã kiểm

- Mặc định không gửi yêu cầu ra ngoài; allowExternalSearch phải là boolean và không nhận webQuery từ client, không thừa kế consent từ parent.
- Chỉ query phim tối thiểu; chặn URL/email/dấu hiệu credential/chuỗi số dài; không gửi hội thoại hoặc lịch sử riêng.
- Fixed HTTPS host, không redirect/cookie, timeout/body bound, cache có expiry/copy isolation, concurrency và quota ngày UTC.
- Kết quả vi rỗng mới thử en; lỗi/429 không đổi ngôn ngữ để retry. Loại trang định hướng, soundtrack/score, game và tên không khớp.
- Không lấy intro khi tránh spoiler; hiển thị plain React text, không thực thi HTML/chỉ dẫn trong excerpt. Link ngoài dùng noopener noreferrer, không link phát giả.
- Catalog đủ dữ liệu thì không tìm thêm. EMPTY giả sau TITLE không ép fallback; tên rõ chỉ có ứng viên gần nghĩa dùng search evidence theo query chuẩn hóa, có thông báo chưa khớp tên.
- Bộ lọc chưa hỗ trợ/local-only không bị bỏ qua. Thiếu review/rating không bị thay bằng điểm tự suy diễn.
- GET không refetch; hết hạn/policy mismatch/kill switch ẩn nguồn. Web lỗi vẫn giữ run/câu trả lời nội bộ hợp lệ.
- Hủy không bị khóa bởi fetch; completion sau hủy bị chặn. Phim bị ẩn trong lúc chờ nguồn không xuất hiện ở kết quả cuối.
- RabbitMQ/worker thực xử lý web fallback với provider fixture; kiểm duplicate event, lease và các hồi quy có sẵn.

## Phát hiện từ smoke thật và sửa

Lượt đầu tìm Moonrise Kingdom không đặt ngoặc kép trả các ứng viên ngữ nghĩa, nên chưa kích hoạt fallback. Đã thêm tín hiệu hasTitleMatch do gateway tạo và cơ chế tên được trích dẫn, giữ nguyên các bộ lọc/evidence validation. Lượt tiếp theo đã hiển thị nguồn Wikipedia nhưng có cả bài film score; đã bổ sung loại score/nhạc phim và unit regression tương ứng.

Lần queue E2E trước khi tiếp tục bị ngắt khi Docker/tiến trình dừng, không có report cuối và không được tính đạt; kết quả 927 ở trên là lần chạy sau đã hoàn tất. Không đổi source để né lỗi môi trường.

## Bằng chứng riêng tư

- .local/assistant/tests/backend-result.json và web-search/final-regression.log.
- web-search/integration-final.log: lần API/mobile trước, 859 checks; không thay số 927 của lần cuối.
- web-search/live-website.json và live-website.png: smoke website thật, không chứa token/password trong report; ảnh chỉ lưu local.
- web-search/mobile.png: fixture Chrome 390px.

## Giới hạn

Chưa benchmark relevance diện rộng, generic web provider, summary đa nguồn, tải/HA/production hoặc notebook Colab mới. Nguồn ngoài chỉ là thông tin tham khảo, không bảo đảm đủ/đúng hoặc khả năng phát trên website. Không đưa text web vào Qwen, không tự nhập catalog.

## Yêu cầu mới: tự tìm và dùng nguồn trong câu trả lời

Đã đổi default DTO/UI thành allowExternalSearch=true, false là opt-out và từng lượt độc lập. Yêu cầu tìm tên rõ không cần ngoặc kép; nguồn đơn được dùng trong answer kèm [1], giữ mô tả ngắn khi tránh spoiler, nhiều nguồn trùng tên hỏi rõ. Câu trả lời nội bộ được giữ khi bổ sung metadata; snapshot hết hạn/lỗi không được dùng tạo câu trả lời. UI không lặp excerpt đã có trong answer.

Kết quả lượt này:95unitchecks và947API/DB/Chrome/queuechecks đạt, gồm117web/6mobileassertions và56E2E. Các kiểm thử integration dùng nguồn/model fixtures hoặc Python CATALOG, không coi là inference Qwen. Build API/web và xuất Swagger đạt.

Smoke Chrome website thật với “Tìm phim Moonrise Kingdom”, không bật checkbox thủ công, không ngoặc kép: SUCCEEDED/CATALOG, webFOUND/NO_TITLE_MATCH,1nguồn đúng bài, intro700ký tự, answerUsed=true/answerHasCitation=true/answerIncludesSource=true,0pageerror. Phiên test riêng đã đóng. Không đưa credential/token vào report hoặc Git.
