# Hội thoại và phim tương tự của chatbot

Cập nhật: 03/12/2026. Website: http://localhost:3000/assistant.

Trạng thái mới: [search v2](assistant-search-v2.md) đã thêm E5 CPU và fast CATALOG có nhãn đúng. Các phần dưới mô tả baseline hội thoại; xem runbook mới cho cache, chế độ và API phản hồi.

## Cách dùng

Đăng nhập, mở Trợ lý phim. Có thể mở **Bộ lọc tìm phim** để chọn loại phim, năm, thể loại hoặc quốc gia; nút **Xóa bộ lọc** bỏ các điều kiện này. Năm hợp lệ: 1880–2200.

- “Liệt kê các phim trong kho” kết hợp bộ lọc để duyệt.
- “Tìm phim Hitpig!” tìm theo tên; câu tìm phim mới không bị buộc vào phim của lượt trước.
- Sau danh sách nhiều phim, hỏi “Điểm IMDb và review phim thứ hai?”. Số thứ tự khớp với nhãn Phim 1, Phim 2 trên lượt kết quả ngay trước.
- Bấm **Chọn phim này**, nhập “Phim này có những tập nào?” hoặc hỏi điểm/nội dung/đoàn phim.
- Bấm **Phim tương tự** để lấy gợi ý theo phim đã chọn.
- Nếu chưa chọn phim hoặc tên trùng nhau, trợ lý yêu cầu chọn rõ. Không tự chọn một phim để lấy điểm.
- “Có phim nào đang xem được?” chỉ tìm phim có tập/video đủ điều kiện phát. Phim chỉ có metadata vẫn được tìm bằng câu hỏi thông thường và có nhãn Chưa có video.

Bộ lọc đang bật là điều kiện bắt buộc. Nếu tìm tên phim ở năm khác, hãy xóa/đổi bộ lọc trước. Số tập đang phát được khác tổng số tập gốc: khi không có tập đã xuất bản, câu trả lời nói rõ chưa có tập đủ điều kiện phát.

## Luồng xử lý

React gửi POST /api/v1/assistant/runs với message, filters, limit, avoidSpoilers và contextTitleId/parentRunId khi có. API trả 202; UI poll GET run, cho phép cancel như trước. Không thêm endpoint, bảng hay quyền mới.

Ví dụ body:

~~~json
{
  "message": "Liệt kê các phim trong kho",
  "filters": { "kind": "MOVIE", "year": 2024 },
  "limit": 5,
  "avoidSpoilers": true
}
~~~

Backend xác thực owner/session/quota, tạo run/outbox; RabbitMQ chuyển cho Node consumer và Python private service. Qwen local vẫn thực hiện inference và lựa chọn JSON. Những tham chiếu rõ như phim thứ hai, câu tìm tên trực tiếp hoặc câu duyệt không có tiêu chí mơ hồ được chuẩn bị tool read trước, giúp tránh tìm nguyên câu như tên phim. Câu hỏi khác tiếp tục qua vòng lặp model/tool.

candidateTitleIds chỉ được backend dựng từ selection của parent, tối đa 5 ID theo đúng thứ tự đã hiển thị; browser gửi trường này sẽ bị 422. Parent phải cùng owner, SUCCEEDED, còn hạn và trong 24 giờ; độ sâu tối đa 4 parent. Không dùng raw history từ client, không đọc lịch sử xem riêng tư.

Khi request không có filters, backend kế thừa bộ lọc parent. filters={} chủ động xóa. Nếu phim trong danh sách tham chiếu bị ẩn, không tự loại nó rồi đổi số thứ tự; trả AGENT_CONTEXT_CHANGED. Phim được chọn được đọc lại ở mỗi lượt.

## Tìm phim tương tự

Tool search_catalog bổ sung hai tham số nội bộ:

| Trường | Kiểu | Tác dụng |
| --- | --- | --- |
| similarTo | UUID, tùy chọn | Phim nguồn công khai; không trả lại chính phim này |
| playableOnly | boolean, tùy chọn | Chỉ phim có tập/video sẵn sàng phát |

Tập ứng viên áp dụng publication và bộ lọc trước khi xếp hạng. Giới hạn đọc hiện tại 1000 ứng viên như catalog baseline; candidateTruncated báo còn dữ liệu ngoài giới hạn, chưa có ANN/index lớn.

Điểm = 0,75 × Jaccard(thể loại) + 0,20 × Jaccard(tên người tham gia đã chuẩn hóa) + 0,05 × 1/(1 + khoảng cách năm).

Phải có ít nhất một thể loại hoặc người tham gia chung; chỉ gần năm không đủ. Phá hòa bằng ID để ổn định. Đây là gợi ý metadata, chưa phải tìm kiếm ngữ nghĩa E5 hay cá nhân hóa. Chất lượng phụ thuộc metadata; tên người tham gia có thể trùng tên.

Phim nguồn được lưu trong dependencies của step, tách khỏi cards. Backend kiểm lại publication/version của cả nguồn và kết quả khi complete và khi GET; nguồn bị gỡ/sửa làm kết quả hết hiệu lực, không hiển thị tên cũ.

## Đầu ra và giới hạn

JSON chỉ chứa kind và các ID đã đọc. Backend tự dựng câu trả lời/cards/nguồn từ facts hiện hành. Với tập kết quả nhỏ đã xác định, schema giữ đúng tập ID/thứ tự/proof; thiếu proof TITLE của điểm hoặc đổi sang NEEDS_INPUT khi đã xác định rõ sẽ bị từ chối. Validator vẫn chạy sau khi model trả JSON, không chỉ tin schema phía model.

Điều kiện playableOnly được xác định từ yêu cầu phát video của người dùng sau khi kiểm tra DTO nghiêm ngặt; model không tự thêm điều kiện này để làm mất phim metadata. Tùy chọn avoidSpoilers được thực thi ở backend, không cần đưa vào prompt hay tham số search_catalog.

Giữ giới hạn 4 lần model, 6 tool, 120 giây; không âm thầm fallback CATALOG khi model lỗi. Metadata review/điểm tiếp tục theo policy hiện hành: không gửi body review tới LLM, không tự tạo điểm khi nguồn thiếu.

Notebook Colab được đóng gói lại cùng source; tính năng website này không xác nhận nghiệm thu Colab/E5. Đã có E5 exact scoring/cache local ở search v2; chưa ANN/index bền, private personalization, SSE, chatbot admin ghi dữ liệu, benchmark tải/HA hoặc production.

## Kiểm thử

- Python: pjflim_agent/website_query.py và tests/test_website_conversation.py; bộ câu có nhãn đo routing, không phải điểm chất lượng model thật.
- API/database: tests/assistant-conversation.integration.ts; thêm vào npm.cmd run test:assistant.
- Có thể bật PJ_FLIM_TEST_ASSISTANT_E2E=true khi có cấu hình database kiểm thử/RabbitMQ/Docker/Chrome theo runbook assistant.
- Nghiệm thu local và bằng chứng: [báo cáo](../testing/assistant-conversation-2026-12-03.md).
