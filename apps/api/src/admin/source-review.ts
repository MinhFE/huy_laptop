import { createHash } from "node:crypto";
import type { PoolClient } from "pg";
import {
  REVIEW_POLICY,
  reviewEvidence,
  sourceIssues,
  timeSpyConsistent,
  evidenceSummary,
} from "./review-evidence";
import {
  REFERENCE_POLICY,
  referenceEligibility,
  adoptReferenceEvidence,
  referenceSources,
  referenceUrl,
} from "./reference-policy";

type SourceMap = Map<string, any>;
export const sourceKey = (version: string, id: string) =>
  JSON.stringify([version, id]);
const canonical = (value: any): any =>
  Array.isArray(value)
    ? value.map(canonical)
    : value && typeof value === "object"
      ? Object.fromEntries(
          Object.keys(value)
            .sort()
            .map((k) => [k, canonical(value[k])]),
        )
      : value;
const positive = (v: unknown) =>
  typeof v === "number" && Number.isFinite(v) && v > 0;
const known = (v: unknown) =>
  typeof v === "string" &&
  !!v.trim() &&
  !/^(unknown|not[ _]independently[ _]verified|unverified|n\/?a|chưa xác định|chưa đối chiếu)$/i.test(
    v.trim(),
  );
const url = (v: unknown) => {
  try {
    const u = new URL(String(v));
    return (
      ["http:", "https:"].includes(u.protocol) && !u.username && !u.password
    );
  } catch {
    return false;
  }
};
const date = (v: unknown) =>
  typeof v === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(v) &&
  Number.isFinite(Date.parse(v)) &&
  new Date(v).toISOString().startsWith(v) &&
  v <= new Date().toISOString().slice(0, 10);
export const cpuName = (v: unknown) =>
  /^Geekbench 6(?:[ -]+Multi[ -]?Core)?$/i.test(String(v).trim());
export const gpuName = (v: unknown) =>
  /^(?:3DMark[ -]+)?Time Spy(?:[ -]+Graphics)?$/i.test(String(v).trim());

export async function reviewContext(c: PoolClient, rows: any[], lock = false) {
  const versions = [...new Set(rows.map((r) => r.dataset_version))],
    skus = rows.map((r) => r.sku);
  const sourceRows = versions.length
    ? (
        await c.query(
          "SELECT dataset_version,id,document FROM dataset_sources WHERE dataset_version=ANY($1::text[]) ORDER BY dataset_version,id" +
            (lock ? " FOR SHARE" : ""),
          [versions],
        )
      ).rows
    : [];
  const latestRows = skus.length
    ? (
        await c.query(
          "SELECT DISTINCT ON(product_sku) * FROM product_source_reviews WHERE product_sku=ANY($1::text[]) ORDER BY product_sku,id DESC",
          [skus],
        )
      ).rows
    : [];
  return {
    sources: new Map(
      sourceRows.map((s) => [sourceKey(s.dataset_version, s.id), s.document]),
    ),
    latest: new Map(latestRows.map((r) => [r.product_sku, r])),
  };
}

