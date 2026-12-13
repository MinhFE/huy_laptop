// Independent from the legacy evidence policy: old snapshots and fingerprints keep their original contract.
export const REFERENCE_POLICY = {
  version: "reference_sources_v1",
  test: "Time Spy standard",
  compatibility: "Geekbench 6.1–6.3 without SME; Time Spy Graphics standard",
  summaryVi:
    "Điểm và cấu hình được đối chiếu với bài review hoặc tài liệu nhà cung cấp; thông tin chưa biết được để trống.",
} as const;
export type ReferenceSource = {
  type: "" | "review" | "supplier";
  name: string;
  reference: string;
  accessedAt: string;
};
export const referenceUrl = (value: unknown) => {
  try {
    const u = new URL(String(value));
    return (
      ["http:", "https:"].includes(u.protocol) && !u.username && !u.password
    );
  } catch {
    return false;
  }
};
export const referenceText = (value: unknown) =>
  typeof value === "string" &&
  !!value.trim() &&
  !/^(unknown|unverified|n\/?a|not[ _]independently[ _]verified|chưa xác định|chưa đối chiếu|chưa được nguồn công bố)$/i.test(
    value.trim(),
  );
export const supplierReference = (value: string) =>
  referenceUrl(value) ||
  (referenceText(value) &&
    !/(?:^[a-z][a-z\d+.-]*:|^\/\/|[\u0000-\u001f\u007f])/i.test(value));
export const hasNonSmeEvidence = (value: unknown) =>
  typeof value === "string" &&
  /without[ _-]?SME|no[ _-]?SME|không dùng SME/i.test(value);
export const requiresNonSmeEvidence = (cpu: unknown, version: unknown) =>
  String(version ?? "").startsWith("6.3") &&
  !/\b(?:Intel|AMD|Ryzen|Xeon|x86(?:_64)?)\b/i.test(String(cpu ?? ""));
