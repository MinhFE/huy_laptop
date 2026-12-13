import { money, unit, storage, displaySpec } from "./format.js";

export function movePriceHandle(range, handle, value, ceiling) {
  const next = [...range];
  const bounded = Math.max(
    0,
    Math.min(ceiling, Math.round(value / 500000) * 500000),
  );
  next[handle] =
    handle === 0 ? Math.min(bounded, range[1]) : Math.max(bounded, range[0]);
  return next;
}

export function catalogQuery(filters, page = 1) {
  const query = new URLSearchParams();
  if (filters.search?.trim()) query.set("search", filters.search.trim());
  if (filters.brands?.length === 1) query.set("brand", filters.brands[0]);
  if (filters.brands?.length > 1) query.set("brands", filters.brands.join(","));
  if (filters.range?.[0] > 0) query.set("minPrice", String(filters.range[0]));
  if (filters.range && filters.range[1] < filters.ceiling)
    query.set("maxPrice", String(filters.range[1]));
  for (const key of ["ram", "ssd"])
    if (filters[key]) query.set(key, String(filters[key]));
  if (filters.inStock) query.set("inStock", "true");
  query.set("sort", filters.sort || "name");
  query.set("page", String(page));
  query.set("limit", "12");
  return query.toString();
}

export function filtersFromQuery(query, ceiling = 100000000) {
  const number = (key, fallback) =>
    /^\d+$/.test(query.get(key) || "") ? Number(query.get(key)) : fallback;
  const low = Math.min(ceiling, number("minPrice", 0));
  return {
    search: (query.get("search") || "").slice(0, 120),
    brands: (query.get("brands") || query.get("brand") || "")
      .split(",")
      .filter(Boolean),
    range: [low, Math.max(low, Math.min(ceiling, number("maxPrice", ceiling)))],
    ceiling,
    ram: query.get("ram") || "",
    ssd: query.get("ssd") || "",
    inStock: query.get("inStock") === "true",
    sort: ["name", "priceAsc", "priceDesc"].includes(query.get("sort"))
      ? query.get("sort")
      : "name",
  };
}

export function toggleComparison(skus, sku) {
  if (skus.includes(sku)) return skus.filter((value) => value !== sku);
  return skus.length < 3 ? [...skus, sku] : skus;
}

export function comparisonRows(products, differencesOnly = false) {
  const fields = [
    ["price", "Giá bán", (p) => p.commercial?.price_vnd, money],
    ["cpu", "Bộ vi xử lý (CPU)", (p) => p.hardware?.cpu],
    ["gpu", "Đồ họa (GPU)", (p) => p.hardware?.gpu],
    ["ram", "Bộ nhớ RAM", (p) => p.hardware?.ram_gb, (v) => unit(v, "GB")],
    [
      "ssd",
      "Ổ cứng lưu trữ",
      (p) => p.hardware?.ssd_gb,
      (v) => storage(v) + " SSD",
    ],
    [
      "display",
      "Màn hình",
      (p) =>
        Object.values(p.hardware?.display || {}).some(
          (value) => value != null && value !== "",
        )
          ? displaySpec(p.hardware)
          : null,
    ],
    [
      "weight",
      "Khối lượng",
      (p) => p.hardware?.weight_kg,
      (v) => unit(v, "kg"),
    ],
    [
      "stock",
      "Tình trạng kho",
      (p) => p.commercial?.stock_quantity,
      (v) => (v ? `Còn ${v} máy` : "Hết hàng"),
    ],
  ];
  return fields.flatMap(([key, label, get, format = String]) => {
    const raw = products.map(get);
    if (
      differencesOnly &&
      raw.length > 1 &&
      raw.every((v) => v != null && v === raw[0])
    )
      return [];
    return [
      {
        key,
        label,
        values: raw.map((v) => (v == null ? "Chưa có dữ liệu" : format(v))),
      },
    ];
  });
}

export function safeReturnPath(value) {
  return typeof value === "string" &&
    value.startsWith("/") &&
    !value.startsWith("//") &&
    !/[\\\r\n]/.test(value) &&
    !/^\/(dang-nhap|dang-ky)([/?#]|$)/.test(value)
    ? value
    : "/";
}
