import React from "react";
import { Icon, Loading, Alert } from "../UI.jsx";
import { orderStatuses, paymentStatuses } from "../../lib/admin.js";
export function AdminHeading({ title, subtitle, children }) {
  return (
    <div className="admin-heading">
      <div>
        <h1 tabIndex={-1}>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {children && <div className="row">{children}</div>}
    </div>
  );
}
export function AdminLoad({ state }) {
  return state.error ? (
    <Alert retry={state.retry}>{state.error}</Alert>
  ) : (
    <Loading />
  );
}
export function StatusBadge({ status, payment = false }) {
  return (
    <span className={"admin-badge " + status}>
      {(payment ? paymentStatuses : orderStatuses)[status] ?? status}
    </span>
  );
}
export function DataBadge({ status }) {
  return (
    <span
      className={
        "admin-badge " +
        (status === "verified"
          ? "completed"
          : status === "missing"
            ? "neutral"
            : "pending")
      }
    >
      {status === "verified"
        ? "Đã kiểm tra nguồn"
        : status === "missing"
          ? "Chưa có dữ liệu"
          : "Cần kiểm tra nguồn"}
    </span>
  );
}
export function Pagination({ page, total, limit, onPage, noun = "sản phẩm" }) {
  const pages = Math.max(1, Math.ceil(total / limit)),
    start = total ? Math.min((page - 1) * limit + 1, total) : 0,
    end = Math.min(page * limit, total);
  return (
    <nav className="admin-pagination" aria-label="Phân trang">
      <span>
        Hiển thị{" "}
        <strong>
          {start}–{end}
        </strong>{" "}
        trong <strong>{total}</strong> {noun}
      </span>
      <div className="row">
        <span>
          Trang{" "}
          <strong>
            {page} / {pages}
          </strong>
        </span>
        <button
          className="btn secondary icon-only"
          aria-label="Trang trước"
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
        >
          <Icon name="chevronLeft" />
        </button>
        <button
          className="btn secondary icon-only"
          aria-label="Trang sau"
          disabled={page >= pages}
          onClick={() => onPage(page + 1)}
        >
          <Icon name="chevron" />
        </button>
      </div>
    </nav>
  );
}
export function Feedback({ error, conflict, onReload }) {
  return error ? (
    <>
      <Alert>{error}</Alert>
      {conflict && (
        <button className="btn secondary" onClick={onReload} type="button">
          <Icon name="refresh" />
          Tải lại dữ liệu
        </button>
      )}
    </>
  ) : null;
}
