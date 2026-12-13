import { z } from "zod";
import type { PoolClient } from "pg";
import { DatasetError } from "./errors";
const positive = z.number().positive().finite();
const product = z
  .object({
    sku: z.string().regex(/^[A-Z0-9]+$/),
    brand: z.string().min(1),
    model: z.string().min(1),
    record_version: z.number().int().positive(),
    hardware: z
      .object({ ram_gb: positive, ssd_gb: positive, weight_kg: positive })
      .passthrough(),
    commercial: z
      .object({
        price_vnd: positive.int().max(Number.MAX_SAFE_INTEGER),
        stock_quantity: z.number().int().nonnegative(),
        is_active: z.boolean(),
        is_deleted: z.boolean(),
      })
      .passthrough(),
    benchmarks: z
      .object({
        cpu: z.object({ score: positive, source_id: z.string() }).passthrough(),
        gpu: z
          .object({
            score: positive,
            source_id: z.string(),
            version: z.string().nullable(),
          })
          .passthrough(),
      })
      .passthrough(),
    provenance: z
      .object({ review_source_id: z.string(), weight_source_id: z.string() })
      .passthrough(),
    quality: z.object({ m1_data_acceptance: z.string() }).passthrough(),
    media: z.array(z.record(z.string(), z.unknown())).min(1),
  })
  .passthrough();
const dataset = z
  .object({
    dataset_version: z.string().min(1),
    products: z.array(product).min(1),
    sources: z.array(z.object({ id: z.string(), url: z.url() }).passthrough()),
  })
  .passthrough();
export function validateDataset(raw: unknown) {
  const data = dataset.parse(raw);
  const skus = new Set<string>();
  const sources = new Set(data.sources.map((s) => s.id));
  if (sources.size !== data.sources.length)
    throw new DatasetError("Trùng mã nguồn");
  for (const p of data.products) {
    if (skus.has(p.sku)) throw new DatasetError(`Trùng SKU ${p.sku}`);
    skus.add(p.sku);
    for (const id of [
      p.provenance.review_source_id,
      p.provenance.weight_source_id,
      p.benchmarks.cpu.source_id,
      p.benchmarks.gpu.source_id,
    ])
      if (!sources.has(id))
        throw new DatasetError(`${p.sku}: thiếu nguồn ${id}`);
  }
  return data;
}
export async function seed(client: PoolClient, raw: unknown) {
  const data = validateDataset(raw);
  let inserted = 0;
  await client.query("BEGIN");
  try {
    for (const s of data.sources)
      await client.query(
        "INSERT INTO dataset_sources(dataset_version,id,document) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
        [data.dataset_version, s.id, s],
      );
    for (const p of data.products) {
      const result = await client.query(
        `INSERT INTO products(sku,brand,model,price_vnd,stock_quantity,active,deleted,record_version,document,dataset_version) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT(sku) DO NOTHING`,
        [
          p.sku,
          p.brand,
          p.model,
          p.commercial.price_vnd,
          p.commercial.stock_quantity,
          p.commercial.is_active,
          p.commercial.is_deleted,
          p.record_version,
          p,
          data.dataset_version,
        ],
      );
      inserted += result.rowCount ?? 0;
    }
    await client.query("COMMIT");
    return { inserted, skipped: data.products.length - inserted };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}
