// Synthetic arithmetic/source fixtures only; never loaded into the live catalogue.
import {
  technicalFingerprint,
  technicalSnapshot,
  sourceKey,
} from "../src/admin/source-review";
export const needs = {
  confirmed: true,
  budgetVnd: 20000000,
  purpose: "office_study",
};
export function parameters(): any {
  return {
    schema_version: 1,
    version: "synthetic-m1-v1",
    status: "accepted_experimental_m1",
    active: true,
    dataset_sha256: "0".repeat(64),
    evidence_sha256: "0".repeat(64),
    units: {
      cpu: "Geekbench_6_multi_core_points",
      gpu: "Time_Spy_graphics_points",
      ram: "GB_nominal",
      ssd: "GB_nominal_1TB_equals_1000GB",
      weight: "kg_excluding_charger",
      price: "VND_integer",
    },
    weighting: {
      criteria: ["cpu", "gpu", "ram", "ssd", "weight", "price"],
      numerator: 1,
      denominator: 6,
    },
    semantics: "Synthetic test configuration only",
    acceptance: {
      accepted_at: "2026-11-08T00:00:00.000Z",
      basis: "Synthetic fixture, not actual data acceptance",
    },
    profiles: ["office_study", "programming", "gaming"].map((group) => ({
      group,
      label_vi: group,
      anchor_sku: "FIXTURE",
      source_id: "FIXTURE",
      source_url: "https://example.test/fixture",
      targets: { cpu: 10000, gpu: 5000, ram: 16, ssd: 512, weight: 1.5 },
      selection_basis: "Synthetic arithmetic fixture",
      value_basis: "Synthetic test values",
      test_profile: "Synthetic",
      source_acceptance: "verified",
    })),
  };
}
export function candidate(sku = "A", patch: any = {}): any {
  return {
    sku,
    brand: "Fixture",
    model: "Synthetic",
    recordVersion: 1,
    datasetVersion: "fixture",
    active: true,
    deleted: false,
    stock: 1,
    priceVnd: 15000000,
    values: { cpu: 10000, gpu: 2500, ram: 16, ssd: 512, weight: 1.5 },
    source: { status: "verified", fingerprint: "f".repeat(64), reviewId: "1" },
    ...patch,
  };
}

export async function seedRankingFixture(client: any) {
  const source = {
    url: "https://example.test/review",
    accessed_at: "2026-11-01",
    evidence_locator: "Synthetic source",
  };
  await client.query("INSERT INTO dataset_sources VALUES($1,$2,$3)", [
    "fixture",
    "FIXTURE",
    JSON.stringify(source),
  ]);
  const document = {
    hardware: {
      cpu: "Intel Core synthetic",
      gpu: "Synthetic GPU",
      ram_gb: 16,
      ssd_gb: 512,
      weight_kg: 1.5,
      weight_basis: "Synthetic fixture excluding charger",
    },
    benchmarks: {
      cpu: {
        name: "Geekbench 6",
        metric: "multi_core",
        version: "6.2.2",
        score: 10000,
        source_id: "FIXTURE",
      },
      gpu: {
        name: "Time Spy",
        metric: "graphics",
        version: "1.2",
        score: 2500,
        source_id: "FIXTURE",
        render_resolution_px: "2560x1440",
        settings_verification: "Standard preset in synthetic result",
      },
      conditions:
        "Synthetic fixture: complete configuration, standard run, measured weight",
    },
    provenance: { review_source_id: "FIXTURE" },
    quality: { m1_data_acceptance: "accepted" },
  };
  await client.query(
    "INSERT INTO products(sku,brand,model,price_vnd,stock_quantity,active,deleted,record_version,document,dataset_version) VALUES($1,$2,$3,$4,$5,true,false,1,$6,$7)",
    [
      "FIXTURE",
      "Fixture",
      "Synthetic",
      15000000,
      1,
      JSON.stringify(document),
      "fixture",
    ],
  );
  const row = (await client.query("SELECT * FROM products WHERE sku='FIXTURE'"))
    .rows[0];
  const technical = technicalSnapshot(
    row,
    new Map([[sourceKey("fixture", "FIXTURE"), source]]),
  );
  await client.query(
    "INSERT INTO product_source_reviews(product_sku,action,actor_name,product_version,technical_fingerprint,checklist,note,snapshot) VALUES($1,$2,$3,1,$4,$5,$6,$7)",
    [
      "FIXTURE",
      "verify",
      "Synthetic reviewer",
      technicalFingerprint(technical),
      JSON.stringify({
        configuration: true,
        cpu: true,
        gpu: true,
        conflicts: true,
      }),
      "Synthetic fixture only",
      JSON.stringify(technical),
    ],
  );
}
