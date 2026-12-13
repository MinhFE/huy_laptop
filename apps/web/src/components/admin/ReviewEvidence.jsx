import React from "react";
import { Field, Icon } from "../UI.jsx";
import { referenceHref } from "../../lib/admin-product-form.js";

export const evidenceMethodLabel = (method) =>
  method === "reference_sources"
    ? "Nguồn tham khảo"
    : method === "review_crosscheck"
      ? "Bài review có đối chiếu"
      : "Kết quả gốc";
export const sourceTypeLabel = (type) =>
  type === "review"
    ? "Bài review"
    : type === "supplier"
      ? "Nhà cung cấp"
      : "Chưa rõ loại nguồn";
export function EvidenceLink({ url, children }) {
  const href = referenceHref(url);
  return href ? (
    <a
      className="text-link"
      href={href}
      target="_blank"
      rel="noopener noreferrer"
    >
      {children ?? url}
    </a>
  ) : (
    <span className="muted">Chưa có căn cứ</span>
  );
}
export function SourceReference({ value }) {
  return referenceHref(value) ? (
    <EvidenceLink url={value} />
  ) : (
    <span className="reference-code">{value || "Chưa có tham chiếu"}</span>
  );
}
export function InferenceNote({ recorded = false, summary }) {
  return (
    <div className="evidence-inference">
      <Icon name="info" size={20} />
      <div>
        <strong>
          {recorded ? "Suy luận đã ghi nhận" : "Suy luận cần đối chiếu"}
        </strong>
        <p>
          {summary ??
            "Time Spy tiêu chuẩn thuộc nhóm 1.x. Thiết lập chuẩn được suy luận từ bài review, bộ ba điểm và quy tắc UL; chưa có kết quả gốc. Time Spy Extreme không thuộc phạm vi này."}
        </p>
      </div>
    </div>
  );
}
export default function ReviewEvidence({ draft, change, field, issues = [] }) {
  return (
    <div className="reference-evidence-form">
      <div className="reference-source-grid">
        {["cpu", "gpu"].map((key) => (
          <section
            className="reference-source-group"
            key={key}
            aria-labelledby={key + "-benchmark"}
          >
            <h3 id={key + "-benchmark"}>
              <Icon name={key === "cpu" ? "tune" : "laptop"} />
              {key === "cpu" ? "Geekbench 6 đa nhân" : "Time Spy Graphics"}
            </h3>
            <p className="reference-source-help">
              {key === "cpu"
                ? "Dùng phiên bản 6.1–6.3 tương thích; chưa rõ có thể bổ sung sau."
                : "Dùng điểm Graphics của Time Spy tiêu chuẩn, không dùng Total hoặc Extreme."}
            </p>
            <div className={"admin-fields " + (key === "cpu" ? "two" : "one")}>
              {field(key + "Score", "Điểm " + key.toUpperCase(), {
                min: 1,
                step: 1,
                placeholder: "Chưa có điểm",
              })}
              {key === "cpu" &&
                field("cpuVersion", "Phiên bản Geekbench", {
                  maxLength: 120,
                  placeholder: "Ví dụ: 6.2",
                })}
            </div>
            <div className="admin-fields two">
              <Field label="Loại nguồn">
                {(id) => (
                  <select
                    id={id}
                    name={key + "SourceType"}
                    value={draft[key + "SourceType"] ?? ""}
                    onChange={(e) => change(key + "SourceType", e.target.value)}
                  >
                    <option value="">Chọn loại nguồn</option>
                    <option value="review">Bài review</option>
                    <option value="supplier">Nhà cung cấp</option>
                  </select>
                )}
              </Field>
              {field(key + "Accessed", "Ngày ghi nhận", { type: "date" })}
            </div>
            {field(key + "SourceName", "Tên nguồn", {
              maxLength: 300,
              placeholder: "Tên đơn vị review hoặc nhà cung cấp",
            })}
            {field(key + "SourceReference", "Link hoặc mã tài liệu", {
              type: draft[key + "SourceType"] === "review" ? "url" : "text",
              maxLength: 2048,
              placeholder:
                draft[key + "SourceType"] === "review"
                  ? "https://…"
                  : "https://… hoặc mã tài liệu",
            })}
          </section>
        ))}
      </div>
      <div className="reference-note">
        {!!issues.length && (
          <div className="reference-conflicts">
            <h3>Vấn đề cần đối chiếu</h3>
            <ul>
              {issues.map((issue) => (
                <li key={issue.id}>{issue.description}</li>
              ))}
            </ul>
            <p>Ghi giải trình chung bên dưới trước khi xác nhận nguồn.</p>
          </div>
        )}
        <Field
          label={
            <>
              Ghi chú đối chiếu{" "}
              <span className="muted">
                {issues.length
                  ? "(cần giải trình trước khi xác nhận)"
                  : "(tùy chọn)"}
              </span>
            </>
          }
        >
          {(id) => (
            <textarea
              id={id}
              name="evidenceNote"
              rows={2}
              maxLength={5000}
              value={draft.evidenceNote ?? ""}
              onChange={(e) => change("evidenceNote", e.target.value)}
              placeholder="Ghi khác biệt cấu hình hoặc thông tin cần lưu ý, nếu có"
            />
          )}
        </Field>
      </div>
    </div>
  );
}
export function ReferenceSummary({ evidence, compact = false }) {
  if (!evidence) return null;
  const date = (value) =>
    /^\d{4}-\d{2}-\d{2}$/.test(value ?? "")
      ? value.split("-").reverse().join("/")
      : value;
  return (
    <div className={"reference-summary" + (compact ? " compact" : "")}>
      {["cpu", "gpu"].map((key) => {
        const source = evidence.referenceSources?.[key] ?? {},
          score = key === "cpu" ? evidence.cpuScore : evidence.graphics;
        return (
          <section key={key} aria-label={"Nguồn " + key.toUpperCase()}>
            <div className="reference-summary-title">
              <strong>
                {key === "cpu" ? "Geekbench 6 đa nhân" : "Time Spy Graphics"}
              </strong>
              <b>
                {score == null ? "—" : Number(score).toLocaleString("vi-VN")}
              </b>
            </div>
            {key === "cpu" && (
              <p>
                Phiên bản: <span>{evidence.cpuVersion || "Chưa rõ"}</span>
              </p>
            )}
            <p>
              Nguồn:{" "}
              <span>
                {sourceTypeLabel(source.type)}
                {source.name ? " · " + source.name : ""}
              </span>
            </p>
            <p>
              <SourceReference value={source.reference} />
              {source.accessedAt && (
                <time dateTime={source.accessedAt}>
                  {" "}
                  ({date(source.accessedAt)})
                </time>
              )}
            </p>
          </section>
        );
      })}
    </div>
  );
}
export function EvidenceDetails({ evidence }) {
  if (!evidence) return null;
  if (evidence.method === "reference_sources")
    return (
      <div className="evidence-details">
        <ReferenceSummary evidence={evidence} />
        {evidence.note && <p className="evidence-note">{evidence.note}</p>}
      </div>
    );
  return (
    <div className="evidence-details">
      <p>
        <strong>Phương pháp:</strong> {evidenceMethodLabel(evidence.method)}
      </p>
      <div className="evidence-sources">
        <strong>Nguồn đối chiếu</strong>
        <div className="row wrap">
          {[
            ...new Set(
              [
                evidence.sources?.cpu,
                evidence.sources?.gpu,
                evidence.basisUrl,
              ].filter(Boolean),
            ),
          ].map((url) => (
            <EvidenceLink key={url} url={url} />
          ))}
        </div>
      </div>
      {!!evidence.issues?.length && (
        <div className="evidence-resolutions">
          <h4>Vấn đề đã ghi nhận</h4>
          {evidence.issues.map((issue) => (
            <dl key={issue.id} className="evidence-resolution">
              <div>
                <dt>Vấn đề</dt>
                <dd>{issue.description}</dd>
              </div>
              <div>
                <dt>Giải trình</dt>
                <dd>{issue.resolution?.note || "Chưa có giải trình"}</dd>
              </div>
              <div>
                <dt>Bằng chứng</dt>
                <dd>
                  <EvidenceLink url={issue.resolution?.url} />
                </dd>
              </div>
            </dl>
          ))}
        </div>
      )}
      <section className="evidence-fact-panel">
        <h4>Dữ kiện từ nguồn</h4>
        <dl className="evidence-facts">
          <div>
            <dt>Điểm Time Spy Graphics</dt>
            <dd>{evidence.graphics ?? "—"}</dd>
          </div>
          {(evidence.method === "review_crosscheck" ||
            evidence.cpuSubscore != null) && (
            <div>
              <dt>Điểm Time Spy CPU</dt>
              <dd>{evidence.cpuSubscore ?? "—"}</dd>
            </div>
          )}
          {(evidence.method === "review_crosscheck" ||
            evidence.total != null) && (
            <div>
              <dt>Tổng điểm (Total)</dt>
              <dd>{evidence.total ?? "—"}</dd>
            </div>
          )}
          <div>
            <dt>Phiên bản GPU ghi nhận</dt>
            <dd>{evidence.gpuVersion || "Chưa được nguồn công bố"}</dd>
          </div>
          <div>
            <dt>CPU Geekbench {evidence.cpuVersion} đa nhân</dt>
            <dd>{evidence.cpuScore ?? "—"}</dd>
          </div>
          <div>
            <dt>Độ phân giải ghi nhận</dt>
            <dd>{evidence.gpuResolution || "Chưa được nguồn công bố"}</dd>
          </div>
        </dl>
      </section>
      <p>
        <strong>Vị trí bằng chứng:</strong> {evidence.locator || "—"}
      </p>
      <p className="evidence-note">{evidence.note}</p>
      {evidence.method === "review_crosscheck" && (
        <InferenceNote
          recorded
          summary={
            evidence.policy?.summaryVi ??
            "Bản chụp này không có mô tả chính sách suy luận."
          }
        />
      )}
    </div>
  );
}
