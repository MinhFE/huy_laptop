import React from "react";
import { Link } from "../lib/navigation.jsx";
import { useStore } from "../lib/store.jsx";
import {
  money,
  unit,
  storage,
  productName,
  displaySpec,
} from "../lib/format.js";
import { Icon } from "./UI.jsx";
export function ProductImage({ product, variant = "", angle = 0 }) {
  const photos = [...(product.media ?? [])].sort(
    (a, b) => Number(!!b.is_primary) - Number(!!a.is_primary),
  );
  const photo = photos[angle] ?? photos[0];
  if (/^\/api\/media\/[a-f0-9-]{36}$/.test(photo?.url ?? ""))
    return (
      <div className={"product-image " + variant}>
        <img
          src={photo.url}
          alt={photo.alt_vi || productName(product)}
          loading="lazy"
        />
      </div>
    );
  return (
    <div
      className={"product-image placeholder " + variant}
      role="img"
      aria-label={"Ảnh minh họa, chưa phải ảnh " + productName(product)}
    >
      <Icon
        name={angle === 1 ? "keyboard" : angle === 2 ? "compare" : "laptop"}
        size={variant === "large" ? 64 : 80}
      />
      <span>Ảnh minh họa</span>
    </div>
  );
}
export function ProductCard({ product }) {
  const { comparison, changeComparison } = useStore();
  const chosen = comparison.includes(product.sku);
  return (
    <article className="product-card panel">
      <div className="card-picture">
        <ProductImage product={product} />
        <span className="sku">{product.sku}</span>
        <span className="stock-badge">
          {product.commercial.stock_quantity > 0 ? "Còn hàng" : "Hết hàng"}
        </span>
      </div>
      <h3>
        <Link to={"/san-pham/" + product.sku}>{productName(product)}</Link>
      </h3>
      <dl className="card-specs">
        <div>
          <dt>CPU:</dt>
          <dd>{product.hardware.cpu || "Chưa có dữ liệu"}</dd>
        </div>
        <div>
          <dt>Cấu hình:</dt>
          <dd>
            {unit(product.hardware.ram_gb, "GB RAM")} ·{" "}
            {storage(product.hardware.ssd_gb)} SSD
          </dd>
        </div>
        <div>
          <dt>Màn hình:</dt>
          <dd>{displaySpec(product.hardware)}</dd>
        </div>
      </dl>
      <div className="card-bottom">
        <strong className="price">{money(product.commercial.price_vnd)}</strong>
        <label className="check-label compare-check">
          <input
            type="checkbox"
            checked={chosen}
            disabled={!chosen && comparison.length >= 3}
            onChange={() => changeComparison(product.sku)}
          />
          <span>So sánh</span>
        </label>
      </div>
      <Link to={"/san-pham/" + product.sku} className="btn secondary full">
        Xem chi tiết
      </Link>
    </article>
  );
}
export function SpecSummary({ product }) {
  return (
    <>
      {product.hardware.cpu || "Chưa có dữ liệu"} ·{" "}
      {unit(product.hardware.ram_gb, "GB RAM")} ·{" "}
      {storage(product.hardware.ssd_gb)} SSD ·{" "}
      {unit(product.hardware.display?.diagonal_inches, "inch")}
    </>
  );
}
