# pj-Flim

Nền tảng web xem phim theo yêu cầu, gồm giao diện người xem, trang quản trị, phát video HLS và chatbot tra cứu dữ liệu phim.

**Cập nhật: 03/12/2026.** Backend Node.js/NestJS, frontend React/Vite, PostgreSQL, Cloudinary và RabbitMQ. Website đã chạy thử local; các phần thử nghiệm Colab và triển khai production có tiêu chí nghiệm thu riêng.

- Repository: [dinhtung2722005/project_flim](https://github.com/dinhtung2722005/project_flim)
- Website local: http://localhost:3000
- Admin: http://localhost:3000/admin
- Chatbot: http://localhost:3000/assistant
- Swagger local: http://localhost:3000/api/docs
- Kế hoạch hiện hành: [movie-streaming-platform-plan.md](docs/plans/movie-streaming-platform-plan.md), phiên bản 2.48.

## Mục lục

1. [Tính năng](#tính-năng)
2. [Công nghệ và kiến trúc](#công-nghệ-và-kiến-trúc)
3. [Cấu trúc dự án](#cấu-trúc-dự-án)
4. [Cài đặt lần đầu](#cài-đặt-lần-đầu)
5. [Chạy dự án](#chạy-dự-án)
6. [Chatbot local và Google Colab](#chatbot-local-và-google-colab)
7. [Thiết kế database và API](#thiết-kế-database-và-api)
8. [Kiểm thử](#kiểm-thử)
9. [Khắc phục lỗi](#khắc-phục-lỗi)
10. [Giới hạn và phát triển tiếp](#giới-hạn-và-phát-triển-tiếp)
11. [Tài liệu](#tài-liệu)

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
- Câu rõ dùng nhánh tra cứu nhanh; câu cần model dùng Qwen. Giao diện ghi đúng chế độ, nguồn và thời gian; có phản hồi câu trả lời.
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
| Chatbot website | Node planner, Python/LangChain, Ollama/Qwen2.5:7b; E5 CPU riêng |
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
```

**Luồng media:** tạo intent → upload trực tiếp → xác minh file → ghi outbox → HLS/backup bất đồng bộ → kiểm playlist/segment và checksum → READY → admin kích hoạt/xuất bản. Node cấp thông tin phiên; video truyền trực tiếp từ CDN đến trình duyệt.

**Luồng chatbot:** tạo run có owner/idempotency → outbox/RabbitMQ → worker claim/lease → nhánh nhanh hoặc Qwen → tools đọc dữ liệu → kiểm evidence/phiên bản/quyền → dựng câu trả lời. Browser không gọi trực tiếp Ollama hoặc tự cấp ID nguồn tin cậy.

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
| .env.assistant.local | Engine, service/worker secrets, model và semantic flags |
| .env.catalog-images.local | Kho ảnh riêng khi dùng tính năng ảnh bìa tương ứng |

Tham khảo các file `.env.*.example`. Chỉ commit cấu hình mẫu. Không đưa secret vào biến `VITE_`, README, notebook hoặc bundle frontend. Không in toàn bộ file môi trường để chia sẻ khi chẩn đoán.

Cloudinary dùng `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, preset/profile và giới hạn upload theo [runbook](docs/api/cloudinary-upload.md). Sau khi điền thông tin riêng:

```powershell
npm.cmd run cloudinary:configure
```

Nguồn điểm dùng `OMDB_API_KEY`; nội dung review dùng `TMDB_API_READ_TOKEN`. OMDb không cung cấp danh sách bài review. Backend cần xác minh mapping tên/năm/loại phim trước khi hiển thị điểm nguồn ngoài.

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

## Chatbot local và Google Colab

### Website: Qwen và tìm kiếm ngữ nghĩa

```powershell
npm.cmd run assistant:configure
npm.cmd run assistant:model:setup
npm.cmd run assistant:semantic:setup
npm.cmd run assistant:start:local
```

- Setup model tải Ollama và Qwen2.5:7b Q4_K_M khoảng 4,7 GB, kiểm tiếng Việt/tool/JSON trước khi bật OLLAMA.
- Semantic setup cài dependency CPU và multilingual E5, bật nhánh tìm kiếm nhanh/ngữ nghĩa. E5 website dùng exact scoring/cache, chưa có ANN index bền.
- Khởi động lần sau chỉ cần `assistant:start:local`; trọng số đã có được dùng lại.
- Python gateway chỉ bind loopback 8010, E5 8011; Ollama nằm trong Docker network riêng, không publish 11434.
- Nhánh nhanh có engine CATALOG. Nhánh Qwen giữ engine OLLAMA, không âm thầm đổi chế độ để che lỗi.
- Lời chào như **hi** trả chào đúng và giữ ngữ cảnh tìm phim; tên phim **Hello** hoặc **"Hi"** trong yêu cầu tìm rõ vẫn được tìm.
- Giới hạn local: 4 model calls, 6 tools, 120 giây/run, tối đa 5 lượt ngữ cảnh; có rate limit và ownership. Không phải dịch vụ AI production nhiều người dùng.

Nếu chỉ cần catalog/FAQ, chạy cấu hình CATALOG theo [runbook](docs/api/assistant-local-model.md); không bắt buộc tải Qwen/E5. Các lựa chọn fast/semantic đặt trong `.env.assistant.local`, cần restart sau khi thay đổi.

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
| Website thật sau sửa lời chào | 7 lượt Chrome thành công, giữ ordinal/refinement, 0 pageerror, mobile390px không tràn |
| Python agent | 199 tests:197 đạt,2 skip widget tùy chọn; unit fixtures |
| Qwen local trước bản sửa lời chào | Có kiểm API/model thật; lời chào mới dùng CATALOG, không gọi đó là inference |
| Benchmark search | 200 biến thể curated/synthetic, top5 97,5%; chưa phải đánh giá người dùng thực |

Report chi tiết: [search v2](docs/testing/assistant-search-v2-2026-12-03.md), [metadata](docs/api/metadata-catalog.md), [model local](docs/api/assistant-local-model.md). Notebook sạch output/source-check không đồng nghĩa đã chạy lại Colab.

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
- Chatbot xã giao dùng mẫu giới hạn; chưa bảo đảm hiểu mọi câu tự nhiên, chưa search web production hoặc tự học từ feedback.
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
| Chatbot | [API](docs/api/assistant.md), [Qwen local](docs/api/assistant-local-model.md), [Search v2](docs/api/assistant-search-v2.md) |
| Colab | [Notebook](notebooks/movie-agent-colab.ipynb), [Source/hướng dẫn](apps/agent/README.md), [Nghiệm thu](docs/testing/colab-acceptance-2026-11-25.md) |

Khi sửa dự án, đọc [AGENTS.md](AGENTS.md), [agent.md](agent.md) và [memory.md](memory.md). Cấu hình thực tế, dữ liệu người dùng, media, log, checkpoint và trọng số model chỉ lưu ở môi trường riêng.
