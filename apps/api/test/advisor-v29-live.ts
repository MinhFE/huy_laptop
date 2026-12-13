// Explicit bounded end-to-end model check in a disposable private schema.
import "reflect-metadata";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { parse } from "dotenv";
import { Pool } from "pg";
import { migrate } from "../src/database/migrate";
import { AdvisorService, type AdvisorState } from "../src/advisor/service";
import { interpretDialogue, DIALOGUE_VERSION } from "../src/advisor/dialogue";
import {
  localConnectionString,
  assertPrivateSchema,
  finishCleanup,
} from "./helpers/acceptance-safety";
const root = resolve(__dirname, "../../.."),
  at = new Date().toISOString(),
  out = resolve(root, "docs/acceptance/results/advisor-v29-live");
mkdirSync(out, { recursive: true });
const file = resolve(out, at.replaceAll(":", "-") + ".json"),
  report: any = {
    startedAt: at,
    status: "running",
    promptVersion: DIALOGUE_VERSION,
    maxCalls: 14,
    calls: 0,
    turns: [],
    provider: [],
    cleanup: [],
    scope:
      "Synthetic conversation, real model, private schema with read-only copy of public catalog. Only public write is atomic daily provider quota.",
  };
const save = () => writeFileSync(file, JSON.stringify(report, null, 2) + "\n");
async function main() {
  const core = process.argv[2] === "--live-core";
  assert.deepEqual(process.argv.slice(2), [core ? "--live-core" : "--live"]);
  if (core) report.maxCalls = 3;
  const env = parse(readFileSync(resolve(root, "apps/api/.env"))),
    connectionString = localConnectionString(env.DATABASE_URL, env.PGPASSWORD),
    limit = Number(env.DEEPSEEK_DAILY_CALL_LIMIT);
  assert.ok(
    env.DEEPSEEK_API_KEY &&
      env.DEEPSEEK_MODEL &&
      Number.isSafeInteger(limit) &&
      limit > 0,
  );
  const schema = "acceptance_" + randomUUID().replaceAll("-", ""),
    control = new Pool({ connectionString, statement_timeout: 10000 }),
    pool = new Pool({
      connectionString,
      options: `-c search_path=${schema}`,
      onConnect: async (c: any) => assertPrivateSchema(c, schema),
    });
  let created = false;
  try {
    report.dailyBefore = (
      await control.query(
        "SELECT CURRENT_DATE::text AS budget_day,COALESCE((SELECT calls FROM advisor_ai_daily WHERE day=CURRENT_DATE),0)::int AS calls",
      )
    ).rows[0];
    assert.ok(
      limit - report.dailyBefore.calls >= (core ? 3 : 11),
      "Need quota for bounded multi-turn check",
    );
    await control.query(`CREATE SCHEMA "${schema}"`);
    created = true;
    const c = await pool.connect();
    try {
      await migrate(c);
    } finally {
      c.release();
    }
    for (const s of (
      await control.query("SELECT * FROM public.dataset_sources")
    ).rows)
      await pool.query("INSERT INTO dataset_sources VALUES($1,$2,$3)", [
        s.dataset_version,
        s.id,
        s.document,
      ]);
    for (const p of (await control.query("SELECT * FROM public.products")).rows)
      await pool.query(
        "INSERT INTO products VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
        [
          p.sku,
          p.brand,
          p.model,
          p.price_vnd,
          p.stock_quantity,
          p.active,
          p.deleted,
          p.record_version,
          p.document,
          p.dataset_version,
        ],
      );
    for (const r of (
      await control.query("SELECT * FROM public.product_source_reviews")
    ).rows)
      await pool.query(
        "INSERT INTO product_source_reviews(id,product_sku,action,actor_id,actor_name,created_at,product_version,technical_fingerprint,checklist,note,snapshot) VALUES($1,$2,$3,NULL,$4,$5,$6,$7,$8,$9,$10)",
        [
          r.id,
          r.product_sku,
          r.action,
          r.actor_name,
          r.created_at,
          r.product_version,
          r.technical_fingerprint,
          r.checklist,
          r.note,
          r.snapshot,
        ],
      );
    for (const p of (
      await control.query("SELECT document FROM public.ranking_parameters")
    ).rows)
      await pool.query("INSERT INTO ranking_parameters VALUES(true,$1)", [
        p.document,
      ]);
    process.env.DEEPSEEK_API_KEY = env.DEEPSEEK_API_KEY;
    process.env.DEEPSEEK_MODEL = env.DEEPSEEK_MODEL;
    process.env.DEEPSEEK_DAILY_CALL_LIMIT = String(report.maxCalls);
    const advisor = new AdvisorService({ pool } as any);
    advisor.interpret = async (text, current, options) => {
      const result = await interpretDialogue(text, current, {
        ...options,
        key: env.DEEPSEEK_API_KEY,
        model: env.DEEPSEEK_MODEL,
        fetch: async (url, init) => {
          assert.equal(url, "https://api.deepseek.com/chat/completions");
          assert.ok(report.calls < report.maxCalls);
          const reserved = await control.query(
            "INSERT INTO advisor_ai_daily(day,calls) VALUES(CURRENT_DATE,1) ON CONFLICT(day) DO UPDATE SET calls=advisor_ai_daily.calls+1 WHERE advisor_ai_daily.calls<$1 RETURNING calls",
            [limit],
          );
          assert.equal(reserved.rowCount, 1);
          report.calls++;
          save();
          const response = await fetch(url, init);
          const copy = (await response.clone().json()) as any;
          report.providerResponses ??= [];
          report.providerResponses.push({
            input: text,
            phase: options?.phase,
            raw:
              copy.choices?.[0]?.message?.tool_calls?.[0]?.function
                ?.arguments ?? copy.choices?.[0]?.message?.content,
          });
          save();
          return response;
        },
      });
      report.provider.push({
        input: text,
        phase: options?.phase,
        historyCount: options?.history?.length,
        productSkus: options?.products?.map((p) => p.sku),
        ...result,
      });
      save();
      return result;
    };
    const start = await advisor.start({}),
      identity = { advisorToken: start.token };
    let s = start.state;
    const record = async (text: string, button = false) => {
      const previous = s;
      const request = {
        sessionId: s.id,
        version: s.version,
        requestId: randomUUID(),
      };
      s = button
        ? await advisor.confirm(identity, request)
        : await advisor.send(identity, { ...request, text });
      const entry = {
        input: text,
        reply: s.messages.at(-1)!.text,
        needs: s.needs,
        pendingNeeds: s.pendingNeeds,
        canConfirm: s.canConfirm,
        chatStatus: s.chatStatus,
        result: s.result
          ? {
              id: s.result.id,
              status: s.result.status,
              skus: s.result.items.map((i) => i.sku),
            }
          : null,
      };
      report.turns.push(entry);
      save();
      assert.ok(
        ["ok", "confirmed"].includes(s.chatStatus!),
        "Unexpected model failure: " + s.chatStatus,
      );
      console.log(
        JSON.stringify({
          turn: report.turns.length,
          status: s.chatStatus,
          canConfirm: s.canConfirm,
        }),
      );
      return previous;
    };
    await record("Tôi cần laptop để học lập trình, giá khoảng 20tr trở lại");
    assert.equal(s.pendingNeeds?.budgetVnd, 20000000);
    assert.equal(s.pendingNeeds?.purpose, "programming");
    assert.equal(s.canConfirm, true);
    await record("Đúng nhu cầu, gợi ý máy", true);
    assert.equal(s.result?.status, "ranked");
    assert.equal(s.result?.items.length, 5);
    const initial = s.result!.id;
    await record("Bạn thấy thời tiết ở Đà Nẵng hôm nay thế nào");
    assert.equal(s.result?.id, initial);
    assert.equal(s.pendingNeeds, null);
    assert.match(s.messages.at(-1)!.text, /thời tiết/);
    if (core) {
      assert.doesNotMatch(
        report.turns[1].reply,
        /gián đoạn|Đang lọc|Chờ mình|tìm ngay/,
      );
      report.status = "passed";
      report.dailyAfter = (
        await control.query(
          "SELECT calls FROM advisor_ai_daily WHERE day=CURRENT_DATE",
        )
      ).rows[0].calls;
      return;
    }
    await record(
      "Mẹ mình mới tài trợ thêm 5tr nữa, hãy nâng ngân sách lên cho mình đi",
    );
    assert.equal(s.pendingNeeds?.budgetVnd, 25000000);
    assert.equal(s.canConfirm, true);
    assert.equal(s.result, null);
    await record("ý tui là giá không vượt quá 25tr thay vì 20tr á");
    assert.equal(s.pendingNeeds?.budgetVnd, 25000000);
    assert.deepEqual(s.pendingNeeds?.unresolved, []);
    assert.equal(s.canConfirm, true);
    await record("Chuẩn luôn, chọn giúp mình vài con đi");
    assert.equal(s.result?.status, "ranked");
    assert.equal(s.needs?.budgetVnd, 25000000);
    assert.equal(s.canConfirm, false);
    const latest = s.result!.id,
      second = s.result!.items[1];
    await record("Máy thứ hai có điểm gì đáng cân nhắc so với máy đầu tiên?");
    assert.equal(s.result?.id, latest);
    assert.equal(s.needs?.budgetVnd, 25000000);
    assert.ok(report.provider.at(-1).turn?.referencedSkus.includes(second.sku));
    await record("Tôi chỉ muốn ASUS thôi");
    assert.deepEqual(s.pendingNeeds?.brands, ["asus"]);
    assert.equal(s.pendingNeeds?.budgetVnd, 25000000);
    assert.equal(s.canConfirm, true);
    await record("Đồng ý nhưng nâng ngân sách lên 30 triệu luôn");
    assert.equal(s.pendingNeeds?.budgetVnd, 30000000);
    assert.equal(s.result, null);
    assert.equal(s.canConfirm, true);
    await record("Ý tôi không cần giới hạn hãng nữa, vẫn 25 triệu");
    assert.equal(s.pendingNeeds?.budgetVnd, 25000000);
    assert.deepEqual(s.pendingNeeds?.brands, []);
    assert.deepEqual(s.pendingNeeds?.unresolved, []);
    assert.equal(
      (await pool.query("SELECT count(*)::int n FROM ranking_runs")).rows[0].n,
      2,
    );
    assert.deepEqual(await advisor.get(identity), s);
    assert.ok(
      report.turns.every((t: any) => !/gián đoạn|sự cố kết nối/.test(t.reply)),
    );
    report.status = "passed";
    report.dailyAfter = (
      await control.query(
        "SELECT calls FROM advisor_ai_daily WHERE day=CURRENT_DATE",
      )
    ).rows[0].calls;
  } finally {
    await finishCleanup(
      [
        { name: "pool", run: () => pool.end() },
        {
          name: "schema",
          run: async () => {
            if (created) await control.query(`DROP SCHEMA "${schema}" CASCADE`);
          },
        },
        { name: "control", run: () => control.end() },
      ],
      (name, ok) => report.cleanup.push({ name, ok }),
    );
  }
}
main()
  .catch((e) => {
    report.status = "failed";
    report.failure =
      e instanceof assert.AssertionError
        ? e.message
        : "Private live check failed";
    process.exitCode = 1;
  })
  .finally(() => {
    report.completedAt = new Date().toISOString();
    save();
    console.log(
      JSON.stringify({
        status: report.status,
        calls: report.calls,
        report: file,
      }),
    );
  });
