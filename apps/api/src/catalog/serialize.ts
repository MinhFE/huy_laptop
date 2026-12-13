export function serializeProduct(row: Record<string, any>) {
  return {
    ...row.document,
    sku: row.sku,
    brand: row.brand,
    model: row.model,
    record_version: row.record_version,
    commercial: {
      ...row.document.commercial,
      price_vnd: Number(row.price_vnd),
      stock_quantity: row.stock_quantity,
      is_active: row.active,
      is_deleted: row.deleted,
    },
  };
}
