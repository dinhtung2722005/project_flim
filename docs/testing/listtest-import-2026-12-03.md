# Nhập 4 phim test từ Excel — 03/12/2026

**Trạng thái hiện hành: METADATA_AND_POSTERS_VERIFIED.** Cả4metadata và4ảnh bìa đã được nhập/kiểm tra. Đoạn ghi Cloudinary401 dưới đây là lịch sử trước khi người dùng cung cấp tài khoản ảnh mới; xem cập nhật cuối tài liệu.

## Phạm vi và kết quả

Người dùng cung cấp Downloads/listtest.xlsx và chọn “Database website và dữ liệu thử Colab”. Đã đọc duy nhất sheet1 với các cột B/Tên, C/Ảnh bìa và D/Thông tin. Không thực thi công thức/chỉ dẫn trong workbook, không sửa file gốc hoặc các ảnh nguồn.

Đã nhập 4 tựa MOVIE ở trạng thái DRAFT qua API admin local, mỗi tựa có một season kỹ thuật và một tập metadata. Không có video/trailer/HLS, không tự xuất bản và không đưa draft vào public exporter.

| Phim theo file | Năm | Tập metadata | Credits |
| --- | --- | --- | --- |
| Spider-Man: Brand New Day | 2026 | 1 | 11 |
| Hitpig! | 2024 | 1 | 12 |
| Harry Potter and the Chamber of Secrets | 2002 | 1 | 11 |
| Yunmeng Romance | 2026 | 1 | 4 |

Tên/năm/cast/director là thông tin người dùng cung cấp, chưa xác minh độc lập. File không có tóm tắt cốt truyện: synopsis ghi rõ thông tin test, thời lượng, số tập, trạng thái/ngôn ngữ/khu vực nguồn, không bịa cốt truyện. Ngôn ngữ Vietsub/lồng tiếng/thuyết minh không được suy thành originalLanguage. “Âu Mỹ” giữ trong mô tả nguồn, không ánh xạ thành một quốc gia cụ thể; các nước rõ ràng Anh/Canada/Đức/Trung Quốc được lưu mã tương ứng. Yunmeng Romance không có đạo diễn nên không tạo credit đạo diễn. Chris Columbus nằm trước nhãn thời lượng trong dòng Harry Potter, được lưu là đạo diễn từ chính dòng đó.

## Database và kiểm tra

- Trước → sau: titles23→27, seasons23→27, episodes231→235, people0→38, credits0→38. Genres14→14 do dùng thể loại đã tồn tại.
- video_assets4→4, upload_intents4→4; không tạo media upload/job.
- Đối chiếu DB read-only từng phim: tên/năm/kind/synopsis/countryCodes/genre count và đúng danh sách tên+role của38credits; mỗi phim có1episodeDRAFT/active_asset_id=null.
- Lần nhập lại: created0/resumed4/newPeople0/newGenres0, không trùng title/episode/person. Title/episode cũ khớp baseline.
- Public detail trả404 cho cả4draft. API mutations đi qua auth/RBAC, audit và transaction hiện có; các session test đều logout204.
- API local đã khởi động tại http://localhost:3000. Xem trong /admin/titles.

## Lịch sử: ảnh bìa chờ xác thực

Cả4ảnh WebP ở F:\imangee tồn tại, đã kiểm magic/size<=5MB và SHA256. Cloudinary admin API/ping trả401 nên chưa upload/gắn poster_asset_ref; trường ảnh hiện để trống, không gắn đường dẫn ổ đĩa hoặc public_id giả. Metadata import đạt; phần poster của lô vẫn PENDING, không báo hoàn tất toàn bộ.

Cần cập nhật CLOUDINARY_CLOUD_NAME/CLOUDINARY_API_KEY/CLOUDINARY_API_SECRET trong .env.api.local (không gửi secret qua chat). Sau khi xác thực hoạt động, chạy tại E:\pj-Flim:

~~~powershell
node .local/catalog-import/listtest-2026-12-03/retry-posters.mjs
~~~

