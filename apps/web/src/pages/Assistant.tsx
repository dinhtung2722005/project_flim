import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  ArrowUpRight,
  Bot,
  Send,
  Square,
  Plus,
  ShieldCheck,
} from "lucide-react";
import { api, type Row, type Page } from "../lib/api";
import { useAuth, useData } from "../lib/state";
import { ErrorBox, Spinner } from "../components/ui";
import "../assistant.css";
import { AssistantAnswerFeedback } from "../components/AssistantAnswerFeedback";
import { AssistantFeedback } from "../components/AssistantFeedback";
import { AssistantWebResults } from "../components/AssistantWebResults";
type Turn = { key: string; question: string; run?: Row; error?: Error };
const terminal = new Set(["SUCCEEDED", "FAILED", "CANCELLED", "TIMED_OUT"]);
const runErrors: Record<string, string> = {
  AGENT_MODEL_UNAVAILABLE:
    "Trợ lý tạm thời chưa kết nối được bộ xử lý. Bạn có thể thử lại sau.",
  AGENT_WORKER_UNAVAILABLE: "Trợ lý đang gián đoạn. Hãy thử lại sau.",
  AGENT_TIMEOUT: "Lượt trả lời đã hết thời gian. Hãy thử câu hỏi ngắn hơn.",
  AGENT_CONTEXT_CHANGED: "Ngữ cảnh đã thay đổi. Hãy bắt đầu câu hỏi mới.",
  AGENT_ANSWER_INVALID:
    "Chưa xác minh được câu trả lời. Hãy thử diễn đạt rõ hơn.",
  AUTH_SESSION_REVOKED: "Phiên đăng nhập đã kết thúc.",
};
const safeLink = (value: unknown) =>
  typeof value === "string" &&
  /^\/help(?:#[a-z0-9-]{1,50})?$|^\/(?:library|for-you|login)?$|^\/titles\/[a-f0-9-]{36}$|^\/watch\/[a-f0-9-]{36}$/i.test(
    value,
  )
    ? value
    : "/help";
const isConversation = (result: Row) =>
  result.kind === "HELP" &&
  result.sources?.some(
    (s: Row) => s.kind === "HELP" && s.entityId?.startsWith("chat-"),
  );
