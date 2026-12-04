import {
  safeWikipediaUrl,
  type WebSearchSnapshot,
} from "../../../../packages/contracts/src/assistant-web";
const statuses: Record<string, string> = {
  FOUND: "Thông tin tham khảo trên web",
  EMPTY: "Chưa tìm thấy nguồn Wikipedia phù hợp với tên phim.",
  UNAVAILABLE:
    "Nguồn web đang gián đoạn hoặc đã đạt giới hạn. Bạn có thể thử lại sau.",
  SKIPPED:
    "Chưa tìm trên web: cần tên phim rõ, không chứa thông tin riêng tư và bộ lọc mà nguồn hỗ trợ.",
  EXPIRED:
    "Nguồn web của lượt này đã hết hạn. Hãy gửi lại câu hỏi để tra cứu mới.",
  DISABLED: "Tìm trên web đang được tắt trong cấu hình hệ thống.",
};
export function AssistantWebResults({ web }: { web: WebSearchSnapshot }) {
  return (
    <section className="assistant-web-results" aria-label="Thông tin trên web">
      <h4>{statuses[web.status] ?? "Nguồn web chưa khả dụng"}</h4>
      {web.status === "FOUND" && (
        <>
          <p className="muted">
            Nguồn ngoài · Chưa xác minh khả năng xem trên pj-Flim. Thông tin
            Wikipedia có thể chưa đầy đủ.
          </p>
          <ul>
            {web.results.map((item, index) => {
              const url = safeWikipediaUrl(item.url),
                revision = safeWikipediaUrl(item.revisionUrl);
              if (!url || !revision) return null;
              return (
                <li key={item.id}>
                  <a href={url} target="_blank" rel="noopener noreferrer">
                    [{index + 1}] {item.title}
                  </a>
                  <p>{item.description}</p>
                  {!web.answerUsed && !web.textHidden && item.excerpt && (
                    <p className="assistant-web-excerpt">{item.excerpt}</p>
                  )}
                  <small>
                    Wikipedia ·{" "}
                    {item.language === "vi" ? "Tiếng Việt" : "Tiếng Anh"} · Truy
                    xuất{" "}
                    <time dateTime={item.retrievedAt}>
                      {new Date(item.retrievedAt).toLocaleString("vi-VN")}
                    </time>
                    {" · "}
                    <a
                      href={revision}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Phiên bản nguồn
                    </a>
                  </small>
                </li>
              );
            })}
          </ul>
          {web.textHidden && (
            <p className="muted">
              Đang tránh tiết lộ nội dung: chỉ hiển thị tên và mô tả ngắn, không
              tải đoạn giới thiệu phim. Bỏ chọn tránh tiết lộ ở lượt hỏi mới để
              đọc đoạn giới thiệu.
            </p>
          )}
          <small>
            Nguồn: Wikipedia và các tác giả đóng góp ·{" "}
            <a
              href="https://creativecommons.org/licenses/by-sa/4.0/"
              target="_blank"
              rel="noopener noreferrer"
            >
              CC BY-SA 4.0
            </a>
            . Đoạn giới thiệu có thể được rút gọn; không phải bản tổng hợp
            review.
          </small>
        </>
      )}
    </section>
  );
}
