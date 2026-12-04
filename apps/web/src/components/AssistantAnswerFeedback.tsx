import { useEffect, useRef, useState } from "react";
import { api, type Row } from "../lib/api";
export function AssistantAnswerFeedback({ run }: { run: Row }) {
  const [value, setValue] = useState<Row | null>(run.userFeedback ?? null),
    [saving, setSaving] = useState(false),
    [error, setError] = useState("");
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  async function save(rating: "UP" | "DOWN", reason?: string) {
    if (saving) return;
    const request = new AbortController();
    active.current = request;
    setSaving(true);
    setError("");
    try {
      const r = await api<Row>("/assistant/runs/" + run.id + "/feedback", {
        method: "PUT",
        body: { rating, ...(rating === "DOWN" && reason ? { reason } : {}) },
        signal: request.signal,
      });
      if (!request.signal.aborted) setValue(r.data);
    } catch (e) {
      if (!request.signal.aborted) setError((e as Error).message);
    } finally {
      if (!request.signal.aborted) setSaving(false);
    }
  }
  return (
    <div
      className="assistant-answer-feedback"
      aria-label="Đánh giá câu trả lời"
    >
      <span>Kết quả có đúng ý bạn?</span>
      <button
        type="button"
        className="button ghost small"
        aria-pressed={value?.rating === "UP"}
        disabled={saving}
        onClick={() => void save("UP")}
      >
        Đúng ý
      </button>
      <button
        type="button"
        className="button ghost small"
        aria-pressed={value?.rating === "DOWN"}
        disabled={saving}
        onClick={() => void save("DOWN", value?.reason)}
      >
        Không phù hợp
      </button>
      {value?.rating === "DOWN" && (
        <label>
          Lý do (tùy chọn)
          <select
            aria-label="Lý do phản hồi"
            value={value.reason ?? ""}
            disabled={saving}
            onChange={(e) => void save("DOWN", e.target.value)}
          >
            <option value="">Chọn lý do</option>
            <option value="NOT_RELEVANT">Phim chưa đúng ý</option>
            <option value="WRONG_FILTER">Sai điều kiện lọc</option>
            <option value="MISSING_DATA">Thiếu dữ liệu</option>
            <option value="TOO_SLOW">Trả lời chậm</option>
            <option value="OTHER">Lý do khác</option>
          </select>
        </label>
      )}
      <small role="status">
        {saving ? "Đang lưu…" : value ? "Đã lưu phản hồi." : ""}
      </small>
      {error && (
        <p role="alert" className="error-text">
          {error}
        </p>
      )}
    </div>
  );
}
