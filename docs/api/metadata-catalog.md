# Hiển thị phim chưa có video — 03/12/2026

## Hành vi

Người dùng yêu cầu xem ảnh bìa và thông tin phim dù chưa có video. Metadata của title đã PUBLISHED được trả qua catalog, tìm kiếm, chi tiết, phim liên quan, watchlist, điểm/review, lượt xem và chatbot catalog. Title DRAFT/UNPUBLISHED/ARCHIVED vẫn không xuất hiện công khai.

Phản hồi PublicTitle và AssistantCard bổ sung hasPlayableVideo:boolean. Giá trị true chỉ khi có tập PUBLISHED với active asset ACTIVE/READY, output HLS/attempt đúng cấu hình và backup VERIFIED. false cho biết hiện chưa có video đủ điều kiện, không khẳng định thời điểm sẽ cập nhật.

Frontend hiển thị nhãn “Chưa có video” trên thẻ phim và khóa nút xem ở trang chi tiết. Người dùng vẫn xem metadata/đoàn phim/ảnh, tìm kiếm hoặc lưu yêu thích. Không tạo link watch hoặc gọi playback cho phim không có tập khả dụng. Giao diện chatbot cũng ghi trạng thái này trên thẻ.

## Xuất bản metadata

API hiện có: PUT /api/v1/admin/titles/{id}/publication. Cần catalog.publish, phiên hiện hành/step-up theo policy, If-Match, audit/outbox và transaction như trước.

~~~json
{
  "status": "PUBLISHED",
  "metadataOnly": true,
  "reason": "Cho phép người dùng xem thông tin phim trước khi có video"
}
~~~

metadataOnly là boolean tùy chọn, mặc định false. Chỉ true mới cho phép bỏ yêu cầu có tập phát được khi xuất bản title; không có cờ/false vẫn giữ CATALOG_NO_PLAYABLE_EPISODE. DTO từ chối chuỗi "true". Cờ dùng trong yêu cầu xuất bản, không phải cột DB hoặc quyền phát video; khi video/tập đủ điều kiện thì hasPlayableVideo tự chuyển true.

Admin chi tiết phim có checkbox “Hiển thị phim khi chưa có video”, mặc định tắt, chỉ hiện cho người có catalog.publish khi phim chưa xuất bản. Hộp xác nhận mô tả rõ việc công khai thông tin.

Cờ không hợp lệ cho endpoint xuất bản episode: metadataOnly=true trả VALIDATION_FAILED. Publish episode thông thường vẫn kiểm HLS/backup; public seasons/episodes, playback create/renew/progress/history giữ nguyên guard. Không tạo video/asset giả để công khai phim.

Xuất bản hàng loạt hiện vẫn theo chính sách video sẵn sàng; chưa có tùy chọn metadataOnly trong batch. Cần dùng trang chi tiết hoặc endpoint title ở trên cho chế độ này.

## Tách điều kiện

- catalogTitle(): chỉ metadata có publication_status=PUBLISHED, dùng cho các bề mặt metadata.
- publicTitle(): giữ điều kiện title có tập phát được, dùng cho personalized recommendation candidates và tính hasPlayableVideo.
- publicEpisode()/assetReady(): giữ nguyên yêu cầu tập/video/HLS/backup, dùng cho episode APIs, playback và lịch sử xem.

Admin catalog health giữ mã PUBLISHED_WITHOUT_PLAYABLE để tương thích bộ lọc; nhãn mới “Đã hiển thị, chưa có video” là thông tin về tình trạng nội dung, không tự coi xuất bản metadata là lỗi bảo mật.

## Áp dụng local

Theo yêu cầu người dùng, đã xuất bản đúng4title của listtest bằng API/metadataOnly=true với lý do, ETag và audit.4episode kỹ thuật vẫn DRAFT/active_asset_id=null. Các23title khác,235episode và4video assets giữ nguyên; chỉ4publication/version/timestamps được phép thay đổi.

4phim xuất hiện cho khách chưa đăng nhập tại http://localhost:3000. Ảnh bìa dùng kho ảnh riêng đã cấu hình. Importer metadata/poster trước đây yêu cầu DRAFT và sẽ từ chối resume sau khi các phim đã PUBLISHED; không chạy lại importer để hạ trạng thái hoặc ghi đè phim đã công khai. Dataset test Colab giữ4UUID và nhãn test; chưa chạy Qwen thật với dataset đó.

## Kiểm thử

- Full integration2833checks đạt trên PostgreSQL tạm:50metadata-catalog,342viewer,275frontend,1099auth/security và các nhóm khác. Không worker/RabbitMQ trong lượt này.
-50checks mới gồm default/explicit publish,401/403/428/412/422, draft/unpublish ẩn, watchlist/feedback/views cho metadata, cờ title không áp dụng cho episode, READY label thiếu HLS/backup vẫn không cấp playback.
- Assistant integration237checks, gồm46feedback checks đạt; model/provider fixture, không queue/model thật.
- Build API/frontend và OpenAPI export đạt; không migration/route mới,59bảng/125ops/97paths/66admin/90errorcodes không đổi.
- Chrome live local không đăng nhập:4/4thẻ phim có nhãn,4poster tải được,4detail mở được/nút xem disabled/không watch link,0pageerror/0playback request. Mobile390px không tràn ngang.
- API thật local:4detail/search200,hasPlayableVideo=false,seasons=[], playback hợp lệ bị404; logout204. Chỉ4title publication thay đổi, title/episode/asset khác so baseline giữ nguyên.

Bằng chứng private .local/catalog-preview-2026-12-03/: integration.log, assistant.log, publication-result.json, public-browser-result.json và ảnh catalog/detail/mobile. Không lưu credential hoặc signed URL vào tài liệu. Chưa commit/push/production rollout; không đổi chính sách media hoặc nghiệm thu vận hành Colab.
