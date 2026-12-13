import React from "react";
import AdminLayout from "../../components/admin/Layout.jsx";
import {
  AdminHeading,
  AdminLoad,
  Pagination,
  StatusBadge,
} from "../../components/admin/Shared.jsx";
import { Icon } from "../../components/UI.jsx";
import { Link, useNavigation } from "../../lib/navigation.jsx";
import {
  adminService,
  useAdminData,
  adminDate,
  orderStatuses,
  paymentStatuses,
} from "../../lib/admin.js";
import { money } from "../../lib/format.js";
export default function AdminOrders() {
  const { query, navigate } = useNavigation(),
    filters = {
      search: query.get("search") || "",
      status: query.get("status") || "all",
      payment: query.get("payment") || "all",
      from: query.get("from") || "",
      to: query.get("to") || "",
      page: Math.max(1, Number(query.get("page")) || 1),
      limit: 5,
    };
  const state = useAdminData("orders:" + JSON.stringify(filters), (signal) =>
    adminService.orders(filters, signal),
  );
  const change = (key, value) => {
    const next = { ...filters, [key]: value, page: key === "page" ? value : 1 };
    delete next.limit;
    navigate("/quan-tri/don-hang?" + new URLSearchParams(next), {
      replace: key !== "page",
    });
  };
  return (
    <AdminLayout title="Đơn hàng" section="orders">
      <AdminHeading
        title="Đơn hàng"
        subtitle="Theo dõi và xử lý đơn mua hàng"
      />
      <div className="panel admin-order-filters">
        <div className="admin-order-filter-top">
          <div className="admin-search">
            <Icon name="search" />
            <input
              aria-label="Tìm đơn hàng"
              maxLength={120}
              placeholder="Tìm theo mã đơn hoặc khách hàng…"
              value={filters.search}
              onChange={(e) => change("search", e.target.value)}
            />
          </div>
          <select
            aria-label="Trạng thái đơn"
            value={filters.status}
            onChange={(e) => change("status", e.target.value)}
          >
            <option value="all">Trạng thái đơn: Tất cả</option>
            {Object.entries(orderStatuses).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
          <select
            aria-label="Thanh toán"
            value={filters.payment}
            onChange={(e) => change("payment", e.target.value)}
          >
            <option value="all">Thanh toán: Tất cả</option>
            {Object.entries(paymentStatuses).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </div>
        <div className="admin-date-filters">
          <label>
            Từ ngày
            <input
              type="date"
              value={filters.from}
              onChange={(e) => change("from", e.target.value)}
            />
          </label>
          <label>
            Đến ngày
            <input
              type="date"
              value={filters.to}
              onChange={(e) => change("to", e.target.value)}
            />
          </label>
        </div>
      </div>
      {!state.data ? (
        <AdminLoad state={state} />
      ) : (
        <section className="panel admin-table-panel">
          <div className="admin-table-scroll">
            <table className="admin-table orders-table">
              <thead>
                <tr>
                  <th>Mã đơn / Ngày đặt</th>
                  <th>Khách hàng</th>
                  <th className="numeric">Tổng tiền</th>
                  <th>Trạng thái đơn</th>
                  <th>Thanh toán</th>
                  <th className="numeric">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {state.data.items.map((o) => (
                  <tr key={o.id}>
                    <td>
                      <strong className="order-id">{o.id}</strong>
                      <small>{adminDate(o.createdAt)}</small>
                    </td>
                    <td>{o.recipient.name}</td>
                    <td className="numeric">
                      <strong>{money(o.total)}</strong>
                    </td>
                    <td>
                      <StatusBadge status={o.status} />
                    </td>
                    <td>
                      <StatusBadge status={o.payment} payment />
                    </td>
                    <td className="numeric">
                      <Link
                        className="btn secondary"
                        to={"/quan-tri/don-hang/" + o.id}
                      >
                        Xem chi tiết
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!state.data.items.length && (
            <div className="admin-empty">
              <h2>Không tìm thấy đơn hàng</h2>
              <p className="muted">Thử thay đổi bộ lọc để tìm đơn hàng.</p>
            </div>
          )}
          <Pagination
            {...state.data}
            noun="đơn hàng"
            onPage={(page) => change("page", page)}
          />
        </section>
      )}
    </AdminLayout>
  );
}
