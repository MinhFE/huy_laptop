import { readFileSync,writeFileSync,mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import assert from 'node:assert/strict';
import { Pool } from 'pg';
import { config } from 'dotenv';

// Read-only audit. This script never approves records, seeds data or writes to PostgreSQL.
const root=fileURLToPath(new URL('../',import.meta.url));
const output=resolve(root,'docs/data-audit/2026-11-08');
const datasetBytes=readFileSync(resolve(root,'data/m1/laptops.json'));
const dataset=JSON.parse(datasetBytes),observations=JSON.parse(readFileSync(resolve(output,'source-observations.json'),'utf8'));
const observed=new Map(observations.observations.map(x=>[x.sku,x]));
const sources=new Map(dataset.sources.map(s=>[s.id,s]));
const positive=n=>typeof n==='number'&&Number.isFinite(n)&&n>0;
const safeUrl=value=>{try{const u=new URL(value);return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password;}catch{return false;}};
const issueLabels={
 weight_uses_manufacturer_nominal:'Khối lượng danh nghĩa của hãng',
 source_ssd_manufacturer_conflict_capacity_consistent:'Mâu thuẫn hãng SSD; dung lượng khớp',
 source_model_typo:'Lỗi tên model trong nguồn',
 confirm_tested_ssd_capacity:'Cần đối chiếu dung lượng SSD mẫu thử',
 source_display_text_conflict:'Mâu thuẫn mô tả màn hình',
 confirm_tested_weight:'Nguồn ghi khối lượng tối thiểu, chưa xác nhận mẫu thử',
 source_title_display_typo:'Tiêu đề nguồn ghi sai loại màn hình',
 source_model_code_conflict:'Mâu thuẫn mã máy trong nguồn',
 source_cpu_name_typo:'Lỗi tên CPU trong nguồn',
 source_vram_text_conflict:'Mâu thuẫn VRAM trong nguồn',
 review_unit_thermal_limitation:'Mẫu thử bị giới hạn nhiệt',
 source_display_table_conflict:'Mâu thuẫn bảng màn hình',
 default_factory_gpu_overclock:'Preset hãng có ép xung GPU',
};
const rows=dataset.products.map(p=>{
 const h=p.hardware,b=p.benchmarks,c=p.commercial;
 const criteria={cpu:b.cpu?.score,gpu:b.gpu?.score,ram:h.ram_gb,ssd:h.ssd_gb,weight:h.weight_kg,price:c.price_vnd};
 const sourceIds=[b.cpu?.source_id,b.gpu?.source_id,p.provenance?.review_source_id,p.provenance?.weight_source_id];
 return {sku:p.sku,name:p.brand+' '+p.model,criteria,numericComplete:Object.values(criteria).every(positive),
  sourceReferencesValid:sourceIds.every(id=>sources.has(id)&&safeUrl(sources.get(id).url)),
  cpuMetricSupported:b.cpu?.name==='Geekbench 6'&&b.cpu?.metric==='multi_core'&&/^6\.[123](?:\.\d+)?$/.test(b.cpu?.version??''),
  gpuMetricSupported:b.gpu?.name==='3DMark Time Spy'&&b.gpu?.metric==='graphics',
  gpuVersion:b.gpu?.version??null,gpuRenderResolution:b.gpu?.render_resolution_px??null,gpuSettings:b.gpu?.settings_verification??null,
  weightBasis:h.weight_basis,acceptance:p.quality?.m1_data_acceptance,
  allIssues:p.quality?.issues??[],additionalIssues:(p.quality?.issues??[]).filter(x=>!['gpu_benchmark_version_not_reported','gpu_render_settings_not_independently_verified'].includes(x)),
  sourceObservation:observed.get(p.sku)??{status:'not_rechecked'},
 };
});
assert.equal(new Set(rows.map(x=>x.sku)).size,rows.length,'Duplicate SKU');
assert.equal(rows.length,dataset.product_count,'Dataset count differs');
const report={checkedAt:new Date().toISOString(),scope:'Read-only structure/metadata audit plus separately recorded online score observations; no data approval.',
 datasetVersion:dataset.dataset_version,datasetSha256:createHash('sha256').update(datasetBytes).digest('hex'),
 summary:{products:rows.length,numericComplete:rows.filter(x=>x.numericComplete).length,validSourceReferences:rows.filter(x=>x.sourceReferencesValid).length,
  supportedCpuMetrics:rows.filter(x=>x.cpuMetricSupported).length,supportedGpuMetrics:rows.filter(x=>x.gpuMetricSupported).length,
  missingGpuVersion:rows.filter(x=>!x.gpuVersion).length,missingGpuRenderResolution:rows.filter(x=>!x.gpuRenderResolution).length,
  gpuSettingsUnverified:rows.filter(x=>x.gpuSettings==='not_independently_verified'||!x.gpuSettings).length,
  additionalSourceIssues:rows.filter(x=>x.additionalIssues.length).length,accepted:rows.filter(x=>x.acceptance==='accepted').length,
  publishedScoresLocated:rows.filter(x=>x.sourceObservation.status==='published_scores_located').length,
  directFetchBlocked:rows.filter(x=>x.sourceObservation.status==='direct_fetch_blocked').length},rows};
if(process.argv.includes('--live')){
 config({path:resolve(root,'apps/api/.env'),quiet:true});
 const pool=new Pool({connectionString:process.env.DATABASE_URL});
 const client=await pool.connect();
 try{
  await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  const records=await client.query('SELECT sku,brand,model,record_version,price_vnd,stock_quantity,active,deleted,dataset_version,document FROM products WHERE NOT deleted ORDER BY sku');
  report.live={readOnly:true,products:records.rows.length,records:records.rows.map(r=>{
   const original=dataset.products.find(p=>p.sku===r.sku);
   const product={...r.document,sku:r.sku,brand:r.brand,model:r.model,record_version:r.record_version,
    commercial:{...r.document.commercial,price_vnd:Number(r.price_vnd),stock_quantity:r.stock_quantity,is_active:r.active,is_deleted:r.deleted}};
   return {sku:r.sku,version:r.record_version,acceptance:product.quality?.m1_data_acceptance,
    changedSections:original?[...new Set([...Object.keys(original),...Object.keys(product)])].filter(k=>!isDeepStrictEqual(original[k],product[k])):['new_product'],
    numericComplete:[product.benchmarks?.cpu?.score,product.benchmarks?.gpu?.score,product.hardware?.ram_gb,product.hardware?.ssd_gb,product.hardware?.weight_kg,product.commercial?.price_vnd].every(positive)};
  })};
  await client.query('ROLLBACK');
 }finally{client.release();await pool.end();}
}
mkdirSync(output,{recursive:true});
writeFileSync(resolve(output,'audit.json'),JSON.stringify(report,null,2)+'\n');
const s=report.summary;
const lines=[
 '# Rà soát dữ liệu tư vấn — 08/11/2026','',
 'Đây là kết quả rà soát, chưa phải nghiệm thu dữ liệu hoặc xác nhận đủ điều kiện xếp hạng. Script không sửa dữ liệu sản phẩm, ảnh, giá, tồn kho hay trạng thái kiểm chứng.','',
 `- ${s.products} sản phẩm; ${s.numericComplete} đủ sáu giá trị số; ${s.validSourceReferences} có tham chiếu nguồn hợp lệ.`,
 `- ${s.publishedScoresLocated} bài review đã định vị lại đúng hai điểm CPU/GPU; ${s.directFetchBlocked} bài bị chặn tải trực tiếp trong lần kiểm tra này.`,
 `- ${s.missingGpuVersion} thiếu phiên bản bài đo GPU; ${s.missingGpuRenderResolution} chưa lưu độ phân giải render có chứng cứ; ${s.gpuSettingsUnverified} vẫn ghi thiết lập chưa kiểm chứng.`,
 `- ${s.additionalSourceIssues} sản phẩm có thêm ghi chú nguồn cần đối chiếu; ${s.accepted} sản phẩm đã được nghiệm thu dữ liệu.`,
 '- Bộ mức tham khảo cho ba mục đích và kiểm thử xếp hạng chưa hoàn thành. Đủ số không đồng nghĩa đủ bằng chứng.','',
 '## Ma trận theo sản phẩm','',
 'Tất cả các dòng còn hai điểm chung: phiên bản GPU và bằng chứng thiết lập đo. Cột cuối chỉ liệt kê vấn đề bổ sung.','',
 '| SKU | CPU / GPU | Đối chiếu lại điểm công bố | Ghi chú bổ sung |','| --- | --- | --- | --- |',
 ...rows.map(r=>`| ${r.sku} | ${r.criteria.cpu} / ${r.criteria.gpu} | [${r.sourceObservation.status==='published_scores_located'?'Khớp hai giá trị':r.sourceObservation.status==='direct_fetch_blocked'?'Chặn tải trực tiếp':'Chưa đối chiếu'}](${r.sourceObservation.url??''}) | ${r.additionalIssues.map(x=>issueLabels[x]??x).join('; ')||'—'} |`),'',
 '## Dữ liệu đang chạy','',
 report.live?`Đã đọc PostgreSQL bằng giao dịch READ ONLY: ${report.live.products} sản phẩm. Những phần khác bộ mẫu: ${report.live.records.filter(x=>x.changedSections.length).map(x=>x.sku+' ('+x.changedSections.join(', ')+')').join('; ')||'không có'}. Giữ nguyên mọi thay đổi người dùng đã lưu.`:'Không truy cập PostgreSQL trong lần chạy này.','',
 '## Phạm vi chứng cứ','',
 'Đối chiếu hai giá trị trong danh sách benchmark chính không xác nhận toàn bộ cấu hình, mọi chi tiết thiết lập hoặc tính so sánh giữa bài đo. Các ghi chú mâu thuẫn giữ nguyên, không tự đánh dấu đã xử lý. Các trang bị chặn không được coi là đã kiểm tra lại.','',
 '[Quan sát nguồn trực tuyến](source-observations.json) · [Kết quả máy đọc được](audit.json) · [Chính sách và các điểm còn thiếu](methodology.md)','',
 'Chạy lại từ source_code: `node scripts/audit-advisor-data.mjs --live`. Bỏ `--live` để chỉ đọc bộ JSON. Ngày của quan sát nguồn được giữ riêng; script không tự truy cập web hoặc đổi ngày kiểm tra nguồn.','',
];
writeFileSync(resolve(output,'README.md'),lines.join('\n'));
console.log(JSON.stringify({summary:report.summary,live:report.live?{products:report.live.products,changed:report.live.records.filter(x=>x.changedSections.length)}:undefined,report:'docs/data-audit/2026-11-08/README.md'},null,2));
