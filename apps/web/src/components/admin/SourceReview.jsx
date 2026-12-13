import React, { useRef, useState } from "react";
import { Icon } from "../UI.jsx";
import { Feedback } from "./Shared.jsx";
import Modal from "./Modal.jsx";
import { EvidenceDetails, ReferenceSummary } from "./ReviewEvidence.jsx";
import { adminService, adminDate } from "../../lib/admin.js";

const actionNames = {
  verify: "Xác nhận đã kiểm tra nguồn",
  reopen: "Yêu cầu kiểm tra lại",
  invalidate: "Dữ liệu thay đổi — cần kiểm tra lại",
};
const focusField = (target) => {
  const name =
    target === "cpuBenchmark"
      ? "cpuScore"
      : ["gpuBenchmark", "gpuVersion", "gpuResolution", "gpuSettings"].includes(
            target,
          )
        ? "gpuScore"
        : target === "conditions" || target?.startsWith("issue-")
          ? "evidenceNote"
          : target;
  const field =
    document.getElementsByName(name)[0] ??
    document.getElementsByName("evidenceNote")[0];
  field?.scrollIntoView({ block: "center" });
  field?.focus({ preventScroll: true });
};
export default function SourceReview({
  detail,
  dirty,
  technicalChanged,
  busy,
  conflict,
  mutate,
  onUpdated,
  onConflict,
  onReload,
}) {
  const [open, setOpen] = useState(false),
    [checked, setChecked] = useState(false),
    [error, setError] = useState(""),
    [reviewConflict, setReviewConflict] = useState(false);
  const trigger = useRef(),
    heading = useRef(),
    inFlight = useRef(false),
    review = detail.review;
  if (!review) return null;
  const reference = review.reference ?? {
    eligible: false,
    blockers: [],
    evidence: null,
  };
  const current = !technicalChanged ? review.current : null,
    disabled = busy || dirty || conflict;
  const label = detail.form.brand + " " + detail.form.model,
    blockers = reference.blockers ?? [],
    history = review.history ?? [];
  const currentEvidence = current?.evidence?.referenceSources
    ? current.evidence
    : reference.evidence;
  const currentNote =
    current?.evidence?.method === "reference_sources"
      ? current.evidence.note
      : current?.evidence?.note || current?.note;
  const first = blockers[0];
  const start = () => {
    if (disabled || !reference.eligible) return;
    setChecked(false);
    setError("");
    setReviewConflict(false);
    setOpen(true);
  };
  const reload = () => {
    setOpen(false);
    setError("");
    setReviewConflict(false);
    onReload();
  };
  const run = async (action) => {
    if (
      inFlight.current ||
      disabled ||
      (action === "verify" && (!reference.eligible || !checked))
    )
      return;
    inFlight.current = true;
    setError("");
    try {
      const body = { version: detail.version, fingerprint: review.fingerprint };
      const result = await mutate(() =>
        action === "verify"
          ? adminService.verifySource(detail.form.sku, {
              ...body,
              policy: "reference_sources_v1",
              checklist: { reference: true },
            })
          : adminService.reopenSource(detail.form.sku, body),
      );
      setError("");
      setOpen(false);
      onUpdated(result);
    } catch (e) {
      if (e.name !== "AbortError") {
        setError(e.message);
        if (e.status === 409 && e.code === "PRODUCT_CHANGED") {
          setReviewConflict(true);
          onConflict(e.message);
        }
      }
    } finally {
      inFlight.current = false;
    }
  };
  return (
    <div
      className={
        "source-review reference-review" + (current ? " is-verified" : "")
      }
    >
      <div className="source-review-panel">
        {current ? (
          <>
            <div className="reference-review-heading">
              <h3 ref={heading} tabIndex={-1}>
                Biên bản xác nhận
              </h3>
              <a
                href="#cpu-benchmark"
                className="text-link"
                onClick={(e) => {
                  e.preventDefault();
                  focusField("cpuScore");
                }}
              >
                Chỉnh sửa điểm &amp; nguồn
              </a>
            </div>
            <div className="reference-review-meta">
              <div>
                <span>
                  Người xác nhận: <strong>{current.actorName}</strong>
                </span>
                <span>
                  Thời điểm:{" "}
                  <time dateTime={current.createdAt}>
                    {adminDate(current.createdAt)}
                  </time>
                </span>
              </div>
              <button
                className="btn secondary"
                type="button"
                disabled={disabled}
                onClick={() => run("reopen")}
              >
                <Icon name="refresh" size={16} />
                Yêu cầu kiểm tra lại
              </button>
            </div>
            <ReferenceSummary evidence={currentEvidence} />
            {currentNote && (
              <div className="reference-saved-note">
                <strong>Ghi chú đối chiếu:</strong> {currentNote}
              </div>
            )}
            <p className="reference-review-helper">
              <Icon name="info" size={16} />
              <span>
                Thay đổi cấu hình, điểm hoặc nguồn sẽ yêu cầu kiểm tra lại.
                {dirty && " Lưu thay đổi trước khi kiểm tra nguồn."}
              </span>
            </p>
          </>
        ) : (
          <>
            {review.reason && (
              <p className="source-review-reason" role="status">
                {review.reason}
              </p>
            )}
            {!!blockers.length && (
              <div className="reference-blockers">
                <h3 ref={heading} tabIndex={-1}>
                  Cần bổ sung trước khi xác nhận
                </h3>
                <ul>
                  {blockers.map((blocker, index) => (
                    <li key={blocker.field + ":" + index}>
                      <strong>{blocker.label}:</strong> {blocker.message}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="source-review-actions">
              <p ref={!blockers.length ? heading : undefined} tabIndex={-1}>
                <span className="reference-review-info">
                  <Icon name="info" size={20} />
                  {dirty
                    ? "Lưu thay đổi trước khi kiểm tra nguồn."
                    : reference.eligible
                      ? "Thông tin đã lưu. Bạn có thể xác nhận sau khi đối chiếu nguồn."
                      : "Bổ sung các mục còn thiếu, rồi lưu trước khi xác nhận."}
                </span>
                {first && !dirty && (
                  <a
                    href="#benchmarks"
                    className="text-link"
                    onClick={(e) => {
                      e.preventDefault();
                      focusField(first.field);
                    }}
                  >
                    Đến thông tin cần bổ sung
                  </a>
                )}
              </p>
              <button
                ref={trigger}
                className="btn"
                type="button"
                disabled={disabled || !reference.eligible}
                onClick={start}
              >
                Xác nhận đã kiểm tra nguồn
              </button>
            </div>
          </>
        )}
        {!open && (
          <Feedback error={error} conflict={reviewConflict} onReload={reload} />
        )}
      </div>
      {!!history.length && (
        <details className="source-review-history">
          <summary>
            <Icon name="clock" />
            Lịch sử kiểm tra ({history.length} bản ghi)
            <Icon name="chevron" size={16} />
          </summary>
          <ol>
            {history.map((event) => (
              <li key={event.id}>
                <strong>{actionNames[event.action] ?? event.action}</strong>
                <small>
                  {event.actorName} ·{" "}
                  <time dateTime={event.createdAt}>
                    {adminDate(event.createdAt)}
                  </time>
                </small>
                {event.note && <p>{event.note}</p>}
                {event.evidence && (
                  <details className="source-review-record">
                    <summary>
                      {event.evidence.method === "reference_sources"
                        ? "Xem hồ sơ xác nhận"
                        : "Hồ sơ cũ — Xem chi tiết"}
                      <Icon name="chevron" size={16} />
                    </summary>
                    <EvidenceDetails evidence={event.evidence} />
                  </details>
                )}
              </li>
            ))}
          </ol>
        </details>
      )}
      {open && (
        <Modal
          title="Xác nhận kiểm tra nguồn"
          className="source-review-modal reference-review-modal"
          busy={busy}
          onClose={() => setOpen(false)}
          returnFocusRef={trigger}
          fallbackFocusRef={heading}
        >
          <div className="source-review-modal-copy">
            <small>Sản phẩm đối chiếu</small>
            <strong>
              {label} · SKU: {detail.form.sku}
            </strong>
          </div>
          <ReferenceSummary evidence={reference.evidence} compact />
          <div className="source-review-checks">
            <label>
              <input
                type="checkbox"
                checked={checked}
                disabled={busy}
                onChange={(e) => setChecked(e.target.checked)}
              />
              <span>
                Tôi đã đối chiếu đúng cấu hình, loại điểm và nguồn tham khảo.
                <small>
                  Xác nhận được lưu kèm tên quản trị viên và thời điểm.
                </small>
              </span>
            </label>
          </div>
          <Feedback error={error} conflict={reviewConflict} onReload={reload} />
          <div className="admin-modal-actions">
            <button
              className="btn secondary"
              type="button"
              disabled={busy}
              onClick={() => setOpen(false)}
            >
              Quay lại
            </button>
            <button
              className="btn"
              type="button"
              disabled={disabled || !reference.eligible || !checked}
              onClick={() => run("verify")}
            >
              {busy ? "Đang xác nhận…" : "Xác nhận"}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
