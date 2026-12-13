import { readFile, writeFile } from 'node:fs/promises';
import { inspectInputs } from './lib/ranking-inputs.mjs';

const root = new URL('../', import.meta.url);
const reportDirectory = new URL('docs/data-audit/2026-11-08/ranking-inputs/', root);
try {
  const [dataset, evidence, references] = await Promise.all([
    readFile(new URL('data/m1/laptops.json', root)),
    readFile(new URL('evidence.json', reportDirectory)),
    readFile(new URL('data/m1/reference-profiles/m1-v1.candidate.json', root)),
  ]);
  const report = inspectInputs(dataset, evidence, references);
  await writeFile(new URL('checks.json', reportDirectory), JSON.stringify(report, null, 2) + '\n');
  const table = report.observations.map(o => `| ${o.sku} | ${o.total} | ${o.graphics} | ${o.cpu_subscore} | ${o.calculated_total.toFixed(2)} | ${o.consistent ? 'Khớp khoảng làm tròn' : '**Mâu thuẫn**'} | ${o.retrieval === 'primary_page_text' ? 'Trang nguồn' : 'Trích đoạn chỉ mục'} |`).join('\n');
  const profiles = report.profiles.map(p => `| ${p.label_vi} | ${p.anchor_sku} | ${p.targets.cpu} | ${p.targets.gpu} | ${p.targets.ram} | ${p.targets.ssd} | ${p.targets.weight} |`).join('\n');
  const markdown = `# Kiểm tra đầu vào M1 — kết quả tái chạy\n\nSinh bằng \`node scripts/check-ranking-inputs.mjs\`; nguồn và căn cứ ở [README](README.md). Exit 0 chỉ xác nhận cấu trúc/tính toàn vẹn của hồ sơ. **Chưa nghiệm thu nguồn; chưa kích hoạt tham số.**\n\n- ${report.observations.length} quan sát: ${report.direct_count} từ nội dung trang nguồn, ${report.indexed_count} từ trích đoạn chỉ mục của chính URL nguồn.\n- ${report.consistent_count} bộ điểm phù hợp công thức UL trong khoảng làm tròn; ${report.contradictions.length} mâu thuẫn: ${report.contradictions.join(', ')}.\n- ${report.unverified_gpu_metadata_count} máy còn thiếu xác nhận phiên bản/settings của lần chạy GPU. Khớp công thức không tự giải quyết điều này.\n- SHA256 dataset: \`${report.dataset_sha256}\`.\n\n## Bộ điểm Time Spy\n\nCPU trong bảng này là **Time Spy CPU subscore**, không phải Geekbench dùng xếp hạng. Tổng chỉ phục vụ đối chiếu; GPU Graphics mới là tiêu chí xếp hạng. Giá trị tính là từ hai số đã làm tròn; kiểm tra dùng toàn bộ khoảng làm tròn bằng phân số nguyên chính xác.\n\n| SKU | Tổng công bố | Graphics | CPU subscore | Tổng tính | Đối chiếu | Cách truy xuất |\n|---|---:|---:|---:|---:|---|---|\n${table}\n\n## Mức tham khảo thử nghiệm, chưa kích hoạt\n\nKhông phải cấu hình tối thiểu hay cam kết hiệu năng công việc. Nguồn, điều kiện chạy và lý do lựa chọn nằm trong [JSON](../../../../data/m1/reference-profiles/m1-v1.candidate.json). Năm giá trị theo đúng cấu hình máy mốc; giá dùng ngân sách người mua. Sáu trọng số bằng chính xác 1/6.\n\n| Nhóm | Máy mốc | Geekbench 6 Multi | Time Spy Graphics | RAM GB | SSD GB (1 TB=1000 GB) | kg không sạc |\n|---|---|---:|---:|---:|---:|---:|\n${profiles}\n`;
  await writeFile(new URL('CHECKS.md', reportDirectory), markdown);
  console.log(JSON.stringify({ artifact_integrity: report.artifact_integrity, observations: report.observations.length,
    consistent: report.consistent_count, contradictions: report.contradictions,
    source_acceptance: report.source_acceptance, profiles_active: report.profiles_active }, null, 2));
} catch (error) {
  console.error(`Ranking input check failed: ${error.message}`);
  process.exitCode = 1;
}
