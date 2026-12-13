const key = (id) => "huy-laptop-checkout:" + id;
export function readPendingCheckout(id) {
  try {
    const raw = sessionStorage.getItem(key(id));
    if (!raw) return null;
    const body = JSON.parse(raw);
    if (
      !body ||
      typeof body.requestId !== "string" ||
      !body.recipient ||
      !Array.isArray(body.items) ||
      !Number.isInteger(body.cartVersion)
    )
      throw new Error();
    return body;
  } catch {
    throw new Error(
      "Không đọc được trạng thái đặt hàng trước đó. Vui lòng kiểm tra dữ liệu lưu trữ của trình duyệt.",
    );
  }
}
export function savePendingCheckout(id, body) {
  try {
    sessionStorage.setItem(key(id), JSON.stringify(body));
  } catch {
    throw new Error(
      "Không lưu được trạng thái đặt hàng. Vui lòng cho phép lưu trữ phiên trong trình duyệt rồi thử lại.",
    );
  }
}
export function clearPendingCheckout(id) {
  try {
    sessionStorage.removeItem(key(id));
  } catch {}
}
export const isDefinitiveCheckoutError = (error) =>
  error.status >= 400 &&
  error.status < 500 &&
  ![401, 408, 429].includes(error.status);
