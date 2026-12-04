# Kiểm thử Gemini — 04/12/2026

## Bằng chứng tự động

- 81 kiểm tra Gemini: transport cố định/key header/no tools, privacy/spoiler/review body, schema/source IDs/số liệu, timeout/status/429, quota200/concurrency2 và snapshot/expiry/fallback.
- 95 kiểm tra Wikipedia hiện hành đạt.
- 1.039 API/database/Chrome/queue checks đạt; gồm 46 kiểm tra Gemini (có Chrome390/1280: nhãn Gemini/citation/không tràn) và 56 E2E RabbitMQ quorum/worker/Python CATALOG. Gemini/OMDb/TMDB/Wiki trong suite là fixture, không suy ra inference thật. Database kiểm thử được tạo và xóa riêng.
- Build backend/frontend và OpenAPI đạt; 59 bảng,126 operation/98 path. Cảnh báo bundle hls >500KiB có sẵn, không làm build lỗi.

## Gọi provider thật

Key người dùng cấp chỉ lưu .env.assistant.local bị Git bỏ qua; không lưu giá trị trong báo cáo. Danh mục Google trả HTTP200. Model gemini-3.8-flash không trả kịp ngưỡng12 giây (probe25 giây cũng timeout); model cũ2.5flashlite trả404. Đã chọn gemini-3.1-flash-lite theo danh mục và probe thật thành công. Smoke adapter thật với task phim công khai, JSON schema và source IDs đã trả GENERATED ngày04/12; key được chấp nhận cho inference. Artifact an toàn: .local/assistant/tests/gemini/provider-live.json. Không dùng kết quả này để khẳng định model3.8 bị lỗi hoặc đã nghiệm thu chất lượng rộng.

Đã restart API và assistant worker bản cuối, kiểm website thật bằng Chrome1280: nhập Tìm phim Moonrise Kingdom, tự đi qua catalog → Wikipedia → Gemini. Kết quả SUCCEEDED/CATALOG, generation GENERATED/GEMINI/gemini-3.1-flash-lite, nguồn Wikipedia đúng phim, citation[1], ghi chú chưa xác minh khả năng xem, nhãn Gemini và0pageerror. UI hiển thị tổng khoảng11,3giây cho lượt này; không phải p95 hay benchmark tải. Nội dung là diễn đạt lại, không yêu cầu giống nguyên văn excerpt. Report/screenshot riêng: .local/assistant/tests/gemini/live-website.json và .png. Phiên đăng nhập kiểm thử đã thu hồi, không lưu token/password trong report.

Kiểm source thay đổi và assets frontend không chứa key thật; file key/report private đều được Git bỏ qua.145local docs links và git diff --check đạt.

## Giới hạn

ID/số liệu/schema checks không chứng minh mọi câu đúng ngữ nghĩa. Chưa benchmark hallucination/prompt injection có nhãn hoặc load/quota/chi phí đa replica; không coi đã sẵn sàng production hoặc hoàn tất nghiệm thu Colab. FAQ/câu cần làm rõ/tập và playback giữ câu trả lời xác định. Không generic web browsing, Google Search grounding hoặc tổng hợp raw review.

[Runbook](../api/assistant-gemini.md).

## Profile Ollama RAG → Gemini đã nghiệm thu local

Theo yêu cầu mới, tắt FAST_PATH và giữ ENGINE=OLLAMA/GENERATOR=GEMINI. Bộ hồi quy1.065checks đạt, gồm58Gemini và56E2E; ca mới kiểm chặn fast-results, không chấp nhận engineCATALOG thayOLLAMA, không gọi Gemini sau lỗi Qwen, giữ proof/ownership. Đây là suite fixture cho model/provider, tách khỏi bằng chứng thật bên dưới. Build API/web đạt.

Smoke thật trên Chrome1280/390 qua website/API/outbox/queue/Python/Ollama/Gemini: Hitpig! trong kho SUCCEEDED/OLLAMA/GEMINI/GENERATED/citation[Kho1],20.641ms; MoonriseKingdom thiếu kho SUCCEEDED/OLLAMA/GEMINI/GENERATED/WikipediaFOUND/citation[1],9.269ms. Ollama container ghi2POST /api/chat trả200 trong khoảng kiểm, không chỉ dựa nhãn UI; không pageerror/trànmobile. Phiên kiểm thử riêng đã revoke. Artifacts an toàn trong .local/assistant/tests/ollama-gemini/live.json và screenshots, không chứa key/token/password. Đây là hai smoke local, không phải p95 hoặc nghiệm thu chất lượng/production.

Profile và lệnh khởi động xem [runbook](../api/assistant-gemini.md). Lời chào tĩnh, câu cần làm rõ/FAQ/tập/phát video vẫn có ngoại lệ giữ mẫu xác định. Qwen điều phối/chọn evidence; truy vấn/embedding do gateway/E5 thực thi; Gemini key không nằm ở Python/Ollama. Không thay notebook hoặc schema.
