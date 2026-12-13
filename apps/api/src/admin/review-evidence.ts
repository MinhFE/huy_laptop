import {
  auditedIssues,
  ISSUE_CATALOGUE_VERSION,
  ISSUE_DATASET_VERSION,
} from "./source-issues";
import { referenceSources } from "./reference-policy";

export const REVIEW_POLICY = {
  version: "review-crosscheck-2026-11-15-v1",
  catalogueVersion: ISSUE_CATALOGUE_VERSION,
  test: "Time Spy standard",
  compatibility: "1.x",
  settingsBasis:
    "Inferred from review, consistent same-run triple and UL rules; original result unavailable",
  summaryVi:
    "Time Spy tiêu chuẩn thuộc nhóm 1.x. Thiết lập chuẩn được suy luận từ bài review, bộ ba điểm và quy tắc UL; chưa có kết quả gốc. Time Spy Extreme không thuộc phạm vi này.",
} as const;
export type IssueResolution = { id: string; note: string; url: string };
const descriptions: Record<string, string> = {
  gpu_benchmark_version_not_reported:
    "Phiên bản cụ thể của bài đo GPU chưa được nguồn công bố",
  gpu_render_settings_not_independently_verified:
    "Thiết lập bài đo GPU chưa được xác minh trực tiếp",
  weight_uses_manufacturer_nominal:
    "Khối lượng đang dùng thông số danh định của hãng",
  source_ssd_manufacturer_conflict_capacity_consistent:
    "Tên hãng SSD giữa các phần nguồn chưa thống nhất",
  source_model_typo: "Tên model giữa các phần nguồn chưa thống nhất",
  confirm_tested_ssd_capacity:
    "Cần đối chiếu dung lượng SSD của đúng máy được đo",
  source_display_text_conflict:
    "Thông số màn hình trong nội dung nguồn chưa thống nhất",
  confirm_tested_weight: "Cần đối chiếu khối lượng của đúng cấu hình được đo",
  source_title_display_typo:
    "Tiêu đề nguồn và thông số màn hình chưa thống nhất",
  source_model_code_conflict: "Mã model giữa các phần nguồn chưa thống nhất",
  source_cpu_name_typo: "Tên CPU trong nguồn cần đối chiếu",
  source_vram_text_conflict:
    "Dung lượng VRAM giữa các phần nguồn chưa thống nhất",
  review_unit_thermal_limitation:
    "Máy được review có giới hạn nhiệt cần ghi rõ",
  source_display_table_conflict:
    "Bảng thông số màn hình và nội dung nguồn chưa thống nhất",
  default_factory_gpu_overclock: "Máy đo dùng ép xung GPU mặc định từ hãng",
  time_spy_triplet_conflict:
    "Bộ ba điểm Time Spy trong nguồn có mâu thuẫn số học",
};
export const validEvidenceUrl = (v: unknown) => {
  try {
    const u = new URL(String(v));
    return (
      ["http:", "https:"].includes(u.protocol) && !u.username && !u.password
    );
  } catch {
    return false;
  }
};
export const hasEvidenceText = (v: unknown) =>
  typeof v === "string" &&
  !!v.trim() &&
  !/^(unknown|not[ _]independently[ _]verified|unverified|n\/?a|chưa xác định|chưa đối chiếu|chưa được nguồn công bố)$/i.test(
    v.trim(),
  );
export function reviewEvidence(row: any) {
  const e = row.document.provenance?.review_evidence ?? {};
  return {
    method: e.method ?? "direct_result",
    total: e.total ?? null,
    cpuSubscore: e.cpuSubscore ?? null,
    locator: e.locator ?? "",
    basisUrl: e.basisUrl ?? "",
    note: e.note ?? "",
    resolutions: (Array.isArray(e.resolutions)
      ? e.resolutions
      : []) as IssueResolution[],
  };
}
export function sourceIssues(row: any) {
  const canonical =
    row.dataset_version === ISSUE_DATASET_VERSION
      ? (auditedIssues[row.sku] ?? [])
      : [];
  const live = Array.isArray(row.document.quality?.issues)
    ? row.document.quality.issues.filter(
        (id: unknown) =>
          typeof id === "string" && id !== "admin_data_requires_source_review",
      )
    : [];
  return [...new Set<string>([...canonical, ...live])].sort().map((id) => ({
    id,
    description: descriptions[id] ?? "Vấn đề nguồn cần đối chiếu: " + id,
    origin: canonical.includes(id)
      ? ISSUE_CATALOGUE_VERSION
      : "product_source_issue",
  }));
}
export function timeSpyConsistent(
  total: unknown,
  graphics: unknown,
  cpu: unknown,
) {
  if (
    ![total, graphics, cpu].every(
      (v) => typeof v === "number" && Number.isSafeInteger(v) && v > 0,
    )
  )
    return false;
  const t = total as number,
    g = graphics as number,
    c = cpu as number;
  const score = (a: number, b: number) => 1 / (0.85 / a + 0.15 / b);
  return (
    score(g - 0.5, c - 0.5) <= t + 0.5 && score(g + 0.5, c + 0.5) >= t - 0.5
  );
}
export function evidenceSummary(snapshot: any) {
  if (!snapshot) return null;
  const e = reviewEvidence({ document: snapshot }),
    gpu = snapshot.benchmarks?.gpu ?? {},
    cpu = snapshot.benchmarks?.cpu ?? {};
  const source = (measure: any) =>
    measure.source_url ?? snapshot.sources?.[measure.source_id]?.url ?? null;
  return {
    ...e,
    ...(e.method === "reference_sources"
      ? { referenceSources: referenceSources(snapshot) }
      : {}),
    policy: snapshot.reviewPolicy ?? null,
    issues: (snapshot.sourceIssues ?? []).map((i: any) => ({
      ...i,
      resolution: e.resolutions.find((r) => r.id === i.id) ?? null,
    })),
    graphics: gpu.score ?? null,
    gpuVersion: gpu.version ?? null,
    gpuResolution: gpu.render_resolution_px ?? null,
    cpuScore: cpu.score ?? null,
    cpuVersion: cpu.version ?? null,
    sources: { cpu: source(cpu), gpu: source(gpu) },
  };
}