export function AssistantPage() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const candidate = params.get("titleId");
  const contextTitleId =
    candidate && /^[a-f0-9-]{36}$/i.test(candidate) ? candidate : undefined;
  const genres = useData<Page>("/genres?limit=50");
  const [filters, setFilters] = useState({
    kind: "",
    year: "",
    yearFrom: "",
    yearTo: "",
    excludeGenre: "",
    playableOnly: false,
    genre: "",
    country: "",
  });
  const [chosenTitle, setChosenTitle] = useState<string | undefined>(
    contextTitleId,
  );
  const [chosenLabel, setChosenLabel] = useState("");
  const [capabilities, setCapabilities] = useState<Row | null>(null),
    [turns, setTurns] = useState<Turn[]>([]),
    [text, setText] = useState(""),
    [busy, setBusy] = useState(false),
    [avoidSpoilers, setAvoidSpoilers] = useState(true),
    [allowExternalSearch, setAllowExternalSearch] = useState(true),
    [error, setError] = useState<Error | null>(null);
  const filtersDirty = useRef(true);
  function changeFilters(
    value: typeof filters | ((old: typeof filters) => typeof filters),
  ) {
    filtersDirty.current = true;
    setFilters(value);
  }
  const input = useRef<HTMLTextAreaElement>(null),
    bottom = useRef<HTMLDivElement>(null),
    transcript = useRef<HTMLDivElement>(null);
  const epoch = useRef(0),
    active = useRef<{
      id?: string;
      turnKey: string;
      controller: AbortController;
      epoch: number;
    } | null>(null);
  const parent = useRef<string | undefined>(undefined),
    depth = useRef(0);
  const intent = useRef<{ body: string; key: string } | null>(null);
  const stop = useCallback(async () => {
    const current = active.current;
    active.current = null;
    epoch.current++;
    if (current?.id) current.controller.abort();
    setBusy(false);
    if (current) {
      setTurns((old) =>
        old.map((t) =>
          t.key === current.turnKey
            ? { ...t, run: { ...(t.run ?? {}), status: "CANCELLED" } }
            : t,
        ),
      );
    }
    if (current?.id) {
      try {
        await api("/assistant/runs/" + current.id, { method: "DELETE" });
      } catch {}
    }
  }, []);
  useEffect(() => {
    const generation = ++epoch.current;
    const controller = new AbortController();
    setCapabilities(null);
    setAllowExternalSearch(true);
    setChosenTitle(contextTitleId);
    setChosenLabel("");
    setFilters({
      kind: "",
      year: "",
      yearFrom: "",
      yearTo: "",
      excludeGenre: "",
      playableOnly: false,
      genre: "",
      country: "",
    });
    setTurns([]);
    setError(null);
    setBusy(false);
    parent.current = undefined;
    filtersDirty.current = true;
    depth.current = 0;
    intent.current = null;
    api("/assistant/capabilities", { signal: controller.signal })
      .then((r) => {
        if (epoch.current === generation) {
          setCapabilities(r.data);
          setAllowExternalSearch(r.data.webSearch === true);
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted && epoch.current === generation)
          setError(e);
      });
    const logout = () => {
      void stop();
      setTurns([]);
      setAllowExternalSearch(true);
      parent.current = undefined;
      depth.current = 0;
      intent.current = null;
    };
    window.addEventListener("pj-flim:logout", logout);
    window.addEventListener("pj-flim:signout", logout);
    return () => {
      controller.abort();
      const current = active.current;
      active.current = null;
      epoch.current++;
      if (current?.id) current.controller.abort();
      if (current?.id)
        void api("/assistant/runs/" + current.id, { method: "DELETE" }).catch(
          () => {},
        );
      window.removeEventListener("pj-flim:logout", logout);
      window.removeEventListener("pj-flim:signout", logout);
    };
  }, [user?.id, contextTitleId, stop]);
  useEffect(() => {
    transcript.current?.scrollTo({
      top: transcript.current.scrollHeight,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth",
    });
  }, [turns, busy]);
  async function send(question = text, chosenContext = chosenTitle) {
    question = question.trim();
    if (!question || busy || !capabilities?.enabled) return;
    if (question.length > 2000) {
      setError(new Error("Câu hỏi tối đa 2.000 ký tự."));
      return;
    }
    for (const key of ["year", "yearFrom", "yearTo"] as const)
      if (
        filters[key] &&
        (!/^\d{4}$/.test(filters[key]) ||
          Number(filters[key]) < 1880 ||
          Number(filters[key]) > 2200)
      ) {
        setError(new Error("Năm phải nằm trong khoảng 1880–2200."));
        return;
      }
    if (
      filters.yearFrom &&
      filters.yearTo &&
      Number(filters.yearFrom) > Number(filters.yearTo)
    ) {
      setError(new Error("Năm bắt đầu phải nhỏ hơn hoặc bằng năm kết thúc."));
      return;
    }
    const requestedFilters = {
      ...(filters.kind ? { kind: filters.kind } : {}),
      ...(filters.year ? { year: Number(filters.year) } : {}),
      ...(filters.yearFrom ? { yearFrom: Number(filters.yearFrom) } : {}),
      ...(filters.yearTo ? { yearTo: Number(filters.yearTo) } : {}),
      ...(filters.genre ? { genre: filters.genre } : {}),
      ...(filters.excludeGenre
        ? { excludeGenres: [filters.excludeGenre] }
        : {}),
      ...(filters.country ? { country: filters.country } : {}),
      ...(filters.playableOnly ? { playableOnly: true } : {}),
    };
    const body = {
      ...(!parent.current || filtersDirty.current
        ? { filters: requestedFilters }
        : {}),
      message: question,
      limit: 5,
      avoidSpoilers,
      allowExternalSearch,
      ...(chosenContext ? { contextTitleId: chosenContext } : {}),
      ...(parent.current ? { parentRunId: parent.current } : {}),
    };
    const serialized = JSON.stringify(body);
    if (!intent.current || intent.current.body !== serialized)
      intent.current = { body: serialized, key: crypto.randomUUID() };
    const idempotencyKey = intent.current.key,
      turnKey = crypto.randomUUID();
    const task = {
      controller: new AbortController(),
      turnKey,
      epoch: ++epoch.current,
      id: undefined as string | undefined,
    };
    active.current = task;
    setError(null);
    setBusy(true);
    setText("");
    setTurns((old) => [...old.slice(-9), { key: turnKey, question }]);
    const update = (run: Row) => {
      if (epoch.current !== task.epoch || task.controller.signal.aborted)
        return;
      setTurns((old) =>
        old.map((t) => (t.key === turnKey ? { ...t, run } : t)),
      );
    };
    const current = () =>
      epoch.current === task.epoch && !task.controller.signal.aborted;
    try {
      const created = await api("/assistant/runs", {
        method: "POST",
        headers: { "Idempotency-Key": idempotencyKey },
        body,
        signal: task.controller.signal,
      });
      task.id = created.data.id;
      filtersDirty.current = false;
      if (!current()) {
        void api("/assistant/runs/" + task.id, { method: "DELETE" }).catch(
          () => {},
        );
        return;
      }
      update(created.data);
      if (chosenContext) {
        setChosenTitle(undefined);
        setChosenLabel("");
      }
      intent.current = null;
      const start = Date.now();
      let delay = 700;
      while (current()) {
        const { data: run } = await api("/assistant/runs/" + task.id, {
          signal: task.controller.signal,
        });
        if (!current()) return;
        update(run);
        if (terminal.has(run.status)) {
          if (run.status === "SUCCEEDED") {
            depth.current++;
            parent.current = depth.current < 5 ? run.id : undefined;
            if (depth.current >= 5) depth.current = 0;
          }
          break;
        }
        if (Date.now() - start > 310000) {
          await stop();
          throw new Error(
            "Lượt trả lời đã hết thời gian. Hãy gửi lại câu hỏi.",
          );
        }
        await new Promise<void>((resolve, reject) => {
          const abort = () => {
            clearTimeout(timer);
            reject(new DOMException("Aborted", "AbortError"));
          };
          const timer = setTimeout(
            () => {
              task.controller.signal.removeEventListener("abort", abort);
              resolve();
            },
            delay + Math.random() * 150,
          );
          task.controller.signal.addEventListener("abort", abort, {
            once: true,
          });
        });
        delay = Math.min(2200, delay * 1.18);
      }
    } catch (e) {
      if (current()) {
        setTurns((old) =>
          old.map((t) => (t.key === turnKey ? { ...t, error: e as Error } : t)),
        );
        setError(e as Error);
      }
    } finally {
      if (epoch.current === task.epoch) {
        active.current = null;
        setBusy(false);
        input.current?.focus({ preventScroll: true });
      }
    }
  }
  const reset = async () => {
    await stop();
    setTurns([]);
    setError(null);
    setChosenTitle(undefined);
    setChosenLabel("");
    parent.current = undefined;
    depth.current = 0;
    intent.current = null;
    input.current?.focus();
  };
  const examples = [
    "Có phim nào đang xem được?",
    "Đổi chất lượng video thế nào?",
    "Tìm phim về du hành thời gian",
  ];
  return (
    <div className="container assistant-page">
      <div className="assistant-heading">
        <div>
          <span className="eyebrow">TRỢ LÝ PJ-FLIM</span>
          <h1>Tìm phim, hỏi thật dễ.</h1>
          <p className="muted">
            Tra cứu phim, điểm IMDb/Metacritic, review và hướng dẫn sử dụng.
          </p>
        </div>
        <button className="button ghost small" onClick={() => void reset()}>
          <Plus size={17} />
          Cuộc trò chuyện mới
        </button>
      </div>
      <div className="assistant-scope">
        <ShieldCheck size={18} />
        <span>
          Trợ lý đọc thông tin phim công khai, điểm OMDb và review TMDB đã lưu.
          Nội dung hỏi được lưu tối đa 7 ngày; tránh gửi mật khẩu hay thông tin
          nhạy cảm.
          {capabilities?.answerGenerator === "GEMINI" &&
            " Gemini diễn đạt câu trả lời từ dữ liệu phim công khai; câu hỏi và lịch sử chat không gửi sang Gemini."}
        </span>
      </div>
      <details className="assistant-filter-panel">
        <summary>
          Bộ lọc tìm phim
          {Object.values(filters).some(Boolean) ? " · đang áp dụng" : ""}
        </summary>
        <p className="muted">
          Áp dụng cho các câu hỏi tìm phim tiếp theo. Chọn phim hoặc dùng số thứ
          tự để hỏi tiếp về kết quả.
        </p>
        <div className="assistant-filter-fields">
          <label>
            Loại phim
            <select
              aria-label="Lọc loại phim"
              disabled={busy}
              value={filters.kind}
              onChange={(e) =>
                changeFilters((v) => ({ ...v, kind: e.target.value }))
              }
            >
              <option value="">Tất cả</option>
              <option value="MOVIE">Phim lẻ</option>
              <option value="SERIES">Phim bộ</option>
            </select>
          </label>
          <label>
            Năm phát hành
            <input
              aria-label="Lọc năm phát hành"
              type="number"
              min="1880"
              max="2200"
              placeholder="Tất cả"
              disabled={busy}
              value={filters.year}
              onChange={(e) =>
                changeFilters((v) => ({ ...v, year: e.target.value }))
              }
            />
          </label>
          <label>
            Thể loại
            <select
              aria-label="Lọc thể loại"
              disabled={busy}
              value={filters.genre}
              onChange={(e) =>
                changeFilters((v) => ({ ...v, genre: e.target.value }))
              }
            >
              <option value="">Tất cả</option>
              {genres.data?.data.map((g) => (
                <option key={g.id} value={g.slug}>
                  {g.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Quốc gia
            <select
              aria-label="Lọc quốc gia"
              disabled={busy}
              value={filters.country}
              onChange={(e) =>
                changeFilters((v) => ({ ...v, country: e.target.value }))
              }
            >
              <option value="">Tất cả</option>
              {[
                ["VN", "Việt Nam"],
                ["KR", "Hàn Quốc"],
                ["JP", "Nhật Bản"],
                ["CN", "Trung Quốc"],
                ["US", "Mỹ"],
                ["GB", "Anh"],
                ["TH", "Thái Lan"],
                ["IN", "Ấn Độ"],
              ].map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="assistant-filter-fields">
          <label>
            Từ năm
            <input
              aria-label="Lọc từ năm"
              type="number"
              min="1880"
              max="2200"
              value={filters.yearFrom}
              disabled={busy}
              onChange={(e) =>
                changeFilters((v) => ({
                  ...v,
                  yearFrom: e.target.value,
                  year: "",
                }))
              }
            />
          </label>
          <label>
            Đến năm
            <input
              aria-label="Lọc đến năm"
              type="number"
              min="1880"
              max="2200"
              value={filters.yearTo}
              disabled={busy}
              onChange={(e) =>
                changeFilters((v) => ({
                  ...v,
                  yearTo: e.target.value,
                  year: "",
                }))
              }
            />
          </label>
          <label>
            Loại trừ thể loại
            <select
              aria-label="Loại trừ thể loại"
              disabled={busy}
              value={filters.excludeGenre}
              onChange={(e) =>
                changeFilters((v) => ({ ...v, excludeGenre: e.target.value }))
              }
            >
              <option value="">Không loại trừ</option>
              {genres.data?.data.map((g) => (
                <option key={g.id} value={g.slug}>
                  {g.name}
                </option>
              ))}
            </select>
          </label>
          <label className="assistant-check">
            <input
              type="checkbox"
              checked={filters.playableOnly}
              disabled={busy}
              onChange={(e) =>
                changeFilters((v) => ({ ...v, playableOnly: e.target.checked }))
              }
            />
            Chỉ phim đang xem được
          </label>
        </div>
        <button
          type="button"
          className="button ghost small"
          disabled={busy}
          onClick={() =>
            changeFilters({
              kind: "",
              year: "",
              yearFrom: "",
              yearTo: "",
              genre: "",
              excludeGenre: "",
              country: "",
              playableOnly: false,
            })
          }
        >
          Xóa bộ lọc
        </button>
      </details>
      {chosenTitle && (
        <div className="assistant-context" role="status">
          <span>Đang hỏi về: {chosenLabel || "phim đã chọn"}</span>
          <button
            type="button"
            className="button ghost small"
            disabled={busy}
            onClick={() => {
              setChosenTitle(undefined);
              setChosenLabel("");
              parent.current = undefined;
              depth.current = 0;
              input.current?.focus();
            }}
          >
            Bỏ chọn phim
          </button>
        </div>
      )}
      {!capabilities && !error && <Spinner label="Đang kết nối trợ lý…" />}
      {capabilities && !capabilities.enabled && (
        <div className="panel">
          <h2>Trợ lý chưa được bật</h2>
          <p className="muted">Bạn vẫn có thể tìm phim trong kho.</p>
          <Link className="button" to="/">
            Khám phá phim
          </Link>
        </div>
      )}
      <div
        className="assistant-transcript"
        ref={transcript}
        role="log"
        aria-label="Cuộc trò chuyện"
        aria-live="polite"
        aria-busy={busy}
      >
        {turns.length === 0 && (
          <div className="assistant-welcome">
            <span className="assistant-bot">
              <Bot size={28} />
            </span>
            <h2>Bạn muốn xem gì hôm nay?</h2>
            <p>Hỏi tên phim, tìm thể loại hoặc tìm cách sử dụng website.</p>
            <div className="assistant-examples">
              {examples.map((q) => (
                <button
                  key={q}
                  onClick={() => void send(q)}
                  disabled={busy || !capabilities?.enabled}
                >
                  {q}
                  <ArrowUpRight size={16} />
                </button>
              ))}
            </div>
          </div>
        )}
        {turns.map((t) => (
          <article className="assistant-turn" key={t.key}>
            <div className="assistant-question">
              <span className="sr-only">Bạn: </span>
              {t.question}
            </div>
            <div className="assistant-answer">
              <div className="assistant-speaker">
                <Bot size={18} />
                <strong>Trợ lý pj-Flim</strong>
              </div>
              {!t.run && !t.error && (
                <span className="muted">Đang gửi câu hỏi…</span>
              )}
              {t.run && !terminal.has(t.run.status) && (
                <span className="assistant-processing" role="status">
                  {t.run.status === "QUEUED"
                    ? "Đang chờ xử lý…"
                    : allowExternalSearch
                      ? "Đang tra cứu kho và tìm nguồn web khi cần…"
                      : "Đang tra cứu dữ liệu…"}
                </span>
              )}
              {t.error && <p className="error-text">{t.error.message}</p>}
              {t.run?.status === "CANCELLED" && (
                <p className="muted">Đã dừng lượt trả lời.</p>
              )}
              {t.run && ["FAILED", "TIMED_OUT"].includes(t.run.status) && (
                <p className="error-text">
                  {runErrors[t.run.errorCode] ??
                    "Chưa thể hoàn tất câu hỏi. Hãy thử lại."}
                </p>
              )}
              {t.run?.result && (
                <>
                  <small className="assistant-engine">
                    {t.run.result.generation?.provider === "GEMINI"
                      ? "Gemini · " +
                        (t.run.engine === "CATALOG"
                          ? "Tra cứu nhanh"
                          : "Qwen truy xuất")
                      : isConversation(t.run.result)
                        ? "Phản hồi nhanh"
                        : t.run.engine === "CATALOG"
                          ? "Tra cứu nhanh"
                          : "Qwen"}
                    {Number.isFinite(t.run.totalDurationMs ?? t.run.durationMs)
                      ? " · " +
                        (
                          (t.run.totalDurationMs ?? t.run.durationMs) / 1000
                        ).toFixed(1) +
                        " giây"
                      : ""}
                  </small>
                  {!isConversation(t.run.result) && (
                    <AppliedFilters
                      filters={t.run.result.appliedFilters ?? {}}
                      genres={genres.data?.data ?? []}
                    />
                  )}
                  {t.run.result.notices?.map(
                    (notice: string, index: number) => (
                      <p className="assistant-notice" key={index}>
                        {notice}
                      </p>
                    ),
                  )}
                  <p className="assistant-answer-text">{t.run.result.answer}</p>
                  {t.run.result.generation?.provider === "GEMINI" && (
                    <small className="muted">
                      Câu trả lời do Gemini diễn đạt từ nguồn đã truy xuất.
                      {t.run.result.generation.references
                        ?.filter((r: Row) => r.id.startsWith("C"))
                        .map((r: Row) => (
                          <span key={r.id}>
                            {" "}
                            ·{" "}
                            <Link to={safeLink(r.url)}>
                              [Kho {r.id.slice(1)}] {r.label}
                            </Link>
                          </span>
                        ))}
                    </small>
                  )}
                  {t.run.result.generation?.status === "FALLBACK" &&
                    !["NO_SAFE_CONTEXT", "DISABLED"].includes(
                      t.run.result.generation.reason,
                    ) && (
                      <p className="muted">
                        Gemini chưa khả dụng cho lượt này; đang hiển thị kết quả
                        tra cứu có nguồn.
                      </p>
                    )}
                  {t.run.result.webSearch && (
                    <AssistantWebResults web={t.run.result.webSearch} />
                  )}
                  {t.run.result.cards?.length > 0 && (
                    <div className="assistant-cards">
                      {t.run.result.cards.map((card: Row, index: number) => (
                        <div className="assistant-film" key={card.id}>
                          <span className="assistant-option-number">
                            Phim {index + 1}
                          </span>
                          <h3>
                            <Link to={safeLink(card.url)}>{card.name}</Link>
                          </h3>
                          <p className="muted">
                            {card.year ?? "Chưa có năm"} ·{" "}
                            {card.kind === "SERIES" ? "Phim bộ" : "Phim lẻ"}
                          </p>
                          {card.hasPlayableVideo === false && (
                            <p className="muted">Chưa có video</p>
                          )}
                          {card.genres?.length > 0 && (
                            <p>
                              {card.genres.map((g: Row) => g.name).join(" · ")}
                            </p>
                          )}
                          {card.matchReasons?.length > 0 && (
                            <ul
                              className="assistant-match-reasons"
                              aria-label="Lý do gợi ý"
                            >
                              {card.matchReasons.map(
                                (reason: string, index: number) => (
                                  <li key={index}>{reason}</li>
                                ),
                              )}
                            </ul>
                          )}
                          <div className="assistant-film-actions">
                            <Link
                              className="button small"
                              to={safeLink(card.url)}
                            >
                              Chi tiết <ArrowUpRight size={14} />
                            </Link>
                            <button
                              className="button ghost small"
                              disabled={busy}
                              onClick={() => {
                                setChosenTitle(card.id);
                                setChosenLabel(card.name);
                                input.current?.focus();
                              }}
                            >
                              Chọn phim này
                            </button>
                            <button
                              className="button ghost small"
                              disabled={busy}
                              onClick={() =>
                                void send(
                                  "Gợi ý phim tương tự phim này.",
                                  card.id,
                                )
                              }
                            >
                              Phim tương tự
                            </button>
                            <button
                              className="button ghost small"
                              disabled={busy}
                              onClick={() =>
                                void send(
                                  "Điểm IMDb, Metacritic và review phim này?",
                                  card.id,
                                )
                              }
                            >
                              Điểm và review
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  {t.run.result.feedback?.length > 0 && (
                    <AssistantFeedback items={t.run.result.feedback} />
                  )}
                  {t.run.result.episodes?.length > 0 && (
                    <ul className="assistant-episodes">
                      {t.run.result.episodes.map((e: Row) => (
                        <li key={e.id}>
                          <Link to={safeLink(e.url)}>
                            Mùa {e.seasonNumber} · Tập {e.number}
                            {e.name ? " — " + e.name : ""}
                          </Link>
                          {Number.isFinite(e.durationSeconds) && (
                            <small className="muted">
                              {" "}
                              · khoảng{" "}
                              {Math.max(
                                1,
                                Math.round(e.durationSeconds / 60),
                              )}{" "}
                              phút
                            </small>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                  {!isConversation(t.run.result) && (
                    <AssistantAnswerFeedback run={t.run} />
                  )}
                  {t.run.result.sources?.length > 0 && (
                    <details className="assistant-sources">
                      <summary>
                        Nguồn dữ liệu ({t.run.result.sources.length})
                      </summary>
                      <ul>
                        {t.run.result.sources.map((s: Row) => (
                          <li key={s.id}>
                            <Link to={safeLink(s.url)}>{s.label}</Link>
                            <small> · pj-Flim</small>
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </>
              )}
            </div>
          </article>
        ))}
        <div ref={bottom} />
      </div>
      <ErrorBox error={error} />
      <form
        className="assistant-composer"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <label htmlFor="assistant-message" className="sr-only">
          Câu hỏi cho trợ lý phim
        </label>
        <textarea
          ref={input}
          id="assistant-message"
          rows={2}
          maxLength={2000}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={
            contextTitleId
              ? "Hỏi về phim đang chọn…"
              : "Nhập tên phim hoặc câu hỏi…"
          }
          disabled={busy || !capabilities?.enabled}
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault();
              void send();
            }
          }}
        />
        <label className="assistant-spoiler-toggle">
          <input
            type="checkbox"
            checked={avoidSpoilers}
            disabled={busy}
            onChange={(e) => setAvoidSpoilers(e.target.checked)}
          />
          Tránh tiết lộ nội dung phim
        </label>
        <label className="assistant-spoiler-toggle">
          <input
            type="checkbox"
            checked={allowExternalSearch}
            disabled={busy || !capabilities?.webSearch}
            onChange={(e) => setAllowExternalSearch(e.target.checked)}
          />
          Tìm thêm trên Wikipedia khi thiếu dữ liệu
        </label>
        <small className="muted">
          Khi bật, chỉ từ khóa phim được gửi tới Wikipedia; không gửi lịch sử
          hội thoại.
        </small>
        <div className="assistant-composer-bottom">
          <small className="muted">
            Enter để gửi · Shift + Enter để xuống dòng
          </small>
          {busy ? (
            <button
              type="button"
              className="button ghost"
              onClick={() => void stop()}
            >
              <Square size={15} />
              Dừng
            </button>
          ) : (
            <button
              type="submit"
              className="button"
              disabled={!text.trim() || !capabilities?.enabled}
            >
              <Send size={17} />
              Gửi
            </button>
          )}
        </div>
      </form>
    </div>
  );
}

function AppliedFilters({ filters, genres }: { filters: Row; genres: Row[] }) {
  const name = (slug: string) =>
    genres.find((g) => g.slug === slug)?.name ?? slug.replaceAll("-", " ");
  const labels: string[] = [];
  if (filters.kind)
    labels.push(filters.kind === "MOVIE" ? "Phim lẻ" : "Phim bộ");
  if (filters.year) labels.push("Năm " + filters.year);
  if (filters.yearFrom) labels.push("Từ " + filters.yearFrom);
  if (filters.yearTo) labels.push("Đến " + filters.yearTo);
  if (filters.genre) labels.push(name(filters.genre));
  for (const slug of filters.genres ?? []) labels.push(name(slug));
  for (const slug of filters.excludeGenres ?? [])
    labels.push("Không " + name(slug));
  const regions = new Intl.DisplayNames(["vi"], { type: "region" });
  if (filters.country)
    labels.push(regions.of(filters.country) ?? filters.country);
  for (const country of filters.excludeCountries ?? [])
    labels.push("Không " + (regions.of(country) ?? country));
  if (filters.playableOnly) labels.push("Đang xem được");
  if (filters.excludeTitleIds?.length)
    labels.push("Đã loại " + filters.excludeTitleIds.length + " phim");
  if (!labels.length) return null;
  return (
    <div className="assistant-applied-filters" aria-label="Bộ lọc đang áp dụng">
      {[...new Set(labels)].map((label) => (
        <span key={label}>{label}</span>
      ))}
    </div>
  );
}
