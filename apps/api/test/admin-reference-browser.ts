// Real UI/API on a disposable PostgreSQL schema. No paid model calls or public writes.
import "reflect-metadata";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer as netServer } from "node:net";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { parse } from "dotenv";
import { Pool } from "pg";
import { chromium, type Browser } from "playwright";
import { createApplication } from "../src/app";
import { migrate } from "../src/database/migrate";
import { AuthService } from "../src/auth/service";
import { withProductImage } from "./admin-fixture";
import {
  localConnectionString,
  assertPrivateSchema,
  finishCleanup,
} from "./helpers/acceptance-safety";

const root = resolve(__dirname, "../../.."),
  startedAt = new Date().toISOString();
const output = resolve(
  root,
  "docs/acceptance/results/admin-v15-browser",
  startedAt.replaceAll(":", "-"),
);
mkdirSync(output, { recursive: true });
const report: any = {
  startedAt,
  status: "running",
  scope:
    "Chrome/Edge 390/1366px, real API/private PostgreSQL clone, no model calls",
  cases: [],
  checks: [],
  cleanup: [],
};
const save = () =>
  writeFileSync(
    resolve(output, "report.json"),
    JSON.stringify(report, null, 2) + "\n",
  );
async function inventory(pool: Pool) {
  const c = await pool.connect();
  try {
    await c.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const result: any = {};
    for (const { tablename } of (
      await c.query(
        "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename",
      )
    ).rows) {
      assert.match(tablename, /^[a-z_]+$/);
      result[tablename] = (
        await c.query(
          `SELECT count(*)::int count,md5(coalesce(string_agg(md5(to_jsonb(t)::text),',' ORDER BY md5(to_jsonb(t)::text)),'')) hash FROM public."${tablename}" t`,
        )
      ).rows[0];
    }
    await c.query("COMMIT");
    return result;
  } finally {
    c.release();
  }
}
async function freePort() {
  const s = netServer();
  await new Promise<void>((r) => s.listen(0, "127.0.0.1", r));
  const port = (s.address() as any).port;
  await new Promise<void>((r, j) => s.close((e) => (e ? j(e) : r())));
  return port;
}
async function main() {
  assert.deepEqual(process.argv.slice(2), ["--isolated"]);
  const env = parse(readFileSync(resolve(root, "apps/api/.env"))),
    connectionString = localConnectionString(env.DATABASE_URL, env.PGPASSWORD);
  const schema = "acceptance_" + randomUUID().replaceAll("-", "");
  assert.match(schema, /^acceptance_[a-f0-9]{32}$/);
  const control = new Pool({ connectionString, statement_timeout: 10000 }),
    pool = new Pool({
      connectionString,
      options: `-c search_path=${schema}`,
      onConnect: async (c: any) => assertPrivateSchema(c, schema),
    });
  let created = false,
    app: any,
    web: any,
    browser: Browser | undefined,
    before: any;
  const originalFetch = globalThis.fetch;
  let external = 0;
  try {
    before = await inventory(control);
    const products = (
        await control.query("SELECT * FROM public.products ORDER BY sku")
      ).rows,
      sources = (await control.query("SELECT * FROM public.dataset_sources"))
        .rows,
      reviews = (
        await control.query(
          "SELECT * FROM public.product_source_reviews ORDER BY id",
        )
      ).rows;
    await control.query(`CREATE SCHEMA "${schema}"`);
    created = true;
    const c = await pool.connect();
    try {
      await migrate(c);
    } finally {
      c.release();
    }
    await pool.query(
      "CREATE FUNCTION unaccent(text) RETURNS text LANGUAGE SQL IMMUTABLE AS $$ SELECT public.unaccent($1) $$",
    );
    for (const s of sources)
      await pool.query("INSERT INTO dataset_sources VALUES($1,$2,$3)", [
        s.dataset_version,
        s.id,
        s.document,
      ]);
    for (const p of products)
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
    for (const r of reviews)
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
    await pool.query(
      "SELECT setval(pg_get_serial_sequence('product_source_reviews','id'),(SELECT max(id) FROM product_source_reviews),true)",
    );
    for (const m of (await control.query("SELECT * FROM public.product_media"))
      .rows)
      await pool.query(
        "INSERT INTO product_media(id,owner_id,product_sku,filename,bytes,created_at) VALUES($1,NULL,$2,$3,$4,$5)",
        [m.id, m.product_sku, m.filename, m.bytes, m.created_at],
      );
    const port = await freePort(),
      base = "http://127.0.0.1:" + port;
    process.env.APP_ORIGINS = base;
    process.env.NODE_ENV = "test";
    process.env.DEEPSEEK_API_KEY = "";
    process.env.DEEPSEEK_DAILY_CALL_LIMIT = "0";
    globalThis.fetch = (async (input: any, init?: any) => {
      const u = new URL(
        typeof input === "string" || input instanceof URL ? input : input.url,
      );
      if (!["localhost", "127.0.0.1"].includes(u.hostname)) {
        external++;
        throw new Error("External calls forbidden");
      }
      return originalFetch(input, init);
    }) as typeof fetch;
    const auth = new AuthService({ pool } as any),
      password = "Isolated " + randomUUID();
    await auth.createAdmin({
      name: "Quản trị kiểm thử",
      email: "v15@example.test",
      password,
    });
    const session = await auth.login({ email: "v15@example.test", password });
    app = await createApplication({
      pool,
      onApplicationShutdown: async () => {},
    } as any);
    await app.listen(0, "127.0.0.1");
    const api = await app.getUrl();
    const { createServer } = await Function('return import("vite")')();
    web = await createServer({
      root: resolve(root, "apps/web"),
      configFile: resolve(root, "apps/web/vite.config.js"),
      logLevel: "error",
      server: {
        host: "127.0.0.1",
        port,
        strictPort: true,
        proxy: { "/api": api },
      },
    });
    await web.listen();
    const call = (path: string, method = "GET", body?: any) =>
      fetch(api + "/api" + path, {
        method,
        headers: {
          Origin: base,
          "Content-Type": "application/json",
          "X-Requested-With": "HuyLaptop",
          Cookie: "huy_session=" + session.token,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    const detail = async (sku: string) => {
      const r = await call("/admin/products/" + sku);
      assert.equal(r.status, 200);
      return r.json();
    };
    const edit = async (sku: string, changes: any) => {
      const d = await detail(sku),
        { sku: _, ...body } = d.form;
      const r = await call("/admin/products/" + sku, "PATCH", {
        ...body,
        ...changes,
        version: d.version,
      });
      assert.equal(r.status, 200, await r.clone().text());
      return r.json();
    };
    for (const [name, executablePath] of [
      ["Chrome", "C:/Program Files/Google/Chrome/Application/chrome.exe"],
      ["Edge", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"],
    ]) {
      browser = await chromium.launch({ executablePath, headless: true });
      for (const width of [1366, 390]) {
        const entry: any = {
          browser: name,
          width,
          status: "running",
          checks: [],
          screenshots: [],
        };
        report.cases.push(entry);
        const context = await browser.newContext({
          viewport: { width, height: 900 },
        });
        await context.addCookies([
          {
            name: "huy_session",
            value: session.token,
            url: base,
            httpOnly: true,
            sameSite: "Lax",
          },
        ]);
        const page = await context.newPage();
        page.setDefaultTimeout(12000);
        const errors: string[] = [];
        page.on("pageerror", (e) => errors.push(e.message));
        const capture = async (label: string) => {
          await page.evaluate(() => document.fonts.ready);
          assert.ok(
            await page.evaluate(
              () =>
                document.documentElement.scrollWidth <= window.innerWidth + 1,
            ),
            label + " page overflow",
          );
          const file = `${name}-${width}-${label}.png`;
          await page.screenshot({ path: resolve(output, file) });
          entry.screenshots.push(file);
          if (["a02-filled", "a07-empty", "a09-verified"].includes(label)) {
            const section = `${name}-${width}-${label}-section.png`;
            await page
              .locator("#benchmarks")
              .screenshot({ path: resolve(output, section) });
            entry.screenshots.push(section);
          }
          save();
        };
        const field = (key: string) => page.locator('[name="' + key + '"]');
        const clickSave = async () => {
          const response = page.waitForResponse(
            (r) =>
              r.url().includes("/api/admin/products/") &&
              r.request().method() === "PATCH",
          );
          await page
            .getByRole("button", { name: "Lưu thay đổi", exact: true })
            .click();
          assert.equal((await response).status(), 200);
          await page
            .getByRole("status")
            .filter({ hasText: "Đã lưu thay đổi" })
            .waitFor();
        };
        try {
          // A09: old accepted evidence is collapsed, and an ordinary price save preserves its snapshot.
          const old = await detail("M1L008");
          assert.equal(old.dataStatus, "verified");
          await page.goto(base + "/quan-tri/san-pham/M1L008/sua");
          await field("price").waitFor();
          await page
            .locator("#benchmarks > .section-heading")
            .scrollIntoViewIfNeeded();
          await capture("a09-legacy");
          assert.equal(
            await page
              .getByRole("button", { name: "Lưu thay đổi", exact: true })
              .count(),
            1,
          );
          assert.equal(
            await page.getByRole("button", { name: /Xóa ảnh/ }).count(),
            0,
          );
          await field("price").fill(String(old.form.price + 1));
          await clickSave();
          const retained = await detail("M1L008");
          if (retained.review.fingerprint !== old.review.fingerprint)
            writeFileSync(
              resolve(output, "legacy-save-diagnostic.json"),
              JSON.stringify(
                {
                  before: {
                    form: old.form,
                    product: old.product,
                    review: old.review,
                  },
                  after: {
                    form: retained.form,
                    product: retained.product,
                    review: retained.review,
                  },
                },
                null,
                2,
              ),
            );
          assert.equal(retained.review.fingerprint, old.review.fingerprint);
          assert.equal(
            retained.review.history.length,
            old.review.history.length,
          );
          assert.equal(retained.dataStatus, "verified");
          const history = page.locator(".source-review-history");
          await history.locator("summary").first().click();
          await history
            .locator(".source-review-record summary")
            .first()
            .click();
          await history
            .getByText(/Time Spy CPU/)
            .first()
            .waitFor();
          await capture("legacy-history");
          entry.checks.push(
            "Legacy R3 price save preserves fingerprint/history; old evidence is accessible in collapsed history",
          );
          // A07: no required benchmark inputs or duplicated top actions.
          await page.goto(base + "/quan-tri/san-pham/them");
          await page
            .locator("#benchmarks > .section-heading")
            .scrollIntoViewIfNeeded();
          await capture("a07-empty");
          assert.equal(await field("cpuScore").getAttribute("required"), null);
          assert.equal(
            await page
              .getByRole("button", { name: "Tạo sản phẩm", exact: true })
              .count(),
            1,
          );
          const sku = "V15" + name.toUpperCase() + width;
          const createdProduct = await call("/admin/products", "POST", {
            ...(await withProductImage(call)),
            sku,
            model: "Nguồn tham khảo " + name + " " + width,
            cpu: "Intel Core i7 test",
            gpu: "GPU kiểm thử",
            weight: 1.4,
            evidenceMethod: "reference_sources",
            cpuBenchmark: "Geekbench 6",
            gpuBenchmark: "3DMark Time Spy Graphics",
          });
          assert.equal(
            createdProduct.status,
            201,
            await createdProduct.clone().text(),
          );
          assert.equal((await createdProduct.json()).dataStatus, "missing");
          await page.goto(base + "/quan-tri/san-pham/" + sku + "/sua");
          await field("cpuScore").fill("12000");
          await field("cpuVersion").fill("6.2.2");
          await field("gpuScore").fill("8000");
          const today = new Date().toISOString().slice(0, 10);
          for (const k of ["cpu", "gpu"]) {
            await field(k + "SourceType").selectOption(
              k === "cpu" ? "review" : "supplier",
            );
            await field(k + "SourceName").fill(
              k === "cpu" ? "Bài review kiểm thử" : "Nhà cung cấp kiểm thử",
            );
            await field(k + "SourceReference").fill(
              k === "cpu" ? "https://example.test/review" : "BG-LAPTOP-191126",
            );
            await field(k + "Accessed").fill(today);
          }
          const verify = page.getByRole("button", {
            name: "Xác nhận đã kiểm tra nguồn",
            exact: true,
          });
          assert.equal(await verify.isDisabled(), true);
          await clickSave();
          assert.equal(await verify.isEnabled(), true);
          await page
            .locator("#benchmarks > .section-heading")
            .scrollIntoViewIfNeeded();
          await capture("a02-filled");
          assert.equal(await field("timeSpyCpu").count(), 0);
          assert.equal(await field("timeSpyTotal").count(), 0);
          await verify.click();
          const dialog = page.getByRole("dialog");
          assert.equal(await dialog.getByRole("checkbox").count(), 1);
          assert.equal(await dialog.locator("textarea").count(), 0);
          assert.equal(await dialog.getByRole("checkbox").isChecked(), false);
          const confirm = dialog.getByRole("button", {
            name: "Xác nhận",
            exact: true,
          });
          assert.equal(await confirm.isDisabled(), true);
          await capture("a08-confirm");
          await dialog.getByRole("checkbox").check();
          await page.keyboard.press("Escape");
          await dialog.waitFor({ state: "hidden" });
          await verify.click();
          assert.equal(await dialog.getByRole("checkbox").isChecked(), false);
          await dialog.getByRole("checkbox").check();
          await confirm.click();
          await dialog.waitFor({ state: "hidden" });
          let saved = await detail(sku);
          assert.equal(saved.dataStatus, "verified");
          assert.equal(saved.review.history.length, 1);
          assert.equal(
            saved.review.current.evidence.referenceSources.gpu.reference,
            "BG-LAPTOP-191126",
          );
          assert.equal(
            await page.locator('a[href="BG-LAPTOP-191126"]').count(),
            0,
          );
          await page.reload();
          const reopen = page.getByRole("button", {
            name: "Yêu cầu kiểm tra lại",
            exact: true,
          });
          await reopen.waitFor();
          assert.equal(
            await page.locator(".reference-saved-note").count(),
            0,
            "Empty user note must not be replaced by the automatic audit event text",
          );
          await page
            .locator("#benchmarks > .section-heading")
            .scrollIntoViewIfNeeded();
          await capture("a09-verified");
          entry.checks.push(
            "Review URL and supplier code saved; one unchecked checkbox, no second note; Escape/reopen resets checkbox; confirmation survives reload",
          );
          await reopen.click();
          await verify.waitFor();
          saved = await detail(sku);
          assert.equal(saved.dataStatus, "pending");
          assert.equal(saved.review.history[0].action, "reopen");
          await verify.click();
          await dialog.getByRole("checkbox").check();
          await confirm.click();
          await dialog.waitFor({ state: "hidden" });
          assert.equal((await detail(sku)).dataStatus, "verified");
          entry.checks.push(
            "Manual reopen and subsequent confirmation append history without erasing previous evidence",
          );
          // A failed save keeps the draft; a successful source edit invalidates verification.
          await field("gpuSourceReference").fill("BG-UPDATED");
          await page.route("**/api/admin/products/" + sku, (route) =>
            route.request().method() === "PATCH"
              ? route.abort()
              : route.continue(),
          );
          await page
            .getByRole("button", { name: "Lưu thay đổi", exact: true })
            .click();
          await page.getByRole("alert").first().waitFor();
          assert.equal(
            await field("gpuSourceReference").inputValue(),
            "BG-UPDATED",
          );
          await page.unroute("**/api/admin/products/" + sku);
          await clickSave();
          saved = await detail(sku);
          assert.equal(saved.dataStatus, "pending");
          assert.equal(saved.review.history[0].action, "invalidate");
          assert.equal(
            saved.review.history[1].evidence.referenceSources.gpu.reference,
            "BG-LAPTOP-191126",
          );
          // Concurrent edit from a second operator must reject the stale form and keep its draft.
          await edit(sku, { stock: 7 });
          await field("model").fill("Draft retained");
          await page
            .getByRole("button", { name: "Lưu thay đổi", exact: true })
            .click();
          await page
            .getByRole("button", { name: "Tải lại dữ liệu", exact: true })
            .first()
            .waitFor();
          assert.equal(await field("model").inputValue(), "Draft retained");
          await page
            .getByRole("button", { name: "Tải lại dữ liệu", exact: true })
            .first()
            .click();
          await page.waitForFunction(
            () =>
              document.querySelector<HTMLInputElement>('[name="stock"]')
                ?.value === "7",
          );
          entry.checks.push(
            "Network failure retains draft; source edit invalidates, history unchanged; stale edit offers reload",
          );
          assert.deepEqual(errors, []);
          entry.status = "passed";
        } catch (e) {
          entry.status = "failed";
          entry.error = String(e);
          await page
            .screenshot({
              path: resolve(output, `${name}-${width}-failure.png`),
              fullPage: true,
            })
            .catch(() => {});
          throw e;
        } finally {
          await context.close();
          save();
        }
      }
      await browser.close();
      browser = undefined;
    }
    // Real PostgreSQL row locks: only one confirmation can win the same version.
    const sku = "V15CHROME1366",
      d = await detail(sku),
      payload = {
        version: d.version,
        fingerprint: d.review.fingerprint,
        policy: "reference_sources_v1",
        checklist: { reference: true },
      };
    const responses = await Promise.all([
      call("/admin/products/" + sku + "/source-review", "POST", payload),
      call("/admin/products/" + sku + "/source-review", "POST", payload),
    ]);
    assert.deepEqual(responses.map((r) => r.status).sort(), [201, 409]);
    assert.equal(
      (await detail(sku)).review.history.length,
      d.review.history.length + 1,
    );
    report.checks.push(
      "Competing confirmations: one success, one 409, one new history record",
    );
    assert.equal(external, 0);
    report.checks.push("Zero external/model requests");
    report.status = "passed";
  } catch (e) {
    report.status = "failed";
    report.error = String(e);
    throw e;
  } finally {
    globalThis.fetch = originalFetch;
    try {
      await finishCleanup(
        [
          {
            name: "browser closed",
            run: async () => {
              await browser?.close();
            },
          },
          {
            name: "web closed",
            run: async () => {
              await web?.close();
            },
          },
          {
            name: "API closed",
            run: async () => {
              await app?.close();
            },
          },
          { name: "private connections closed", run: () => pool.end() },
          {
            name: "private schema removed",
            run: async () => {
              if (created) {
                assert.match(schema, /^acceptance_[a-f0-9]{32}$/);
                await control.query(`DROP SCHEMA "${schema}" CASCADE`);
              }
            },
          },
          {
            name: "public data unchanged",
            run: async () => {
              if (before) assert.deepEqual(await inventory(control), before);
            },
          },
          { name: "control closed", run: () => control.end() },
        ],
        (name, ok) => report.cleanup.push({ name, ok }),
      );
    } finally {
      report.finishedAt = new Date().toISOString();
      save();
    }
  }
  console.log(
    JSON.stringify(
      {
        status: report.status,
        cases: report.cases.map((c: any) => ({
          browser: c.browser,
          width: c.width,
          status: c.status,
        })),
        checks: report.checks,
        cleanup: report.cleanup,
        output,
      },
      null,
      2,
    ),
  );
}
main().catch((e) => {
  console.error(String(e));
  process.exitCode = 1;
});
