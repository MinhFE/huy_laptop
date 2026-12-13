import { readFileSync } from "node:fs";
import sharp from "sharp";
import { createApplication } from "../src/app";
import { authDatabase } from "./auth-database";
import { seed } from "../src/database/seed";
export const newProduct = {
  sku: "ADMINTEST1",
  brand: "Huy",
  model: "Laptop thử",
  price: 15000000,
  stock: 3,
  cpu: "CPU thử",
  gpu: "GPU thử",
  ram: 16,
  ssd: 512,
};
export async function withProductImage(call: any) {
  const bytes = await sharp({
    create: { width: 8, height: 8, channels: 3, background: "#16324f" },
  })
    .png()
    .toBuffer();
  const response = await call("/admin/media", "POST", {
    filename: "fixture.png",
    base64: bytes.toString("base64"),
  });
  if (response.status !== 201) throw new Error("Fixture upload failed");
  return {
    ...newProduct,
    media: [
      {
        id: (await response.json()).id,
        alt: "Laptop thử",
        source: "",
        license: "Tự tạo",
        primary: true,
      },
    ],
  };
}
export async function adminFixture() {
  const env = await authDatabase();
  await seed(
    env.pool as any,
    JSON.parse(readFileSync("../../data/m1/laptops.json", "utf8")),
  );
  await env.auth.createAdmin({
    name: "Admin",
    email: "admin@example.test",
    password: "test-password",
  });
  const admin = await env.auth.login({
    email: "admin@example.test",
    password: "test-password",
  });
  const customer = await env.auth.register({
    name: "Customer",
    email: "customer@example.test",
    password: "test-password",
  });
  const app = await createApplication({
    pool: env.pool,
    onApplicationShutdown: async () => {},
  } as any);
  await app.listen(0, "127.0.0.1");
  const base = await app.getUrl();
  const call = (
    path: string,
    method = "GET",
    body?: unknown,
    token = admin.token,
    origin = "http://127.0.0.1:5173",
  ) =>
    fetch(base + "/api" + path, {
      method,
      headers: {
        Origin: origin,
        "Content-Type": "application/json",
        "X-Requested-With": "HuyLaptop",
        Cookie: "huy_session=" + token,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  return {
    ...env,
    admin,
    customer,
    call,
    close: async () => {
      await app.close();
      await env.db.close();
    },
  };
}
export function editBody(detail: any) {
  const { sku, ...form } = detail.form;
  return { ...form, version: detail.version };
}
