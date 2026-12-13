import { test } from "node:test";
import assert from "node:assert/strict";
import {
  catalogQuery,
  movePriceHandle,
  toggleComparison,
  comparisonRows,
  safeReturnPath,
} from "../src/lib/catalog.js";

test("price handles cannot cross, accept equal values, and clamp at the domain edges", () => {
  assert.deepEqual(
    movePriceHandle([15000000, 30000000], 0, 40000000, 100000000),
    [30000000, 30000000],
  );
  assert.deepEqual(
    movePriceHandle([15000000, 30000000], 1, -1, 100000000),
    [15000000, 15000000],
  );
  assert.deepEqual(
    movePriceHandle([0, 30000000], 1, 200000000, 100000000),
    [0, 100000000],
  );
});
test("reset range does not exclude expensive products and applied filters use integer VND", () => {
  assert.equal(
    catalogQuery(
      {
        search: "",
        brands: [],
        range: [0, 100000000],
        ceiling: 100000000,
        ram: "",
        ssd: "",
        inStock: false,
        sort: "name",
      },
      1,
    ),
    "sort=name&page=1&limit=12",
  );
  const query = new URLSearchParams(
    catalogQuery(
      {
        brands: ["ASUS", "Lenovo"],
        range: [15000000, 30000000],
        ceiling: 100000000,
        sort: "priceAsc",
      },
      1,
    ),
  );
  assert.equal(query.get("minPrice"), "15000000");
  assert.equal(query.get("maxPrice"), "30000000");
  assert.equal(query.get("brands"), "ASUS,Lenovo");
  assert.equal(query.get("page"), "1");
});
test("comparison selection is unique, removes existing choices and caps at three", () => {
  assert.deepEqual(toggleComparison(["A", "B"], "A"), ["B"]);
  assert.deepEqual(toggleComparison(["A", "B"], "C"), ["A", "B", "C"]);
  assert.deepEqual(toggleComparison(["A", "B", "C"], "D"), ["A", "B", "C"]);
});
test("differences never turn missing specs into zero or hide unknown comparisons", () => {
  const products = [
    { hardware: { ram_gb: null, ssd_gb: 1000 }, commercial: {} },
    { hardware: { ram_gb: 16, ssd_gb: 1000 }, commercial: {} },
  ];
  const rows = comparisonRows(products, true);
  assert.deepEqual(rows.find((x) => x.key === "ram").values, [
    "Chưa có dữ liệu",
    "16 GB",
  ]);
  assert.equal(
    rows.some((x) => x.key === "ssd"),
    false,
  );
});
test("partial display specifications retain known resolution and refresh rate", () => {
  const rows = comparisonRows([
    {
      hardware: {
        display: {
          diagonal_inches: null,
          resolution_px: "1920x1080",
          refresh_hz: 60,
        },
      },
      commercial: {},
    },
  ]);
  assert.match(
    rows.find((row) => row.key === "display").values[0],
    /1920x1080.*60 Hz/,
  );
});
test("post-login return cannot leave this application", () => {
  for (const unsafe of [
    "https://evil.test",
    "//evil.test",
    "/\\evil.test",
    "javascript:alert(1)",
    "/dang-nhap",
    "/dang-ky",
  ])
    assert.equal(safeReturnPath(unsafe), "/");
  assert.equal(safeReturnPath("/san-pham/M1L001"), "/san-pham/M1L001");
});
