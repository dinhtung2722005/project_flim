# Gemini sinh câu trả lời cho chatbot

Cập nhật 04/12/2026. Phạm vi: chatbot website trong E:\pj-Flim. Gemini diễn đạt từ các nguồn đã truy xuất; Colab, Qwen/Ollama và bộ tìm kiếm nội bộ vẫn có vai trò riêng.

## Chế độ Ollama RAG → Gemini theo yêu cầu hiện hành

Qwen2.5:7b chạy qua Ollama điều phối pha truy xuất bằng LangChain/tools và chọn evidence. Gateway Node thực thi truy vấn catalog/FAQ/ratings/reviews; E5 đảm nhiệm embedding và tìm kiếm ngữ nghĩa. Qwen trả selection có ID nguồn, không trả đoạn văn cho người xem. Backend kiểm nguồn/quyền/phiên bản, bổ sung Wikipedia khi thiếu, đóng gói context công khai rồi gọi Gemini3.1FlashLite viết câu trả lời.

Bật bằng lệnh sau khi đã cài Qwen local và đặt key Gemini trong file riêng:

```powershell
npm.cmd run assistant:rag:configure
npm.cmd run assistant:start:local
```

Lệnh cấu hình đặt ASSISTANT_ENGINE=OLLAMA, ASSISTANT_FAST_PATH=false, ASSISTANT_GENERATOR=GEMINI và đồng bộ Python agent.env. Lệnh không tải lại model, không thay key hiện có, không chuyển Gemini key vào Python/Ollama. assistant:start:local build và khởi động dịch vụ theo kiểm tra ownership hiện có. Mô hình/trọng số do [hướng dẫn local](assistant-local-model.md) quản lý.

Không dùng đường CATALOG nhanh cho các câu hỏi phim trong chế độ này. Lời chào xã giao vẫn dùng mẫu tĩnh; các câu cần làm rõ/FAQ/tập và playback có thể giữ câu trả lời xác định theo policy. Đây là ngoại lệ chức năng, không phải inference hai model cho mọi loại câu.

Khi Qwen hoặc evidence thất bại, run dừng với lỗi tương ứng và không gọi Gemini để tự đoán dữ liệu. Khi chỉ Gemini lỗi, có thể hiển thị kết quả tra cứu đã kiểm kèm nhãn TEMPLATE. Một lượt hai model thật phải có engine=OLLAMA và result.generation.provider=GEMINI; cấu hình này không được chứng minh chỉ bằng nhãn UI hoặc test fixture.

## Kích hoạt

Thêm vào file riêng tư .env.assistant.local ở gốc dự án, không commit file này:

```dotenv
ASSISTANT_GENERATOR=GEMINI
GEMINI_API_KEY=<key-cua-ban>
GEMINI_MODEL=gemini-3.1-flash-lite
```

Không dùng tiền tố VITE_ cho key, không gửi key qua chat. Tài khoản/key phải có quyền gọi model đã chọn; thay GEMINI_MODEL bằng model tương thích generateContent/JSON Schema nếu nhà cung cấp thay đổi danh mục. Ví dụ dùng model Flash Lite được tài liệu Google liệt kê tại thời điểm kiểm tra; không cam kết model/quota/tính miễn phí cho mọi tài khoản.

Sau khi lưu, tại PowerShell trong E:\pj-Flim:

```powershell
npm.cmd run build:all
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/Start-LocalProcess.ps1 -Service api
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/Start-LocalProcess.ps1 -Service assistant
```

Worker/outbox/RabbitMQ phải đang hoạt động như [hướng dẫn chatbot](assistant.md). Mở /assistant, hỏi giới thiệu một phim trong kho. Khi thiếu phim, bật tìm Wikipedia (mặc định đã bật), thử Tìm phim Moonrise Kingdom. Để đọc intro, có thể bỏ tùy chọn tránh tiết lộ; mặc định chỉ dùng metadata.

GET /api/v1/assistant/capabilities trả answerGenerator=GEMINI khi đã bật và có key; đây là trạng thái cấu hình, chưa chứng minh key hợp lệ. Một lượt thực sự dùng model phải có result.generation.provider=GEMINI và status=GENERATED. UI hiển thị nhãn Gemini cùng engine truy xuất; fallback vẫn có nguồn nhưng không nhận nhãn Gemini.

Đặt ASSISTANT_GENERATOR=TEMPLATE rồi restart API để tắt. Thiếu key giữ luồng tra cứu cũ; không tự tải Qwen hay yêu cầu endpoint Colab.

## Luồng xử lý

```mermaid
flowchart LR
  UI[React /assistant] --> API[NestJS tạo run]
  API --> MQ[Outbox / RabbitMQ / worker]
  MQ --> R[Qwen qua Ollama điều phối RAG]
  R --> T[Tools gateway / E5 / catalog]
  T --> R
  R --> V[Kiểm quyền / phiên bản / nguồn]
  V --> W[Wikipedia nếu thiếu thông tin]
  W --> G[Gemini generateContent]
  G --> J[Kiểm JSON / ID nguồn / số liệu / giới hạn]
  J --> C[Kiểm lại lease / phiên / facts rồi lưu snapshot]
  C --> P[GET kiểm dữ liệu hiện hành rồi hiển thị]
```

