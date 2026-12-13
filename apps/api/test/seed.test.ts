import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateDataset } from "../src/database/seed";
const raw = JSON.parse(readFileSync("../../data/m1/laptops.json", "utf8"));
test("accepts 30 sourced candidates and preserves unknown GPU metadata", () => {
  const data = validateDataset(raw);
  assert.equal(data.products.length, 30);
  assert.equal(data.products[0].benchmarks.gpu.version, null);
  assert.equal(data.products[0].quality.m1_data_acceptance, "pending");
});
test("rejects duplicate SKU, invalid stock and missing source before insertion", () => {
  const duplicate = structuredClone(raw);
  duplicate.products[1].sku = duplicate.products[0].sku;
  assert.throws(() => validateDataset(duplicate));
  const stock = structuredClone(raw);
  stock.products[0].commercial.stock_quantity = -1;
  assert.throws(() => validateDataset(stock));
  const source = structuredClone(raw);
  source.products[0].provenance.review_source_id = "MISSING";
  assert.throws(() => validateDataset(source));
});
