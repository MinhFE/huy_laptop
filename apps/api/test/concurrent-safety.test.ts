import test from "node:test";
import assert from "node:assert/strict";
import {
  localConnectionString,
  assertPrivateSchema,
  finishCleanup,
  assertOrderAccounting,
} from "./helpers/acceptance-safety";

test("acceptance DB configuration rejects URL overrides before connecting", () => {
  assert.throws(() =>
    localConnectionString(
      "postgresql://test@127.0.0.1/test?options=-c%20search_path%3Dpublic",
    ),
  );
  assert.throws(() =>
    localConnectionString(
      "postgresql://test@127.0.0.1/test?host=remote.example",
    ),
  );
  assert.throws(() =>
    localConnectionString("postgresql://test@remote.example/test"),
  );
  assert.equal(
    new URL(
      localConnectionString("postgresql://test@127.0.0.1/test", "test-pass"),
    ).password,
    "test-pass",
  );
});

test("every new acceptance connection must resolve only its private schema", async () => {
  const schema = "acceptance_" + "a".repeat(32);
  const client = (row: any) => ({ query: async () => ({ rows: [row] }) });
  await assert.rejects(() =>
    assertPrivateSchema(
      client({ schema: "public", schemas: ["public"] }),
      schema,
    ),
  );
  await assert.rejects(() =>
    assertPrivateSchema(
      client({ schema, schemas: [schema, "public"] }),
      schema,
    ),
  );
  await assertPrivateSchema(client({ schema, schemas: [schema] }), schema);
});

test("cleanup still drops schema, checks public, closes control and restores fetch after early failures", async () => {
  const visited: string[] = [],
    recorded: any[] = [];
  const names = ["app", "pool", "schema", "inventory", "control", "fetch"];
  await assert.rejects(
    () =>
      finishCleanup(
        names.map((name) => ({
          name,
          run: async () => {
            visited.push(name);
            if (["app", "pool"].includes(name))
              throw new Error("intentional failure");
          },
        })),
        (name, ok) => recorded.push({ name, ok }),
      ),
    AggregateError,
  );
  assert.deepEqual(visited, names);
  assert.deepEqual(
    recorded,
    names.map((name) => ({ name, ok: !["app", "pool"].includes(name) })),
  );
});

test("accounting checks each order, SKU, quantity, payment and owner, not aggregate totals alone", () => {
  const valid = {
    id: "ORDER",
    user_id: "OWNER",
    total: 15000000,
    status: "cancelled",
    payments: [{ amount: 15000000, status: "refunded" }],
    items: [{ sku: "FIXTURE", quantity: 1, unitPrice: 15000000 }],
    movements: [
      { kind: "restock", sku: "FIXTURE", quantity: 1 },
      { kind: "sale", sku: "FIXTURE", quantity: 1 },
    ],
  };
  const owners = new Map([["ORDER", "OWNER"]]);
  assert.throws(() =>
    assertOrderAccounting(
      [
        {
          ...valid,
          movements: [
            ...valid.movements,
            { kind: "sale", sku: "OTHER", quantity: 1 },
          ],
        },
      ],
      owners,
    ),
  );
  assert.throws(() =>
    assertOrderAccounting([{ ...valid, user_id: "OTHER" }], owners),
  );
  assert.throws(() =>
    assertOrderAccounting(
      [
        {
          ...valid,
          items: [{ sku: "FIXTURE", quantity: 2, unitPrice: 7500000 }],
        },
      ],
      owners,
    ),
  );
  assertOrderAccounting([valid], owners);
});
