import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { authDatabase } from "./auth-database";
import { seedRankingFixture } from "./ranking-fixture";
import { migrate } from "../src/database/migrate";

test("migration updates only the known external R3 approval labels", async () => {
  const f = await authDatabase();
  try {
    await seedRankingFixture(f.pool);
    await f.pool.query("DELETE FROM schema_migrations WHERE version=8");
    const actor = "Người phụ trách dự án — phê duyệt R3 qua Codex";
    const note =
      "Người phụ trách đã trả lời duyệt qua Codex; phê duyệt trực tiếp.";
    await f.pool.query(
      `INSERT INTO product_source_reviews(product_sku,action,actor_name,product_version,technical_fingerprint,checklist,note,snapshot)
       VALUES('FIXTURE','verify',$1,1,$2,'{}',$3,'{}')`,
      [actor, "a".repeat(64), note],
    );
    await f.pool.query("INSERT INTO ranking_parameters VALUES(true,$1)", [
      JSON.stringify({
        acceptance: { basis: "Người phụ trách phê duyệt qua Codex: duyệt." },
      }),
    ]);
    const historical = {
      parameters: { acceptance: { basis: "qua Codex" } },
      checksum: "keep",
    };
    await f.pool.query("INSERT INTO ranking_runs VALUES($1,$2,now(),$3,$4)", [
      randomUUID(),
      randomUUID(),
      "fixture",
      JSON.stringify(historical),
    ]);
    await migrate(f.pool as any);
    await migrate(f.pool as any);
    const reviews = (
      await f.pool.query(
        "SELECT actor_name,note,actor_id FROM product_source_reviews ORDER BY id",
      )
    ).rows;
    assert.equal(reviews[0].actor_name, "Synthetic reviewer");
    assert.equal(reviews[1].actor_name, "Người phụ trách dự án — phê duyệt R3");
    assert.equal(
      reviews[1].note,
      "Người phụ trách đã trả lời duyệt; phê duyệt trực tiếp.",
    );
    assert.equal(reviews[1].actor_id, null);
    const params = (
      await f.pool.query("SELECT document FROM ranking_parameters")
    ).rows[0].document;
    assert.equal(params.acceptance.basis, "Người phụ trách phê duyệt: duyệt.");
    assert.deepEqual(
      (await f.pool.query("SELECT snapshot FROM ranking_runs")).rows[0]
        .snapshot,
      historical,
    );
  } finally {
    await f.db.close();
  }
});
