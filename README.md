# pj-Flim

Nền tảng web xem phim theo yêu cầu, gồm giao diện người xem, trang quản trị, phát video HLS và chatbot tra cứu dữ liệu phim.

**Cập nhật: 04/12/2026.** Backend Node.js/NestJS, frontend React/Vite, PostgreSQL, Cloudinary và RabbitMQ. Website đã chạy thử local; các phần thử nghiệm Colab và triển khai production có tiêu chí nghiệm thu riêng.

- Repository: [dinhtung2722005/project_flim](https://github.com/dinhtung2722005/project_flim)
- Website local: http://localhost:3000
- Admin: http://localhost:3000/admin
- Chatbot: http://localhost:3000/assistant
- Swagger local: http://localhost:3000/api/docs
- Kế hoạch hiện hành: [movie-streaming-platform-plan.md](docs/plans/movie-streaming-platform-plan.md), phiên bản 2.52.

## Mục lục

1. [Tính năng](#tính-năng)
2. [Công nghệ và kiến trúc](#công-nghệ-và-kiến-trúc)
3. [Cấu trúc dự án](#cấu-trúc-dự-án)
4. [Cài đặt lần đầu](#cài-đặt-lần-đầu)
5. [Chạy dự án](#chạy-dự-án)
6. [Phát video và vị trí code](#phát-video-và-vị-trí-code)
7. [Chatbot local và Google Colab](#chatbot-local-và-google-colab) · [Kiến trúc chatbot](#kiến-trúc-tổng-thể-chatbot) · [RAG](#kiến-trúc-rag-của-chatbot)
8. [Thiết kế database và API](#thiết-kế-database-và-api)
9. [Kiểm thử](#kiểm-thử)
10. [Khắc phục lỗi](#khắc-phục-lỗi)
11. [Giới hạn và phát triển tiếp](#giới-hạn-và-phát-triển-tiếp)
12. [Tài liệu](#tài-liệu)

## Tính năng

### Người xem

- Duyệt phim lẻ/phim bộ, tìm kiếm trực tiếp, lọc thể loại và xem thông tin phim, mùa, tập, diễn viên/đạo diễn.
- Xem ảnh bìa và metadata của phim đã công khai dù chưa có video. Phim này có nhãn **Chưa có video** và không được cấp phiên phát.
- Phát HLS với chất lượng tự động hoặc chọn mức thực có trong nguồn; có phục hồi hữu hạn và MP4 dự phòng khi nguồn đã được xác minh.
- Đăng ký, đăng nhập, refresh token, đăng xuất, xác minh email, đặt lại mật khẩu và quản lý phiên.
- Lưu yêu thích, lịch sử, xem tiếp và đồng bộ tiến độ; báo lỗi khi phát.
- Chấm điểm 1–10, viết/sửa/xóa đánh giá của mình, xem điểm cộng đồng và nội dung có cảnh báo spoiler.
- Xem điểm IMDb/Metacritic qua OMDb và review TMDB đã đồng bộ. Thiếu dữ liệu được báo rõ.
- Trang **Dành cho bạn** với cá nhân hóa opt-in, lý do gợi ý, không quan tâm và hoàn tác.

### Quản trị

- Quản lý phim, mùa, tập, thể loại, người tham gia, banner, settings và tài khoản.
- Upload video trực tiếp lên Cloudinary bằng chữ ký cấp theo upload intent; kiểm owner, tập phim, kích thước và cấu hình xử lý.
- Theo dõi HLS, backup, lỗi xử lý và retry. Worker không tự xuất bản nội dung.
- Xuất bản/ẩn phim có kiểm phiên bản và quyền; có chế độ công khai metadata trước khi có video.
- Quản lý phim hàng loạt: preview, thực thi có biên nhận và kiểm phiên bản từng phim, tối đa 20 phim.
- Kiểm duyệt đánh giá người xem: ẩn/khôi phục có lý do và audit.
- Kiểm tra catalog thiếu dữ liệu/chưa sẵn sàng, thống kê lượt xem và xuất CSV.
- Phân quyền MEMBER, EDITOR, ADMIN, SUPER_ADMIN, AUDITOR; nhật ký quản trị ghi cùng transaction.

### Chatbot

- Tìm theo tên, lỗi gõ gần đúng, nội dung, năm/khoảng năm, quốc gia, thể loại và điều kiện loại trừ.
- Kết hợp lexical/fuzzy với embedding đa ngôn ngữ E5; trả phim, lý do phù hợp và bộ lọc đang áp dụng.
- Hiểu một số câu hỏi tiếp: **phim thứ hai**, **phim này**, **chỉ lấy phim đang xem được**, **đổi năm**.
- Tra metadata, số tập, điểm IMDb/Metacritic và review đã lưu; gợi ý phim tương tự theo metadata.
- Xử lý lời chào, cảm ơn, tạm biệt và câu hỏi về khả năng của trợ lý trước khi tìm phim.
- Chế độ hiện hành dùng Qwen/Ollama xử lý RAG, Node/E5 truy xuất và kiểm nguồn, Gemini diễn đạt câu trả lời. Fast path cho câu hỏi phim được tắt; lời chào vẫn dùng mẫu tĩnh. Giao diện ghi riêng engine truy xuất và bộ sinh, có nguồn/thời gian/phản hồi.
- Dữ liệu và quyền được backend kiểm lại. Chatbot không đọc mật khẩu, lịch sử riêng tư của người khác hoặc tự xuất bản phim.

## Công nghệ và kiến trúc

| Thành phần | Triển khai hiện tại |
| --- | --- |
| Runtime/API | Node.js >=22.12, TypeScript, NestJS 11, Express |
| Frontend | React 19, React Router, Vite, hls.js, Lucide |
| Database | PostgreSQL 17, Prisma 7 và pg adapter; baseline/migration bằng SQL |
| Media | Cloudinary signed upload, H.264/AAC, HLS và CDN |
| Xử lý nền | RabbitMQ, durable/quorum queues, outbox/inbox, retry/backoff, DLQ |
| Xác thực | JWT, Argon2id, refresh rotation, phiên server, TOTP/recovery codes |
| Validation/API docs | class-validator, class-transformer, Swagger/OpenAPI, global exception filter |
| Chatbot website | Qwen2.5:7b qua Ollama cho pha RAG; Node gateway/E5 CPU truy xuất; Gemini3.1FlashLite sinh câu trả lời |
| Notebook | Google Colab, môi trường Python riêng, Qwen, multilingual E5 và FAISS |
| Backup | Filesystem cho local; adapter S3 có trong source |
| Kiểm thử | Supertest, PostgreSQL tạm, RabbitMQ và Chrome/Playwright |

Redis chưa tích hợp. Cache hiện tại không phải cache Redis phân tán. Frontend hiện dùng React/Vite; Next.js/SSR chưa triển khai.

```mermaid
flowchart LR
  Browser[Trình duyệt] --> API[NestJS API]
  API --> DB[(PostgreSQL)]
  Browser -->|Upload có chữ ký| CDN[Cloudinary / CDN]
  CDN -->|Manifest và segment HLS| Browser
  API -->|Outbox| DB
  Media[Media worker] <--> MQ[RabbitMQ]
  Media --> DB
  Media --> CDN
  Media --> Backup[Backup và kiểm SHA-256]
  CDN -->|Webhook có chữ ký| API
  Chat[Assistant worker] <--> MQ
  Chat --> API
  Chat --> Python[Python / Qwen qua Ollama]
  Python -->|Tools có capability| API
  API --> E5[E5 CPU private]
  API --> Wiki[Wikipedia: bổ sung metadata khi thiếu]
  API --> Gemini[Gemini API: sinh câu trả lời từ context]
```

**Luồng media:** tạo intent → upload trực tiếp → xác minh file → ghi outbox → HLS/backup bất đồng bộ → kiểm playlist/segment và checksum → READY → admin kích hoạt/xuất bản. Node cấp thông tin phiên; video truyền trực tiếp từ CDN đến trình duyệt.

**Luồng chatbot hiện hành:** tạo run có owner/idempotency → outbox/RabbitMQ → worker claim/lease → Qwen/Ollama chọn bằng chứng qua tools → Node/E5 truy xuất và kiểm nguồn → bổ sung Wikipedia nếu thiếu → Gemini sinh câu trả lời → kiểm lại dữ liệu/lease và hiển thị. Browser chỉ gọi Node API.

## Cấu trúc dự án

```text
apps/
  api/src/
    controllers/       HTTP và Swagger
    services/          Nghiệp vụ, transaction, ownership
    dto/               Validation theo nghiệp vụ
    filters/           Global exception handler
    exceptions/        Ánh xạ lỗi an toàn
  web/src/             Giao diện public, admin, player và chatbot
  worker/src/          HLS, backup, webhook, outbox/broker
  assistant-worker/    Điều phối chatbot qua RabbitMQ
  analytics-worker/    Xử lý thống kê lượt xem
  agent/               Python agent, dịch vụ private, source/test Colab
packages/
  database/            Prisma schema và database adapter
  media/               Cloudinary, encoding, HLS verifier, backup
  assistant/           Intent, search/fuzzy, semantic client, HELP
  recommendations/     Thuật toán gợi ý
  contracts/           Hợp đồng, enum và mã lỗi
  config/              Nạp biến môi trường
database/              Bootstrap PostgreSQL và kiểm tra SQL
scripts/               Cấu hình, migration, khởi động, smoke/benchmark
tests/                 Integration, browser và regression
notebooks/             movie-agent-colab.ipynb
docs/
  api/                 Runbook, OpenAPI
  design/              Thiết kế backend/database/thuật toán và SQL
  plans/               Kế hoạch sản phẩm và agent
  testing/             Báo cáo, giới hạn và hướng dẫn nghiệm thu
```

## Cài đặt lần đầu

### 1. Chuẩn bị

- Windows PowerShell, Git, Node.js >=22.12 và npm.
- PostgreSQL 17 đang chạy. Script mặc định tìm binary trong `C:\Program Files\PostgreSQL\17\bin`.
- Docker Desktop với Linux containers/WSL2 để chạy RabbitMQ và các dịch vụ AI.
- Tài khoản Cloudinary cho upload/video; OMDb/TMDB là cấu hình tùy chọn cho nguồn điểm/review.
- Qwen GPU local cần GPU NVIDIA mà Docker truy cập được. Model và dependency được tải riêng, không nằm trong Git.

Các script khởi động local hiện hướng tới **E:\pj-Flim**. Clone sang vị trí khác cần điều chỉnh đường dẫn cố định trong script/config.

```powershell
git clone https://github.com/dinhtung2722005/project_flim.git E:\pj-Flim
Set-Location E:\pj-Flim
npm.cmd ci
```

Nếu thư mục đã có source, dùng repository hiện tại thay vì clone chồng.

### 2. Khởi tạo database và cấu hình

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File database/Initialize-Database.ps1
npm.cmd run api:configure
npm.cmd run worker:configure
```

Bootstrap hỏi mật khẩu PostgreSQL bằng prompt ẩn, tạo database `pj_flim`, schema `movie` và tài khoản runtime riêng. File sinh ra được Git bỏ qua; không có mật khẩu mặc định dùng chung.

Áp dụng các migration bổ sung theo thứ tự sau trên database của dự án:

```powershell
$migrationSteps = @(
  @{ Flag = 'PJ_FLIM_APPLY_RECOMMENDATIONS'; Script = 'db:recommendations' },
  @{ Flag = 'PJ_FLIM_APPLY_ASSISTANT'; Script = 'db:assistant' },
  @{ Flag = 'PJ_FLIM_APPLY_REVIEWS'; Script = 'db:reviews' },
  @{ Flag = 'PJ_FLIM_APPLY_VIEWER_REVIEWS'; Script = 'db:viewer-reviews' },
  @{ Flag = 'PJ_FLIM_APPLY_VIEWS'; Script = 'db:views' },
  @{ Flag = 'PJ_FLIM_APPLY_ADMIN_ADVANCED'; Script = 'db:admin-advanced' },
  @{ Flag = 'PJ_FLIM_APPLY_CATALOG_BATCHES'; Script = 'db:catalog-batches' }
)
foreach ($step in $migrationSteps) {
  Set-Item -Path ("Env:" + $step.Flag) -Value 'true'
  try {
    npm.cmd run $step.Script
    if ($LASTEXITCODE -ne 0) { throw ("Migration failed: " + $step.Script) }
  } finally {
    Remove-Item -LiteralPath ("Env:" + $step.Flag)
  }
}
npm.cmd run db:generate
npm.cmd run analytics:configure
```

Không dùng `prisma db push` để thay thế baseline/grants. Đọc [database runbook](database/README.md) trước khi thay đổi database đã có dữ liệu.

### 3. Các file môi trường

| File local | Nội dung |
| --- | --- |
| .env.database.local | DATABASE_URL, WORKER_DATABASE_URL, MIGRATION_DATABASE_URL |
| .env.api.local | JWT/MFA/cursor keys, API, Cloudinary, OMDb/TMDB |
| .env.worker.local | RabbitMQ, backup và callback |
| .env.analytics.local | Khóa băm và queue thống kê |
| .env.assistant.local | Engine, service/worker secrets, model, semantic flags và Gemini |
| .env.catalog-images.local | Kho ảnh riêng khi dùng tính năng ảnh bìa tương ứng |

Tham khảo các file `.env.*.example`. Chỉ commit cấu hình mẫu. Không đưa secret vào biến `VITE_`, README, notebook hoặc bundle frontend. Không in toàn bộ file môi trường để chia sẻ khi chẩn đoán.

Cloudinary dùng `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, preset/profile và giới hạn upload theo [runbook](docs/api/cloudinary-upload.md). Sau khi điền thông tin riêng:

```powershell
npm.cmd run cloudinary:configure
```

#### Cấu hình điểm IMDb/Metacritic và review

Các biến dưới đây nằm trong **E:\pj-Flim\.env.api.local** trên máy chạy API. Điền khóa của riêng bạn thay cho giá trị minh họa:

```dotenv
OMDB_API_KEY=YOUR_OMDB_API_KEY
TMDB_API_READ_TOKEN=YOUR_TMDB_READ_ACCESS_TOKEN
REVIEWS_ENABLED=true
```

- **OMDb:** cấp điểm IMDb thang 10, số lượt đánh giá và Metascore thang 100. API đối chiếu tên/năm/loại phim; phim PUBLISHED có thể có điểm dù chưa có video. Giá trị nguồn N/A hoặc không tìm thấy giữ “Chưa có điểm”. OMDb không cung cấp danh sách bài review.
- **TMDB:** cấp nội dung review riêng. Tại trang sửa phim trong admin, tìm đúng phim trên TMDB, đối chiếu tên/năm/loại, lưu liên kết rồi bấm **Tải review**. Review lưu trong PostgreSQL với TTL 24 giờ; admin chủ động đồng bộ, chưa có lịch tự refresh.
- **Cache điểm:** RatingsService giữ trong RAM của từng tiến trình API: READY 24 giờ, NOT_FOUND 5 phút, lỗi 60 giây. Chưa có bảng lưu điểm bền vững; restart sẽ xóa cache và lượt mở giao diện tiếp theo sẽ tra lại qua endpoint. Có giới hạn 2 lượt đang xử lý và 200 lượt bắt đầu/ngày UTC cho mỗi tiến trình API.
- **Giao diện:** thẻ phim dùng [MovieRatingBadges.tsx](apps/web/src/components/MovieRatingBadges.tsx), trang chi tiết dùng [MovieRatings.tsx](apps/web/src/components/MovieRatings.tsx); review dùng [Reviews.tsx](apps/web/src/components/Reviews.tsx). Backend xử lý provider, trình duyệt không nhận API key.

Sau khi sửa cấu hình, restart API theo hướng dẫn chạy bên dưới. Gemini được cấu hình riêng trong **.env.assistant.local**, không thay thế OMDb/TMDB. Xem [runbook điểm](docs/api/ratings.md), [runbook review](docs/api/reviews.md) và [kết quả kiểm tra nguồn thật ngày 04/12/2026](docs/testing/providers-live-2026-12-04.md).

### 4. Tài khoản quản trị và demo

```powershell
npm.cmd run admin:bootstrap
```

Thông tin admin đầu tiên nằm trong **.local/api/bootstrap-admin.json** trên máy đã bootstrap. Không công bố email/mật khẩu local trong repository. Tài khoản demo có thể tạo tại trang Đăng ký; database/video/poster runtime không được đóng gói cùng source.

Local có thể dùng `AUTH_MFA_REQUIRED=false` theo cấu hình phát triển. Production vẫn yêu cầu chính sách MFA; bỏ đăng nhập trang Swagger không bỏ xác thực API admin.

## Chạy dự án

### API và frontend

```powershell
Set-Location E:\pj-Flim
npm.cmd run build:all
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/Start-LocalProcess.ps1 -Service api
```

Mở http://localhost:3000. API phục vụ frontend đã build trong `dist/web`. Chế độ phát triển có thể chạy `npm.cmd run dev` và `npm.cmd run web:dev` ở hai terminal riêng; tránh chạy hai API cùng cổng.

### Upload, webhook, HLS và backup local

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/Start-MediaLocal.ps1
```

Script cấu hình worker, khởi động RabbitMQ, build, relay, tunnel webhook tạm, API và media worker. Cần mạng và Cloudinary đã cấu hình. Nếu tunnel đổi URL phải cập nhật/restart đúng dịch vụ. Backup local nằm trong `.local/backups`; S3/URL webhook cố định cần cấu hình triển khai riêng.

### Thống kê lượt xem

Sau khi RabbitMQ và API sẵn sàng:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/Start-LocalProcess.ps1 -Service analytics
```

Lượt xem được tính từ sự kiện phát đủ điều kiện, khử trùng theo chính sách định danh/phim/ngày UTC; mở trang chi tiết không tự tăng lượt xem. Admin có báo cáo 7/30/90 ngày và CSV. Xem [thuật toán và vận hành](docs/api/view-statistics.md).

## Phát video và vị trí code

Mở trang **/watch/{episodeId}** để xem một tập đã đủ điều kiện phát. Metadata công khai chưa có video vẫn xem được tại trang chi tiết, nhưng không được cấp phiên phát.

| Trách nhiệm | File chính |
| --- | --- |
| Player HLS, chọn chất lượng, buffer và phục hồi | [Watch.tsx](apps/web/src/pages/Watch.tsx) |
| Định nghĩa API tạo/đọc/gia hạn/đóng phiên và nhận sự kiện | [viewer.controllers.ts](apps/api/src/controllers/viewer.controllers.ts), [playback.dto.ts](apps/api/src/dto/playback.dto.ts) |
| Kiểm quyền, publication và asset; cấp phiên cùng URL đã ký | [playback.service.ts](apps/api/src/services/playback.service.ts) |
| Cấu hình H.264/AAC và các mức phù hợp nguồn | [encoding-profiles.ts](packages/media/src/encoding-profiles.ts) |
| Yêu cầu Cloudinary tạo HLS, tạo URL phân phối | [cloudinary.provider.ts](packages/media/src/cloudinary.provider.ts) |
| Worker điều phối HLS/backup và xác minh đầu ra | [media-worker.ts](apps/worker/src/media-worker.ts), [hls-verifier.ts](packages/media/src/hls-verifier.ts) |
| Theo dõi sự kiện phát, tiến độ và xem tiếp | [tracker.ts](apps/web/src/features/player/tracker.ts), [library.service.ts](apps/api/src/services/library.service.ts) |

```mermaid
sequenceDiagram
  participant P as Player React
  participant A as NestJS API
  participant D as PostgreSQL
  participant C as Cloudinary CDN
  P->>A: POST /api/v1/episodes/{id}/playback-sessions
  A->>D: Kiểm quyền, publication, HLS và backup đã xác minh
  A-->>P: Phiên phát, URL HLS đã ký, token telemetry
  P->>C: GET master/media playlist và segment
  C-->>P: Dữ liệu video theo chất lượng đã chọn
  P->>A: Sự kiện phát và tiến độ qua API tương ứng
  P->>A: Gia hạn hoặc đóng phiên
```

- **Phát thích ứng:** hls.js chọn bitrate tự động theo mạng/buffer. Menu chất lượng lấy các mức thực từ manifest; không tạo thêm độ phân giải khi người dùng chọn. Nhánh HLS native tùy trình duyệt có thể không chọn mức thủ công.
- **Khả năng phục hồi:** player giới hạn số lần phục hồi lỗi, buffer trước 30 giây (tối đa 60 giây), giữ buffer sau 30 giây. MP4 dự phòng chỉ dùng khi backend cấp nguồn đã xác minh; không phải phim nào cũng có.
- **Phân phối:** video đi trực tiếp CDN → trình duyệt. Node xử lý phiên/quyền/tiến độ; RabbitMQ xử lý công việc HLS/backup trước khi phát. Hiện không có endpoint Node proxy từng segment hoặc phục vụ MP4 bằng Range.
- **Giới hạn quyền CDN:** thời hạn phiên API chưa phải TTL của URL CDN. URL đã cấp chưa được thu hồi ngay khi đóng phiên; chưa có DRM.

API chính, cùng tiền tố **/api/v1**:

| Method | Đường dẫn | Mục đích |
| --- | --- | --- |
| POST | /episodes/{id}/playback-sessions | Tạo phiên; yêu cầu Idempotency-Key, hỗ trợ user/guest theo hợp đồng |
| GET | /playback-sessions/{id} | Đọc phiên của mình, kiểm lại điều kiện phát |
| POST | /playback-sessions/{id}/renewals | Gia hạn phiên; yêu cầu Idempotency-Key |
| DELETE | /playback-sessions/{id} | Đóng phiên |
| POST | /playback-sessions/{id}/events | Gửi sự kiện bằng token telemetry |

Token quản lý phiên guest và token telemetry có mục đích riêng; xem hợp đồng header/body trong Swagger hoặc [Viewer API](docs/api/viewer-api.md). Mô tả thuật toán chi tiết: [streaming-algorithms.md](docs/design/streaming-algorithms.md); xử lý nền: [media-worker.md](docs/api/media-worker.md).

## Chatbot local và Google Colab

### Website: Qwen và tìm kiếm ngữ nghĩa

```powershell
npm.cmd run assistant:configure
npm.cmd run assistant:model:setup
npm.cmd run assistant:semantic:setup
# Sau khi đã đặt GEMINI_API_KEY trong .env.assistant.local:
npm.cmd run assistant:rag:configure
npm.cmd run assistant:start:local
```

- Setup model tải Ollama và Qwen2.5:7b Q4_K_M khoảng 4,7 GB, kiểm tiếng Việt/tool/JSON trước khi bật OLLAMA.
- Semantic setup cài dependency CPU và multilingual E5, có thể bật fast path. Chạy `assistant:rag:configure` sau setup để đặt ENGINE=OLLAMA, FAST_PATH=false và GENERATOR=GEMINI theo phân vai hiện hành. E5 website dùng exact scoring/cache, chưa có ANN index bền.
- Khởi động lần sau chỉ cần `assistant:start:local`; trọng số đã có được dùng lại.
- Python gateway chỉ bind loopback 8010, E5 8011; Ollama nằm trong Docker network riêng, không publish 11434.
- Trong profile hai model, câu hỏi phim có engine OLLAMA; lượt được Gemini diễn đạt có generation.provider=GEMINI. CATALOG vẫn là chế độ tùy chọn và dùng cho lời chào; không đổi nhãn để che lỗi model.
- Lời chào như **hi** trả chào đúng và giữ ngữ cảnh tìm phim; tên phim **Hello** hoặc **"Hi"** trong yêu cầu tìm rõ vẫn được tìm.
- Giới hạn local: tối đa 4 lượt Qwen, 6 tool calls và 120 giây/run, tối đa 5 lượt ngữ cảnh. Pha Gemini có tối đa một lần gọi/hoàn tất lượt, timeout12giây, không retry tự động; vẫn chịu deadline run. Có rate limit và ownership; chưa nghiệm thu AI production nhiều người dùng.

Nếu chỉ cần catalog/FAQ, chạy cấu hình CATALOG theo [runbook](docs/api/assistant-local-model.md); không bắt buộc tải Qwen/E5. Các lựa chọn fast/semantic đặt trong `.env.assistant.local`, cần restart sau khi thay đổi.

### Kiến trúc tổng thể chatbot

Chatbot website là hệ thống bất đồng bộ với hai vai trò model: **Qwen2.5:7b chạy qua Ollama xử lý pha RAG; Gemini3.1FlashLite sinh câu trả lời từ ngữ cảnh đã kiểm**. Node.js/NestJS điều phối, thực thi truy vấn qua gateway và giữ quyền quyết định dữ liệu được hiển thị. E5 tạo embedding/xếp hạng ngữ nghĩa; Ollama không phải vector database.

#### Thành phần và trách nhiệm

| Thành phần | Vai trò | Source |
| --- | --- | --- |
| React | Nhập câu hỏi/bộ lọc, giữ lượt hiển thị, polling, hủy yêu cầu và gửi feedback | [Assistant.tsx](apps/web/src/pages/Assistant.tsx) |
| Controller và DTO | REST API, validation, xác thực phiên và ánh xạ request | [assistant.controller.ts](apps/api/src/controllers/assistant.controller.ts), [assistant.dto.ts](apps/api/src/dto/assistant.dto.ts) |
| AssistantService | Owner/idempotency/quota, ngữ cảnh, run/steps, lease và kiểm kết quả | [assistant.service.ts](apps/api/src/services/assistant.service.ts) |
| PostgreSQL và outbox | Lưu bền run/steps/feedback; tạo run và sự kiện trong cùng transaction | [schema.prisma](packages/database/prisma/schema.prisma) |
| RabbitMQ và worker | Chuyển tác vụ, claim, heartbeat, chọn nhánh và ghi nhận kết quả qua API nội bộ | [broker.ts](packages/assistant/src/broker.ts), [main.ts](apps/assistant-worker/src/main.ts) |
| Python/LangChain và Ollama | Chạy agent gọi tools; inference bằng Qwen2.5:7b local | [website_server.py](apps/agent/pjflim_agent/website_server.py), [website_agent.py](apps/agent/pjflim_agent/website_agent.py) |
| Tool gateway và E5 | Truy xuất catalog/FAQ/điểm/review; tìm từ khóa, fuzzy và ngữ nghĩa | [assistant-catalog.service.ts](apps/api/src/services/assistant-catalog.service.ts), [website_semantic.py](apps/agent/pjflim_agent/website_semantic.py) |
| Nguồn điểm và review | OMDb cung cấp IMDb/Metascore; TMDB đồng bộ review vào PostgreSQL | [ratings.service.ts](apps/api/src/services/ratings.service.ts), [reviews.service.ts](apps/api/src/services/reviews.service.ts) |
| AssistantWebService | Bổ sung Wikipedia khi nội bộ thiếu dữ liệu, giữ policy nguồn/expiry/spoiler | [assistant-web.service.ts](apps/api/src/services/assistant-web.service.ts), [web-search.ts](packages/assistant/src/web-search.ts) |
| AssistantGenerationService | Tạo context tối thiểu, gọi Gemini, kiểm output và snapshot trước khi hiển thị | [assistant-generation.service.ts](apps/api/src/services/assistant-generation.service.ts), [gemini.ts](packages/assistant/src/gemini.ts) |

#### Cấu trúc thư mục chatbot

```text
apps/web/src/pages/Assistant.tsx                 Giao diện chat và polling
apps/web/src/components/
  AssistantFeedback.tsx                        Điểm và review của phim
  AssistantAnswerFeedback.tsx                  UP/DOWN cho câu trả lời
  AssistantWebResults.tsx                      Nguồn Wikipedia và attribution
apps/api/src/
  controllers/assistant.controller.ts          REST và API nội bộ worker
  dto/assistant.dto.ts                         Validation request/tool/result
  assistant.config.ts                          Cấu hình server
  assistant.openapi.ts                         Hợp đồng response Swagger
  services/
    assistant.service.ts                      Run, ngữ cảnh, lease, kiểm evidence
    assistant-catalog.service.ts              Tools chỉ đọc và dữ liệu hiện hành
    assistant-web.service.ts                  Wikipedia fallback
    assistant-generation.service.ts           Context và bộ sinh Gemini
    ratings.service.ts                        Điểm IMDb/Metascore qua OMDb
    reviews.service.ts                        Mapping/cache review TMDB
apps/assistant-worker/src/main.ts              Consumer RabbitMQ, gọi Python/API
apps/agent/pjflim_agent/
  website_server.py                           Python service private
  website_agent.py                            Qwen/LangChain và chọn evidence
  website_query.py                            Phân tích truy vấn/tham chiếu
  website_semantic.py                         Dịch vụ E5 CPU
packages/assistant/src/
  broker.ts                                   Queue và hợp đồng wake event
  intent.ts                                   Planner và trạng thái tìm kiếm
  search.ts                                   Lexical, fuzzy và RRF
  semantic.ts                                 Client E5 và cache ranking
  web-search.ts                               Wikipedia client
  gemini.ts                                   Gemini REST client và output checks
packages/ratings/src/omdb.ts                    Adapter OMDb
packages/reviews/src/tmdb.ts                    Adapter TMDB
scripts/configure-assistant.ts                 Profile --ollama-rag
```

Website dùng các file website_* trong Python. Notebook Colab dùng agent/snapshot riêng, không phải API phục vụ website.

#### Trình tự xử lý một lượt hỏi

```mermaid
sequenceDiagram
  actor User as Người dùng
  participant UI as React
  participant API as Node.js API
  participant DB as PostgreSQL
  participant MQ as RabbitMQ
  participant W as Assistant worker
  participant Agent as Python / Qwen qua Ollama
  participant Search as Gateway / E5 / nguồn điểm
  participant Web as Wikipedia
  participant Gemini as Gemini API
  User->>UI: Gửi câu hỏi phim
  UI->>API: POST /assistant/runs + Idempotency-Key
  API->>DB: Transaction tạo run QUEUED và outbox
  API-->>UI: 202 Accepted + run ID
  API->>MQ: Dispatcher publish sự kiện
  MQ->>W: Run ID
  W->>API: Claim capability và lease
  W->>Agent: POST /process
  loop Đọc tools trong ngân sách cho phép
    Agent->>API: Tool chỉ đọc với capability
    API->>Search: Lọc công khai và truy xuất
    Search-->>API: Facts hiện hành
    API-->>Agent: Evidence có ID và phiên bản
  end
  Agent-->>W: Selection JSON với ID đã quan sát
  W->>API: Gửi kết quả engine OLLAMA
  API->>DB: Kiểm phiên, lease và evidence
  opt Thiếu thông tin và cho phép tìm ngoài
    API->>Web: Tra tên phim tối thiểu
    Web-->>API: Metadata/intro cùng nguồn và revision
  end
  opt Có context an toàn và cấu hình Gemini
    API->>Gemini: Task và context công khai có ID nguồn
    Gemini-->>API: JSON đoạn trả lời và sourceIds
  end
  API->>API: Kiểm output, nguồn và số liệu
  API->>DB: Kiểm lại lease/facts rồi lưu SUCCEEDED
  loop Poll đến trạng thái kết thúc
    UI->>API: GET /assistant/runs/:id
    API->>DB: Đọc run và đối chiếu dữ liệu hiện hành
    API-->>UI: Câu trả lời, thẻ phim và nguồn còn hợp lệ
  end
  UI-->>User: Hiển thị Gemini · Qwen truy xuất
```

Sơ đồ mô tả câu hỏi phim có đủ context. Lời chào/câu cần làm rõ, FAQ và tập/phát video có ngoại lệ giữ câu trả lời xác định; không phải mọi lượt đều gọi hai model. Network Wikipedia/Gemini chạy ngoài transaction; GET chỉ đọc/kiểm snapshot và không gọi lại model.

Worker gia hạn lease bằng heartbeat trong lúc xử lý; capability gắn với run/generation/lease. Worker cũ không được ghi đè kết quả sau khi lease đổi hoặc lượt hỏi bị hủy. RabbitMQ chỉ mang định danh sự kiện/run, không chứa video hoặc credential. Nhánh model được xếp tuần tự trong worker local và Python giới hạn một lượt xử lý; chưa phải kiến trúc inference HA hoặc nhiều GPU.

#### Phân vai model, chế độ và ngữ cảnh

- **Qwen/Ollama — pha RAG:** agent Python/LangChain gọi tools hoặc dùng bước đọc đã chuẩn bị, chọn ID/evidence theo JSON schema. Qwen không giữ Gemini key và không cung cấp văn bản tự do trực tiếp cho người xem.
- **Node.js và E5 — truy xuất/kiểm nguồn:** gateway thực thi truy vấn PostgreSQL, lexical/fuzzy/semantic và đọc điểm/review; kiểm publication, bộ lọc, phiên bản và quyền. Node chỉ chuyển các facts đủ điều kiện cho pha sinh.
- **Gemini — pha sinh:** nhận task và context công khai giới hạn; trả các đoạn có sourceIds. Node kiểm output và tự gắn citation. Gemini không có tool ghi database, không tự tìm URL hoặc tự tạo điểm phim.
- **CATALOG — chế độ tùy chọn:** dùng khi cấu hình tra cứu không cần Qwen hoặc bật fast path. Profile hiện hành đặt ASSISTANT_ENGINE=OLLAMA, ASSISTANT_FAST_PATH=false và ASSISTANT_GENERATOR=GEMINI; câu hỏi phim không đi đường tra cứu nhanh này. Lời chào vẫn dùng mẫu tĩnh.
- **Ngữ cảnh:** parentRunId nối tối đa 5 lượt; bộ lọc, danh sách phim và thứ tự do server quản lý. “Phim thứ hai” dùng ID từ danh sách trước; chưa có bộ nhớ dài hạn hoặc cá nhân hóa từ lịch sử riêng tư.
- **Lỗi:** Qwen/evidence thất bại thì không gọi Gemini để đoán. Nếu chỉ Gemini lỗi, trả câu tra cứu đã kiểm với generation.provider=TEMPLATE. engine vẫn mô tả pha truy xuất, không đổi nhãn để che lỗi model.
- **Feedback:** lưu UP/DOWN và lý do; chưa dùng để tự huấn luyện lại model.

#### Hợp đồng API và trạng thái

Các đường dẫn sau có prefix `/api/v1`, yêu cầu phiên đăng nhập; run/history/feedback kiểm owner và trả `Cache-Control: private, no-store`.

| Method | Đường dẫn | Mục đích |
| --- | --- | --- |
| GET | /assistant/capabilities | Khả năng và cấu hình engine |
| POST | /assistant/runs | Tạo lượt hỏi; trả 202, bắt buộc Idempotency-Key |
| GET | /assistant/runs | Lịch sử của tài khoản hiện tại |
| GET | /assistant/runs/:id | Poll trạng thái và kết quả |
| DELETE | /assistant/runs/:id | Hủy lượt đang chờ/chạy; không phải xóa lịch sử |
| PUT | /assistant/runs/:id/feedback | Lưu/cập nhật đánh giá câu trả lời |

Trạng thái: `QUEUED → RUNNING → SUCCEEDED / FAILED / CANCELLED / TIMED_OUT`; lượt đang chờ cũng có thể bị hủy hoặc hết hạn. Lỗi xử lý được trả trong trạng thái run bằng mã an toàn; không giữ request POST mở suốt thời gian inference. Giới hạn hiện hành: 10 lượt mới/phút và 2 lượt active/owner; tối đa 4 lượt Qwen, 6 tool calls và 120 giây xử lý/run. Gemini có timeout12giây/call, không retry tự động và nằm trong deadline run. Hủy được kiểm ở các boundary và chặn ghi kết quả cũ, không cam kết dừng ngay inference đang chạy trong Ollama.

#### Ranh giới bảo mật và triển khai local

Browser chỉ gọi Node.js API. Python/worker không có kết nối PostgreSQL riêng; các thao tác đọc/ghi đi qua gateway kiểm quyền và capability. Python không nhận JWT của browser hoặc credential database; công cụ không cho phép SQL, shell hoặc thao tác quản trị tùy ý.

Gemini key chỉ ở Node trong .env.assistant.local, không xuất sang Python/Ollama, queue hoặc frontend. Gemini không nhận nguyên văn câu hỏi, lịch sử chat, ID tài khoản/session/run, JWT hay URL phát video; chỉ task cố định và facts công khai đã chọn.

Dịch vụ Python private dùng loopback 8010, E5 CPU dùng 8011; Ollama ở Docker network riêng và không publish cổng 11434. PostgreSQL giữ trạng thái bền; cache semantic/điểm có phạm vi và giới hạn riêng, chưa dùng Redis phân tán. Colab chạy notebook/snapshot độc lập, không phải endpoint phục vụ website.

Xem [hợp đồng assistant](docs/api/assistant.md), [hội thoại](docs/api/assistant-conversation.md), [search v2](docs/api/assistant-search-v2.md) và [vận hành Qwen local](docs/api/assistant-local-model.md). Các chi tiết mới về E5/fast path nằm trong runbook search v2; một số mô tả baseline trong tài liệu assistant ghi lại mốc triển khai trước đó.

### Kiến trúc RAG của chatbot

Chatbot dùng **RAG (Retrieval-Augmented Generation)** trên dữ liệu phim có cấu trúc: **Qwen/Ollama xử lý pha truy xuất/chọn bằng chứng → Node kiểm nguồn và đóng gói context → Gemini sinh câu trả lời**. Gateway/E5 thực thi tìm kiếm theo tools; không gửi nguyên database sang model. Sơ đồ dưới mô tả profile hai model; CATALOG là chế độ tùy chọn riêng.

```mermaid
flowchart TD
  UI[React: câu hỏi và ngữ cảnh] --> API[Node.js: xác thực và tạo run]
  API --> Runs[(PostgreSQL: run và outbox)]
  Runs --> Queue[Dispatcher / RabbitMQ]
  Queue --> Worker[Worker: claim và heartbeat]
  Worker --> Agent[Python / LangChain]
  Agent <--> Model[Ollama: Qwen2.5 7B]
  Agent <-->|Tool và evidence| Tools[Node.js gateway chỉ đọc]
  Tools --> Catalog[(Catalog / cache review TMDB)]
  Tools --> Ratings[OMDb: IMDb và Metascore]
  Tools --> Help[FAQ]
  Tools <-->|Metadata công khai| E5[E5 CPU: embedding và cosine]
  Agent --> Validate[Node: kiểm selection / quyền / phiên bản]
  Validate --> Web[Wikipedia nếu thiếu metadata]
  Validate --> Context[Context công khai có ID nguồn]
  Web --> Context
  Context --> Gemini[Gemini3.1FlashLite: sinh JSON trả lời]
  Gemini --> Check[Node: kiểm output / lease / facts / snapshot]
  Check --> Runs
  UI -->|GET polling| API
  API -->|Nguồn còn hợp lệ| UI
```

#### Nguồn kiến thức và embedding

- **Catalog PostgreSQL:** tên phim, tên khác, tóm tắt, thể loại, năm, đoàn phim và tập công khai. Metadata đã xuất bản có thể được tìm thấy khi chưa có video; điều kiện phát video được kiểm riêng.
- **IMDb và Metacritic:** RatingsService lấy IMDb thang10 và Metascore thang100 qua OMDb, có cache. Điểm số là dữ liệu có cấu trúc từ tool, không suy ra bằng vector/model hoặc thay bằng điểm TMDB.
- **TMDB:** ReviewsService dùng mapping đã kiểm tên/năm/loại để đồng bộ review vào PostgreSQL. Qwen nhận metadata review; Gemini hiện chỉ nhận điểm OMDb và số review hiển thị, không body review hoặc điểm tổng hợp TMDB. Thiếu key/mapping/dữ liệu thì báo rõ.
- **FAQ:** nội dung hướng dẫn do hệ thống quản lý, được trả qua công cụ tìm trợ giúp.
- **Embedding:** `intfloat/multilingual-e5-small`, vector 384 chiều, chạy CPU; dùng tiền tố `query:` cho câu hỏi và `passage:` cho metadata, chuẩn hóa vector rồi tính cosine similarity.

Website hiện tạo embedding theo nhu cầu và cache theo nội dung/phiên bản model, tính điểm trực tiếp trên tập phim đủ điều kiện. Chưa có vector database, ANN index bền hoặc indexing worker. FAISS của notebook Colab phục vụ snapshot thử nghiệm riêng.

#### Luồng truy xuất và trả lời

1. **Nhận câu hỏi:** React gọi `POST /api/v1/assistant/runs`. Node.js kiểm đầu vào, owner, idempotency và giới hạn truy cập; lưu run cùng outbox trong một transaction.
2. **Khôi phục ngữ cảnh:** backend lấy bộ lọc và danh sách ID do server lưu từ lượt trước, xác định tham chiếu như “phim thứ hai”. Phim không còn công khai phải được kiểm lại; client không tự cấp bằng chứng đáng tin cậy.
3. **Điều phối RAG:** profile hiện hành chuyển câu hỏi phim qua worker sang Python/Qwen. Agent chỉ dùng tools được cấp; Node có thể chuẩn bị một số bước đọc theo truy vấn rõ. Lời chào dùng mẫu tĩnh, CATALOG/fast path cho phim chỉ chạy khi cấu hình riêng.
4. **Truy xuất:** áp dụng bộ lọc và điều kiện hiển thị; tìm từ khóa/tên khác, fuzzy cho lỗi gõ. Khi bật semantic và truy vấn phù hợp, E5 bổ sung kết quả theo ý nghĩa. Truy vấn đã khớp tên rõ hoặc quá ngắn có thể bỏ qua E5.
5. **Hợp nhất thứ hạng:** RRF cộng `1 / (60 + thứ_hạng)` từ danh sách lexical và semantic; semantic hiện cần cosine >= 0,78. Khớp tên chính xác được ưu tiên. Không dùng điểm tương đồng này như điểm chất lượng phim hoặc độ tin cậy đã hiệu chuẩn.
6. **Bổ sung bằng chứng:** tools lấy chi tiết, tập công khai, điểm số/thông tin review hoặc FAQ. Qwen chọn ID và bằng chứng đã quan sát qua `finish_answer`/schema JSON; không truy cập SQL, shell hoặc web tùy ý.
7. **Kiểm nguồn và bổ sung:** Node kiểm ID, phiên bản, quyền hiển thị và bộ lọc; khi thiếu metadata phù hợp, tìm Wikipedia theo policy và lựa chọn tìm ngoài. Context chỉ chứa các trường công khai cần dùng và ID nguồn tạm.
8. **Sinh và hiển thị:** Gemini viết JSON có sourceIds. Node kiểm schema/ID/số liệu, đối chiếu lại lease/phiên/facts rồi lưu snapshot. React polling `GET /api/v1/assistant/runs/{id}`; GET không inference và hiện chưa stream token bằng SSE.

Ví dụ “Tìm phim khoa học viễn tưởng sau năm 2020” dùng bộ lọc năm/thể loại và truy xuất catalog. Sau khi người dùng chọn một phim rồi hỏi “Điểm IMDb phim này?”, hệ thống giữ tham chiếu và gọi `get_title_feedback` để trả điểm có nguồn. Đây là tra cứu hai bước, chưa phải bộ xếp hạng toàn catalog theo điểm IMDb.

#### Công cụ và vị trí triển khai

| Thành phần | Công cụ hoặc trách nhiệm | Source |
| --- | --- | --- |
| API điều phối | Run, ngữ cảnh, quota, lease và kiểm kết quả | [assistant.service.ts](apps/api/src/services/assistant.service.ts) |
| Gateway dữ liệu | `search_catalog`, `get_title_details`, `get_published_episodes`, `get_title_feedback`, `search_help` | [assistant-catalog.service.ts](apps/api/src/services/assistant-catalog.service.ts) |
| Hybrid retrieval | Chuẩn hóa, lexical/fuzzy và RRF | [search.ts](packages/assistant/src/search.ts) |
| Semantic client | Gọi dịch vụ private và cache ranking | [semantic.ts](packages/assistant/src/semantic.ts) |
| E5 ranker | Embedding, cache vector và cosine | [website_semantic.py](apps/agent/pjflim_agent/website_semantic.py) |
| Agent Qwen | LangChain tool calling và lựa chọn có cấu trúc | [website_agent.py](apps/agent/pjflim_agent/website_agent.py) |
| Queue worker | Claim, heartbeat, chọn engine và gửi kết quả | [main.ts](apps/assistant-worker/src/main.ts) |
| Bổ sung nguồn web | Wikipedia fallback có revision/expiry | [assistant-web.service.ts](apps/api/src/services/assistant-web.service.ts) |
| Context và bộ sinh | Context công khai, Gemini và kiểm snapshot/output | [assistant-generation.service.ts](apps/api/src/services/assistant-generation.service.ts), [gemini.ts](packages/assistant/src/gemini.ts) |

#### Giới hạn và nguyên tắc grounding

- Model chỉ đọc dữ liệu qua gateway; không nhận tài khoản, mật khẩu, lịch sử riêng tư hoặc URL phát video. Node.js dựng câu trả lời từ facts đã kiểm. Khi bật Gemini, có thêm bước diễn đạt JSON có ID nguồn và kiểm output; không trả thẳng văn bản Qwen hoặc cho model tự cấp nguồn.
- Tool review chỉ cung cấp metadata, không gửi body bài review bên thứ ba vào model hoặc embedding. Đoạn trích hiển thị trên UI theo chính sách riêng không đồng nghĩa quyền tóm tắt/dịch bằng LLM.
- Lỗi semantic có thể chuyển sang lexical/fuzzy với thông báo phù hợp; lỗi Qwen không được che bằng kết quả CATALOG mang nhãn OLLAMA.
- Gợi ý “phim tương tự” hiện dùng độ giống metadata; chưa phải cá nhân hóa chatbot theo lịch sử riêng tư. Feedback người dùng được lưu, chưa tự huấn luyện lại model.
- Có fallback Wikipedia giới hạn tự động, có thể tắt; Gemini tùy chọn diễn đạt từ nguồn đã truy xuất. Chưa có search web tự do hoặc tự tổng hợp review. Colab là môi trường thử nghiệm độc lập; mô tả kiến trúc này không thay thế nghiệm thu chất lượng RAG hoặc tải production.

### Sinh câu trả lời bằng Gemini

Chế độ hiện hành theo yêu cầu: **Qwen/Ollama điều phối RAG → gateway/E5 truy xuất → backend kiểm nguồn → Gemini sinh câu trả lời**. Dùng `npm.cmd run assistant:rag:configure` rồi `npm.cmd run assistant:start:local`; profile tắt fast path để câu hỏi phim đi qua Qwen trước Gemini. Key Gemini chỉ ở Node. Giao diện thành công ghi **Gemini · Qwen truy xuất**.

Cấu hình server được tách theo nguồn; chỉ dùng key do nhà cung cấp cấp, không đặt trong VITE_:

| File riêng tư | Biến cần cấu hình |
| --- | --- |
| .env.assistant.local | GEMINI_API_KEY, GEMINI_MODEL, ASSISTANT_ENGINE=OLLAMA, ASSISTANT_FAST_PATH=false, ASSISTANT_GENERATOR=GEMINI |
| .env.api.local | OMDB_API_KEY, TMDB_API_READ_TOKEN, REVIEWS_ENABLED=true |

Review TMDB cần admin liên kết đúng phim và chủ động đồng bộ trước khi chatbot đọc cache. Xem [điểm OMDb](docs/api/ratings.md) và [mapping/review TMDB](docs/api/reviews.md). Các biến nguồn độc lập: Gemini key không thay được key OMDb/TMDB.

Backend đã có adapter Gemini sau bước tra kho/Wikipedia. Thêm GEMINI_API_KEY và GEMINI_MODEL vào .env.assistant.local, đặt ASSISTANT_GENERATOR=GEMINI rồi restart API. Không đặt key trong VITE_ hay frontend. Thiếu key hoặc API lỗi vẫn trả câu trả lời tra cứu; chỉ lượt thực sự dùng model mới hiện nhãn Gemini.

Gemini nhận task và dữ liệu phim công khai đã chọn; không nhận câu hỏi nguyên văn, lịch sử chat, ID tài khoản hay body review. Kết quả có nguồn, kiểm JSON/ID/số liệu và được đối chiếu lại dữ liệu hiện hành trước hiển thị; vẫn cần đánh giá hallucination bằng dữ liệu thực tế. Tắt bằng ASSISTANT_GENERATOR=TEMPLATE. Luồng Qwen/Colab độc lập, không đổi engine truy xuất. Xem [cấu hình, kiến trúc và kiểm thử Gemini](docs/api/assistant-gemini.md).

### Tìm web khi thiếu dữ liệu

Mở /assistant và hỏi **Tìm phim Interstellar**. **Tìm thêm trên Wikipedia khi thiếu dữ liệu** đã bật mặc định theo yêu cầu tự động tra cứu. Hệ thống tra kho trước; khi kết quả rỗng hoặc thiếu metadata phù hợp, backend tìm Wikipedia tiếng Việt/Anh và hiển thị nguồn tham khảo riêng. Không cần API key mới.

- Khi không có phim khớp tên hoặc thiếu metadata, chatbot tự tìm nguồn bổ sung; hỗ trợ cả “Tìm phim Tên phim” và tên đặt trong ngoặc kép. Các ứng viên nội bộ gần nghĩa không được coi là đã tìm đúng tên.
- Tùy chọn mặc định bật; API bỏ qua `allowExternalSearch` sẽ dùng true. Có thể bỏ chọn hoặc gửi false để chỉ dùng kho; mỗi lượt đánh giá độc lập, không thừa kế lựa chọn của parent.
- Một nguồn phù hợp được dùng trực tiếp trong câu trả lời có citation [1] và link bài/phiên bản; tránh spoiler chỉ dùng tên/mô tả ngắn. Nhiều mục cùng tên sẽ hỏi rõ thay vì tự ghép thông tin. Chưa xác minh khả năng xem trên pj-Flim; không tự tạo phim hoặc nút Xem.
- Tránh tiết lộ nội dung sẽ không tải đoạn giới thiệu; bỏ chọn ở lượt hỏi mới để đọc tối đa 700 ký tự có attribution.
- Điểm/review vẫn dùng OMDb/TMDB. Phần web do Node.js xử lý theo nguồn, không gửi text web tới Qwen hoặc Colab; Gemini tùy chọn nhận context công khai giới hạn để diễn đạt, không ghép nhiều mục trùng tên.
- Tắt toàn hệ thống bằng `ASSISTANT_WEB_SEARCH=false`. Web lỗi không làm mất kết quả nội bộ; điều kiện “trong kho” và bộ lọc cứng vẫn được giữ.

Xem [hợp đồng tìm web](docs/api/assistant-web-search.md) và [kiểm thử](docs/testing/assistant-web-search-2026-12-04.md). Kiểm provider/privacy/cache bằng `npm.cmd run test:assistant:web`.

### Google Colab: thử nghiệm độc lập

Mở [notebook trên Colab](https://colab.research.google.com/github/dinhtung2722005/project_flim/blob/main/notebooks/movie-agent-colab.ipynb), chọn GPU rồi chạy lần lượt các cell.

1. Giữ `USE_DEMO=True` cho lần thử đầu.
2. Chuẩn bị môi trường riêng; kiểm Ollama/Qwen, tool calling và JSON.
3. Nạp catalog demo hoặc snapshot metadata được phép dùng; tạo embedding/index.
4. Hỏi agent ở cell8; chạy bộ kiểm tra/report ở cell9.
5. Cell10 lưu checkpoint; đặt `DOWNLOAD_REPORT=True` để tải runtime-report.json.
6. Kiểm report đã tải bằng `npm.cmd run agent:acceptance -- "C:\\duong-dan\\runtime-report.json"`.

Notebook nhúng source, không cần đưa key vào GitHub. Colab không truy cập trực tiếp localhost trên máy PC và không làm backend website thường trực. Report/demo check không thay thế nghiệm thu chất lượng, GPU thực tế, reset và quyền dữ liệu nguồn ngoài.

Xem [agent README](apps/agent/README.md) và [hướng dẫn nghiệm thu](docs/testing/colab-acceptance-2026-11-25.md).

## Thiết kế database và API

Snapshot hiện tại: **59 bảng**, **126 operation/98 path OpenAPI**, **19 permission**. Số liệu thể hiện hợp đồng hiện có, không phải toàn bộ roadmap đã hoàn tất.

| Nhóm dữ liệu | Trách nhiệm |
| --- | --- |
| User, role, permission, session/token | Xác thực, refresh/revocation, RBAC và ownership |
| Title, season, episode, genre, people/credits | Catalog, đoàn phim và xuất bản |
| Upload, asset, attempt, HLS, backup | Trạng thái media, phiên bản và verification |
| Playback, telemetry, progress, watchlist | Phát video, lịch sử, xem tiếp và thư viện |
| Recommendation preferences/feedback/snapshots | Cá nhân hóa opt-in và feed riêng tư |
| Ratings/reviews và nguồn ngoài | Mapping/cache điểm, đánh giá cộng đồng, moderation |
| View events/aggregates | Khử trùng và thống kê lượt xem |
| Assistant runs/steps | Hỏi đáp theo owner, lease, bằng chứng và feedback |
| Audit, outbox/inbox/jobs, catalog batches | Nhật ký, công việc bền và biên nhận thao tác |

Schema ở [Prisma](packages/database/prisma/schema.prisma) và [SQL](docs/design/sql). Các migration bổ sung không thay thế SQL baseline hoặc quyền tài khoản runtime.

REST API có prefix `/api/v1`. DTO/controller/service tách theo nghiệp vụ; collection dùng cursor, bigint trả chuỗi, mutation cần ETag/If-Match hoặc Idempotency-Key theo hợp đồng endpoint.

Swagger local mở trực tiếp khi `SWAGGER_ENABLED=true` và không phải production; API được bảo vệ vẫn cần Bearer token qua **Authorize**. Health: http://localhost:3000/api/v1/health.

Lỗi trả `application/problem+json` với `code`, `status`, `requestId`, `retryable` và field errors an toàn. Ví dụ mã thường gặp: AUTH_FORBIDDEN, RESOURCE_NOT_FOUND, VALIDATION_FAILED, AGENT_CONTEXT_CHANGED. Không trả stack/secret hoặc tự retry mọi POST.

Xem [OpenAPI JSON](docs/api/openapi.json), [API runbook](docs/api/README.md) và [global exception handler](docs/api/exception-handling.md).

## Kiểm thử

```powershell
npm.cmd run build:all
npm.cmd run test:assistant:search
npm.cmd run test:assistant:web
npm.cmd run test:catalog:metadata
node.exe --test tests/cloudinary-image.test.mjs
npm.cmd run test:agent:export
npm.cmd run test:agent:acceptance
```

Integration cần PostgreSQL và credential test qua biến môi trường tiến trình `PJ_FLIM_TEST_ADMIN_PASSWORD`; tạo database fixture dùng một lần. Không đưa giá trị vào source. RabbitMQ/Chrome phải có khi bật E2E/worker:

```powershell
npm.cmd run test:integration
npm.cmd run test:assistant
npm.cmd run test:web
npm.cmd run rabbitmq:smoke
```

Các nhóm độc lập: `test:reviews`, `test:ratings`, `test:viewer-reviews`, `test:views`, `test:admin-advanced`, `test:catalog-batches`, `test:encoding`, `test:recommendations`. Live Cloudinary/streaming smoke có điều kiện riêng, không phải unit test.

Bằng chứng gần nhất được ghi theo phạm vi, không cộng thành một lần chạy:

| Phạm vi | Kết quả đã ghi nhận |
| --- | --- |
| Metadata catalog và hồi quy API | 2.833 checks trên database tạm, gồm 50 metadata-catalog/275 frontend/1.099 auth-security |
| Chatbot sau sửa lời chào | 177 logic và 733 API/E2E, gồm 240 search-v2/50 E2E |
| Profile Ollama RAG → Gemini | 1.065 checks trên fixture API/database/Chrome/queue, gồm58Gemini/56E2E; model/provider trong suite là fixture |
| Hai model thật trên website | Hitpig! và Moonrise Kingdom đều SUCCEEDED/OLLAMA/GEMINI/GENERATED; logsOllama có2lượt chat200, có citation và không pageerror |
| Nguồn OMDb/TMDB thật ngày 04/12/2026 | Kiểm 5 trang chi tiết, điểm trên thẻ phim, mobile và luồng Qwen → Gemini đọc điểm/review; không pageerror hoặc gọi API provider trực tiếp từ browser |
| Website thật sau sửa lời chào | 7 lượt Chrome thành công, giữ ordinal/refinement, 0 pageerror, mobile390px không tràn |
| Python agent | 199 tests:197 đạt,2 skip widget tùy chọn; unit fixtures |
| Qwen local trước bản sửa lời chào | Có kiểm API/model thật; lời chào mới dùng CATALOG, không gọi đó là inference |
| Benchmark search | 200 biến thể curated/synthetic, top5 97,5%; chưa phải đánh giá người dùng thực |

Report chi tiết: [nguồn điểm/review thật](docs/testing/providers-live-2026-12-04.md), [hai model và Gemini](docs/testing/assistant-gemini-2026-12-04.md), [search v2](docs/testing/assistant-search-v2-2026-12-03.md), [metadata](docs/api/metadata-catalog.md), [model local](docs/api/assistant-local-model.md). Notebook sạch output/source-check không đồng nghĩa đã chạy lại Colab.

## Khắc phục lỗi

| Hiện tượng | Kiểm tra |
| --- | --- |
| Giao diện cũ hoặc hi không chào đúng | Build lại, restart API, Ctrl+F5 rồi Cuộc trò chuyện mới |
| Không thấy phim | Kiểm publication; DRAFT/UNPUBLISHED/ARCHIVED vẫn ẩn |
| Có phim nhưng không xem được | Chưa có video là hợp lệ; playback chỉ cấp cho tập/asset HLS và backup đã xác minh |
| Upload/HLS đứng | Kiểm media worker, RabbitMQ, callback/tunnel và operation; xem runbook media |
| Video tải chậm/lỗi | Thử Tự động/mức thấp, phục hồi hoặc Đổi cách phát khi có; không phải nguồn nào cũng chọn rendition thủ công |
| Thiếu điểm/review | Kiểm key, mapping, cache và trạng thái nguồn; chưa có dữ liệu không được tự điền điểm |
| Chatbot QUEUED | Kiểm API outbox dispatcher, RabbitMQ và assistant worker |
| AGENT_MODEL_UNAVAILABLE | Kiểm Docker/model và private health8010; E5 riêng8011, không public dịch vụ để chữa lỗi |
| Phim thứ hai mất ngữ cảnh | Chọn danh sách hiện tại; nếu quá giới hạn lượt hoặc nội dung bị ẩn, bắt đầu cuộc trò chuyện mới |
| Colab báo lỗi cài đặt/pip | Xem hướng dẫn recovery trong docs/testing; không cài đè NumPy kernel để thử ngẫu nhiên |
| Không biết tài khoản admin | Dùng admin:bootstrap và file local được sinh; không có mật khẩu công khai mặc định |

Log/runtime nằm dưới `.local/`. Khi chia sẻ lỗi chỉ gửi phần đã bỏ token, password và URL có credential.

## Giới hạn và phát triển tiếp

- Chưa nghiệm thu tải/HA/production, backup restore drill đầy đủ, S3/SMTP thật và webhook URL cố định.
- URL Cloudinary có chữ ký hiện không có TTL CDN tương ứng với thời hạn phiên API. Đóng phiên chặn API/telemetry nhưng không thu hồi ngay URL đã cấp; chưa DRM.
- H.264/AAC có nhiều mức theo nguồn; chưa per-title/VMAF/HDR/HEVC/AV1/DASH.
- Search E5 hiện scan tập eligible và cache exact scoring; cần ANN/index bền, indexing worker và benchmark catalog lớn.
- Chatbot xã giao dùng mẫu giới hạn; chưa bảo đảm hiểu mọi câu tự nhiên. Có fallback Wikipedia theo consent, chưa search web tổng quát/production hoặc tự học từ feedback.
- Chưa cá nhân hóa chatbot bằng lịch sử riêng tư, neural reranker hoặc tự tóm tắt toàn bộ review. Review body không được gửi model.
- Gợi ý hiện là content-based; collaborative filtering/A-B testing và đánh giá người dùng thật còn trong roadmap.
- Redis, SSR và dịch vụ Colab luôn bật chưa có. Không dùng Colab free làm máy chủ thường trực.
- Điểm/review/ảnh cần cấu hình và quyền nguồn phù hợp; repository không kèm phim, trọng số model hoặc credential của môi trường đang chạy.

## Tài liệu

| Chủ đề | Đường dẫn |
| --- | --- |
| Plan sản phẩm | [Kế hoạch chính](docs/plans/movie-streaming-platform-plan.md) |
| Backend/database | [Thiết kế](docs/design), [Database runbook](database/README.md) |
| Frontend | [Giao diện và client](docs/frontend.md) |
| REST/Swagger | [API](docs/api/README.md), [OpenAPI](docs/api/openapi.json) |
| Streaming/worker | [Thuật toán streaming](docs/design/streaming-algorithms.md), [Viewer API](docs/api/viewer-api.md), [HLS/backup/webhook](docs/api/media-worker.md) |
| Nén đa độ phân giải | [Encoding](docs/api/encoding.md) |
| Metadata chưa có video | [Publication và playback gate](docs/api/metadata-catalog.md) |
| Điểm và review | [OMDb](docs/api/ratings.md), [TMDB](docs/api/reviews.md), [Viewer reviews](docs/api/viewer-reviews.md) |
| Admin mở rộng | [Moderation/health/CSV](docs/api/admin-advanced.md), [Bulk catalog](docs/api/catalog-batches.md) |
| Gợi ý/lượt xem | [Recommendations](docs/api/recommendations.md), [View statistics](docs/api/view-statistics.md) |
| Chatbot | [API](docs/api/assistant.md), [Qwen local](docs/api/assistant-local-model.md), [Search v2](docs/api/assistant-search-v2.md), [Web fallback](docs/api/assistant-web-search.md), [Gemini](docs/api/assistant-gemini.md) |
| Colab | [Notebook](notebooks/movie-agent-colab.ipynb), [Source/hướng dẫn](apps/agent/README.md), [Nghiệm thu](docs/testing/colab-acceptance-2026-11-25.md) |

Khi sửa dự án, đọc [AGENTS.md](AGENTS.md), [agent.md](agent.md) và [memory.md](memory.md). Cấu hình thực tế, dữ liệu người dùng, media, log, checkpoint và trọng số model chỉ lưu ở môi trường riêng.