function referencedSources(row: any, sources: SourceMap) {
  const ids = new Set<string>();
  const visit = (value: any) => {
    if (!value || typeof value !== "object") return;
    for (const [key, v] of Object.entries(value)) {
      if (/(?:^|_)source_id$/.test(key) && typeof v === "string") ids.add(v);
      else if (/(?:^|_)source_ids$/.test(key) && Array.isArray(v))
        v.forEach((id) => {
          if (typeof id === "string") ids.add(id);
        });
      else if (v && typeof v === "object") visit(v);
    }
  };
  visit({
    hardware: row.document.hardware,
    benchmarks: row.document.benchmarks,
    provenance: row.document.provenance,
  });
  return Object.fromEntries(
    [...ids]
      .sort()
      .map((id) => [
        id,
        sources.get(sourceKey(row.dataset_version, id)) ?? null,
      ]),
  );
}
export function technicalSnapshot(row: any, sources: SourceMap) {
  return {
    sku: row.sku,
    brand: row.brand,
    model: row.model,
    hardware: row.document.hardware ?? {},
    benchmarks: row.document.benchmarks ?? {},
    provenance: row.document.provenance ?? {},
    sources: referencedSources(row, sources),
    reviewPolicy:
      row.document.provenance?.review_evidence?.method === "reference_sources"
        ? REFERENCE_POLICY
        : REVIEW_POLICY,
    sourceIssues: sourceIssues(row),
  };
}
export function technicalFingerprint(snapshot: any) {
  return createHash("sha256")
    .update(JSON.stringify(canonical(snapshot)))
    .digest("hex");
}
export const reviewEvent = (r: any) => ({
  id: String(r.id),
  action: r.action,
  actorName: r.actor_name,
  createdAt: r.created_at,
  productVersion: r.product_version,
  note: r.note,
  evidence: evidenceSummary(r.snapshot),
});

