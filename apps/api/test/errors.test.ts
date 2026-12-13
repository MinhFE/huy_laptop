import { test } from "node:test";
import assert from "node:assert/strict";
import { importError } from "../src/database/errors";
import { validateDataset } from "../src/database/seed";
import { readFileSync } from "node:fs";
test("reports invalid dataset field while hiding unknown connection errors", () => {
  const raw = JSON.parse(readFileSync("../../data/m1/laptops.json", "utf8"));
  raw.products[0].commercial.stock_quantity = -1;
  try {
    validateDataset(raw);
    assert.fail("must reject");
  } catch (e) {
    assert.match(importError(e), /products\.0\.commercial\.stock_quantity/);
  }
  assert.ok(
    !importError(Error("postgres://user:secret@host")).includes("secret"),
  );
});
