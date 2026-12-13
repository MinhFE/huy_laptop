import React, { useState } from "react";
import Layout from "../components/Layout.jsx";
import { Alert, Icon, Loading, Quantity } from "../components/UI.jsx";
import { ProductImage } from "../components/ProductUI.jsx";
import { useProducts, useStore } from "../lib/store.jsx";
import { Link, useNavigation } from "../lib/navigation.jsx";
import {
  money,
  productName,
  unit,
  storage,
  displaySpec,
} from "../lib/format.js";
import { comparisonRows } from "../lib/catalog.js";

export default function Product({ sku }) {
  const { items, loading, error, retry } = useProducts([sku]);
  const product = items[0];
  const { account, comparison, changeComparison, addToCart, cart } = useStore();
  const { navigate } = useNavigation();
  const [quantity, setQuantity] = useState(1),
    [angle, setAngle] = useState(0),
    [feedback, setFeedback] = useState(""),
    [busy, setBusy] = useState(false);
  const name = product ? productName(product) : "Chi tiết laptop";
  const add = async () => {
    if (!account) {
      navigate("/dang-nhap?next=" + encodeURIComponent("/san-pham/" + sku));
      return;
    }
    setFeedback("");
    const existing = cart.find((x) => x.product.sku === sku)?.quantity || 0;
    if (existing + quantity > product.commercial.stock_quantity) {
      setFeedback("Số lượng trong giỏ vượt quá tồn kho hiện tại.");
      return;
    }
    setBusy(true);
    try {
      await addToCart(product, quantity);
      navigate("/gio-hang");
    } catch (e) {
      setFeedback(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Layout active="laptop" title={name} crumbs={[{ label: name }]}>
      <main id="main" className="container page product-page">
        {loading && <Loading />}
        {error && <Alert retry={retry}>{error}</Alert>}
        {product && (
          <>
            <section className="panel product-overview">
              <div>
                <ProductImage product={product} variant="large" angle={angle} />
                <div className="thumbnails">
                  {["laptop", "keyboard", "compare", "laptop"].map(
                    (icon, index) => (
                      <button
                        key={index}
                        className={angle === index ? "selected" : ""}
                        aria-pressed={angle === index}
                        onClick={() => setAngle(index)}
                      >
                        <Icon name={icon} />
                        <span>Ảnh minh họa {index + 1}</span>
                      </button>
                    ),
                  )}
                </div>
              </div>
              <div className="product-purchase">
                <p className="eyebrow">
                  MÃ SẢN PHẨM: <strong>{sku}</strong> · THƯƠNG HIỆU:{" "}
                  <strong>{product.brand}</strong>
                </p>
                <h1>{name}</h1>
                <div className="spec-strip">
                  {[
                    product.hardware.cpu,
                    unit(product.hardware.ram_gb, "GB RAM"),
                    storage(product.hardware.ssd_gb) + " SSD",
                    displaySpec(product.hardware),
                    unit(product.hardware.weight_kg, "kg"),
                  ].map((text, index) => (
                    <span key={index}>{text || "Chưa có dữ liệu"}</span>
                  ))}
                </div>
                <div className="product-pricing">
                  <strong className="price large-price">
                    {money(product.commercial.price_vnd)}
                  </strong>
                  <span className="status neutral">
                    {product.commercial.stock_quantity > 0
                      ? "Còn " +
                        product.commercial.stock_quantity +
                        " máy tại kho"
                      : "Hết hàng"}
                  </span>
                </div>
                <div className="row quantity-row">
                  <span className="muted">Số lượng:</span>
                  <Quantity
                    value={quantity}
                    onChange={setQuantity}
                    max={product.commercial.stock_quantity}
                    disabled={!product.commercial.stock_quantity}
                  />
                </div>
                <div className="row purchase-actions">
                  <button
                    className="btn"
                    disabled={busy || !product.commercial.stock_quantity}
                    onClick={add}
                  >
                    <Icon name="cart" />
                    {busy ? "Đang thêm…" : "Thêm vào giỏ hàng"}
                  </button>
                  <button
                    className="btn secondary"
                    disabled={
                      !comparison.includes(sku) && comparison.length >= 3
                    }
                    aria-pressed={comparison.includes(sku)}
                    onClick={() => changeComparison(sku)}
                  >
                    <Icon name="compare" />
                    {comparison.includes(sku) ? "Đã chọn" : "So sánh"}
                  </button>
                </div>
                {!account && (
                  <p className="muted row">
                    <Icon name="lock" size={16} />
                    Đăng nhập để thêm vào giỏ hàng
                  </p>
                )}
                {comparison.includes(sku) && (
                  <Link className="text-link" to="/so-sanh">
                    Xem bảng so sánh →
                  </Link>
                )}
                {feedback && <Alert>{feedback}</Alert>}
              </div>
            </section>
            <section className="panel section-panel">
              <h2 className="section-heading">Thông số kỹ thuật chi tiết</h2>
              <div className="table-scroll">
                <table className="spec-table">
                  <tbody>
                    {comparisonRows([product])
                      .filter((row) => !["price", "stock"].includes(row.key))
                      .map((row) => (
                        <tr key={row.key}>
                          <th scope="row">{row.label}</th>
                          <td>{row.values[0]}</td>
                        </tr>
                      ))}
                    <tr>
                      <th scope="row">Cổng kết nối</th>
                      <td>Chưa có dữ liệu</td>
                    </tr>
                    <tr>
                      <th scope="row">Pin &amp; Sạc</th>
                      <td>Chưa có dữ liệu</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </main>
    </Layout>
  );
}