Công cụ chỉ tiếp tục4ảnh của lô này: hash ảnh phải khớp, title vẫnDRAFT, không ghi đè poster đã gán khác, PATCH dùng ETag/If-Match và audit API. Không tự retry ghi khi412. PublicID ảnh xác định theo slug/hash, overwrite=false. Nhánh xác thực401 đã được thử, cập nhật0bản ghi. Nhánh upload/PATCH thành công chưa chạy được do401; chưa nghiệm thu ảnh thật. Nếu thay cloud account, cấu hình VITE_CLOUDINARY_CLOUD_NAME của frontend và runtime API cũng cần đồng bộ có kiểm soát; không tự đổi account hoặc nội dung cũ trong lượt nhập này.

## Dữ liệu thử Colab

Nguồn mới pj-flim-test-catalog tách khỏi pj-flim-public-catalog và pj-flim-synthetic-demo. Dùng UUID title thật của4bản ghi vừa nhập, demo=false, không xuất đường dẫn /titles/id cho test và không khẳng định khả năng xem. Đây là snapshot test do người dùng yêu cầu, không phải xuất lậu draft qua public API. UI/cell6/cell8 ghi rõ nguồn test; guard public website giữ nguyên.

Artifacts riêng tư:
- .local/agent/listtest/catalog.snapshot.json:4metadata, TTL24giờ, hash danh sách, không ảnh/video/key.
- .local/agent/listtest/load-listtest-colab.py: nạp vào phiên Colab hiện tại, có source-hash allowlist và backup module, giữ Qwen; tạo snapshot test mới từ danh sách cố định đã nhập.
- .local/agent/listtest/manifest.json: mapping nguồn/ID/hash.

Trong một ô Code mới của Colab:

~~~python
from google.colab import files; uploaded_test = files.upload(); exec(next(iter(uploaded_test.values())).decode("utf-8"))
~~~

Chọn duy nhất E:\pj-Flim\.local\agent\listtest\load-listtest-colab.py, rồi chạy lại cell7 và cell8. Loader đặt USE_DEMO=False/MODE=CATALOG, đóng panel cũ, bỏ result/index trong RAM để bắt buộc rebuild; giữ model và dependency. Report/checkpoint/snapshot cũ được đổi tên giữ lại, không dùng báo cáo demo cho dataset mới. AgentError identity được giữ khi reload catalog để các provider/runtime đã import vẫn phân loại lỗi đúng. Nguồn sửa ngoài hash đã biết bị từ chối, không ghi đè.

Có thể dùng notebook local đã rebuild và upload catalog.snapshot.json ở cell6 với USE_DEMO=False. JSON tĩnh hết hạn sau24giờ; loader tạo lần nhập test mới từ metadata cố định khi chạy, không sửa báo cáo hoặc thời gian của artifact cũ.

Câu hỏi thử:
- Tìm đúng phim Hitpig!, chỉ chọn phim này.
- Tìm phim Harry Potter and the Chamber of Secrets năm2002.
- Tìm phim có Emma Watson tham gia.
- Tìm phim Spider-Man: Brand New Day năm2026.
- Yunmeng Romance có đạo diễn nào? — không tự thêm khi file thiếu.
- Hỏi điểm IMDb/Metacritic — file không có điểm, CATALOG không được tự đoán.

Bộ3case demo/cổng agent:acceptance cho SYNTHETIC_DEMO_ONLY không áp dụng nguyên trạng cho4phim này; cell9 đánh giá demo trả SKIPPED/DEMO_ONLY là đúng. Chưa có benchmark Qwen thật được gắn nhãn cho dataset này.

## Kiểm thử source và loader

- Thêm7test phân biệt test/public/synthetic/unknown source, IDs, evidence/no public link và UI label.
- Toàn Python suite172tests:170đạt,2skip widget optional,0failure/0error. Fixture model/encoder/providers; không tải Qwen/E5 trên PC.
- Loader chạy với NotebookSession child process thật và FAISS thật, encoder/model fixtures: tìm đúng4ID, evidence đúng và không public link; giữ identity model/error class, tách report cũ, checkpoint roundtrip, áp dụng lại an toàn, unknown edit bị từ chối.
- Notebook10codecells/40bundlefiles/37Python sources; validator AST/hash/source/output sạch. BundleSHA2569cc888f90b2017ebbad0126679a67350a7077715ff43888fdcbf6f29ebdb6514.
- Có một lỗi fixture phản hồi cũ thiếu catalog_source được phát hiện rồi sửa cell8 dùng .get với unknown/False; suite chạy lại đạt như trên.
- Chưa điều khiển Colab hoặc chạy Qwen thật trên dataset; báo cáo demo134test/3case ngày02/12 được giữ riêng.
- Không migration/API route/frontend mới, không thay credentials, không pushGitHub. Các công đoạn AG/EXT vẫn theo gate riêng.

