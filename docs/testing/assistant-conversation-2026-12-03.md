# Nghiệm thu chatbot hội thoại và phim tương tự

Ngày: 03/12/2026 — local Windows/Docker/Chrome. Phạm vi do người dùng chọn: tìm phim/bộ lọc, hỏi tiếp, phim tương tự và bộ kiểm thử.

## Kết quả

| Nhóm | Bằng chứng |
| --- | --- |
| Python | 194 tests: 192 đạt, 2 optional widget skip, 0 lỗi; có 46 test website |
| Bộ câu routing | 60 câu có nhãn trong test_website_conversation.py, tính là subtests của một test; không cộng thành 60 model inference |
| Backend và E2E | 334 checks, gồm 46 feedback và 19 conversation checks; 38 E2E Chrome/queue nằm trong tổng |
| Môi trường E2E | Database dùng một lần/59 bảng, quorum queue có namespace riêng, Python CATALOG thật; OMDb HTTP fixture/TMDB cache fixture, không gọi là model/provider live |
| Qwen API | 7 tình huống hội thoại + 1 câu tên phim tự nhiên thật đều SUCCEEDED/OLLAMA; không fallback CATALOG |
| Qwen qua Chrome | 4 lượt thật: lọc năm, chọn phim/feedback, similarity với bộ lọc giữ nguyên, xóa bộ lọc/tìm tên khác; 0 pageerror, focus đạt, 390 px không overflow |
| Build | API TypeScript, frontend typecheck/Vite đạt; warning chunk hls hơn 500 kB là cảnh báo build hiện có |
| Notebook | 10 code cells, 42 files/39 Python sources, AST/hash/source khớp, output sạch; chưa chạy lại Colab |

Full Python chạy bằng python:3.12-slim, dependencies cache riêng và /content tmpfs để mô phỏng guard Colab. Các dòng smoke Qwen/E5 trong unit suite dùng fixtures; chỉ các mục live riêng dưới đây chứng minh inference thật.

Source kiểm thử lâu dài: tests/assistant-conversation.integration.ts, tests/assistant-e2e.ts, apps/agent/tests/test_website_conversation.py và hồi quy test_website.py. Khởi chạy bằng unittest discover; npm.cmd run test:assistant sử dụng cấu hình database kiểm thử, bật PJ_FLIM_TEST_ASSISTANT_E2E=true để chạy Chrome/queue theo runbook.

## Qwen local thật qua website API

Luồng: API → outbox → RabbitMQ → Node consumer → Python → Qwen/Ollama → gateway → đọc lại facts → kết quả đã xác minh.

| Trường hợp | Kết quả | Giây |
| --- | --- | --- |
| filtered-multiple | SUCCEEDED / OLLAMA / FOUND | 10.413 |
| ordinal-feedback | SUCCEEDED / OLLAMA / FOUND | 9.316 |
| ambiguous-reference | SUCCEEDED / OLLAMA / NEEDS_INPUT | 11.361 |
| new-search-clears-context | SUCCEEDED / OLLAMA / FOUND | 6.228 |
| no-playable-episodes | SUCCEEDED / OLLAMA / FOUND | 6.295 |
| similarity | SUCCEEDED / OLLAMA / FOUND | 15.520 |
| playable-only | SUCCEEDED / OLLAMA / FOUND | 7.262 |

Câu tên tự nhiên “Harry Potter có trong kho?” sau khi nạp bản validation cuối cũng FOUND/OLLAMA, 11.369 giây, đúng phim metadata/chưa có video. Bảy tình huống đầu nằm trong khoảng 6.228–15.520 giây trên máy thử; đây không phải p95 hay benchmark tải.

Thử chọn phim thứ hai kiểm đúng ID theo thứ tự cards của parent, không theo danh sách seed viết tay. “Phim này” sau kết quả nhiều phim trả NEEDS_INPUT và đủ lựa chọn. Tìm tên mới xóa ngữ cảnh cũ; filters={} bỏ năm đã kế thừa. Similarity loại phim nguồn, có nguồn dẫn và giữ giới hạn video khi yêu cầu. Không có tập phát được trả câu rõ ràng, không tuyên bố tổng tập gốc bằng 0.

Feedback có phần dữ liệu/trạng thái đã kiểm, không chứng minh OMDb/TMDB vừa được gọi trực tiếp hoặc mọi phim đã có điểm thực. Không bịa số khi nguồn không có.

## Deny cases và freshness

Bộ backend/Python kiểm thêm: parent khác owner; browser tự gửi candidateTitleIds; candidate bị ẩn không được đổi thứ tự; source similarity bị ẩn/sửa trước complete hoặc sau khi lưu; draft/không đủ video; filter bắt buộc; kiểu playableOnly sai/UUID sai; tên trùng; model tự đổi NEEDS_INPUT sang FOUND hoặc bỏ proof; model tự thêm playableOnly làm mất phim metadata; câu tên phim có số không bị coi là thứ tự. Auth/session/revocation/cancel/fencing/lease/budget hồi quy giữ nguyên.

## Lỗi phát hiện và đã sửa

1. Model tìm nguyên câu liệt kê như tên phim: chuẩn bị truy vấn browse rõ ràng, giữ bộ lọc rồi mới chọn JSON.
2. Model thiếu proof TITLE khi đọc điểm hoặc trả NEEDS_INPUT dù đã chọn rõ: schema tập nhỏ giữ bộ ID/order/proof, kind hợp lệ và kiểm tra lại sau inference; không nới evidence validator.
3. Chrome tìm Harry Potter bị từ chối: replay cho thấy model gửi avoidSpoilers vào search_catalog và tự thêm playableOnly=true. Tách tùy chọn run khỏi prompt/tool args, chỉ áp dụng điều kiện video theo yêu cầu người dùng; chuẩn bị câu tìm tên rõ trước pha JSON. Câu tự nhiên không qua named prefetch cũng được thử lại thành công.
4. E2E cũ giả định Alpha luôn là phim đầu tiên sau browse: fixtures conversation đã thêm nhiều phim hợp lệ; sửa test để kiểm browse rồi tìm đích danh Alpha trước khi hỏi tiếp, giữ các assertion điểm/review/auth/cancel.

Bản cuối kiểm kiểu DTO trước khi áp dụng playableOnly, không sửa/nuốt kiểu đầu vào sai để làm test xanh.

## Artifacts và giới hạn

Evidence riêng tư trong .local/assistant/conversation: live-qwen.json, final-smoke.json, browser.json, chatbot-desktop.png, chatbot-mobile.png. Report backend trong .local/assistant/tests/backend-result.json; runtime không commit.

Notebook bundle SHA-256: 5b444a57b929d25ae5d7f62d6868e9dd956a07297e956c6c9c64bd26b88b6cb5.

Chưa nghiệm thu E5/FAISS index live, private personalization, nguồn ngoài trực tiếp đầy đủ, nhiều lượt hội thoại ngôn ngữ mở ở quy mô lớn, tải/HA hay production. Colab chỉ được đồng bộ/source-check trong lượt này. Không đổi trạng thái toàn bộ AG/REC/EXT thành DONE; không migration hoặc push GitHub.
