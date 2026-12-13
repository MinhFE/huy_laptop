// Test-harness safeguards; not part of the shipped application.
import assert from "node:assert/strict";
export function localConnectionString(raw: string, password?: string) {
  const url = new URL(raw);
  assert.ok(
    ["postgres:", "postgresql:"].includes(url.protocol),
    "Require PostgreSQL URL",
  );
  assert.ok(
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname),
    "Only local PostgreSQL",
  );
  assert.equal(
    url.search,
    "",
    "URL parameters are not allowed in the isolated acceptance runner",
  );
  if (!url.password && password) url.password = password;
  return url.toString();
}
export async function assertPrivateSchema(client: any, schema: string) {
  assert.match(schema, /^acceptance_[a-f0-9]{32}$/);
  // pg returns name[] as a raw string; text[] uses its registered array parser.
  const row = (
    await client.query(
      "SELECT current_schema()::text AS schema,current_schemas(false)::text[] AS schemas",
    )
  ).rows[0];
  assert.deepEqual(
    row,
    { schema, schemas: [schema] },
    "Connection must resolve only the private schema",
  );
}
export async function finishCleanup(
  steps: { name: string; run: () => unknown | Promise<unknown> }[],
  record: (name: string, ok: boolean) => void,
) {
  const errors: unknown[] = [];
  for (const step of steps) {
    try {
      await step.run();
      record(step.name, true);
    } catch (error) {
      errors.push(error);
      record(step.name, false);
    }
  }
  if (errors.length)
    throw new AggregateError(errors, "Acceptance cleanup failed");
}
export function assertOrderAccounting(
  rows: any[],
  owners: Map<string, string>,
) {
  assert.equal(rows.length, owners.size);
  assert.equal(new Set(rows.map((r) => r.id)).size, owners.size);
  for (const row of rows) {
    assert.ok(owners.has(row.id));
    assert.equal(row.user_id, owners.get(row.id));
    assert.equal(row.total, 15000000);
    assert.equal(row.status, "cancelled");
    assert.deepEqual(row.payments, [{ amount: 15000000, status: "refunded" }]);
    assert.deepEqual(row.items, [
      { sku: "FIXTURE", quantity: 1, unitPrice: 15000000 },
    ]);
    assert.deepEqual(row.movements, [
      { kind: "restock", sku: "FIXTURE", quantity: 1 },
      { kind: "sale", sku: "FIXTURE", quantity: 1 },
    ]);
  }
}
