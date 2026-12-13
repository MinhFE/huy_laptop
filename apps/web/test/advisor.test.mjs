import test from "node:test";
import assert from "node:assert/strict";
import { visibleResult } from "../src/lib/advisor.js";
test("recommendations disappear during edits or failures and return only for a confirmed current summary", () => {
  const result = { status: "ranked", items: [{ sku: "M1L008" }] };
  assert.equal(
    visibleResult(
      { result, chatStatus: "confirmed", pendingNeeds: null },
      false,
    ),
    result,
  );
  assert.equal(
    visibleResult(
      { result, chatStatus: "confirmed", pendingNeeds: null },
      true,
    ),
    null,
  );
  assert.equal(
    visibleResult(
      { result, chatStatus: "confirmed", pendingNeeds: null },
      false,
      true,
    ),
    null,
  );
  assert.equal(
    visibleResult(
      { result, chatStatus: "ok", pendingNeeds: { budgetVnd: 15000000 } },
      false,
    ),
    null,
  );
  assert.equal(
    visibleResult({ result, chatStatus: "unavailable" }, false),
    null,
  );
  assert.equal(visibleResult(null, false), null);
});
