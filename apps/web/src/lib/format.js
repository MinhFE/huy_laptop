export const money = (value) =>
  value == null
    ? "Chưa có dữ liệu"
    : new Intl.NumberFormat("vi-VN").format(value) + " ₫";
export const unit = (value, suffix) =>
  value == null ? "Chưa có dữ liệu" : `${value} ${suffix}`;
export const storage = (value) =>
  value == null
    ? "Chưa có dữ liệu"
    : value >= 1000
      ? `${value / 1000} TB`
      : `${value} GB`;
export const productName = (product) =>
  [product?.brand, product?.model].filter(Boolean).join(" ");
export const displaySpec = (hardware) =>
  [
    unit(hardware?.display?.diagonal_inches, "inch"),
    hardware?.display?.resolution_px,
    hardware?.display?.refresh_hz == null
      ? null
      : unit(hardware.display.refresh_hz, "Hz"),
  ]
    .filter(Boolean)
    .join(" · ");
export const dateTime = (value) => {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(new Date(value))
      .map(({ type, value }) => [type, value]),
  );
  return `${parts.day}/${parts.month}/${parts.year} ${parts.hour}:${parts.minute}`;
};
export const cartTotal = (items) =>
  items.reduce(
    (total, item) => total + item.product.commercial.price_vnd * item.quantity,
    0,
  );
export const itemCount = (items) =>
  items.reduce((total, item) => total + item.quantity, 0);