Bằng chứng và scripts riêng tư tại .local/catalog-import/listtest-2026-12-03/: workbook/plan/state, before/after-db, initial-metadata-run/last-run, database-verification, poster-retry-result, contracts-result/log, colab-loader-check và module-before-hashes. Source metadata và artifacts runtime được Git bỏ qua.


## 03/12/2026 — Hoàn tất ảnh bìa bằng tài khoản ảnh mới

Thông tin người dùng cung cấp đã qua Cloudinary ping. Tài khoản ảnh khác tài khoản đang được policy video cũ ghim, nên credential mới được lưu riêng trong .env.catalog-images.local (Git ignored). Không đổi .env.api.local/.env.worker.local/.env.web.local hoặc policy video để tránh làm lệch cloudName/apiKey của asset cũ. Không ghi credential vào source, báo cáo hoặc Colab.

Đã upload đúng4WebP theo SHA256 đã kiểm, overwrite=false; gắn poster_asset_ref qua API admin với ETag/If-Match. Tham chiếu ảnh mới dùng định dạng cloudinary-image/<cloudName>/<publicId>. Frontend helper cloudinary-image.ts chỉ tạo HTTPS URL trên res.cloudinary.com/image/upload; tham chiếu publicId cũ tiếp tục dùng cloud mặc định. Không chấp nhận URL/script/query/fragment/transform hoặc dot/empty path segments từ ref; width là integer1–4096. Backend validation provider-ref hiện có không bị nới, không đổi schema/route.

Kết quả:
-4ảnh upload/gắnDB thành công, CDN200, Chrome thật4/4ảnh naturalWidth>0 và đúng cloud ảnh;0pageerror. Legacy image URL vẫn trỏ cloud cũ. Session kiểm thử logout204.
- Chạy lại poster retry:updated0/alreadyAssigned4. Chạy lại importer:created0/resumed4/newPeople0/newGenres0/posterPending0/passedtrue. Không tạo ảnh hoặc bản ghi trùng.
- DB read-only xác nhận4titleDRAFT/countries/credits/synopsis đúng;27titles/235episodes/38people/38credits, video_assets4/upload_intents4giữ. Title/episode cũ khớp baseline của lô.
-7Node tests cho helper ảnh đạt; frontend TypeScript/Vite production build đạt. Không chạy lại toàn bộ API/worker/Colab hoặc xác nhận khả năng phát video trong lượt ảnh này.
- Dataset Colab chỉ metadata, ID/hashes không đổi vì không chứa poster; không tải key hoặc ảnh lên Colab. Chưa chạy Qwen thật với dataset4phim.

Bằng chứng riêng tư: poster-retry-result.json, poster-browser-check.json/posters-admin.png, database-verification.json và last-run.json trong .local/catalog-import/listtest-2026-12-03. Scripts retry-posters.mjs và apply.mjs đọc cấu hình ảnh riêng. Mục tiêu nhập Excel gồmmetadata+poster đã hoàn tất; video/publication/AG/provider nguồn điểm là phạm vi riêng. Chưa commit/push.


## Cập nhật yêu cầu hiển thị cho user — 03/12/2026

Sau khi nhập và gắn4ảnh, người dùng yêu cầu công khai thông tin dù chưa cóvideo. ĐãPUBLISHED đúng4title bằngmetadataOnly=true/API/ETag/audit; các đoạnDRAFT ở trên mô tả giai đoạn nhập ban đầu.4episodevẫnDRAFT/nullasset. Xem [luồng metadata công khai](../api/metadata-catalog.md). Không chạy lại importer DRAFT để sửa/xuất bản lại phim; importer sẽtừchốiresumePUBLISHED. DatasetColab4UUID giữnguồntest, không tự công nhậnphátđược.
