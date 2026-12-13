import React, { useState } from "react";
import AdminLayout from "../../components/admin/Layout.jsx";
import Modal from "../../components/admin/Modal.jsx";
import {
  AdminHeading,
  AdminLoad,
  StatusBadge,
} from "../../components/admin/Shared.jsx";
import { Alert, Field, Icon } from "../../components/UI.jsx";
import {
  adminService,
  useAdminData,
  useAdminMutation,
  adminDate,
  orderStatuses,
} from "../../lib/admin.js";
import { money, productName, itemCount } from "../../lib/format.js";
import { SpecSummary } from "../../components/ProductUI.jsx";
const nextStates = {
  pending: { status: "confirmed", label: "Xác nhận đơn" },
  confirmed: { status: "shipping", label: "Chuyển sang Đang giao" },
  shipping: { status: "completed", label: "Hoàn tất" },
};
export default function AdminOrderDetail({ id }) {
  const state = useAdminData("order:" + id, (signal) =>
      adminService.order(id, signal),
    ),
    { busy, mutate } = useAdminMutation();
  const [cancel, setCancel] = useState(false),
    [reason, setReason] = useState(""),
    [error, setError] = useState("");
  const order = state.data,
    next = order && nextStates[order.status],
    canCancel = order && ["pending", "confirmed"].includes(order.status);
  const transition = async (status) => {
    setError("");
    try {
      const result = await mutate(() =>
        adminService.transition(
          id,
          status,
          status === "cancelled" ? reason : undefined,
        ),
      );
      state.replace(result);
      setCancel(false);
      setReason("");
    } catch (e) {
      if (e.name === "AbortError") return;
      setError(e.message);
      if (e.status === 409) {
        setCancel(false);
        state.retry();
      }
    }
  };
  return (
    <AdminLayout
      title={"Đơn hàng #" + id}
      section="orders"
      crumbs={[{ label: id }]}
    >
      <AdminHeading
        title={"Đơn hàng #" + id}
        subtitle={
          order && (
            <span className="row wrap">
              {adminDate(order.createdAt)}
              <StatusBadge status={order.status} />
            </span>
          )
        }
      />
      {error && !cancel && <Alert>{error}</Alert>}
      {!order ? (
        <AdminLoad state={state} />
      ) : (
        <>
          <ol className="admin-timeline panel" aria-label="Tiến trình đơn hàng">
            {["pending", "confirmed", "shipping", "completed"].map((s, i) => {
              const reached = order.events.some((e) => e.to === s),
                current = s === order.status;
              return (
                <li
                  key={s}
                  className={reached ? "reached" : ""}
                  aria-current={current ? "step" : undefined}
                >
                  <span>
                    {reached && !current ? (
                      <Icon name="check" size={17} />
                    ) : (
                      <span className="step-dot" />
                    )}
                  </span>
                  <strong>{orderStatuses[s]}</strong>
                </li>
              );
            })}
          </ol>
          <div className="admin-order-layout">
            <div className="stack">
              <section className="panel admin-detail-panel">
                <h2>Danh sách sản phẩm ({itemCount(order.items)})</h2>
                <div className="admin-table-scroll">
                  <table className="admin-table detail-table">
                    <thead>
                      <tr>
                        <th>Sản phẩm</th>
                        <th className="numeric">Đơn giá</th>
                        <th className="numeric">Số lượng</th>
                        <th className="numeric">Thành tiền</th>
                      </tr>
                    </thead>
                    <tbody>
                      {order.items.map(({ product: p, quantity }) => (
                        <tr key={p.sku}>
                          <td>
                            <strong>{productName(p)}</strong>
                            <small>
                              {p.sku} · <SpecSummary product={p} />
                            </small>
                          </td>
                          <td className="numeric">
                            {money(p.commercial.price_vnd)}
                          </td>
                          <td className="numeric">{quantity}</td>
                          <td className="numeric">
                            {money(p.commercial.price_vnd * quantity)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <dl className="admin-order-total">
                  <div>
                    <dt>Tổng tiền hàng:</dt>
                    <dd>{money(order.total)}</dd>
                  </div>
                  <div>
                    <dt>Tổng thanh toán:</dt>
                    <dd>{money(order.total)}</dd>
                  </div>
                </dl>
              </section>
              <section className="panel admin-detail-panel">
                <h2>Lịch sử xử lý</h2>
                <ol className="admin-history">
                  {order.events.map((event, index) => (
                    <li key={index}>
                      <Icon name={index === 0 ? "cart" : "check"} />
                      <div>
                        <strong>
                          {index === 0
                            ? "Khách hàng tạo đơn mua hàng"
                            : orderStatuses[event.to]}
                        </strong>
                        <span className="muted">
                          {" "}
                          ·{" "}
                          {event.actorRole === "admin"
                            ? "Quản trị viên"
                            : "Khách hàng"}
                          : {event.actorName}
                        </span>
                        {event.reason && <p>Lý do: {event.reason}</p>}
                      </div>
                      <time dateTime={event.createdAt}>
                        {adminDate(event.createdAt)}
                      </time>
                    </li>
                  ))}
                </ol>
              </section>
            </div>
            <div className="stack">
              <section className="panel admin-detail-panel">
                <h2>
                  <Icon name="person" />
                  Thông tin người nhận
                </h2>
                <dl className="admin-recipient">
                  <dt>Họ tên</dt>
                  <dd>{order.recipient.name}</dd>
                  <dt>Số điện thoại</dt>
                  <dd>{order.recipient.phone}</dd>
                  <dt>Địa chỉ giao hàng</dt>
                  <dd>{order.recipient.address}</dd>
                </dl>
              </section>
              <section className="panel admin-detail-panel">
                <h2>
                  <Icon name="bag" />
                  Thanh toán
                </h2>
                <div className="admin-payment-line">
                  <span className="muted">Trạng thái:</span>
                  <StatusBadge status={order.payment} payment />
                </div>
                <div className="admin-payment-line">
                  <span className="muted">Số tiền:</span>
                  <strong>{money(order.total)}</strong>
                </div>
              </section>
              <section className="panel admin-detail-panel">
                <h2>
                  <Icon name="tune" />
                  Tác vụ
                </h2>
                <div className="admin-order-actions">
                  {next && (
                    <button
                      className="btn full"
                      disabled={busy}
                      onClick={() => transition(next.status)}
                    >
                      {busy ? "Đang cập nhật…" : next.label}
                    </button>
                  )}
                  {canCancel && (
                    <>
                      <button
                        className="btn secondary danger full"
                        disabled={busy}
                        onClick={() => {
                          setCancel(true);
                          setError("");
                        }}
                      >
                        Hủy đơn hàng
                      </button>
                      <small className="muted">
                        Chỉ hủy trước khi đơn chuyển sang Đang giao
                      </small>
                    </>
                  )}
                  {order.status === "completed" && <p>Đơn hàng đã hoàn tất.</p>}
                  {order.status === "cancelled" && <p>Đơn hàng đã hủy.</p>}
                </div>
              </section>
            </div>
          </div>
          {cancel && canCancel && (
            <Modal
              title="Hủy đơn hàng?"
              onClose={() => setCancel(false)}
              busy={busy}
              wide
            >
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (reason.trim() && !busy) transition("cancelled");
                }}
              >
                <div className="admin-modal-copy">
                  <strong>Đơn hàng #{id}</strong>
                  <p>
                    Đơn hàng sẽ được hủy và {itemCount(order.items)} sản phẩm
                    được hoàn lại vào kho.
                  </p>
                  <p>
                    Số tiền hoàn lại: <strong>{money(order.total)}</strong>
                  </p>
                </div>
                <Field label="Lý do hủy" required hint="Tối đa 500 ký tự">
                  {(fieldId) => (
                    <textarea
                      id={fieldId}
                      required
                      maxLength={500}
                      value={reason}
                      disabled={busy}
                      onChange={(e) => setReason(e.target.value)}
                    />
                  )}
                </Field>
                {error && <Alert>{error}</Alert>}
                <div className="admin-modal-actions">
                  <button
                    className="btn secondary"
                    type="button"
                    onClick={() => setCancel(false)}
                    disabled={busy}
                  >
                    Hủy bỏ
                  </button>
                  <button
                    className="btn destructive"
                    disabled={busy || !reason.trim()}
                  >
                    {busy ? "Đang hủy…" : "Xác nhận hủy đơn"}
                  </button>
                </div>
              </form>
            </Modal>
          )}
        </>
      )}
    </AdminLayout>
  );
}
