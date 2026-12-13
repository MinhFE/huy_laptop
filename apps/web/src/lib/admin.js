import { useEffect, useRef, useState } from "react";
import { request } from "./services.js";
import { useStore } from "./store.jsx";
const write = (path, method, body) =>
  request(path, {
    method,
    headers: {
      "Content-Type": "application/json",
      "X-Requested-With": "HuyLaptop",
    },
    body: JSON.stringify(body),
  });
const query = (values) =>
  new URLSearchParams(
    Object.entries(values).filter(([, v]) => v !== "" && v != null),
  ).toString();
export const adminService = {
  products: (values, signal) =>
    request("/admin/products?" + query(values), { signal }),
  product: (sku, signal) =>
    request("/admin/products/" + encodeURIComponent(sku), { signal }),
  create: (body) => write("/admin/products", "POST", body),
  update: (sku, body) =>
    write("/admin/products/" + encodeURIComponent(sku), "PATCH", body),
  verifySource: (sku, body) =>
    write(
      "/admin/products/" + encodeURIComponent(sku) + "/source-review",
      "POST",
      body,
    ),
  reopenSource: (sku, body) =>
    write(
      "/admin/products/" + encodeURIComponent(sku) + "/source-review/reopen",
      "POST",
      body,
    ),
  status: (sku, version, active) =>
    write("/admin/products/" + encodeURIComponent(sku) + "/status", "PATCH", {
      version,
      active,
    }),
  remove: (sku, version) =>
    write("/admin/products/" + encodeURIComponent(sku), "DELETE", { version }),
  upload: (body) => write("/admin/media", "POST", body),
  orders: (values, signal) =>
    request("/admin/orders?" + query(values), { signal }),
  order: (id, signal) =>
    request("/admin/orders/" + encodeURIComponent(id), { signal }),
  transition: (id, status, reason) =>
    write("/admin/orders/" + encodeURIComponent(id) + "/status", "PATCH", {
      status,
      ...(reason ? { reason } : {}),
    }),
};
export function useAdminData(key, load) {
  const { account } = useStore(),
    owner = account?.id ?? "",
    requestKey = owner + ":" + key;
  const [state, setState] = useState({ key: "", data: null, error: "" }),
    [attempt, setAttempt] = useState(0);
  const loader = useRef(load);
  loader.current = load;
  useEffect(() => {
    const abort = new AbortController();
    setState({ key: requestKey, data: null, error: "" });
    loader
      .current(abort.signal)
      .then((data) => {
        if (!abort.signal.aborted)
          setState({ key: requestKey, data, error: "" });
      })
      .catch((e) => {
        if (!abort.signal.aborted)
          setState({ key: requestKey, data: null, error: e.message });
      });
    return () => abort.abort();
  }, [requestKey, attempt]);
  const current = state.key === requestKey;
  return {
    data: current ? state.data : null,
    error: current ? state.error : "",
    loading: !current || (!state.data && !state.error),
    retry: () => setAttempt((n) => n + 1),
    replace: (data) => setState({ key: requestKey, data, error: "" }),
  };
}
export function useAdminMutation() {
  const { runAdminMutation } = useStore(),
    lock = useRef(false),
    mounted = useRef(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const mutate = async (work) => {
    if (lock.current)
      throw new Error("Vui lòng chờ thao tác hiện tại hoàn tất.");
    lock.current = true;
    setBusy(true);
    try {
      const result = await runAdminMutation(work);
      if (!mounted.current)
        throw new DOMException("Trang đã thay đổi", "AbortError");
      return result;
    } finally {
      lock.current = false;
      if (mounted.current) setBusy(false);
    }
  };
  return { busy, mutate };
}
export const orderStatuses = {
  pending: "Chờ xác nhận",
  confirmed: "Đã xác nhận",
  shipping: "Đang giao",
  completed: "Hoàn tất",
  cancelled: "Đã hủy",
};
export const paymentStatuses = {
  paid: "Đã thanh toán",
  refunded: "Đã hoàn tiền",
};
export function adminDate(value) {
  const date = new Date(value),
    zone = { timeZone: "Asia/Ho_Chi_Minh" };
  return (
    new Intl.DateTimeFormat("vi-VN", {
      ...zone,
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    }).format(date) +
    " " +
    new Intl.DateTimeFormat("vi-VN", {
      ...zone,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(date)
  );
}
