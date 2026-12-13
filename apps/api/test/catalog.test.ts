import { test } from "node:test";
import assert from "node:assert/strict";
import { querySchema, buildCatalogQuery } from "../src/catalog/query";

test("multiple checked brands use one bound array and retain the other filters", () => {
  const parsed = querySchema.parse({
    brands: "ASUS,Lenovo",
    minPrice: "15000000",
    maxPrice: "30000000",
  });
  const query = buildCatalogQuery(parsed);
  assert.ok(query.sql.includes("lower(brand) = ANY("));
  assert.deepEqual(query.values[0], ["asus", "lenovo"]);
  assert.equal(query.values[1], 15000000);
  assert.equal(querySchema.safeParse({ brands: ",," }).success, false);
});

test("rejects fractional, negative, empty and unknown query inputs", () => {
  for (const input of [
    { page: "0" },
    { page: "1.5" },
    { minPrice: "-1" },
    { maxPrice: "" },
    { inStock: "yes" },
    { sort: "price; DROP TABLE products" },
    { extra: "x" },
    { minPrice: "20", maxPrice: "10" },
  ]) {
    assert.equal(
      querySchema.safeParse(input).success,
      false,
      JSON.stringify(input),
    );
  }
});
test("normalizes valid filters and bounds page size", () => {
  const q = querySchema.parse({ page: "2", limit: "12", inStock: "true" });
  assert.equal(q.page, 2);
  assert.equal(q.limit, 12);
  assert.equal(q.inStock, true);
  assert.equal(querySchema.safeParse({ limit: "101" }).success, false);
});
test("binds search as literal text and keeps stable ordering", () => {
  const q = buildCatalogQuery(
    querySchema.parse({
      search: "x%' OR 1=1 --",
      sort: "priceAsc",
      page: "2",
      limit: "12",
    }),
  );
  assert.ok(!q.sql.includes("OR 1=1"));
  assert.ok(q.sql.includes("price_vnd ASC, sku ASC"));
  assert.ok(q.sql.includes("active = true AND deleted = false"));
  assert.equal(q.values.at(-1), 12);
  assert.equal(q.values[0], "%x\\%' OR 1=1 --%");
});
