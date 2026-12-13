import React, { useEffect, useId, useRef, useState } from "react";
import AdminLayout from "../../components/admin/Layout.jsx";
import {
  AdminHeading,
  AdminLoad,
  Feedback,
  DataBadge,
} from "../../components/admin/Shared.jsx";
import { Field, Icon } from "../../components/UI.jsx";
import { Link, useNavigation } from "../../lib/navigation.jsx";
import {
  adminService,
  useAdminData,
  useAdminMutation,
} from "../../lib/admin.js";
import SourceReview from "../../components/admin/SourceReview.jsx";
import ReviewEvidence from "../../components/admin/ReviewEvidence.jsx";
import {
  numericProductFields as numeric,
  initialProductForm,
  productFormFromDetail,
  productPayload,
  productChanges,
} from "../../lib/admin-product-form.js";
const required = [
  "sku",
  "brand",
  "model",
  "price",
  "stock",
  "cpu",
  "gpu",
  "ram",
  "ssd",
];
export default function AdminProductForm({ sku }) {
  const creating = !sku,
    title = creating ? "Thêm sản phẩm" : "Sửa sản phẩm";
  const state = useAdminData("product:" + sku, (signal) =>
    creating
      ? Promise.resolve({
          form: initialProductForm(),
          product: { media: [] },
          version: null,
        })
      : adminService.product(sku, signal),
  );
  const [draft, setDraft] = useState(null),
    [version, setVersion] = useState(null),
    [error, setError] = useState(""),
    [mediaError, setMediaError] = useState(""),
    [conflict, setConflict] = useState(false),
    [saved, setSaved] = useState(false);
  const { busy, mutate } = useAdminMutation(),
    { navigate } = useNavigation(),
    uploadId = useId(),
    formId = useId(),
    fileRef = useRef(),
    imagesRef = useRef();
  useEffect(() => {
    if (state.data) {
      setDraft(productFormFromDetail(state.data));
      setVersion(state.data.version);
    }
  }, [state.data]);
  const change = (key, value) => {
    setDraft((v) => ({ ...v, [key]: value }));
    setSaved(false);
  };
  const reload = () => {
    setError("");
    setMediaError("");
    setConflict(false);
    setSaved(false);
    state.retry();
  };
  const field = (key, label, extra = {}) => (
    <Field
      key={key}
      label={label}
      required={required.includes(key)}
      name={key}
      value={draft[key] ?? ""}
      onChange={(e) => change(key, e.target.value)}
      {...(numeric.includes(key)
        ? {
            type: "number",
            min: key === "stock" ? 0 : 0.001,
            step: ["price", "stock", "ram", "ssd"].includes(key) ? 1 : "any",
          }
        : {})}
      {...extra}
    />
  );
  const actions = () => (
    <>
      <Link
        to="/quan-tri/san-pham"
        className="btn secondary"
        aria-disabled={busy}
        onClick={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        Hủy
      </Link>
      <button
        className="btn"
        type="submit"
        form={formId}
        disabled={busy || conflict}
      >
        {busy ? "Đang xử lý…" : creating ? "Tạo sản phẩm" : "Lưu thay đổi"}
      </button>
    </>
  );
  const submit = async (e) => {
    e.preventDefault();
    if (busy || conflict) return;
    setError("");
    setSaved(false);
    if (!draft.media.length) {
      setMediaError(
        creating
          ? "Thêm ít nhất 1 ảnh trước khi tạo sản phẩm."
          : "Mỗi sản phẩm cần ít nhất 1 ảnh.",
      );
      imagesRef.current?.focus();
      return;
    }
    setMediaError("");
    const body = productPayload(draft);
    try {
      if (creating) {
        await mutate(() => adminService.create(body));
        navigate("/quan-tri/san-pham?search=" + encodeURIComponent(draft.sku));
      } else {
        delete body.sku;
        const result = await mutate(() =>
          adminService.update(sku, { ...body, version }),
        );
        state.replace(result);
        setSaved(true);
      }
    } catch (e) {
      if (e.name !== "AbortError") {
        setError(e.message);
        setConflict(e.status === 409 && e.code === "PRODUCT_CHANGED");
      }
    }
  };
  const upload = async (files) => {
    if (busy || !files.length) return;
    setError("");
    setSaved(false);
    if (files.length + draft.media.length > 5) {
      setError("Mỗi sản phẩm có tối đa 5 ảnh.");
      return;
    }
    if (
      files.some(
        (f) =>
          f.size > 5 * 1024 * 1024 ||
          !["image/jpeg", "image/png", "image/webp"].includes(f.type),
      )
    ) {
      setError("Chọn ảnh JPEG, PNG hoặc WebP, tối đa 5 MB mỗi ảnh.");
      return;
    }
    try {
      await mutate(async () => {
        for (const file of files) {
          const encoded = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result.split(",")[1]);
            reader.onerror = () => reject(new Error("Không đọc được ảnh."));
            reader.readAsDataURL(file);
          });
          const result = await adminService.upload({
            filename: file.name,
            base64: encoded,
          });
          setMediaError("");
          setDraft((v) => {
            const first = !v.media.some((m) => m.url);
            return {
              ...v,
              media: [
                ...v.media.map((m) => (first ? { ...m, primary: false } : m)),
                { ...result, alt: "", source: "", license: "", primary: first },
              ],
            };
          });
        }
      });
    } catch (e) {
      if (e.name !== "AbortError") setError(e.message);
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };
  const mediaChange = (index, key, value) => {
    setDraft((v) => ({
      ...v,
      media: v.media.map((m, i) =>
        key === "primary"
          ? { ...m, primary: i === index }
          : i === index
            ? { ...m, [key]: value }
            : m,
      ),
    }));
    setSaved(false);
  };
  const removeMedia = (index) => {
    setDraft((v) => {
      if (v.media.length <= 1) return v;
      const media = v.media.filter((_, i) => i !== index);
      return {
        ...v,
        media: media.some((m) => m.primary)
          ? media
          : media.map((m, i) => ({ ...m, primary: i === 0 })),
      };
    });
    setSaved(false);
  };
  const { dirty, technicalChanged } = productChanges(draft, state.data?.form);
  const dataStatus = [
    "price",
    "ram",
    "ssd",
    "weight",
    "cpuScore",
    "gpuScore",
  ].some((k) => !(Number(draft?.[k]) > 0))
    ? "missing"
    : !technicalChanged && state.data?.dataStatus === "verified"
      ? "verified"
      : "pending";
  const verifiedReview = !technicalChanged && !!state.data?.review?.current;
  const sourceReview = !creating && state.data && (
    <SourceReview
      detail={state.data}
      dirty={dirty}
      technicalChanged={technicalChanged}
      busy={busy}
      conflict={conflict}
      mutate={mutate}
      onUpdated={(result) => {
        state.replace(result);
        setError("");
        setSaved(false);
      }}
      onConflict={(message) => {
        setConflict(true);
        setError(message);
      }}
      onReload={reload}
    />
  );
  return (
    <AdminLayout title={title} crumbs={[{ label: title }]}>
      <AdminHeading
        title={title}
        subtitle={
          creating
            ? "Tạo mới cấu hình laptop, thiết lập tồn kho, hình ảnh và điểm tham khảo."
            : "Cập nhật thông tin chi tiết, hình ảnh, cấu hình kỹ thuật và điểm tham khảo."
        }
      />
      {!draft || !state.data ? (
        <AdminLoad state={state} />
      ) : (
        <>
          <nav
            className="admin-form-anchors panel"
            aria-label="Các nhóm thông tin"
          >
            <a href="#general">Thông tin chung</a>
            <a href="#images">Hình ảnh</a>
            <a href="#hardware">Cấu hình</a>
            <a href="#benchmarks">Benchmark &amp; nguồn tham khảo</a>
          </nav>
          {saved && (
            <p className="notice success-notice" role="status">
              <Icon name="check" />
              Đã lưu thay đổi.
            </p>
          )}
          <Feedback error={error} conflict={conflict} onReload={reload} />
          <form id={formId} onSubmit={submit} className="admin-product-form">
            <fieldset disabled={busy}>
              <section id="general" className="panel admin-form-section">
                <div className="section-heading">
                  <h2>Thông tin chung</h2>
                  <p className="muted">
                    Các thuộc tính cơ bản định danh và phân loại sản phẩm trong
                    danh mục.
                  </p>
                </div>
                <div className="admin-fields three">
                  {field("sku", "Mã SKU", {
                    readOnly: !creating,
                    maxLength: 40,
                    pattern: "[A-Z0-9]{1,40}",
                    hint: creating
                      ? "Mã duy nhất, không thay đổi sau khi tạo"
                      : "SKU không thay đổi sau khi tạo",
                  })}
                  {field("brand", "Hãng sản xuất", { maxLength: 60 })}
                  {field("model", "Tên model", { maxLength: 200 })}
                  {field("price", "Giá bán (₫)", {
                    min: 1,
                    step: 1,
                    max: Number.MAX_SAFE_INTEGER,
                  })}
                  {field("stock", "Số lượng tồn kho", {
                    min: 0,
                    step: 1,
                    max: 1000000,
                    hint: "Tồn kho có thể thay đổi khi có đơn hàng",
                  })}
                  <Field label="Trạng thái kinh doanh">
                    {(id) => (
                      <select
                        id={id}
                        value={draft.active ? "active" : "inactive"}
                        onChange={(e) =>
                          change("active", e.target.value === "active")
                        }
                      >
                        <option value="inactive">Ngừng bán</option>
                        <option value="active">Đang bán</option>
                      </select>
                    )}
                  </Field>
                </div>
              </section>
              <section
                id="images"
                ref={imagesRef}
                tabIndex={-1}
                aria-labelledby={uploadId + "-heading"}
                className="panel admin-form-section"
              >
                <div className="section-heading">
                  <h2 id={uploadId + "-heading"}>Hình ảnh</h2>
                  <p className="muted">
                    Quản lý tệp hình ảnh cùng thông tin xuất xứ và quyền sử
                    dụng.
                  </p>
                </div>
                {draft.media.map((m, i) => (
                  <div
                    className="admin-media-entry"
                    key={m.id ?? "legacy" + m.legacyIndex}
                  >
                    <div className="admin-media-row">
                      <div className="admin-media-thumb">
                        {m.url ? (
                          <img src={m.url} alt={m.alt || "Ảnh vừa tải lên"} />
                        ) : (
                          <>
                            <Icon name="laptop" />
                            <small>Ảnh minh họa</small>
                          </>
                        )}
                      </div>
                      <div className="admin-media-name">
                        <strong>{m.filename ?? "Ảnh minh họa"}</strong>
                        {m.primary && (
                          <span className="admin-badge neutral">Ảnh chính</span>
                        )}
                      </div>
                      <label className="check-label">
                        <input
                          type="radio"
                          name="primary-image"
                          checked={m.primary}
                          onChange={() => mediaChange(i, "primary", true)}
                        />
                        Đặt làm ảnh chính
                      </label>
                      {draft.media.length > 1 && (
                        <button
                          type="button"
                          className="icon-button"
                          aria-label={"Xóa ảnh " + (i + 1)}
                          onClick={() => removeMedia(i)}
                        >
                          <Icon name="trash" />
                        </button>
                      )}
                    </div>
                    <div className="admin-fields three">
                      <Field
                        label="Mô tả ảnh"
                        required={!!m.id}
                        value={m.alt}
                        maxLength={300}
                        onChange={(e) => mediaChange(i, "alt", e.target.value)}
                      />
                      <Field
                        label="Nguồn ảnh (URL)"
                        type="url"
                        value={m.source}
                        maxLength={2048}
                        placeholder="https://…"
                        onChange={(e) =>
                          mediaChange(i, "source", e.target.value)
                        }
                      />
                      <Field
                        label="Quyền sử dụng"
                        required={!!m.id}
                        value={m.license}
                        maxLength={500}
                        placeholder="Tự tạo / Nguồn hãng / Bản quyền mở…"
                        onChange={(e) =>
                          mediaChange(i, "license", e.target.value)
                        }
                      />
                    </div>
                  </div>
                ))}
                <div
                  className="admin-upload"
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    upload([...e.dataTransfer.files]);
                  }}
                >
                  <Icon name="plus" size={28} />
                  <p>Kéo và thả tệp ảnh vào đây hoặc bấm để chọn tệp</p>
                  <label htmlFor={uploadId} className="btn secondary">
                    Chọn ảnh tải lên
                  </label>
                  <input
                    ref={fileRef}
                    id={uploadId}
                    type="file"
                    multiple
                    accept="image/jpeg,image/png,image/webp"
                    className="sr-only"
                    aria-invalid={!!mediaError}
                    aria-describedby={
                      mediaError ? uploadId + "-error" : undefined
                    }
                    onChange={(e) => upload([...e.target.files])}
                  />
                  {mediaError ? (
                    <p
                      id={uploadId + "-error"}
                      className="field-error"
                      role="alert"
                    >
                      {mediaError}
                    </p>
                  ) : (
                    creating &&
                    !draft.media.length && (
                      <p className="admin-upload-requirement">
                        Thêm ít nhất 1 ảnh trước khi tạo sản phẩm.
                      </p>
                    )
                  )}
                  <small className="muted">
                    JPEG, PNG hoặc WebP · Từ 1 đến 5 ảnh · 5 MB/ảnh
                  </small>
                </div>
              </section>
              <section id="hardware" className="panel admin-form-section">
                <div className="section-heading">
                  <h2>Cấu hình phần cứng</h2>
                  <p className="muted">
                    Thông số kỹ thuật chi tiết phục vụ tư vấn cấu hình và đối
                    soát người mua.
                  </p>
                </div>
                <div className="admin-fields two">
                  {field("cpu", "Vi xử lý (CPU)", { maxLength: 200 })}
                  {field("gpu", "Đồ họa (GPU)", { maxLength: 200 })}
                </div>
                <div className="admin-fields four">
                  {field("ram", "Dung lượng RAM (GB)", { min: 1, max: 1024 })}
                  {field("ssd", "Ổ cứng SSD (GB)", { min: 1, max: 100000 })}
                  {field("weight", "Khối lượng (kg)", { max: 20 })}
                  {field("displaySize", "Kích thước màn hình (inch)", {
                    max: 100,
                  })}
                </div>
                <div className="admin-fields two">
                  {field("resolution", "Độ phân giải hiển thị", {
                    maxLength: 40,
                    placeholder: "Ví dụ: 2880x1800",
                  })}
                  {field("refresh", "Tần số quét (Hz)", { max: 1000 })}
                </div>
              </section>
              <section id="benchmarks" className="panel admin-form-section">
                <div className="section-heading">
                  <div className="row wrap">
                    <h2>Benchmark &amp; nguồn tham khảo</h2>
                    <DataBadge status={dataStatus} />
                  </div>
                  <p className="muted">
                    Nhập điểm từ bài review hoặc tài liệu nhà cung cấp. Không
                    cần tự đo máy.
                  </p>
                </div>
                {creating && (
                  <div className="reference-draft-hint">
                    <Icon name="info" />
                    <div>
                      <strong>
                        Chưa có điểm tham khảo? Bạn có thể bổ sung sau.
                      </strong>
                      <p>
                        Sản phẩm vẫn có thể được lưu; khi chưa đủ điểm và nguồn,
                        sản phẩm chưa được dùng để xếp hạng tư vấn.
                      </p>
                    </div>
                  </div>
                )}
                {verifiedReview && sourceReview}
                <ReviewEvidence
                  draft={draft}
                  change={change}
                  field={field}
                  issues={(state.data.review?.reference?.issues ?? []).filter(
                    (issue) => issue.noteRequired,
                  )}
                />
                {!verifiedReview && sourceReview}
              </section>
            </fieldset>
            <div className="admin-form-actions">{actions()}</div>
          </form>
        </>
      )}
    </AdminLayout>
  );
}
