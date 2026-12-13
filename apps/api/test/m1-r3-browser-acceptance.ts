// Browser journeys on a private R3 database copy. Never call AI or write public data.
import "reflect-metadata";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer as netServer } from "node:net";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { parse } from "dotenv";
import { Pool } from "pg";
import { chromium, type Page, type Browser } from "playwright";
import { createApplication } from "../src/app";
import { migrate } from "../src/database/migrate";
import { AuthService } from "../src/auth/service";
import { AdvisorService } from "../src/advisor/service";
import { fixtureDialogue } from "./helpers/dialogue-fixture";
import {
  localConnectionString,
  assertPrivateSchema,
  finishCleanup,
} from "./helpers/acceptance-safety";

const root = resolve(__dirname, "../../.."),
  startedAt = new Date().toISOString();
const out = resolve(
  root,
  "docs/acceptance/results/advisor-v29-browser",
  startedAt.replaceAll(":", "-"),
);
mkdirSync(out, { recursive: true });
const report: any = {
  startedAt,
  status: "running",
  scope:
    "Chrome/Edge 390/1366px; real UI/API on private R3 clone, offline provider transport; no paid calls/public mutations",
  cases: [],
  cleanup: [],
};
const save = () =>
  writeFileSync(
    resolve(out, "report.json"),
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
    app: Awaited<ReturnType<typeof createApplication>> | undefined,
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
        await control.query("SELECT * FROM public.product_source_reviews")
      ).rows;
    const parameters = (
      await control.query("SELECT document FROM public.ranking_parameters")
    ).rows;
    assert.equal(parameters.length, 1);
    assert.equal(
      parameters[0].document.version,
      "m1-reference-r3-2026-11-16-v1",
    );
    await control.query(`CREATE SCHEMA "${schema}"`);
    created = true;
    const setup = await pool.connect();
    try {
      await migrate(setup);
    } finally {
      setup.release();
    }
    // unaccent is installed in public; expose only the function, never a public table search_path fallback.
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
    for (const r of reviews) {
      assert.equal(r.actor_id, null);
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
    }
    await pool.query(
      "SELECT setval(pg_get_serial_sequence('product_source_reviews','id'),(SELECT max(id) FROM product_source_reviews),true)",
    );
    for (const m of (await control.query("SELECT * FROM public.product_media"))
      .rows)
      await pool.query(
        "INSERT INTO product_media(id,owner_id,product_sku,filename,bytes,created_at) VALUES($1,NULL,$2,$3,$4,$5)",
        [m.id, m.product_sku, m.filename, m.bytes, m.created_at],
      );
    await pool.query("INSERT INTO ranking_parameters VALUES(true,$1)", [
      parameters[0].document,
    ]);
    const port = await freePort(),
      base = "http://127.0.0.1:" + port;
    process.env.APP_ORIGINS = base;
    process.env.DEEPSEEK_API_KEY = "isolated-no-provider";
    process.env.DEEPSEEK_MODEL = "isolated";
    process.env.DEEPSEEK_DAILY_CALL_LIMIT = "0";
    process.env.NODE_ENV = "test";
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
      adminPassword = "UI " + randomUUID();
    await auth.createAdmin({
      name: "Isolated admin",
      email: "admin-ui@example.test",
      password: adminPassword,
    });
    app = await createApplication({
      pool,
      onApplicationShutdown: async () => {},
    } as any);
    let providerDelay = 0;
    app.get(AdvisorService).interpret = async (text, current, options) => {
      if (providerDelay) await new Promise((r) => setTimeout(r, providerDelay));
      return fixtureDialogue(text, current, options);
    };
    await app.listen(0, "127.0.0.1");
    const { createServer } = await Function('return import("vite")')();
    web = await createServer({
      root: resolve(root, "apps/web"),
      configFile: resolve(root, "apps/web/vite.config.js"),
      logLevel: "error",
      server: {
        host: "127.0.0.1",
        port,
        strictPort: true,
        proxy: { "/api": await app.getUrl() },
      },
    });
    await web.listen();
    for (const [name, executablePath] of [
      ["Chrome", "C:/Program Files/Google/Chrome/Application/chrome.exe"],
      ["Edge", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"],
    ]) {
      browser = await chromium.launch({ executablePath, headless: true });
      for (const width of [390, 1366]) {
        const entry: any = {
          browser: name,
          version: browser.version(),
          width,
          height: 900,
          status: "running",
          checks: [],
          screenshots: [],
        };
        report.cases.push(entry);
        const context = await browser.newContext({
            viewport: { width, height: 900 },
          }),
          page = await context.newPage();
        page.setDefaultTimeout(12000);
        const errors: string[] = [];
        page.on("pageerror", (e) => errors.push(e.message));
        async function capture(label: string, p: Page = page) {
          await p.evaluate(() => document.fonts.ready);
          assert.ok(
            await p.evaluate(
              () =>
                document.documentElement.scrollWidth <= window.innerWidth + 1,
            ),
            label + " has page overflow",
          );
          const file = `${name}-${width}-${label}.png`;
          await p.screenshot({ path: resolve(out, file), fullPage: false });
          entry.screenshots.push(file);
          save();
        }
        try {
          await page.goto(base);
          await page.locator(".product-card").first().waitFor();
          await capture("catalog");
          assert.equal(
            await page.locator("[data-component=huy-store-header-v1]").count(),
            1,
          );
          assert.equal(
            await page
              .getByRole("button", { name: "Áp dụng", exact: true })
              .count(),
            0,
          );
          await page
            .getByRole("searchbox", { name: "Tìm tên máy hoặc hãng" })
            .fill("Zenbook");
          await page
            .getByRole("button", { name: "Tìm kiếm", exact: true })
            .click();
          await page.waitForURL(/search=Zenbook/);
          await page.locator(".product-card").first().waitFor();
          entry.checks.push("Catalog/search and shared header");
          const email = `${name.toLowerCase()}-${width}@example.test`,
            password = "Browser " + randomUUID();
          await page.goto(base + "/dang-ky");
          await page.getByLabel("Họ và tên").fill("Khách thử " + name);
          await page
            .getByRole("textbox", { name: "Email", exact: true })
            .fill(email);
          await page.getByLabel(/^Mật khẩu/).fill(password);
          await page.getByLabel(/^Xác nhận mật khẩu/).fill("Mismatch password");
          await page
            .getByRole("button", { name: "Tạo tài khoản", exact: true })
            .click();
          await page
            .getByText("Mật khẩu xác nhận chưa khớp.", { exact: true })
            .waitFor();
          await capture("register-error");
          await page.getByLabel(/^Xác nhận mật khẩu/).fill(password);
          await page
            .getByRole("button", { name: "Tạo tài khoản", exact: true })
            .click();
          await page.waitForURL(base + "/");
          await page.goto(base + "/tai-khoan");
          await page.getByLabel("Số điện thoại").fill("0901234567");
          await page
            .getByLabel("Địa chỉ nhận hàng")
            .fill("Địa chỉ kiểm thử riêng");
          await page
            .getByRole("button", { name: "Lưu thay đổi", exact: true })
            .click();
          await page
            .getByRole("status")
            .filter({ hasText: "Đã lưu thông tin cá nhân" })
            .waitFor();
          await capture("profile");
          entry.checks.push(
            "Registration mismatch error, account creation and profile save",
          );
          process.env.DEEPSEEK_DAILY_CALL_LIMIT = "0";
          await page.goto(base + "/tu-van");
          await page
            .getByLabel("Nội dung tin nhắn")
            .fill("Tôi cần mua laptop khoảng 20tr để học lập trình");
          await page.getByRole("button", { name: "Gửi", exact: true }).click();
          await page
            .getByText("Mình đang gặp sự cố kết nối.", { exact: false })
            .waitFor();
          assert.equal(
            await page.getByLabel("Ngân sách tối đa (₫)").count(),
            0,
          );
          assert.equal(
            await page
              .getByText("Thông số yêu cầu đang áp dụng", { exact: true })
              .count(),
            0,
          );
          await capture("advisor-outage");
          process.env.DEEPSEEK_DAILY_CALL_LIMIT = "100";
          await page
            .getByRole("button", { name: "Thử lại", exact: true })
            .click();
          const confirm = page.getByRole("button", {
            name: "Đúng nhu cầu, gợi ý máy",
            exact: true,
          });
          await confirm.waitFor();
          assert.equal(await page.locator(".advisor-result").count(), 0);
          await confirm.scrollIntoViewIfNeeded();
          await capture("advisor-summary");
          if (name === "Chrome" && width === 1366) {
            providerDelay = 1800;
            await page
              .getByLabel("Nội dung tin nhắn")
              .fill("Đổi sang 19 triệu");
            await page
              .getByRole("button", { name: "Gửi", exact: true })
              .click();
            await page.getByText("Đang trả lời…", { exact: true }).waitFor();
            await new Promise((r) => setTimeout(r, 150));
            await page.reload();
            await page.getByText("Đang trả lời…", { exact: true }).waitFor();
            await confirm.waitFor();
            providerDelay = 0;
            assert.match(
              await page.locator(".chat-message.assistant").last().innerText(),
              /19.000.000/,
            );
            entry.checks.push(
              "Reload during provider work polls to latest summary",
            );
          }
          if (name === "Chrome" && width === 390)
            await pool.query("DELETE FROM ranking_parameters");
          await confirm.click();
          if (name === "Chrome" && width === 390) {
            await page
              .getByRole("button", { name: "Thử lại", exact: true })
              .waitFor();
            await pool.query("INSERT INTO ranking_parameters VALUES(true,$1)", [
              parameters[0].document,
            ]);
            await page
              .getByRole("button", { name: "Thử lại", exact: true })
              .click();
            entry.checks.push(
              "Unavailable ranking retries saved confirmed needs",
            );
          }
          await page.locator(".advisor-result").first().waitFor();
          assert.equal(await page.locator(".advisor-result").count(), 5);
          assert.match(
            await page.locator(".advisor-result").first().innerText(),
            /M1L008/,
          );
          assert.equal(await page.locator(".advisor-score").count(), 0);
          await page
            .locator(".advisor-result")
            .first()
            .scrollIntoViewIfNeeded();
          await capture("advisor-results");
          await capture("advisor-result-thumbnail");
          if (name === "Chrome" && width === 1366) {
            await page.route("**/api/advisor/messages", (route) =>
              route.abort("failed"),
            );
            await page
              .getByLabel("Nội dung tin nhắn")
              .fill("Đổi sang 20 triệu");
            await page
              .getByRole("button", { name: "Gửi", exact: true })
              .click();
            await page.getByRole("alert").waitFor();
            assert.equal(await page.locator(".advisor-result").count(), 0);
            assert.equal(await confirm.count(), 0);
            await page.unroute("**/api/advisor/messages");
            await page
              .getByRole("button", { name: "Gửi", exact: true })
              .click();
            await confirm.waitFor();
            await confirm.click();
            await page.locator(".advisor-result").first().waitFor();
            entry.checks.push(
              "Lost edit request keeps old cards hidden and supports resend",
            );
          }
          await page.reload();
          await page.locator(".advisor-result").first().waitFor();
          assert.match(
            await page.locator(".advisor-result").first().innerText(),
            /M1L008/,
          );
          for (const text of [
            "Bạn thấy thời tiết ở Đà Nẵng hôm nay thế nào",
            "Máy thứ hai thì sao?",
          ]) {
            await page.getByLabel("Nội dung tin nhắn").fill(text);
            await page
              .getByRole("button", { name: "Gửi", exact: true })
              .click();
            await page.locator(".advisor-result").first().waitFor();
            assert.equal(await page.locator(".advisor-result").count(), 5);
            assert.equal(await confirm.count(), 0);
          }
          await page
            .locator(".chat-message.assistant")
            .last()
            .scrollIntoViewIfNeeded();
          await capture("advisor-contextual-followup");
          entry.checks.push(
            "Weather and second-product follow-up preserve ranked cards, with model prose and no repeated confirmation",
          );
          await page
            .locator(".advisor-result")
            .nth(0)
            .getByRole("button", { name: "+ So sánh", exact: true })
            .click();
          await page
            .locator(".advisor-result")
            .nth(1)
            .getByRole("button", { name: "+ So sánh", exact: true })
            .click();
          await page
            .locator(".advisor-result")
            .nth(2)
            .getByRole("button", { name: "+ So sánh", exact: true })
            .click();
          assert.equal(
            await page
              .locator(".advisor-result")
              .nth(3)
              .getByRole("button", { name: "+ So sánh", exact: true })
              .isDisabled(),
            true,
          );
          await page
            .getByRole("navigation", { name: "Điều hướng chính" })
            .getByRole("link", { name: "So sánh", exact: true })
            .click();
          await page
            .getByRole("heading", { name: "So sánh laptop", exact: true })
            .waitFor();
          await capture("compare");
          await page
            .locator(".comparison-table tbody tr")
            .last()
            .scrollIntoViewIfNeeded();
          await capture("compare-without-benchmark");
          assert.equal(
            await page.getByText("Dữ liệu benchmark", { exact: true }).count(),
            0,
          );
          assert.equal(
            await page
              .getByRole("link", {
                name: "Xem dữ liệu theo nguồn",
                exact: true,
              })
              .count(),
            0,
          );
          assert.equal(await page.locator(".compare-product").count(), 3);
          const incomplete = await (
            await page.request.get(base + "/api/products/M1L008")
          ).json();
          incomplete.hardware.ram_gb = null;
          await page.route("**/api/products/M1L008", (route) =>
            route.fulfill({ json: incomplete }),
          );
          await page.reload();
          await page
            .locator(".comparison-table")
            .getByText("Chưa có dữ liệu", { exact: true })
            .first()
            .waitFor();
          await capture("compare-missing-fixture");
          await page.unroute("**/api/products/M1L008");
          entry.checks.push(
            "Comparison caps at 3; intercepted missing RAM stays unknown",
          );
          entry.checks.push(
            "Outage without form; retry, natural-language summary, explicit confirmation, 5 R3 results, reload and comparison; no public scores/benchmark links",
          );
          await page.goto(base + "/san-pham/M1L008");
          await page
            .getByRole("heading", {
              name: "Thông số kỹ thuật chi tiết",
              exact: true,
            })
            .waitFor();
          assert.equal(
            await page
              .getByRole("heading", {
                name: "Dữ liệu đo đạc & Tham chiếu hiệu năng",
                exact: true,
              })
              .count(),
            0,
          );
          await capture("product-without-benchmark");
          await page
            .getByRole("button", { name: "Thêm vào giỏ hàng", exact: true })
            .click();
          await page.waitForURL(base + "/gio-hang");
          await page
            .getByRole("link", { name: /Tiếp tục thanh toán/ })
            .waitFor();
          await capture("cart");
          await page.getByRole("link", { name: /Tiếp tục thanh toán/ }).click();
          await page.getByLabel("Số điện thoại").fill("");
          await page
            .getByRole("button", { name: "Đặt hàng", exact: true })
            .click();
          assert.ok((await page.locator("input:invalid").count()) > 0);
          await page.getByLabel("Họ và tên").fill("Người nhận thử");
          await page.getByLabel("Số điện thoại").fill("0901234567");
          await page
            .getByLabel("Địa chỉ nhận hàng")
            .fill("Địa chỉ kiểm thử riêng");
          await capture("checkout");
          await page
            .getByRole("button", { name: "Đặt hàng", exact: true })
            .click();
          await page.waitForURL(/dat-hang-thanh-cong/);
          await page
            .getByRole("heading", { name: "Đặt hàng thành công", exact: true })
            .waitFor();
          await capture("success");
          await page.reload();
          await page
            .getByRole("heading", { name: "Đặt hàng thành công", exact: true })
            .waitFor();
          await page
            .getByRole("link", { name: "Xem đơn hàng", exact: true })
            .click();
          await page
            .getByRole("button", { name: "Hủy đơn hàng", exact: true })
            .click();
          await page.getByText("Đã hoàn tiền", { exact: true }).waitFor();
          await capture("order-cancelled");
          entry.checks.push(
            "Cart, required checkout fields, purchase, success reload, order and cancellation",
          );
          await page.goto(base + "/dang-nhap");
          await page
            .getByRole("textbox", { name: "Email", exact: true })
            .fill("admin-ui@example.test");
          await page.getByLabel(/^Mật khẩu/).fill(adminPassword);
          await page
            .getByRole("button", { name: "Đăng nhập", exact: true })
            .click();
          await page.waitForURL(base + "/quan-tri/san-pham");
          await page.locator(".admin-product-name").first().waitFor();
          await page.getByLabel("Dữ liệu tư vấn").selectOption("verified");
          await page.waitForURL(/data=verified/);
          await page.locator(".admin-product-name").first().waitFor();
          await capture("admin-products");
          await page.locator(".admin-product-name").first().click();
          await page.waitForURL(/\/sua$/);
          await page
            .getByRole("heading", { name: "Sửa sản phẩm", exact: true })
            .waitFor();
          await capture("admin-detail");
          entry.checks.push(
            "Admin login, accepted-source filter, product detail/edit access",
          );
          assert.deepEqual(errors, []);
          entry.status = "passed";
        } catch (error) {
          entry.status = "failed";
          entry.failure =
            error instanceof Error ? error.message : "Test failed";
          entry.line =
            error instanceof Error
              ? error.stack?.match(/m1-r3-browser-acceptance.ts:(\d+):\d+/)?.[1]
              : undefined;
          try {
            await page.screenshot({
              path: resolve(out, `${name}-${width}-failure.png`),
            });
          } catch {}
        } finally {
          entry.pageErrors = errors;
          await context.close();
          save();
          console.log(
            JSON.stringify({
              browser: name,
              width,
              status: entry.status,
              failure: entry.failure,
            }),
          );
        }
      }
      await browser.close();
      browser = undefined;
    }
    assert.equal(external, 0);
    const counts = (
      await pool.query(
        "SELECT (SELECT count(*)::int FROM orders) orders,(SELECT count(*)::int FROM orders WHERE status='cancelled') cancelled,(SELECT stock_quantity FROM products WHERE sku='M1L008') stock",
      )
    ).rows[0];
    report.privateCommerce = counts;
    assert.equal(counts.orders, 4);
    assert.equal(counts.cancelled, 4);
    assert.equal(
      counts.stock,
      products.find((p) => p.sku === "M1L008").stock_quantity,
    );
    report.status =
      report.cases.length === 4 &&
      report.cases.every((c: any) => c.status === "passed")
        ? "passed"
        : "failed";
  } finally {
    await finishCleanup(
      [
        { name: "browser", run: async () => browser?.close() },
        { name: "vite", run: async () => web?.close() },
        { name: "app", run: async () => app?.close() },
        { name: "pool", run: async () => pool.end() },
        {
          name: "schema",
          run: async () => {
            if (created) {
              await control.query(`DROP SCHEMA "${schema}" CASCADE`);
              assert.equal(
                (
                  await control.query(
                    "SELECT 1 FROM pg_namespace WHERE nspname=$1",
                    [schema],
                  )
                ).rowCount,
                0,
              );
            }
          },
        },
        {
          name: "public_preserved",
          run: async () => {
            if (before) {
              const after = await inventory(control);
              assert.deepEqual(after, before);
              report.publicTablesUnchanged = 20;
              report.publicInventory = after;
            }
          },
        },
        { name: "control", run: async () => control.end() },
        {
          name: "fetch",
          run: () => {
            globalThis.fetch = originalFetch;
          },
        },
      ],
      (name, ok) => report.cleanup.push({ name, ok }),
    );
  }
}
main()
  .catch((error) => {
    report.status = "failed";
    report.failure =
      error instanceof assert.AssertionError
        ? error.message
        : "Execution or cleanup failed";
    report.errorCode = (error as any).code;
    process.exitCode = 1;
  })
  .finally(() => {
    report.completedAt = new Date().toISOString();
    save();
    console.log(
      JSON.stringify({
        status: report.status,
        cases: report.cases.length,
        report: resolve(out, "report.json"),
      }),
    );
    if (report.status !== "passed") process.exitCode = 1;
  });
