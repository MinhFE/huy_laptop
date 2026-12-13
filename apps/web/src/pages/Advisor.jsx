import React, { useEffect, useRef, useState } from "react";
import Layout from "../components/Layout.jsx";
import { Alert, Icon, Loading, PageHeading } from "../components/UI.jsx";
import { ProductImage } from "../components/ProductUI.jsx";
import { Link } from "../lib/navigation.jsx";
import { useStore } from "../lib/store.jsx";
import { money, storage } from "../lib/format.js";
import { advisorService } from "../lib/services.js";
import { greeting, visibleResult } from "../lib/advisor.js";

const initialLoads = new Map();
function initialize(key) {
  if (!initialLoads.has(key)) {
    const promise = advisorService
      .session()
      .then((result) =>
        result.session ? result : advisorService.start(false),
      );
    initialLoads.set(key, promise);
    promise
      .finally(() => {
        if (initialLoads.get(key) === promise) initialLoads.delete(key);
      })
      .catch(() => {});
  }
  return initialLoads.get(key);
}
function previewSession(fixture) {
  return {
    id: "preview",
    version: 0,
    needs: null,
    pendingNeeds: null,
    canConfirm: false,
    chatStatus: "confirmed",
    messages: [
      { role: "assistant", text: greeting },
      { role: "user", text: "Mình cần laptop lập trình trong 20 triệu." },
      {
        role: "assistant",
        text: "Bạn xem các máy dưới đây nhé. Nếu muốn bổ sung tiêu chí, cứ nhắn mình.",
      },
    ],
    result: {
      status: "ranked",
      items: ["M1L008", "M1L024"].map((sku, i) => {
        const p = fixture.products.find((x) => x.sku === sku);
        return {
          sku,
          brand: p.brand,
          model: p.model,
          priceVnd: p.commercial.price_vnd,
          cpu: p.hardware.cpu,
          media: p.media,
          rank: i + 1,
          values: {
            ram: p.hardware.ram_gb,
            ssd: p.hardware.ssd_gb,
            weight: p.hardware.weight_kg,
          },
          reasons: [
            `Giá ${money(p.commercial.price_vnd)} nằm trong ngân sách 20 triệu.`,
          ],
        };
      }),
    },
  };
}
function Shell({ children }) {
  return (
    <Layout
      active="advisor"
      title="Tư vấn chọn máy"
      crumbs={[{ label: "Tư vấn chọn máy" }]}
    >
      <main id="main" className="container page advisor-page">
        {children}
      </main>
    </Layout>
  );
}
export default function Advisor() {
  const { ready, account, accountGeneration, preview } = useStore(),
    owner = `${preview}:${account?.id ?? "guest"}:${accountGeneration}`;
  return ready ? (
    <AdvisorSession key={owner} owner={owner} />
  ) : (
    <Shell>
      <Loading />
    </Shell>
  );
}
function AdvisorSession({ owner }) {
  const { preview, fixture, comparison, changeComparison } = useStore();
  const [session, setSession] = useState(() =>
    preview ? previewSession(fixture) : null,
  );
  const [text, setText] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [attempt, setAttempt] = useState(0);
  const [unprocessed, setUnprocessed] = useState(false),
    [pollFailed, setPollFailed] = useState(false);
  const active = useRef(true),
    pendingAction = useRef(false),
    latest = useRef(null),
    previousLength = useRef(0),
    sendAttempt = useRef(null);
  const working = busy || (session?.chatStatus === "processing" && !pollFailed);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  useEffect(() => {
    if (preview) return;
    let current = true;
    setError("");
    initialize(owner)
      .then(({ session }) => {
        if (current) setSession(session);
      })
      .catch((e) => {
        if (current) setError(e.message);
      });
    return () => {
      current = false;
    };
  }, [owner, preview, attempt]);
  useEffect(() => {
    if (preview || session?.chatStatus !== "processing") return;
    let cancelled = false,
      timer;
    const started = Date.now();
    setPollFailed(false);
    const poll = async () => {
      try {
        const current = await advisorService.session();
        if (cancelled) return;
        setSession(current.session);
        if (current.session?.chatStatus !== "processing") {
          setUnprocessed(false);
          setError("");
          return;
        }
      } catch (e) {
        if (cancelled) return;
        if (Date.now() - started > 35000) {
          setPollFailed(true);
          setError(e.message);
          return;
        }
      }
      timer = setTimeout(poll, 1000);
    };
    timer = setTimeout(poll, 800);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [preview, session?.id, session?.chatStatus, attempt]);
  useEffect(() => {
    const length = session?.messages.length ?? 0;
    if (length > previousLength.current) {
      const log = latest.current?.parentElement;
      if (log) log.scrollTop = log.scrollHeight;
    }
    previousLength.current = length;
  }, [session?.messages.length]);
  const act = async (work) => {
    if (pendingAction.current) return;
    pendingAction.current = true;
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (e) {
      if (active.current) {
        setError(e.message);
        try {
          const current = await advisorService.session();
          if (active.current) {
            setSession(current.session);
            if (!current.session) setAttempt((n) => n + 1);
            const attempted = sendAttempt.current,
              s = current.session;
            if (
              attempted &&
              s?.id === attempted.id &&
              s.version > attempted.version &&
              s.chatStatus !== "processing" &&
              s.messages.findLast((m) => m.role === "user")?.text ===
                attempted.text
            ) {
              setUnprocessed(false);
              setText("");
              setError("");
              sendAttempt.current = null;
            }
          }
        } catch {}
      }
    } finally {
      pendingAction.current = false;
      if (active.current) setBusy(false);
    }
  };
  const send = async (e, retryText) => {
    e?.preventDefault();
    const value = (retryText ?? text).trim();
    if (!value || !session) return;
    await act(async () => {
      setUnprocessed(true);
      sendAttempt.current = {
        id: session.id,
        version: session.version,
        text: value,
      };
      const result = preview
        ? {
            session: {
              ...session,
              result: null,
              canConfirm: false,
              chatStatus: "unavailable",
              messages: [
                ...session.messages,
                { role: "user", text: value },
                {
                  role: "assistant",
                  text: "Mình đang gặp sự cố kết nối. Cuộc trò chuyện của bạn vẫn được lưu. Bạn thử lại sau ít phút nhé.",
                },
              ],
            },
          }
        : await advisorService.send({
            sessionId: session.id,
            version: session.version,
            requestId: crypto.randomUUID(),
            text: value,
          });
      if (active.current) {
        setSession(result.session);
        setText("");
        setUnprocessed(false);
        sendAttempt.current = null;
      }
    });
  };
  const confirm = () => {
    if (
      unprocessed ||
      (!session?.canConfirm && session?.result?.status !== "unavailable")
    )
      return;
    return act(async () => {
      const result = await advisorService.confirm({
        sessionId: session.id,
        version: session.version,
        requestId: crypto.randomUUID(),
      });
      if (active.current) setSession(result.session);
    });
  };
  const reset = () =>
    act(async () => {
      const result = preview
        ? {
            session: {
              id: "preview",
              version: 0,
              needs: null,
              pendingNeeds: null,
              result: null,
              canConfirm: false,
              messages: [{ role: "assistant", text: greeting }],
            },
          }
        : await advisorService.start(true);
      if (active.current) {
        setSession(result.session);
        setText("");
        setUnprocessed(false);
        setPollFailed(false);
      }
    });
  const messages = session?.messages ?? [{ role: "assistant", text: greeting }];
  const retryable = [
      "unavailable",
      "not_configured",
      "budget_exhausted",
    ].includes(session?.chatStatus),
    lastUser = messages.findLast((m) => m.role === "user")?.text;
  const result = visibleResult(session, working, unprocessed);
  const suggestions = !error && result?.status === "ranked" ? result.items : [];
  const interrupted =
    error ||
    unprocessed ||
    pollFailed ||
    retryable ||
    result?.status === "unavailable";
  const noMatches =
    result &&
    ["no_match", "insufficient_data", "ranked"].includes(result.status);
  return (
    <Shell>
      <PageHeading
        title="Tư vấn chọn máy"
        subtitle="Bạn kể nhu cầu, Huy Laptop giúp bạn chọn máy."
      >
        <button
          className="btn secondary"
          disabled={busy || !session}
          onClick={reset}
        >
          <Icon name="refresh" />
          Tư vấn mới
        </button>
      </PageHeading>
      <div className="advisor-layout">
        <section className="chat-panel panel" aria-busy={working}>
          <div className="chat-toolbar">
            <strong>Trò chuyện với Huy Laptop</strong>
          </div>
          <div
            className="chat-messages"
            role="log"
            aria-label="Nội dung tư vấn"
            tabIndex={0}
          >
            {messages.map((m, i) => (
              <div
                className={"chat-message " + m.role}
                key={i}
                ref={i === messages.length - 1 ? latest : undefined}
              >
                {m.role === "assistant" && (
                  <span className="chat-avatar" aria-hidden="true">
                    HL
                  </span>
                )}
                <div className="chat-content">
                  <p className="chat-bubble">{m.text}</p>
                  {i === messages.length - 1 &&
                    m.role === "assistant" &&
                    session?.canConfirm &&
                    !unprocessed && (
                      <button
                        className="btn chat-confirm"
                        disabled={working}
                        onClick={confirm}
                      >
                        Đúng nhu cầu, gợi ý máy
                        <Icon name="chevron" />
                      </button>
                    )}
                </div>
              </div>
            ))}
            {retryable && lastUser && (
              <button
                className="btn secondary advisor-retry"
                disabled={busy}
                onClick={() => send(null, lastUser)}
              >
                <Icon name="refresh" />
                Thử lại
              </button>
            )}
            {result?.status === "unavailable" && (
              <button
                className="btn secondary advisor-retry"
                disabled={working}
                onClick={confirm}
              >
                <Icon name="refresh" />
                Thử lại
              </button>
            )}
            {working && (
              <p className="advisor-pending" role="status">
                Đang trả lời…
              </p>
            )}
          </div>
          <form className="chat-compose" onSubmit={send}>
            <div className="row">
              <input
                aria-label="Nội dung tin nhắn"
                placeholder="Bạn cần laptop như thế nào?"
                value={text}
                disabled={working}
                maxLength={2000}
                onChange={(e) => setText(e.target.value)}
              />
              <button
                className="btn"
                disabled={working || !session || !text.trim()}
              >
                Gửi
                <Icon name="arrow" />
              </button>
            </div>
            {error && (
              <Alert
                retry={
                  !session || pollFailed
                    ? () => setAttempt((n) => n + 1)
                    : undefined
                }
              >
                {error}
              </Alert>
            )}
            {!session && !error && <Loading label="Đang tải phiên tư vấn…" />}
          </form>
        </section>
        <section
          className="suggestions-panel panel"
          aria-label="Danh sách gợi ý"
          aria-busy={working}
        >
          <div className="chat-toolbar">
            <strong>Danh sách gợi ý</strong>
            {suggestions.length > 0 && (
              <span className="suggestion-count">
                {suggestions.length} laptop
              </span>
            )}
          </div>
          {suggestions.length > 0 ? (
            <div
              className="suggestion-list"
              tabIndex={0}
              role="region"
              aria-label="Các laptop được gợi ý"
            >
              {suggestions.map((item) => (
                <article className="advisor-result" key={item.sku}>
                  <div className="advisor-product-heading">
                    <ProductImage product={item} />
                    <div>
                      <span className="eyebrow">{item.sku}</span>
                      <h3>
                        <Link to={"/san-pham/" + item.sku}>
                          {item.brand} {item.model}
                        </Link>
                      </h3>
                    </div>
                  </div>
                  <p className="muted advisor-specs">
                    {item.values.ram} GB RAM · SSD {storage(item.values.ssd)} ·{" "}
                    {String(item.values.weight).replace(".", ",")} kg
                  </p>
                  <strong className="price">{money(item.priceVnd)}</strong>
                  <ul className="advisor-reasons">
                    {item.reasons
                      .filter(
                        (reason) => !/%|mức tham khảo|chặn ở 100/.test(reason),
                      )
                      .map((reason) => (
                        <li key={reason}>{reason}</li>
                      ))}
                  </ul>
                  <div className="row wrap">
                    <Link
                      className="btn secondary"
                      to={"/san-pham/" + item.sku}
                    >
                      Xem chi tiết
                    </Link>
                    <button
                      className="btn secondary"
                      disabled={
                        !comparison.includes(item.sku) && comparison.length >= 3
                      }
                      onClick={() => changeComparison(item.sku)}
                    >
                      {comparison.includes(item.sku)
                        ? "Đã thêm so sánh"
                        : "+ So sánh"}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="suggestion-empty" role="status">
              <Icon name="laptop" size={40} />
              {working ? (
                <p>Đang xử lý yêu cầu…</p>
              ) : (
                <>
                  <h2>
                    {interrupted
                      ? "Gợi ý tạm thời chưa hiển thị"
                      : noMatches
                        ? "Chưa có gợi ý phù hợp"
                        : "Chưa có gợi ý"}
                  </h2>
                  <p>
                    {interrupted
                      ? "Bạn có thể tiếp tục hoặc thử lại trong cuộc trò chuyện."
                      : noMatches
                        ? "Bạn có thể tiếp tục trao đổi trong cuộc trò chuyện để tìm lựa chọn phù hợp hơn."
                        : "Sau khi bạn xác nhận nhu cầu trong cuộc trò chuyện, các laptop gợi ý sẽ xuất hiện tại đây."}
                  </p>
                </>
              )}
            </div>
          )}
        </section>
      </div>
    </Shell>
  );
}
