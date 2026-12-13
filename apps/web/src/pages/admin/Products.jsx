import React, { useRef, useState } from "react";
import AdminLayout from "../../components/admin/Layout.jsx";
import Modal from "../../components/admin/Modal.jsx";
import {
  AdminHeading,
  AdminLoad,
  DataBadge,
  Feedback,
  Pagination,
} from "../../components/admin/Shared.jsx";
import { Icon } from "../../components/UI.jsx";
import { ProductImage } from "../../components/ProductUI.jsx";
import { Link, useNavigation } from "../../lib/navigation.jsx";
import {
  adminService,
  useAdminData,
  useAdminMutation,
} from "../../lib/admin.js";
import { money, productName } from "../../lib/format.js";
export default function AdminProducts() {
  const { query, navigate } = useNavigation(),
    filters = {
      search: query.get("search") || "",
      brand: query.get("brand") || "",
      status: query.get("status") || "all",
      data: query.get("data") || "all",
      page: Math.max(1, Number(query.get("page")) || 1),
      limit: 4,
    };
  const state = useAdminData("products:" + JSON.stringify(filters), (signal) =>
      adminService.products(filters, signal),
    ),
    { busy, mutate } = useAdminMutation();
  const [selected, setSelected] = useState(null),
    [error, setError] = useState(""),
    [conflict, setConflict] = useState(false);
  const returnFocusRef = useRef();
  const change = (key, value) => {
    const next = { ...filters, [key]: value, page: key === "page" ? value : 1 };
    delete next.limit;
    navigate("/quan-tri/san-pham?" + new URLSearchParams(next), {
      replace: key !== "page",
    });
    setError("");
  };
  const act = async (work) => {
    setError("");
    setConflict(false);
    try {
      await mutate(work);
      setSelected(null);
      state.retry();
    } catch (e) {
      if (e.name === "AbortError") return;
      setError(e.message);
      setConflict(e.status === 409);
    }
  };
  const reload = () => {
    setError("");
    setConflict(false);
    setSelected(null);
    state.retry();
  };
  return (
    <AdminLayout title="Sản phẩm">
      <AdminHeading
        title="Sản phẩm"
        subtitle="Quản lý cấu hình, giá và tồn kho"
      >
        <Link className="btn" to="/quan-tri/san-pham/them">
          <Icon name="plus" />
          Thêm sản phẩm
        </Link>
      </AdminHeading>
      <div className="admin-filters panel">
        <div className="admin-search">
          <Icon name="search" />
          <input
            aria-label="Tìm sản phẩm"
            value={filters.search}
            onChange={(e) => change("search", e.target.value)}
            placeholder="Tên sản phẩm hoặc SKU…"
            maxLength={120}
          />
        </div>
        <select
          aria-label="Hãng"
          value={filters.brand}
          onChange={(e) => change("brand", e.target.value)}
        >
          <option value="">Hãng: Tất cả</option>
          {(state.data?.brands ?? (filters.brand ? [filters.brand] : [])).map(
            (b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ),
          )}
        </select>
        <select
          aria-label="Trạng thái bán"
          value={filters.status}
          onChange={(e) => change("status", e.target.value)}
        >
          <option value="all">Trạng thái: Tất cả</option>
          <option value="active">Đang bán</option>
          <option value="inactive">Ngừng bán</option>
        </select>
        <select
          aria-label="Dữ liệu tư vấn"
          value={filters.data}
          onChange={(e) => change("data", e.target.value)}
        >
          <option value="all">Dữ liệu tư vấn: Tất cả</option>
          <option value="missing">Chưa có dữ liệu</option>
          <option value="pending">Cần kiểm tra nguồn</option>
          <option value="verified">Đã kiểm tra nguồn</option>
        </select>
      </div>
      {!selected && (
        <Feedback error={error} conflict={conflict} onReload={reload} />
      )}
      {!state.data ? (
        <AdminLoad state={state} />
      ) : (
        <section className="panel admin-table-panel">
          <div className="admin-table-scroll">
            <table className="admin-table products-table">
              <thead>
                <tr>
                  <th>Sản phẩm</th>
                  <th className="numeric">Giá</th>
                  <th className="numeric">Tồn kho</th>
                  <th>Trạng thái</th>
                  <th>Dữ liệu tư vấn</th>
                  <th className="numeric">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {state.data.items.map((p) => (
                  <tr key={p.sku}>
                    <td>
                      <div className="admin-product-cell">
                        <ProductImage product={p} variant="admin-thumb" />
                        <div>
                          <Link
                            className="admin-product-name"
                            to={"/quan-tri/san-pham/" + p.sku + "/sua"}
                          >
                            <strong>{productName(p)}</strong>
                          </Link>
                          <small>
                            {p.brand} · SKU: {p.sku}
                          </small>
                        </div>
                      </div>
                    </td>
                    <td className="numeric">{money(p.commercial.price_vnd)}</td>
                    <td className="numeric">{p.commercial.stock_quantity}</td>
                    <td>
                      <span
                        className={
                          "admin-badge " +
                          (p.commercial.is_active ? "completed" : "neutral")
                        }
                      >
                        {p.commercial.is_active ? "Đang bán" : "Ngừng bán"}
                      </span>
                    </td>
                    <td>
                      <DataBadge status={p.dataStatus} />
                    </td>
                    <td>
                      <div className="row admin-row-actions">
                        <details className="admin-menu">
                          <summary
                            className="icon-button"
                            role="button"
                            aria-label={"Thao tác cho " + p.sku}
                          >
                            ⋮
                          </summary>
                          <div>
                            <Link to={"/quan-tri/san-pham/" + p.sku + "/sua"}>
                              Chỉnh sửa
                            </Link>
                            <button
                              disabled={busy}
                              onClick={(e) => {
                                e.currentTarget
                                  .closest("details")
                                  .removeAttribute("open");
                                act(() =>
                                  adminService.status(
                                    p.sku,
                                    p.record_version,
                                    !p.commercial.is_active,
                                  ),
                                );
                              }}
                            >
                              {p.commercial.is_active
                                ? "Ngừng bán"
                                : "Bán trở lại"}
                            </button>
                            <button
                              className="danger"
                              disabled={busy}
                              onClick={(e) => {
                                e.currentTarget
                                  .closest("details")
                                  .removeAttribute("open");
                                returnFocusRef.current = e.currentTarget
                                  .closest("details")
                                  .querySelector("summary");
                                setSelected(p);
                                setError("");
                                setConflict(false);
                              }}
                            >
                              Xóa
                            </button>
                          </div>
                        </details>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!state.data.items.length && (
            <div className="admin-empty">
              <h2>Không tìm thấy sản phẩm</h2>
              <p className="muted">
                Thử thay đổi bộ lọc hoặc thêm sản phẩm mới.
              </p>
            </div>
          )}
          <Pagination {...state.data} onPage={(page) => change("page", page)} />
        </section>
      )}
      {selected && (
        <Modal
          returnFocusRef={returnFocusRef}
          title="Xóa sản phẩm?"
          onClose={() => setSelected(null)}
          busy={busy}
        >
          <div className="admin-modal-copy">
            <strong>{productName(selected)}</strong>
            <small className="muted">SKU: {selected.sku}</small>
            <p>
              Sản phẩm sẽ không còn hiển thị tại cửa hàng. Các đơn hàng đã có
              vẫn được giữ.
            </p>
          </div>
          <Feedback error={error} conflict={conflict} onReload={reload} />
          <div className="admin-modal-actions">
            <button
              className="btn secondary"
              onClick={() => setSelected(null)}
              disabled={busy}
            >
              Hủy bỏ
            </button>
            <button
              className="btn destructive"
              disabled={busy || conflict}
              onClick={() =>
                act(() =>
                  adminService.remove(selected.sku, selected.record_version),
                )
              }
            >
              {busy ? "Đang xóa…" : "Xóa sản phẩm"}
            </button>
          </div>
        </Modal>
      )}
    </AdminLayout>
  );
}
