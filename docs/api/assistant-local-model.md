# Qwen local cho chatbot website

Ngày: 03/12/2026. Độc lập với notebook Google Colab.

## Cài và chạy

Yêu cầu Docker Desktop Linux/WSL2 đang chạy; GPU NVIDIA phải được Docker truy cập.
Lệnh mặc định sử dụng GPU. RAM 16 GB/RTX 3050 6 GB của máy hiện tại được dùng để thử nghiệm;
thời gian và độ chính xác vẫn cần đo bằng câu hỏi thật.

Tại E:\pj-Flim:

~~~powershell
npm.cmd run assistant:model:setup
npm.cmd run assistant:start:local
~~~

Lệnh đầu tải image Ollama cố định 0.40.16 (~3,4 GB nén) và model Qwen2.5:7b Q4_K_M (~4,7 GB).
Lệnh sẽ kiểm tiếng Việt, tool calling, JSON và digest trước khi chuyển cấu hình sang OLLAMA.
Kết quả riêng tư: .local/assistant/model/runtime-smoke.json.
Lệnh sau build/start Python gateway, RabbitMQ, API và assistant worker.
Mở http://localhost:3000/assistant rồi đăng nhập để hỏi về phim.

Có thể chạy lại setup để tiếp tục các layer tải dở. Không tải lại trọng số đã có.
Nếu Docker chưa chạy, mở Docker Desktop trước; script báo lỗi và không tự bật engine khi smoke thất bại.
Nếu model đã cài và chỉ khởi động lại máy, chạy assistant:start:local, không cần setup lại.

## Dữ liệu và kết nối

- Container pj-flim-assistant-ollama dùng volume pj-flim-assistant-models ở Docker Desktop.
  Model không nằm trong Git, bundle frontend hoặc checkpoint Colab.
- Image pin theo manifest Linux amd64 sha256:a372a1c0d1e15b68e9521189785c3ca17795c26c2356f8b1b10122cfb59ed0d7.
- Model pin qwen2.5:7b, digest 845dbda0ea48ed749caafd9e6037047aa19acfcfd82e704d7ca97d631a0b697e.
- Network pj-flim-assistant-local nối Python với Ollama bằng tên container;
  Ollama không publish cổng 11434 ra host/LAN.
- Python vẫn chỉ publish 127.0.0.1:8010; backend/worker dùng secret và capability hiện có.
- Browser → API → RabbitMQ/assistant worker → Python → Ollama → tools gateway → backend kiểm evidence → UI.
- Một request model đồng thời; context 4096, tối đa 600 token trả mỗi lần gọi, tối đa 4 lần gọi model/6 tool trong run.
  Website giới hạn run 120 giây. Đây là cấu hình local thử nghiệm, chưa benchmark tải nhiều người dùng.
- Chatbot dùng model để chọn tool/ID/evidence; backend dựng câu trả lời từ dữ liệu đã xác minh.
  Nội dung review bên thứ ba không được gửi vào model; điểm và metadata nguồn theo hợp đồng hiện hành.
- Không thay thế HLS/backup, quyền xem, phân quyền admin hoặc quy tắc xuất bản.
  Phim metadata chưa có video được tra cứu nhưng không phát được.

Không có API/nút tải trọng số dành cho viewer. Việc tải/cài là thao tác vận hành local bằng script;
website không tự tải model theo mỗi lượt chat.

## Quản lý và khắc phục

Kiểm model hoặc GPU sau khi hỏi:

~~~powershell
docker exec pj-flim-assistant-ollama ollama list
docker exec pj-flim-assistant-ollama ollama ps
docker logs --tail 30 pj-flim-assistant-ollama
~~~

Tải thất bại: chạy lại setup; log tải ở .local/assistant/model/pull.stderr.log.
Không gửi toàn bộ cấu hình/key hay log chứa nội dung cá nhân.

Nếu không có GPU, có thể cài CPU bằng lệnh dưới. CPU có thể vượt timeout 120 giây;
script không âm thầm đổi từ GPU sang CPU.