Gemini không tự query database, gọi tool, mở URL hay tìm Google Search trong phiên bản này. Wikipedia là provider tìm kiếm hiện có. Endpoint cố định HTTPS generativelanguage.googleapis.com/v1beta/models/{model}:generateContent; key nằm ở header x-goog-api-key, không nằm trong URL. Không có dependency SDK mới.

## Dữ liệu được chuyển

Node tạo task cố định từ loại câu hỏi (giới thiệu/đạo diễn/diễn viên/nội dung/điểm). Không gửi nguyên văn câu hỏi, hội thoại trước, ID người dùng/session/run, JWT, URL media, lịch sử riêng tư hoặc body/excerpt/tác giả review TMDB. Dữ liệu ra ngoài gồm tên phim, năm, thể loại, đoàn phim, điểm IMDb/Metascore kèm nguồn/thang điểm và số review đang hiển thị. Synopsis/intro chỉ gửi khi tắt tránh spoiler. Wikipedia chỉ dùng snapshot hợp lệ đã qua bộ lọc URL/nguồn. Link nội bộ và ID database chỉ dùng trong Node để liên kết nguồn/fingerprint, bị bỏ khỏi request Gemini.

Câu hỏi có dấu hiệu thông tin nhạy cảm không dùng bộ sinh ngoài; các nguồn có dấu hiệu email/credential/URL trong trường văn bản cũng bị loại bằng guard bảo thủ. Guard mẫu không thay cho phân loại PII hoàn chỉnh. Nguồn công khai vẫn được xử lý bởi Google khi tính năng bật; xem chính sách dữ liệu của gói API trước triển khai thực tế.

FAQ, câu xã giao, câu cần làm rõ, tập/phát video và nguồn web nhiều mục trùng tên giữ câu trả lời xác định. Không gửi raw review để tổng hợp/dịch, không mở rộng quyền hoặc tự xuất bản phim.

## Kết quả và lỗi

Gemini được yêu cầu JSON paragraphs với text và sourceIds, tối đa 3 đoạn x 600 ký tự. Backend kiểm schema, ID nguồn đã cấp, số xuất hiện trong nguồn được dẫn, giới hạn văn bản, loại HTML/URL/citation tự chế và một số khẳng định khả năng xem. Backend gắn [Kho 1] tới phim nội bộ hoặc [1] tới nguồn Wikipedia. Nguồn ngoài luôn có ghi chú chưa xác minh khả năng xem; giấy phép/link revision Wikipedia vẫn hiển thị.

**Các kiểm tra này không chứng minh mọi nhận định của LLM đúng về ngữ nghĩa.** Cần benchmark chất lượng thực tế; không dùng nhãn nguồn như bảo đảm không hallucinate. Context nguồn được đánh dấu dữ liệu không tin cậy và không có công cụ thực thi, nhưng prompt injection không thể được coi là giải quyết tuyệt đối.

HTTP lỗi, 429, safety block, JSON/ID sai hoặc quá thời gian: vẫn hoàn tất run bằng câu trả lời tra cứu đã kiểm. result.generation có provider=TEMPLATE, status=FALLBACK và reason an toàn; không gửi raw error/body/key ra giao diện. Khi chưa bật/chưa key, trường generation có thể không có. engine vẫn CATALOG hoặc OLLAMA để mô tả truy xuất, độc lập với bộ sinh.

Giới hạn: 12 giây/call, không retry tự động, tối đa 2 call đồng thời và 200 lần thử/ngày UTC/mỗi process API; body phản hồi đọc tối đa 64 KiB sau giải nén. Đây là hàng rào local, chưa có quota chia sẻ nhiều replica hay bộ đo chi phí. Worker cho completion 45 giây để chứa cả nhánh web và generation; deadline run 120 giây, heartbeat/lease vẫn áp dụng.

Network chạy ngoài transaction. Sau khi gọi, backend kiểm lại lease/session/evidence trước commit. Cancel không thể thu hồi request provider đã nhận, nhưng chặn kết quả cũ ghi thành công. Snapshot generation trong run.options sống tối đa 15 phút, không lâu hơn nguồn web; mỗi GET so context fingerprint/current eligibility/expiry/kill switch rồi mới dùng. GET không gọi lại model/provider. Phim bị ẩn, nguồn thay đổi hoặc snapshot hết hạn sẽ dùng kết quả tra cứu hiện hành; muốn sinh lại thì gửi lượt mới. Dữ liệu run theo retention 7 ngày hiện có; không thêm bảng, queue hoặc quyền database.

## Kiểm thử

```powershell
npm.cmd run test:assistant:gemini
# Lệnh dưới gọi provider thật và có thể tiêu quota:
npm.cmd run assistant:gemini:smoke
npm.cmd run test:assistant:web
npm.cmd run test:assistant
npm.cmd run build:all
npm.cmd run openapi:export
```

Integration yêu cầu PostgreSQL test credential và database dùng một lần như suite hiện có. Tất cả Gemini trong suite là fixture, không tiêu quota. Kiểm live cần key thật và xác nhận provider/model ở kết quả. Xem [báo cáo](../testing/assistant-gemini-2026-12-04.md).

Nguồn kỹ thuật chính thức: [generateContent](https://ai.google.dev/api/generate-content), [structured output](https://ai.google.dev/gemini-api/docs/structured-output), [model Flash](https://aistudio.google.com/docs/models/gemini-3.1-flash-lite), [API key](https://ai.google.dev/gemini-api/docs/api-key). Không lưu key vào các tài liệu này.
