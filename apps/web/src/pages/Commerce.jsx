import React, { useState } from "react";
import Layout from "../components/Layout.jsx";
import AccountNav from "../components/AccountNav.jsx";
import {
  Alert,
  Empty,
  Field,
  Icon,
  PageHeading,
  Quantity,
} from "../components/UI.jsx";
import { ProductImage, SpecSummary } from "../components/ProductUI.jsx";
import { Link, useNavigation } from "../lib/navigation.jsx";
import { useStore } from "../lib/store.jsx";
import {
  cartTotal,
  dateTime,
  itemCount,
  money,
  productName,
} from "../lib/format.js";
export const orderStates = {
  pending: "Chờ xác nhận",
  confirmed: "Đã xác nhận",
  shipping: "Đang giao",
  completed: "Hoàn tất",
  cancelled: "Đã hủy",
};
const paymentStates = { paid: "Đã thanh toán", refunded: "Đã hoàn tiền" };
function Status({ state, payment = false }) {
  return (
    <span className={"status " + state}>
      <Icon
        name={
          state === "pending"
            ? "clock"
            : state === "cancelled"
              ? "close"
              : state === "refunded"
                ? "refresh"
                : "circleCheck"
        }
        size={15}
      />
      {(payment ? paymentStates : orderStates)[state] || "Chưa xác định"}
    </span>
  );
}
function Totals({ items, label = "Tổng tiền", children }) {
  const total = cartTotal(items);
  return (
    <>
      <div className="total-line">
        <span>Tạm tính ({itemCount(items)} máy)</span>
        <strong>{money(total)}</strong>
      </div>
      <div className="grand-total">
        <strong>{label}</strong>
        <strong className="price">{money(total)}</strong>
      </div>
      {children}
    </>
  );
}
function OrderItem({ item }) {
  const p = item.product;
  return (
    <div className="order-item">
      <ProductImage product={p} variant="mini" />
      <div className="order-item-copy">
        <h3>{productName(p)}</h3>
        <p className="muted">
          <SpecSummary product={p} />
        </p>
        <p>
          Số lượng: <strong>{item.quantity}</strong>{" "}
          <span className="muted">
            · Đơn giá: {money(p.commercial.price_vnd)}
          </span>
        </p>
      </div>
      <strong className="item-price">
        {money(p.commercial.price_vnd * item.quantity)}
      </strong>
    </div>
  );
}
export function Cart() {
  const { cart, updateQuantity, removeFromCart, commerceBusy } = useStore();
  const [error, setError] = useState("");
  const change = async (action) => {
    setError("");
    try {
      await action();
    } catch (error) {
      setError(error.message);
    }
  };
  return (
    <Layout title="Giỏ hàng" crumbs={[{ label: "Giỏ hàng" }]}>
      <main id="main" className="container page cart-page">
        <PageHeading
          title={"Giỏ hàng của bạn (" + cart.length + " sản phẩm)"}
        />
        {error && <Alert>{error}</Alert>}
        {!cart.length ? (
          <Empty title="Giỏ hàng của bạn đang trống" icon="cart">
            Hãy chọn một chiếc laptop phù hợp với nhu cầu của bạn.
          </Empty>
        ) : (
          <div className="cart-layout">
            <div>
              <p className="notice cart-note">
                <Icon name="info" />
                Lưu ý: Giỏ hàng chưa giữ chỗ sản phẩm. Tồn kho chỉ được trừ khi
                xác nhận đặt hàng.
              </p>
              <section
                className="panel cart-items"
                aria-label="Sản phẩm trong giỏ"
              >
                {cart.map((item) => {
                  const p = item.product;
                  return (
                    <article className="cart-item" key={p.sku}>
                      <ProductImage product={p} variant="small" />
                      <div className="cart-item-info">
                        <div className="row between">
                          <div>
                            <span className="sku inline">{p.sku}</span>
                            <h2>
                              <Link to={"/san-pham/" + p.sku}>
                                {productName(p)}
                              </Link>
                            </h2>
                          </div>
                          <div className="unit-price">
                            <strong className="price">
                              {money(p.commercial.price_vnd)}
                            </strong>
                            <p>Đơn giá</p>
                          </div>
                        </div>
                        <p className="muted">
                          <SpecSummary product={p} />
                        </p>
                        <div className="cart-item-bottom">
                          <div className="row">
                            <span className="muted">Số lượng:</span>
                            <Quantity
                              label={"Số lượng " + p.sku}
                              value={item.quantity}
                              disabled={commerceBusy}
                              onChange={(n) =>
                                change(() => updateQuantity(p.sku, n))
                              }
                              max={Math.min(99, p.commercial.stock_quantity)}
                            />
                          </div>
                          <div className="row wrap">
                            <span className="muted">Thành tiền:</span>
                            <strong className="item-price">
                              {money(p.commercial.price_vnd * item.quantity)}
                            </strong>
                            <button
                              className="text-button danger"
                              disabled={commerceBusy}
                              aria-label={"Xóa " + productName(p)}
                              onClick={() =>
                                change(() => removeFromCart(p.sku))
                              }
                            >
                              <Icon name="trash" size={16} />
                              Xóa
                            </button>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </section>
            </div>
            <aside className="panel section-panel cart-summary">
              <h2 className="section-heading">Tóm tắt đơn hàng</h2>
              <Totals items={cart} />
              <Link className="btn full" to="/thanh-toan">
                Tiếp tục thanh toán
                <Icon name="arrow" />
              </Link>
              <Link className="center-link" to="/">
                ← Tiếp tục chọn laptop
              </Link>
            </aside>
          </div>
        )}
      </main>
    </Layout>
  );
}
export function Checkout() {
  const { cart, account, placeOrder } = useStore(),
    { navigate } = useNavigation();
  const [values, setValues] = useState({ name: "", phone: "", address: "" }),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const change = (key) => (e) =>
    setValues({ ...values, [key]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    if (!values.name.trim() || !values.phone.trim() || !values.address.trim()) {
      setError("Vui lòng điền đầy đủ thông tin người nhận.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const order = await placeOrder(
        Object.fromEntries(
          Object.entries(values).map(([k, v]) => [k, v.trim()]),
        ),
      );
      navigate("/dat-hang-thanh-cong/" + order.id);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Layout
      title="Thanh toán"
      crumbs={[{ label: "Giỏ hàng", to: "/gio-hang" }, { label: "Thanh toán" }]}
    >
      <main id="main" className="container page checkout-page">
        <PageHeading title="Thanh toán" />
        {!cart.length ? (
          <Empty title="Chưa có sản phẩm để thanh toán" icon="cart">
            Thêm laptop vào giỏ hàng trước khi tiếp tục.
          </Empty>
        ) : (
          <form className="checkout-layout" onSubmit={submit}>
            <section className="panel section-panel">
              <h2 className="section-heading">Thông tin người nhận</h2>
              <div className="form-stack">
                <Field
                  label="Họ và tên"
                  required
                  autoComplete="shipping name"
                  maxLength={120}
                  placeholder="Nhập họ và tên"
                  value={values.name}
                  onChange={change("name")}
                />
                <Field
                  label="Số điện thoại"
                  required
                  type="tel"
                  autoComplete="shipping tel"
                  pattern="[+0-9 ()-]{9,20}"
                  maxLength={20}
                  placeholder="Nhập số điện thoại"
                  value={values.phone}
                  onChange={change("phone")}
                />
                <Field label="Địa chỉ nhận hàng" required>
                  {(id) => (
                    <textarea
                      id={id}
                      required
                      autoComplete="shipping street-address"
                      maxLength={500}
                      rows={4}
                      placeholder="Nhập địa chỉ nhận hàng"
                      value={values.address}
                      onChange={change("address")}
                    />
                  )}
                </Field>
              </div>
            </section>
            <section className="panel section-panel">
              <h2 className="section-heading">
                Thông tin đơn hàng ({cart.length} sản phẩm)
              </h2>
              <div className="checkout-items">
                {cart.map((item) => (
                  <div key={item.product.sku} className="row between">
                    <div>
                      <strong>{productName(item.product)}</strong>
                      <p className="muted">
                        Mã: {item.product.sku} · SL: {item.quantity}
                      </p>
                    </div>
                    <strong>
                      {money(item.product.commercial.price_vnd * item.quantity)}
                    </strong>
                  </div>
                ))}
              </div>
              <Totals items={cart} label="Tổng tiền thanh toán:" />
              {error && <Alert>{error}</Alert>}
              <button
                type="submit"
                className="btn full"
                disabled={busy || !account}
              >
                {busy ? "Đang đặt hàng…" : "Đặt hàng"}
              </button>
              <Link className="center-link" to="/gio-hang">
                ← Quay lại giỏ hàng
              </Link>
            </section>
          </form>
        )}
      </main>
    </Layout>
  );
}
export function Orders() {
  const { orders } = useStore();
  const [tab, setTab] = useState("all"),
    [search, setSearch] = useState("");
  const shown = orders.filter(
    (order) =>
      (tab === "all" || order.status === tab) &&
      order.id.toLowerCase().includes(search.trim().toLowerCase()),
  );
  return (
    <Layout title="Đơn hàng của tôi" crumbs={[{ label: "Đơn hàng của tôi" }]}>
      <main id="main" className="container page account-layout orders-layout">
        <AccountNav active="orders" />
        <div className="orders-content">
          <section className="panel orders-heading">
            <div>
              <h1>Đơn hàng của tôi</h1>
              <p className="muted">Quản lý và tra cứu đơn hàng của bạn.</p>
            </div>
            <div className="order-search">
              <Icon name="search" />
              <input
                type="search"
                aria-label="Tìm theo mã đơn hàng"
                placeholder="Tìm theo mã đơn hàng..."
                maxLength={100}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </section>
          <nav
            className="order-tabs panel"
            aria-label="Lọc trạng thái đơn hàng"
          >
            {[["all", "Tất cả"], ...Object.entries(orderStates)].map(
              ([key, label]) => (
                <button
                  key={key}
                  aria-pressed={tab === key}
                  onClick={() => setTab(key)}
                >
                  {label}
                  <span>
                    (
                    {key === "all"
                      ? orders.length
                      : orders.filter((o) => o.status === key).length}
                    )
                  </span>
                </button>
              ),
            )}
          </nav>
          {!shown.length && (
            <Empty title="Chưa có đơn hàng phù hợp" icon="bag">
              Bạn có thể đổi bộ lọc hoặc tiếp tục chọn laptop.
            </Empty>
          )}
          {shown.map((order) => (
            <article className="order-card panel" key={order.id}>
              <div className="order-card-heading">
                <div>
                  <strong>
                    <Icon name="bag" />
                    Mã đơn: {order.id}
                  </strong>
                  <span className="muted">
                    Ngày đặt: {dateTime(order.createdAt)}
                  </span>
                </div>
                <div className="row wrap">
                  <Status state={order.status} />
                  <Status state={order.payment} payment />
                </div>
              </div>
              {order.items.map((item) => (
                <OrderItem item={item} key={item.product.sku} />
              ))}
              <div className="order-card-footer">
                <span>
                  Tổng tiền ({order.items.length} sản phẩm):{" "}
                  <strong className="price">
                    {money(cartTotal(order.items))}
                  </strong>
                </span>
                <Link className="btn secondary" to={"/don-hang/" + order.id}>
                  Xem chi tiết đơn hàng →
                </Link>
              </div>
            </article>
          ))}
        </div>
      </main>
    </Layout>
  );
}
export function OrderDetail({ id }) {
  const { orders, cancelOrder } = useStore();
  const order = orders.find((order) => order.id === id);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const cancel = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await cancelOrder(id);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Layout
      title={"Chi tiết đơn hàng " + id}
      crumbs={[{ label: "Đơn hàng của tôi", to: "/don-hang" }, { label: id }]}
    >
      <main id="main" className="container page order-detail-page">
        {!order ? (
          <Empty
            title="Không tìm thấy đơn hàng"
            to="/don-hang"
            action="Đơn hàng của tôi"
            icon="bag"
          >
            Vui lòng kiểm tra lại mã đơn hàng.
          </Empty>
        ) : (
          <>
            <PageHeading
              title={"Chi tiết đơn hàng #" + order.id}
              subtitle={"Ngày đặt: " + dateTime(order.createdAt)}
            >
              <Status state={order.status} />
              <Link className="text-link" to="/don-hang">
                ← Quay lại danh sách đơn hàng
              </Link>
            </PageHeading>
            <section className="panel order-progress">
              {order.status === "cancelled" ? (
                <div className="cancelled-step">
                  <Status state="cancelled" />
                </div>
              ) : (
                <ol>
                  {["pending", "confirmed", "shipping", "completed"].map(
                    (status, i) => {
                      const current = [
                        "pending",
                        "confirmed",
                        "shipping",
                        "completed",
                      ].indexOf(order.status);
                      return (
                        <li
                          className={i <= current ? "reached" : ""}
                          key={status}
                          aria-current={i === current ? "step" : undefined}
                        >
                          <span className="step-number">{i + 1}</span>
                          <strong>{orderStates[status]}</strong>
                          <small>
                            {i === 0
                              ? dateTime(order.createdAt)
                              : i <= current
                                ? "Đã cập nhật"
                                : "Chưa đến bước này"}
                          </small>
                        </li>
                      );
                    },
                  )}
                </ol>
              )}
              <div className="subtle-panel payment-state">
                <strong>Trạng thái thanh toán</strong>
                <Status state={order.payment} payment />
              </div>
            </section>
            <div className="order-detail-layout">
              <div className="stack">
                <section className="panel section-panel">
                  <h2 className="section-heading">
                    Danh sách sản phẩm ({order.items.length})
                  </h2>
                  {order.items.map((item) => (
                    <OrderItem item={item} key={item.product.sku} />
                  ))}
                </section>
                <section className="panel section-panel">
                  <h2 className="section-heading">Chi tiết thanh toán</h2>
                  <Totals items={order.items} label="Tổng thanh toán" />
                </section>
              </div>
              <div className="stack">
                <section className="panel section-panel">
                  <h2 className="section-heading">
                    <Icon name="pin" />
                    Thông tin nhận hàng
                  </h2>
                  <dl className="recipient subtle-panel">
                    <dt>Người nhận</dt>
                    <dd>{order.recipient.name}</dd>
                    <dt>Số điện thoại</dt>
                    <dd>{order.recipient.phone}</dd>
                    <dt>Địa chỉ giao hàng</dt>
                    <dd>{order.recipient.address}</dd>
                  </dl>
                </section>
                <section className="panel section-panel">
                  <h2 className="section-heading">Thao tác đơn hàng</h2>
                  <button
                    className="btn secondary danger full"
                    disabled={
                      busy || !["pending", "confirmed"].includes(order.status)
                    }
                    onClick={cancel}
                  >
                    <Icon name="close" />
                    {busy ? "Đang hủy…" : "Hủy đơn hàng"}
                  </button>
                  <p className="subtle-panel muted row">
                    <Icon name="info" />
                    Chỉ hủy trước khi đơn chuyển sang Đang giao.
                  </p>
                  {error && <Alert>{error}</Alert>}
                </section>
              </div>
            </div>
          </>
        )}
      </main>
    </Layout>
  );
}
export function OrderSuccess({ id }) {
  const { orders } = useStore();
  const order = orders.find((order) => order.id === id);
  return (
    <Layout
      title="Đặt hàng thành công"
      crumbs={[{ label: "Đặt hàng thành công" }]}
    >
      <main id="main" className="success-page">
        {!order ? (
          <div className="container">
            <Empty
              title="Không tìm thấy thông tin đơn hàng"
              to="/don-hang"
              action="Đơn hàng của tôi"
            >
              Vui lòng kiểm tra lại đơn hàng của bạn.
            </Empty>
          </div>
        ) : (
          <section className="panel success-card">
            <div className="success-heading">
              <span className="success-icon">
                <Icon name="circleCheck" size={28} />
              </span>
              <h1>Đặt hàng thành công</h1>
              <p>Cảm ơn bạn đã mua hàng tại Huy Laptop.</p>
            </div>
            <dl className="success-summary subtle-panel">
              <div>
                <dt>Mã đơn hàng:</dt>
                <dd className="order-code">{order.id}</dd>
              </div>
              <div>
                <dt>Trạng thái đơn:</dt>
                <dd>
                  <Status state={order.status} />
                </dd>
              </div>
              <div>
                <dt>Trạng thái thanh toán:</dt>
                <dd>
                  <Status state={order.payment} payment />
                </dd>
              </div>
              <div>
                <dt>Số lượng:</dt>
                <dd>
                  {itemCount(order.items)} sản phẩm
                  {order.items.map((item) => (
                    <p className="muted" key={item.product.sku}>
                      {item.quantity}x {productName(item.product)}
                    </p>
                  ))}
                </dd>
              </div>
              <div>
                <dt>Tổng tiền đơn hàng:</dt>
                <dd className="price">{money(cartTotal(order.items))}</dd>
              </div>
            </dl>
            <div className="success-actions">
              <Link className="btn" to={"/don-hang/" + order.id}>
                <Icon name="bag" />
                Xem đơn hàng
              </Link>
              <Link className="btn secondary" to="/">
                <Icon name="laptop" />
                Tiếp tục mua sắm
              </Link>
            </div>
          </section>
        )}
      </main>
    </Layout>
  );
}
