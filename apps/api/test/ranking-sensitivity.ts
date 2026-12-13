import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runSensitivity } from "./helpers/ranking-sensitivity";

if (!process.argv.includes("--research"))
  throw new Error(
    "Explicit --research required; this does not activate rankings",
  );
const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../..",
);
const inputs = [
  "data/m1/laptops.json",
  "docs/data-audit/2026-11-08/ranking-inputs/evidence.json",
  "data/m1/reference-profiles/m1-v1.candidate.json",
];
const bytes = inputs.map((p) => fs.readFileSync(path.join(root, p)));
const report = runSensitivity(...bytes),
  directory = path.join(root, "docs/data-audit/2026-11-11");
fs.mkdirSync(directory, { recursive: true });
fs.writeFileSync(
  path.join(directory, "sensitivity.json"),
  JSON.stringify(
    { ...report, generatedAt: new Date().toISOString() },
    null,
    2,
  ) + "\n",
);
const s = report.summary;
const count = (n: number, d: number) => (d ? `${n}/${d}` : "N/A");
const rows = report.cases.map(
  (c) =>
    `| ${c.id} | ${c.baseline.eligible} | ${c.baseline.top.map((p) => p.sku).join(", ") || "—"} | ${count(c.variationSummary.top1Changed, c.variationSummary.top1Applicable)} | ${count(c.variationSummary.top5Changed, c.variationSummary.top5Applicable)} | ${count(c.exclusionComparison.top5Retention.overlap, c.exclusionComparison.top5Retention.baseline)} |`,
);
const body = `# Độ nhạy số học của tham số candidate M1

**CHỈ NGHIÊN CỨU GIẢ ĐỊNH — CHƯA XÁC NHẬN NGUỒN, CHƯA KÍCH HOẠT XẾP HẠNG.**

Lệnh: từ source_code chạy \`node node_modules/tsx/dist/cli.mjs apps/api/test/ranking-sensitivity.ts --research\`. Không gọi AI, mạng hoặc DB. [JSON chi tiết](sensitivity.json) chứa nhu cầu, thứ tự, điểm, tỷ lệ bão hòa tiêu chí, biến thể và hash đầu vào.

Thực tế đầu vào: \`${report.realGate.status}\`, trả0 sản phẩm; ${report.originalState.pendingProducts} sản phẩm vẫn pending, profiles active=false. Các bảng dưới đây giả định điều kiện nguồn/tham số đã được đáp ứng để khảo sát riêng công thức trên giá trị đã công bố. Đây không phải kết quả phục vụ người mua hay bằng chứng chất lượng gợi ý.

## Thiết lập

24 nhu cầu:18 tổ hợp3 mục đích×ngân sách15/20/25/35/60/100 triệu, thêm6 ca RAM32/SSD2TB/khối lượng<1,6 hoặc≤1,6kg/hãng Lenovo/giá15–20triệu. Giá và tồn lấy từ dataset demo đã ghim, không phải giá thị trường hoặc tồn đang chạy.

Mỗi ca có12 biến thể: CPU/GPU/RAM/SSD/khối lượng, từng mức±10%, và cả5 mức cùng±10%. Tăng mức CPU/GPU/RAM/SSD làm khó đạt trần hơn; tăng mức khối lượng làm dễ đạt trần hơn. Biến thể đồng thời không đồng nghĩa mọi tiêu chí cùng khắt khe hơn. Sáu trọng số luôn bằng1/6, điều kiện bắt buộc giữ nguyên.

Tách một đối chiếu khác bỏ ${report.contradictorySkus.join(", ")} vì mâu thuẫn số học trong nguồn; không đoán sửa điểm. Lõi tính/sắp xếp là production engine, không có công thức thay thế. Bão hòa được đếm trên toàn bộ máy đủ điều kiện giả định, không chỉ top5.

## Kết quả

- ${s.targetPerturbations} lần biến đổi, ${s.top1Applicable} có kết quả ở cả hai phía; vị trí đầu không đổi ${count(s.top1Unchanged, s.top1Applicable)}. Không gọi ca rỗng là ổn định.
- Tập máy trong top5 đổi ở ${count(s.top5Changed, s.top5Applicable)} biến thể có ít nhất một phía có kết quả. Chỉ số này xét cả thêm và mất thành viên, không phải thứ tự; JSON có số đảo thứ tự giữa các máy chung và dịch chuyển hạng lớn nhất.
- Bỏ hai bản ghi mâu thuẫn: top1 đổi ở ${count(s.exclusionTop1Changed, s.exclusionTop1Applicable)} ca có kết quả cả hai phía; tập top5 đổi ở ${count(s.exclusionTop5Changed, s.exclusionTop5Applicable)} ca có ít nhất một phía có kết quả.
- Tỷ lệ giữ top5 dùng số máy top5 ban đầu làm mẫu số (có thể ít hơn5); mẫu số0 ghi N/A. Đây là độ nhạy cục bộ±10%, không phải khoảng tin cậy hay xác suất chất lượng.

| Nhu cầu | Số máy giả định hợp lệ | Top5 cơ sở (SKU) | Top1 đổi khi±10% | Tập top5 đổi khi±10% | Giữ top5 sau bỏ2 máy |
|---|---:|---|---:|---:|---:|
${rows.join("\n")}

## Giới hạn

Không dùng kết quả này để xác nhận nguồn hoặc tự chọn tham số có thứ hạng “đẹp”. Chưa có đánh giá phù hợp công việc/phần mềm, chưa thử thay máy mốc, giá thị trường, toàn bộ miền tham số hoặc bất định benchmark. Tính ổn định không thay thế bằng chứng lần đo GPU, xử lý mâu thuẫn và phê duyệt mức tham khảo. Các giá trị đầu vào và hồ sơ pending không thay đổi sau lệnh.
`;
fs.writeFileSync(path.join(directory, "SENSITIVITY.md"), body);
console.log(
  JSON.stringify({
    status: report.status,
    realGate: report.realGate,
    summary: s,
    output: "docs/data-audit/2026-11-11/SENSITIVITY.md",
  }),
);
