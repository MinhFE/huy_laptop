import React, { useState } from "react";
import Layout from "../components/Layout.jsx";
import { Alert, Icon, Loading, PageHeading } from "../components/UI.jsx";
import { ProductImage } from "../components/ProductUI.jsx";
import { useProducts, useStore } from "../lib/store.jsx";
import { Link } from "../lib/navigation.jsx";
import { money, productName } from "../lib/format.js";
import { comparisonRows } from "../lib/catalog.js";
export default function Compare() {
  const { comparison, changeComparison, clearComparison } = useStore();
  const { items, loading, error, retry } = useProducts(comparison);
  const [differences, setDifferences] = useState(false);
  const slots = [
    ...items,
    ...Array.from({ length: 3 - items.length }, () => null),
  ];
  return (
    <Layout active="compare" title="So sánh" crumbs={[{ label: "So sánh" }]}>
      <main id="main" className="container page compare-page">
        <PageHeading
          title="So sánh laptop"
          subtitle="Đối chiếu thông số kỹ thuật thực tế giữa các dòng máy."
        >
          <label className="switch-label">
            <input
              type="checkbox"
              role="switch"
              checked={differences}
              onChange={(e) => setDifferences(e.target.checked)}
            />
            <span />
            Chỉ xem điểm khác biệt
          </label>
          <button
            className="btn secondary"
            disabled={!comparison.length}
            onClick={clearComparison}
          >
            <Icon name="close" />
            Xóa tất cả
          </button>
        </PageHeading>
        {loading && <Loading />}
        {error && (
          <Alert retry={retry}>
            {error}{" "}
            <button className="text-button" onClick={clearComparison}>
              Xóa lựa chọn
            </button>
          </Alert>
        )}
        {!loading && !error && (
          <div className="table-scroll panel">
            <table className="comparison-table">
              <thead>
                <tr>
                  <th scope="col" className="compare-intro">
                    <p className="eyebrow">BẢNG ĐỐI CHIẾU KỸ THUẬT</p>
                    <p className="muted">
                      Các thông số phần cứng được tổng hợp từ dữ liệu sản phẩm.
                    </p>
                    <p className="comparison-count">
                      <Icon name="tune" />
                      {items.length} / 3 sản phẩm đã chọn
                    </p>
                  </th>
                  {slots.map((product, index) => (
                    <th scope="col" key={product?.sku || index}>
                      {product ? (
                        <div className="compare-product">
                          <div className="row between">
                            <span className="eyebrow">
                              SKU {product.sku} · {product.brand}
                            </span>
                            <button
                              className="icon-button"
                              aria-label={"Bỏ " + productName(product)}
                              onClick={() => changeComparison(product.sku)}
                            >
                              <Icon name="close" />
                            </button>
                          </div>
                          <ProductImage product={product} />
                          <h2>{productName(product)}</h2>
                          <p className="price">
                            {money(product.commercial.price_vnd)}
                          </p>
                          <p className="muted">
                            {product.commercial.stock_quantity > 0
                              ? "Còn " +
                                product.commercial.stock_quantity +
                                " máy"
                              : "Hết hàng"}
                          </p>
                          <Link
                            to={"/san-pham/" + product.sku}
                            className="btn full"
                          >
                            Xem chi tiết
                          </Link>
                        </div>
                      ) : (
                        <div className="compare-add">
                          <Icon name="plus" size={32} />
                          <strong>
                            Thêm laptop để so sánh
                            <br />
                            (Tối đa 3 máy)
                          </strong>
                          <p>Đối chiếu thông số trực diện</p>
                          <Link className="btn secondary" to="/">
                            Chọn từ danh mục
                          </Link>
                        </div>
                      )}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {comparisonRows(items, differences).map((row) => (
                  <tr key={row.key}>
                    <th scope="row">{row.label}</th>
                    {slots.map((product, index) => (
                      <td
                        key={product?.sku || index}
                        className={row.key === "price" ? "price" : ""}
                      >
                        {product ? row.values[index] : "—"}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </Layout>
  );
}