export function sourceReviewState(row: any, sources: SourceMap, latest?: any) {
  const snapshot = technicalSnapshot(row, sources),
    fingerprint = technicalFingerprint(snapshot),
    h = snapshot.hardware,
    b = snapshot.benchmarks,
    cpu = b.cpu ?? {},
    gpu = b.gpu ?? {};
  const projected = {
      ...adoptReferenceEvidence(snapshot, snapshot),
      reviewPolicy: REFERENCE_POLICY,
    },
    eligibility = referenceEligibility(projected, Number(row.price_vnd));
  const reference = {
    eligible: eligibility.eligible,
    blockers: eligibility.blockers,
    issues: eligibility.issues,
    evidence: evidenceSummary(projected),
  };
  if (snapshot.reviewPolicy.version === REFERENCE_POLICY.version) {
    const verified =
      reference.eligible &&
      latest?.action === "verify" &&
      latest.technical_fingerprint === fingerprint;
    const reason =
      latest?.action === "verify" && !verified
        ? "Thông số hoặc nguồn đã thay đổi; cần kiểm tra lại."
        : latest?.action === "invalidate" || latest?.action === "reopen"
          ? latest.note
          : "";
    const links = Object.fromEntries(
      Object.entries(referenceSources(snapshot))
        .filter(([, s]) => referenceUrl(s.reference))
        .map(([key, s]) => [key, s.reference]),
    );
    return {
      dataStatus: eligibility.missing
        ? "missing"
        : verified
          ? "verified"
          : "pending",
      review: {
        fingerprint,
        eligible: reference.eligible,
        blockers: reference.blockers,
        sources: links,
        current: verified ? reviewEvent(latest) : null,
        reason,
        evidence: evidenceSummary(snapshot),
        issues: reference.issues,
        tripletConsistent: null,
        reference,
      },
      snapshot,
    };
  }
  const blockers: { field: string; label: string; message: string }[] = [];
  const check = (
    ok: boolean,
    field: string,
    label: string,
    message: string,
  ) => {
    if (!ok) blockers.push({ field, label, message });
  };
  const numeric = [
    ["cpuScore", "Điểm CPU", cpu.score],
    ["gpuScore", "Điểm GPU", gpu.score],
    ["ram", "RAM", h.ram_gb],
    ["ssd", "SSD", h.ssd_gb],
    ["weight", "Khối lượng", h.weight_kg],
    ["price", "Giá bán", Number(row.price_vnd)],
  ] as const;
  for (const [field, label, value] of numeric)
    check(positive(value), field, label, "Cần giá trị lớn hơn 0 và có căn cứ.");
  check(
    known(h.cpu) && known(h.gpu),
    "cpu",
    "Cấu hình CPU/GPU",
    "Cần xác định cấu hình đã đo.",
  );
  check(
    cpuName(cpu.name) && cpu.metric === "multi_core",
    "cpuBenchmark",
    "Loại điểm CPU",
    "Cần điểm Geekbench 6 đa nhân.",
  );
  const cpuVersion = String(cpu.version ?? "");
  const compatibleCPU =
    /^6\.[123](?:\.\d+)?$/.test(cpuVersion) &&
    cpu.sme_enabled !== true &&
    (!cpu.compatibility_group ||
      cpu.compatibility_group === "geekbench_6_1_to_6_3_without_SME") &&
    (!cpuVersion.startsWith("6.3") ||
      /\b(?:Intel|AMD|Ryzen|Xeon|x86(?:_64)?)\b/i.test(h.cpu ?? "") ||
      /without[ _-]?SME|no[ _-]?SME|không dùng SME/i.test(
        b.conditions ?? snapshot.provenance.notes ?? "",
      ));
  check(
    compatibleCPU,
    "cpuVersion",
    "Phiên bản bài đo CPU",
    "Cần Geekbench 6.1–6.3 tương thích, không dùng SME.",
  );
  check(
    gpuName(gpu.name) && gpu.metric === "graphics",
    "gpuBenchmark",
    "Loại điểm GPU",
    "Cần điểm Time Spy Graphics tiêu chuẩn.",
  );
  const evidence = reviewEvidence(row),
    isReview = evidence.method === "review_crosscheck";
  check(
    ["review_crosscheck", "direct_result"].includes(evidence.method),
    "evidenceMethod",
    "Phương pháp bằng chứng",
    "Phương pháp bằng chứng không hợp lệ.",
  );
  check(
    (isReview && !known(gpu.version)) ||
      /^1\.[012](?:\.0)?$/.test(String(gpu.version ?? "").trim()),
    "gpuVersion",
    "Phiên bản bài đo GPU",
    "Cần căn cứ phiên bản Time Spy 1.0–1.2; build 3DMark không thay thế phiên bản bài đo.",
  );
  check(
    (isReview && !known(gpu.render_resolution_px)) ||
      /^2560\s*[x×]\s*1440$/i.test(
        String(gpu.render_resolution_px ?? "").trim(),
      ),
    "gpuResolution",
    "Độ phân giải bài đo GPU",
    "Cần căn cứ bài đo tiêu chuẩn 2560 × 1440.",
  );
  const settings = String(gpu.settings_verification ?? "");
  const legacyStandard =
    known(settings) &&
    /standard|default|tiêu chuẩn|mặc định/i.test(settings) &&
    !/custom|not[ _]verified|unverified|chưa|không xác minh/i.test(settings);
  const reviewStandard =
    legacyStandard &&
    /(?:\bstandard\b|\bdefault\b|tiêu chuẩn|mặc định)/i.test(settings) &&
    !/(?:\b(?:not|no|non|extreme)\b|non[\s_-]*(?:standard|default)|không|chưa)/i.test(
      settings,
    );
  check(
    isReview ? !known(settings) || reviewStandard : legacyStandard,
    "gpuSettings",
    "Thiết lập bài đo GPU",
    "Cần đối chiếu thiết lập tiêu chuẩn và ghi căn cứ.",
  );
  if (isReview) {
    check(
      timeSpyConsistent(evidence.total, gpu.score, evidence.cpuSubscore),
      "timeSpyTotal",
      "Bộ ba điểm Time Spy",
      "Cần tổng, Graphics và CPU của cùng lần đo, khớp công thức trong khoảng làm tròn.",
    );
    check(
      known(evidence.locator),
      "evidenceLocator",
      "Vị trí bằng chứng",
      "Ghi mục, bảng hoặc ảnh chứa kết quả của cùng lần đo.",
    );
    check(
      url(evidence.basisUrl),
      "evidenceBasisUrl",
      "Căn cứ tương thích và thiết lập chuẩn",
      "Cần URL căn cứ cho suy luận Time Spy tiêu chuẩn nhóm 1.x.",
    );
    check(
      known(evidence.note),
      "evidenceNote",
      "Ghi chú đối chiếu",
      "Ghi căn cứ tương thích, cấu hình/mode và giới hạn suy luận.",
    );
    for (const issue of snapshot.sourceIssues) {
      const r = evidence.resolutions.find((r) => r.id === issue.id);
      check(
        !!r && known(r.note) && url(r.url),
        "issue-" + issue.id,
        issue.description,
        "Cần giải trình và URL bằng chứng riêng cho vấn đề này.",
      );
    }
  }
  const links: Record<string, string> = {};
  for (const [key, measure] of [
    ["cpu", cpu],
    ["gpu", gpu],
  ] as const) {
    const source = measure.source_id
      ? sources.get(sourceKey(row.dataset_version, measure.source_id))
      : undefined;
    const sourceURL = measure.source_url ?? source?.url,
      accessed = measure.accessed_at ?? source?.accessed_at;
    check(
      url(sourceURL),
      key + "Source",
      "Nguồn " + key.toUpperCase(),
      "Cần URL nguồn HTTP/HTTPS hợp lệ.",
    );
    check(
      date(accessed),
      key + "Accessed",
      "Ngày truy cập " + key.toUpperCase(),
      "Cần ngày truy cập hợp lệ, không ở tương lai.",
    );
    if (url(sourceURL)) links[key] = sourceURL;
  }
  check(
    Object.values(snapshot.sources).every(Boolean),
    "conditions",
    "Nguồn tham chiếu",
    "Có nguồn tham chiếu không còn tồn tại.",
  );
  const conditions = b.conditions ?? snapshot.provenance.notes;
  check(
    known(conditions),
    "conditions",
    "Cấu hình và điều kiện đo",
    "Cần ghi cấu hình và điều kiện đối chiếu.",
  );
  check(
    known(h.weight_basis) ||
      /weight|khối lượng|cân nặng|\bkg\b/i.test(conditions ?? ""),
    "conditions",
    "Căn cứ khối lượng",
    "Ghi căn cứ khối lượng trong cấu hình và điều kiện đo.",
  );
  const eligible = blockers.length === 0,
    verified =
      eligible &&
      latest?.action === "verify" &&
      latest.technical_fingerprint === fingerprint;
  const missing = numeric.some(([, , v]) => !positive(v));
  const reason =
    latest?.action === "verify" && !verified
      ? "Thông số hoặc nguồn đã thay đổi; cần kiểm tra lại."
      : latest?.action === "invalidate" || latest?.action === "reopen"
        ? latest.note
        : "";
  return {
    dataStatus: missing ? "missing" : verified ? "verified" : "pending",
    review: {
      fingerprint,
      eligible,
      blockers,
      sources: links,
      current: verified ? reviewEvent(latest) : null,
      reason,
      evidence: evidenceSummary(snapshot),
      issues: snapshot.sourceIssues.map((i) => ({
        ...i,
        resolution: evidence.resolutions.find((r) => r.id === i.id) ?? null,
      })),
      tripletConsistent: isReview
        ? timeSpyConsistent(evidence.total, gpu.score, evidence.cpuSubscore)
        : null,
      reference,
    },
    snapshot,
  };
}

export async function appendReview(
  c: PoolClient,
  row: any,
  action: "verify" | "reopen" | "invalidate",
  user: { id: string; name: string },
  sources: SourceMap,
  note: string,
  checklist: unknown = {},
) {
  const snapshot = technicalSnapshot(row, sources);
  await c.query(
    "INSERT INTO product_source_reviews(product_sku,action,actor_id,actor_name,product_version,technical_fingerprint,checklist,note,snapshot) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)",
    [
      row.sku,
      action,
      user.id,
      user.name,
      row.record_version,
      technicalFingerprint(snapshot),
      JSON.stringify(checklist),
      note,
      JSON.stringify(snapshot),
    ],
  );
}
