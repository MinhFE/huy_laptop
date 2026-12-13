import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";
import type { PoolClient } from "pg";
import { migrate } from "../src/database/migrate";
import { seed } from "../src/database/seed";
import { buildCatalogQuery, querySchema } from "../src/catalog/query";

test("PostgreSQL embedded: migrations, idempotent seed, constraints and public catalog", async () => {
  const db = new PGlite({ extensions: { unaccent } });
  // PGlite runs PostgreSQL locally in WASM; adapter translates pg result shape only.
  const client = {
    query: async (sql: string, values?: unknown[]) => {
      if (!values && sql.includes(";")) {
        await db.exec(sql);
        return { rows: [], rowCount: 0 };
      }
      const result = await db.query(sql, values);
      return {
        ...result,
        rowCount: result.rows.length || result.affectedRows || 0,
      };
    },
  } as unknown as PoolClient;
  try {
    await migrate(client);
    await migrate(client);
    const raw = JSON.parse(readFileSync("../../data/m1/laptops.json", "utf8"));
    assert.deepEqual(await seed(client, raw), { inserted: 30, skipped: 0 });
    await db.query(
      "UPDATE products SET stock_quantity=1,price_vnd=12345 WHERE sku='M1L001'",
    );
    assert.deepEqual(await seed(client, raw), { inserted: 0, skipped: 30 });
    const saved = await db.query<{ stock_quantity: number; price_vnd: number }>(
      "SELECT stock_quantity,price_vnd FROM products WHERE sku='M1L001'",
    );
    assert.equal(saved.rows[0].stock_quantity, 1);
    assert.equal(Number(saved.rows[0].price_vnd), 12345);
    await assert.rejects(() =>
      db.query("UPDATE products SET stock_quantity=-1 WHERE sku='M1L001'"),
    );
    await db.query(
      "UPDATE products SET model='Máy học tập', stock_quantity=0 WHERE sku='M1L001'",
    );
    const search = buildCatalogQuery(
      querySchema.parse({ search: "MAY HOC TAP" }),
    );
    assert.equal((await db.query(search.sql, search.values)).rows.length, 1);
    const stock = buildCatalogQuery(
      querySchema.parse({ search: "may hoc tap", inStock: "true" }),
    );
    assert.equal((await db.query(stock.sql, stock.values)).rows.length, 0);
    await db.query("UPDATE products SET active=false WHERE sku='M1L001'");
    assert.equal((await db.query(search.sql, search.values)).rows.length, 0);
    const last = buildCatalogQuery(querySchema.parse({ page: "100" }));
    assert.equal((await db.query(last.sql, last.values)).rows.length, 0);
    assert.equal(
      (await db.query<{ total: number }>(last.countSql, last.countValues))
        .rows[0].total,
      29,
    );
  } finally {
    await db.close();
  }
});