export function referenceSources(snapshot: any): {
  cpu: ReferenceSource;
  gpu: ReferenceSource;
} {
  const result = {} as { cpu: ReferenceSource; gpu: ReferenceSource };
  for (const key of ["cpu", "gpu"] as const) {
    const saved = snapshot.provenance?.review_evidence?.referenceSources?.[key],
      measure = snapshot.benchmarks?.[key] ?? {};
    const candidate = snapshot.sources?.[measure.source_id],
      source =
        candidate &&
        (!measure.source_url || measure.source_url === candidate.url)
          ? candidate
          : undefined;
    const kind = source?.kind,
      type = ["first_hand_review", "review"].includes(kind)
        ? "review"
        : ["supplier", "supplier_document"].includes(kind)
          ? "supplier"
          : "";
    result[key] = saved
      ? {
          type: saved.type ?? "",
          name: saved.name ?? "",
          reference: saved.reference ?? "",
          accessedAt: saved.accessedAt ?? "",
        }
      : {
          type,
          name: source?.title ?? source?.name ?? "",
          reference: measure.source_url ?? source?.url ?? "",
          accessedAt: measure.accessed_at ?? source?.accessed_at ?? "",
        };
  }
  return result;
}
export function adoptReferenceEvidence(document: any, snapshot: any) {
  return {
    ...document,
    provenance: {
      ...document.provenance,
      review_evidence: {
        ...document.provenance?.review_evidence,
        method: "reference_sources",
        referenceSources: referenceSources(snapshot),
      },
    },
  };
}
export function referenceEligibility(snapshot: any, price: number) {
  const h = snapshot.hardware ?? {},
    b = snapshot.benchmarks ?? {},
    cpu = b.cpu ?? {},
    gpu = b.gpu ?? {},
    note = snapshot.provenance?.review_evidence?.note ?? "";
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
    ["price", "Giá bán", price],
  ] as const;
  const positive = (v: unknown) =>
    typeof v === "number" && Number.isFinite(v) && v > 0;
  for (const [field, label, value] of numeric)
    check(positive(value), field, label, "Cần giá trị lớn hơn 0 và có căn cứ.");
  check(
    referenceText(h.cpu) && referenceText(h.gpu),
    "cpu",
    "Cấu hình CPU/GPU",
    "Cần xác định cấu hình đã đo.",
  );
  check(
    /^Geekbench 6(?:[ -]+Multi[ -]?Core)?$/i.test(String(cpu.name).trim()) &&
      cpu.metric === "multi_core",
    "cpuBenchmark",
    "Loại điểm CPU",
    "Cần điểm Geekbench 6 đa nhân.",
  );
  const cpuVersion = String(cpu.version ?? "");
  check(
    /^6\.[123](?:\.\d+)?$/.test(cpuVersion) &&
      cpu.sme_enabled !== true &&
      (!cpu.compatibility_group ||
        cpu.compatibility_group === "geekbench_6_1_to_6_3_without_SME") &&
      (!requiresNonSmeEvidence(h.cpu, cpuVersion) ||
        (!snapshot.provenance?.review_evidence?.cpuNonSmeProofStale &&
          hasNonSmeEvidence(note))),
    "cpuVersion",
    "Phiên bản bài đo CPU",
    "Cần Geekbench 6.1–6.3 tương thích, không dùng SME.",
  );
  check(
    /^(?:3DMark[ -]+)?Time Spy(?:[ -]+Graphics)?$/i.test(
      String(gpu.name).trim(),
    ) && gpu.metric === "graphics",
    "gpuBenchmark",
    "Loại điểm GPU",
    "Cần điểm Time Spy Graphics tiêu chuẩn.",
  );
  check(
    !referenceText(gpu.version) ||
      /^1\.[012](?:\.0)?$/.test(String(gpu.version).trim()),
    "gpuVersion",
    "Phiên bản bài đo GPU",
    "Phiên bản đã ghi không thuộc Time Spy tiêu chuẩn 1.0–1.2.",
  );
  check(
    !referenceText(gpu.render_resolution_px) ||
      /^2560\s*[x×]\s*1440$/i.test(String(gpu.render_resolution_px).trim()),
    "gpuResolution",
    "Độ phân giải bài đo GPU",
    "Độ phân giải đã ghi không thuộc Time Spy tiêu chuẩn.",
  );
  const settings = String(gpu.settings_verification ?? "");
  check(
    !referenceText(settings) ||
      (/(?:\bstandard\b|\bdefault\b|tiêu chuẩn|mặc định)/i.test(settings) &&
        !/(?:\b(?:custom|not|no|non|extreme)\b|non[\s_-]*(?:standard|default)|không|chưa)/i.test(
          settings,
        )),
    "gpuSettings",
    "Thiết lập bài đo GPU",
    "Thiết lập đã ghi không xác nhận Time Spy tiêu chuẩn.",
  );
  const refs = referenceSources(snapshot);
  for (const key of ["cpu", "gpu"] as const) {
    const source = refs[key],
      label = key.toUpperCase();
    check(
      source.type === "review" || source.type === "supplier",
      key + "SourceType",
      "Loại nguồn " + label,
      "Chọn bài review hoặc nhà cung cấp.",
    );
    check(
      referenceText(source.name),
      key + "SourceName",
      "Tên nguồn " + label,
      "Cần tên nguồn để đối chiếu.",
    );
    check(
      source.type === "supplier"
        ? supplierReference(source.reference)
        : referenceUrl(source.reference),
      key + "SourceReference",
      "Tham chiếu " + label,
      source.type === "supplier"
        ? "Cần link hoặc mã tài liệu có thể tìm lại."
        : "Bài review cần URL HTTP/HTTPS hợp lệ.",
    );
    const date = source.accessedAt;
    check(
      /^\d{4}-\d{2}-\d{2}$/.test(date) &&
        Number.isFinite(Date.parse(date)) &&
        new Date(date).toISOString().startsWith(date) &&
        date <= new Date().toISOString().slice(0, 10),
      key + "Accessed",
      "Ngày ghi nhận " + label,
      "Cần ngày hợp lệ, không ở tương lai.",
    );
  }
  const informational = new Set([
    "gpu_benchmark_version_not_reported",
    "gpu_render_settings_not_independently_verified",
    "weight_uses_manufacturer_nominal",
  ]);
  const issues = (snapshot.sourceIssues ?? []).map((issue: any) => ({
    ...issue,
    noteRequired: !informational.has(issue.id),
  }));
  if (issues.some((issue: any) => issue.noteRequired))
    check(
      referenceText(note),
      "evidenceNote",
      "Ghi chú đối chiếu",
      "Cần giải thích các mâu thuẫn đã biết trong ghi chú đối chiếu.",
    );
  check(
    Object.values(snapshot.sources ?? {}).every(Boolean),
    "conditions",
    "Nguồn tham chiếu",
    "Có nguồn tham chiếu không còn tồn tại.",
  );
  return {
    eligible: blockers.length === 0,
    blockers,
    issues,
    missing: numeric.some(([, , v]) => !positive(v)),
  };
}
