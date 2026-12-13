import React, { useEffect, useState } from "react";
import Layout from "../components/Layout.jsx";
import PriceRange from "../components/PriceRange.jsx";
import { Alert, Empty, Icon, Loading } from "../components/UI.jsx";
import { ProductCard } from "../components/ProductUI.jsx";
import { Link, useNavigation } from "../lib/navigation.jsx";
import { catalogQuery, filtersFromQuery } from "../lib/catalog.js";
import { useStore } from "../lib/store.jsx";

export default function Catalog() {
  const { query, navigate } = useNavigation();
  const { service, ready, comparison } = useStore();
  const [ceiling, setCeiling] = useState(100000000);
  const applied = filtersFromQuery(query, ceiling);
  const page = Math.max(1, Math.min(100000, Number(query.get("page")) || 1));
  const [state, setState] = useState({ data: null, loading: true, error: "" });
  const [attempt, setAttempt] = useState(0),
    [filtersOpen, setFiltersOpen] = useState(false);
  const requestQuery = catalogQuery(applied, page);
  useEffect(() => {
    if (!ready) return;
    const abort = new AbortController();
    service
      .listProducts("sort=priceDesc&limit=1", abort.signal)
      .then((data) => {
        if (!abort.signal.aborted)
          setCeiling(
            Math.max(
              100000000,
              Math.ceil((data.items[0]?.commercial.price_vnd || 0) / 10000000) *
                10000000,
            ),
          );
      })
      .catch(() => {});
    return () => abort.abort();
  }, [service, ready]);
  useEffect(() => {
    if (!ready) return;
    const abort = new AbortController();
    setState({ data: null, loading: true, error: "" });
    service
      .listProducts(requestQuery, abort.signal)
      .then((data) => {
        if (!abort.signal.aborted)
          setState({ data, loading: false, error: "" });
      })
      .catch((error) => {
        if (!abort.signal.aborted)
          setState({ data: null, loading: false, error: error.message });
      });
    return () => abort.abort();
  }, [service, ready, requestQuery, attempt]);
  const update = (key, value) =>
    navigate("/?" + catalogQuery({ ...applied, [key]: value }, 1), {
      replace: key === "range",
    });
  const reset = () => navigate("/");
  return (
    <Layout active="laptop" title="Laptop">
      <section className="catalog-intro">
        <div className="container">
          <div>
            <h1>Chọn laptop phù hợp với bạn.</h1>
            <p>Tìm theo ngân sách, xem cấu hình và so sánh trước khi chọn.</p>
          </div>
          <Link to="/tu-van" className="btn secondary">
            <Icon name="chat" />
            Tư vấn chọn máy
          </Link>
        </div>
      </section>
      <main id="main" className="container catalog-main">
        <button
          className="btn secondary mobile-filter"
          aria-expanded={filtersOpen}
          onClick={() => setFiltersOpen(!filtersOpen)}
        >
          <Icon name="tune" />
          Bộ lọc
        </button>
        <div className="catalog-layout">
          <form
            className={"filters panel " + (filtersOpen ? "filters-open" : "")}
            onSubmit={(event) => event.preventDefault()}
            aria-label="Bộ lọc laptop"
          >
            <div className="filter-heading">
              <h2>Bộ lọc</h2>
              <button type="button" className="text-button" onClick={reset}>
                Xóa lọc
              </button>
            </div>
            <fieldset>
              <legend>Hãng sản xuất</legend>
              {["ASUS", "Lenovo", "Acer", "Razer"].map((brand) => (
                <label key={brand} className="check-label">
                  <input
                    type="checkbox"
                    checked={applied.brands.includes(brand)}
                    onChange={() =>
                      update(
                        "brands",
                        applied.brands.includes(brand)
                          ? applied.brands.filter((x) => x !== brand)
                          : [...applied.brands, brand],
                      )
                    }
                  />
                  {brand}
                </label>
              ))}
            </fieldset>
            <fieldset>
              <legend>Khoảng giá</legend>
              <PriceRange
                value={applied.range}
                ceiling={ceiling}
                onChange={(value) => update("range", value)}
              />
            </fieldset>
            <fieldset>
              <legend>RAM tối thiểu</legend>
              {[8, 16, 32, 64].map((n) => (
                <label className="check-label" key={n}>
                  <input
                    type="radio"
                    name="ram"
                    checked={applied.ram === String(n)}
                    onChange={() => update("ram", String(n))}
                  />
                  {n} GB
                </label>
              ))}
            </fieldset>
            <fieldset>
              <legend>SSD tối thiểu</legend>
              {[
                [512, "512 GB"],
                [1000, "1 TB"],
                [2000, "2 TB"],
              ].map(([n, label]) => (
                <label className="check-label" key={n}>
                  <input
                    type="radio"
                    name="ssd"
                    checked={applied.ssd === String(n)}
                    onChange={() => update("ssd", String(n))}
                  />
                  {label}
                </label>
              ))}
            </fieldset>
            <label className="check-label stock-filter">
              <input
                type="checkbox"
                checked={applied.inStock}
                onChange={(event) => update("inStock", event.target.checked)}
              />
              Chỉ còn hàng
            </label>
          </form>
          <section
            className="catalog-results"
            aria-label="Danh sách laptop"
            aria-busy={state.loading}
          >
            <div className="catalog-toolbar">
              <h2>
                Laptop{" "}
                <span>
                  · {state.data ? state.data.total + " sản phẩm" : "Danh mục"}
                </span>
              </h2>
              <label>
                Sắp xếp:{" "}
                <select
                  aria-label="Sắp xếp"
                  value={applied.sort}
                  onChange={(event) =>
                    navigate(
                      "/?" +
                        catalogQuery(
                          { ...applied, sort: event.target.value },
                          1,
                        ),
                    )
                  }
                >
                  <option value="name">Theo tên</option>
                  <option value="priceAsc">Giá tăng dần</option>
                  <option value="priceDesc">Giá giảm dần</option>
                </select>
              </label>
            </div>
            {comparison.length > 0 && (
              <div className="comparison-selection">
                <span>Đã chọn {comparison.length}/3 laptop</span>
                <Link to="/so-sanh">
                  Xem so sánh <Icon name="arrow" size={16} />
                </Link>
              </div>
            )}
            {state.loading && <Loading label="Đang tải danh mục…" />}
            {state.error && (
              <Alert retry={() => setAttempt((x) => x + 1)}>
                {state.error}
              </Alert>
            )}
            {state.data?.items.length === 0 && (
              <Empty title="Không tìm thấy laptop phù hợp">
                Hãy thử thay đổi khoảng giá hoặc xóa bớt bộ lọc.
              </Empty>
            )}
            <div className="product-grid">
              {state.data?.items.map((product) => (
                <ProductCard key={product.sku} product={product} />
              ))}
            </div>
            {state.data && state.data.total > 0 && (
              <nav aria-label="Phân trang" className="pagination">
                <span>
                  Trang {page} /{" "}
                  {Math.max(1, Math.ceil(state.data.total / state.data.limit))}
                </span>
                <div className="row">
                  <button
                    className="btn secondary pagination-button"
                    aria-label="Trang trước"
                    title="Trang trước"
                    disabled={page <= 1}
                    onClick={() =>
                      navigate("/?" + catalogQuery(applied, page - 1))
                    }
                  >
                    <Icon name="chevronLeft" />
                  </button>
                  <button
                    className="btn secondary pagination-button"
                    aria-label="Trang sau"
                    title="Trang sau"
                    disabled={page * state.data.limit >= state.data.total}
                    onClick={() =>
                      navigate("/?" + catalogQuery(applied, page + 1))
                    }
                  >
                    <Icon name="chevron" />
                  </button>
                </div>
              </nav>
            )}
          </section>
        </div>
      </main>
    </Layout>
  );
}
