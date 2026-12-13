export async function request(path, { signal, ...options } = {}) {
  let response;
  try {
    response = await fetch("/api" + path, {
      credentials: "same-origin",
      signal,
      ...options,
    });
  } catch (error) {
    if (error.name === "AbortError") throw error;
    throw new Error("Không thể kết nối. Vui lòng thử lại.");
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const message =
      response.status === 404 && path.startsWith("/products/")
        ? "Sản phẩm không còn bán hoặc không tồn tại."
        : typeof body?.message === "string"
          ? body.message
          : "Chưa tải được dữ liệu. Vui lòng thử lại.";
    const error = new Error(message);
    error.status = response.status;
    error.code = body?.code;
    error.cart = body?.cart;
    throw error;
  }
  return response.json();
}
export const productService = {
  listProducts: (query, signal) => request("/products?" + query, { signal }),
  getProduct: (sku, signal) =>
    request("/products/" + encodeURIComponent(sku), { signal }),
};
const mutation = (path, method, body) =>
  request(path, {
    method,
    headers: {
      "Content-Type": "application/json",
      "X-Requested-With": "HuyLaptop",
    },
    body: JSON.stringify(body),
  });
export const accountService = {
  session: (signal) => request("/auth/session", { signal, cache: "no-store" }),
  login: ({ email, password }) =>
    mutation("/auth/login", "POST", { email, password }),
  register: ({ name, email, password }) =>
    mutation("/auth/register", "POST", { name, email, password }),
  logout: () => mutation("/auth/logout", "POST", {}),
  saveProfile: ({ name, phone, address }) =>
    mutation("/account/profile", "PATCH", { name, phone, address }),
};
export const commerceService = {
  cart: (signal) => request("/cart", { signal, cache: "no-store" }),
  orders: (signal) => request("/orders", { signal, cache: "no-store" }),
  add: (sku, quantity) => mutation("/cart/items", "POST", { sku, quantity }),
  setQuantity: (sku, quantity) =>
    mutation("/cart/items/" + encodeURIComponent(sku), "PATCH", { quantity }),
  remove: (sku) =>
    mutation("/cart/items/" + encodeURIComponent(sku), "DELETE", {}),
  checkout: (body) => mutation("/orders", "POST", body),
  cancel: (id) =>
    mutation("/orders/" + encodeURIComponent(id) + "/cancel", "POST", {}),
};
export const unavailable = async () => {
  throw new Error("Chức năng này chưa sẵn sàng. Vui lòng thử lại sau.");
};
export const advisorService = {
  session: (signal) =>
    request("/advisor/session", { signal, cache: "no-store" }),
  start: (reset) => mutation("/advisor/session", "POST", { reset }),
  confirm: (body) => mutation("/advisor/needs", "POST", body),
  send: (body) => mutation("/advisor/messages", "POST", body),
};
