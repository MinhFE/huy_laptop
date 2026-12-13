import { z } from "zod";
const integer = (min: number, max = Number.MAX_SAFE_INTEGER) =>
  z
    .string()
    .regex(/^\d+$/)
    .transform(Number)
    .pipe(z.number().int().min(min).max(max));
export const querySchema = z
  .object({
    search: z.string().trim().max(120).default(""),
    brand: z.string().trim().max(60).optional(),
    brands: z
      .string()
      .max(1200)
      .transform((v) =>
        v
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      )
      .pipe(z.array(z.string().min(1).max(60)).min(1).max(20))
      .optional(),
    minPrice: integer(0).optional(),
    maxPrice: integer(0).optional(),
    ram: integer(1, 1024).optional(),
    ssd: integer(1, 100000).optional(),
    inStock: z
      .enum(["true", "false"])
      .transform((v) => v === "true")
      .optional(),
    sort: z.enum(["name", "priceAsc", "priceDesc"]).default("name"),
    page: integer(1, 100000).default(1),
    limit: integer(1, 100).default(12),
  })
  .strict()
  .refine(
    (q) =>
      q.minPrice === undefined ||
      q.maxPrice === undefined ||
      q.minPrice <= q.maxPrice,
  );
export type CatalogQuery = z.infer<typeof querySchema>;
export function buildCatalogQuery(q: CatalogQuery) {
  const values: unknown[] = [];
  const bind = (v: unknown) => {
    values.push(v);
    return `$${values.length}`;
  };
  const where = ["active = true AND deleted = false"];
  if (q.search)
    where.push(
      `unaccent(lower(brand || ' ' || model)) LIKE unaccent(lower(${bind("%" + q.search.replace(/[\\%_]/g, "\\$&") + "%")}))`,
    );
  if (q.brands?.length)
    where.push(
      `lower(brand) = ANY(${bind(q.brands.map((b) => b.toLowerCase()))}::text[])`,
    );
  else if (q.brand) where.push(`lower(brand) = lower(${bind(q.brand)})`);
  if (q.minPrice !== undefined) where.push(`price_vnd >= ${bind(q.minPrice)}`);
  if (q.maxPrice !== undefined) where.push(`price_vnd <= ${bind(q.maxPrice)}`);
  if (q.ram !== undefined)
    where.push(`(document->'hardware'->>'ram_gb')::numeric >= ${bind(q.ram)}`);
  if (q.ssd !== undefined)
    where.push(`(document->'hardware'->>'ssd_gb')::numeric >= ${bind(q.ssd)}`);
  if (q.inStock) where.push("stock_quantity > 0");
  const order = {
    name: "model ASC, sku ASC",
    priceAsc: "price_vnd ASC, sku ASC",
    priceDesc: "price_vnd DESC, sku ASC",
  }[q.sort];
  const filter = where.join(" AND ");
  const countSql = `SELECT count(*)::int AS total FROM products WHERE ${filter}`;
  const countValues = [...values];
  const sql = `SELECT * FROM products WHERE ${filter} ORDER BY ${order} LIMIT ${bind(q.limit)} OFFSET ${bind((q.page - 1) * q.limit)}`;
  return { sql, values, countSql, countValues };
}