~~~powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/Install-AssistantModelLocal.ps1 -CpuOnly -EnableAssistant
~~~

CpuOnly áp dụng khi tạo container mới; script giữ container/volume đã có và từ chối tài nguyên không có nhãn dự án.
Không xóa volume để khắc phục lỗi tải; volume chứa trọng số dùng lại.

Muốn quay về tra cứu xác định: sửa riêng ASSISTANT_ENGINE=CATALOG trong .env.assistant.local,
chạy npm.cmd run assistant:configure rồi assistant:start:local. Có thể dừng model bằng
docker stop pj-flim-assistant-ollama để giải phóng GPU. Không tự fallback rồi báo đã dùng Qwen.

Nguồn: [Ollama Docker](https://docs.ollama.com/docker),
[Qwen2.5:7b](https://ollama.com/library/qwen2.5:7b).

## Kết quả kiểm thử local 03/12/2026

- Text tiếng Việt, tool calling và JSON smoke dùng model thật: đạt; model 4.683.087.332 byte,
  digest khớp. Context4096, VRAM4.199.263.764 byte; ollama ps hiển thị18%CPU/82%GPU.
  Lần cold smoke đầu mất78,593giây, không suy ra mọi lượt chat mất cùng thời gian.
- Bản cuối4case qua API/outbox/RabbitMQ/Node/Python/Qwen/gateway đều SUCCEEDED engine OLLAMA:
  tìm Hitpig, đọc feedback theo ngữ cảnh, FAQ đổi chất lượng, phim không tồn tại.
  Thời gian quan sát6,15–12,419giây; là số đo một lô local, không phải p95/p99.
  Việc đọc feedback không xác nhận OMDb/TMDB có key hoặc điểm thật cho mọi phim.
- Chrome thật thêm1lượt tìm phim trên /assistant: card đúng phim, nhãn Chưa có video,
  không tràn ngang ở390px,0pageerror; các phiên kiểm thử logout204.
- Build API/frontend đạt.176Python tests:174đạt/2skip widget tùy chọn; bộ unit dùng fixtures.
  WebsiteAgent28case có kiểm kết thúc lượt, không gửi runUUID, chặn ID giả và giữ bằng chứng.
- Notebook đồng bộ source:10code cells/40file/37Python sources, AST/hash/source/output sạch.
  Bundle SHA256 c4a621e1680c3ccb3eb62322799114905be6f53622509d0cb0f527c15479fc13.
  Không chạy lại Colab/Qwen/E5 để thay thế nghiệm thu manual.

Các lần kiểm thử đầu phát hiện vòng đọc tool lặp và JSON HELP thiếu helpIds do trường tùy chọn.
Pha đọc nay chuyển sang lựa chọn JSON khi đủ dữ liệu; schema yêu cầu đủ các trường,
giới hạn enum ID đã quan sát và cấm mảng entity khi chưa có bằng chứng tương ứng.
Bỏ runUUID nội bộ khỏi prompt. Validator Python/API vẫn kiểm entity-proof/ownership/version/limit;
không chấp nhận văn bản tự do hoặc đổi ngầm sang CATALOG.

Bằng chứng riêng: .local/assistant/model/{runtime-smoke,website-smoke,browser-smoke,notebook-static}.json
và chatbot-qwen-local.png/chatbot-qwen-mobile.png. Model/secret/log riêng không đưa vào Git.
Chưa nghiệm thu tải đồng thời, HA, chất lượng trên catalog lớn hoặc production.


Cải tiến hội thoại 03/12/2026: [bộ lọc, chọn phim theo số thứ tự và phim tương tự](assistant-conversation.md).


Cập nhật 03/12/2026 — [chatbot search v2](assistant-search-v2.md): bộ lọc nâng cao, E5 CPU local, nhánh tra cứu nhanh có nhãn đúng, refinement và phản hồi owner-only. CATALOG hiện có thể dùng hybrid E5 nhưng không chạy Qwen; các mô tả chỉ keyword trước đây là baseline lịch sử.
