# Nguồn OMDb/TMDB thật — 04/12/2026

Người dùng cấp credential để bật nguồn cho pj-Flim. Giá trị chỉ lưu .env.api.local, không ghi vào source/báo cáo/Git; các artifact riêng nằm .local/providers.

## Đã xác nhận

- OMDb trả HTTP200 và dữ liệu Interstellar2014: IMDb8,7/10, Metascore74/100. Đây là số tại thời điểm fetch, có thể thay đổi.
- TMDB authentication HTTP200/success=true; không dùng token Gemini thay thế.
- API đã restart nạp cấu hình. Hitpig!2024 có IMDb5,2/10, Metascore=null đúng dữ liệu nguồn; không tạo điểm thay thế.
- Phim catalog Harry Potter and the Chamber of Secrets2002 có IMDb7,5/10 và Metascore63/100 qua API thật.
- Đã tìm ứng viên TMDB khớp duy nhất tên/năm/loại, dùng If-Match và server verification để tạo mapping TMDB672 cho phim trên; không thay metadata, video hoặc publication.
- Đồng bộ3review TMDB vào PostgreSQL, API public statusREADY. Cache24giờ, không phải tự refresh theo lịch.
- Chrome đã hiển thị hai ô điểm thật trên trang phim; screenshot riêng .local/providers/movie-scores-reviews.png. Không copy body review vào báo cáo.

## Lượt chatbot và runtime

Lần đầu QUEUED vì Docker/Ollama/E5/assistant worker local không chạy, không phải lỗi key. Đã chạy Start-AssistantLocal -SkipBuild để khôi phục dịch vụ owned và thử lại thành công: run SUCCEEDED, engineOLLAMA, generationGEMINI/gemini-3.1-flash-lite, ratingsREADY, reviewsREADY/3bài và citation[Kho1]. Mapping/cache cũ được giữ, không sync lại nếu READY.

Chrome1280/390 hiển thị hai điểm thật trên trang phim và khung điểm/review trong chat, nhãn Gemini · Qwen truy xuất, không pageerror/trànmobile; không có request từ browser tới OMDb/TMDB/Gemini. Các API key chỉ được dùng ở server. Phiên kiểm thử riêng đã revoke. Artifact .local/providers/live-flow.json cùng ảnh movie-scores-reviews.png và chat-scores-reviews.png; bản lỗi đầu được giữ riêng live-flow-initial.json. Không dùng một smoke này làm benchmark chất lượng hoặc tải production.

## Phạm vi

Chỉ một mapping review được thiết lập cho phim kiểm thử. Phim khác vẫn cần admin chọn đúng TMDB ID và sync; điểm OMDb được lookup khi có metadata tên/năm/loại phù hợp. Không thêm video, không bulk import, không gửi raw review vào Qwen/Gemini hoặc embedding. Không thay schema/source ứng dụng, không tự push credential/tài liệu lên GitHub.

## Kiểm tra điểm cho toàn bộ catalog

Theo yêu cầu thêm điểm các phim còn lại, đã gọi tuần tự endpoint ratings cho toàn bộ 5 bản ghi public; API trả HTTP200, không còn trang catalog kế tiếp. Kết quả kiểm tra ngày 04/12/2026:

| Phim | Năm | IMDb /10 | Metascore /100 | Trạng thái |
| --- | --- | --- | --- | --- |
| Spider-Man: Brand New Day | 2026 | 8,0 | 66 | READY |
| Harry Potter and the Chamber of Secrets | 2002 | 7,5 | 63 | READY |
| Hitpig! | 2024 | 5,2 | Chưa có điểm | READY |
| Yunmeng Romance | 2026 | Chưa có điểm | Chưa có điểm | NOT_FOUND |
| Kiểm thử streaming 2026-11-11 567dce | Không có | Chưa có điểm | Chưa có điểm | NOT_FOUND |

Điểm là dữ liệu OMDb tại thời điểm fetch, có thể thay đổi. Kiểm tra trực tiếp OMDb cho Yunmeng Romance với tên/năm/loại tương ứng trả HTTP200 nhưng không tìm thấy phim; không nới điều kiện ghép tên/năm/loại. Bản ghi streaming là phim kỹ thuật, thiếu năm phát hành; không gán điểm phim khác. Metascore Hitpig! giữ null đúng nguồn.

Chrome kiểm tra đủ 5 trang chi tiết: điểm hoặc “Chưa có điểm” khớp API. Thẻ Spider-Man ở trang chủ hiển thị 8,0/66; trang chi tiết ở viewport390 không tràn ngang. Không pageerror, không request trực tiếp từ browser tới API OMDb/TMDB. Report riêng .local/providers/remaining-ratings.json, yunmeng-rating-check.json, remaining-ratings-browser.json và ảnh spider-man-scores.png đều ignored.

Lượt này chỉ tra cứu/làm ấm cache điểm và ghi nhận kết quả; không thêm phim hoặc thay metadata/schema/source. Điểm dùng cache trong bộ nhớ API 24giờ với READY và 5phút với NOT_FOUND; chưa có bảng lưu điểm bền vững, cache mất khi restart và được lookup lại qua endpoint khi mở giao diện. Không commit/push.
