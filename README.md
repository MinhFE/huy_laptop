# Huy Laptop — M1

ReactJS + NestJS + PostgreSQL, chạy trên máy cá nhân. Hạn M1: **23/11/2026**.

## Trạng thái ngày 30/11/2026

Người dùng xác nhận cả sáu nhóm nghiệm thu RC2 đạt; nhóm 2 đạt sau RC2 HF1. Lượt kiểm tra cuối ở mã nguồn đạt 158/158 kiểm thử, build và 4/4 lượt Chrome/Edge trên 390/1366 px. Gói bàn giao HF1 được đóng mới; ZIP 27/11 trước bản vá được giữ làm lịch sử, không dùng để bàn giao. Xem [báo cáo rà soát cuối](docs/acceptance/results/2026-11-30-final-review.md), [hướng dẫn demo](docs/handoff/m1-rc2/Huong-dan-demo-Huy-Laptop.docx), [gói HF1](.runtime/releases/m1-rc2-hf1-20261130-r3/Huy-Laptop-M1-RC2-HF1-20261130.zip) và receipt trong cùng thư mục.

Demo M1 chạy trên máy local. Giá và tồn kho là dữ liệu minh họa; thanh toán không kết nối cổng tiền thật. Đây là gói trình diễn/nghiệm thu, chưa phải triển khai công khai.

## Lịch sử ngày 28/11/2026

Người dùng đã báo thành công cho nhóm nghiệm thu 1, 3, 4, 5, 6. Nhóm 2 đã được sửa bằng **RC2 HF1** tại mã nguồn và bản nghiệm thu ở [cổng 5190](http://127.0.0.1:5190/tu-van): giữ trạng thái xác nhận đúng và cải thiện phản hồi có căn cứ của model. 158/158 test/build và kiểm tra model thật đạt; chờ người dùng thử lại nhóm 2. [Báo cáo bản vá](docs/acceptance/results/2026-11-28-advisor-rc2-hotfix.md). ZIP 25/11 vẫn là bản gốc trước sửa; chưa đóng AC-41 hoặc đóng lại gói cuối.

## Trạng thái ngày 25/11/2026

**Bản ứng viên bàn giao M1-RC2-20261125:** [hướng dẫn cài trong thư mục/database mới](docs/handoff/m1-rc2/README.md) và [checklist nghiệm thu hiện hành](docs/handoff/m1-rc2/CHECKLIST.md). Gói gồm tư vấn V2.9, Admin V1.5 và dữ liệu R3 sạch; receipt/checksum cùng kết quả cài thử đặt cạnh ZIP. Bản 17/11 giữ làm lịch sử. AC-41 chờ kết quả người dùng trực tiếp chạy RC2.

Bản ZIP revision 2 đã qua cài mới, 155/155 kiểm thử, build, restore và kiểm tra ứng dụng đã biên dịch; 0 lần gọi model trả phí trong lượt đóng gói. [Báo cáo, checksum và gói bàn giao](docs/acceptance/results/2026-11-25-m1-rc2-handoff.md).

**Admin V1.5 đã triển khai theo bản được duyệt:** nhập điểm CPU/GPU cùng nguồn review hoặc tài liệu nhà cung cấp, một ghi chú chung và một checkbox xác nhận. Giữ biên bản/lịch sử R3; sản phẩm chưa có điểm được bổ sung sau. 155/155 kiểm thử, build và 4/4 Chrome/Edge đạt; 30 hồ sơ đã xác nhận cùng kết quả xếp hạng giữ nguyên. [Báo cáo và ảnh giao diện](docs/acceptance/results/2026-11-25-admin-v15.md), [mở admin](http://127.0.0.1:5173/quan-tri/san-pham). AC-41 còn mở; bản nghiệm thu/ZIP ngày 17/11 chưa cập nhật.

Kiểm tra Admin V1.5: `npm test`, `npm run build`; trong `apps/api`, chạy `node ../../node_modules/tsx/dist/cli.mjs test/admin-reference-browser.ts --isolated` để kiểm tra Chrome/Edge và PostgreSQL riêng, không gọi model.

## Lịch sử ngày 19/11/2026

**Tư vấn V2.9 đã được người dùng chốt ngày 19/11:** model xử lý lịch sử và tự viết hội thoại, hiểu thay đổi ngân sách/đính chính, trả lời tiếp về máy đã gợi ý. Giữ giao diện V2.8 R1; server kiểm tra dữ kiện và chỉ xếp hạng sau xác nhận. 129/129 kiểm thử toàn bộ cùng một ca giới hạn quota bổ sung đạt, build và 4/4 Chrome/Edge đạt. Chuỗi DeepSeek thật 10 lượt đạt; quota 60/ngày đã được duyệt và áp dụng. [Báo cáo](docs/acceptance/results/2026-11-19-advisor-v29.md), [biên bản](docs/handoff/ac41-local/AC41-USER-RECORD.md). Phần rút gọn benchmark/admin đã triển khai ở mốc 25/11 phía trên.

Kiểm tra hiện tại: `npm test`, `npm run build`; trong `apps/api`, `node ../../node_modules/tsx/dist/cli.mjs test/m1-r3-browser-acceptance.ts --isolated` kiểm tra Chrome/Edge với database riêng và provider offline. `test/advisor-v29-live.ts --live` là chuỗi 10 lượt với model thật, tối đa 14 lần gọi có tính phí và tính quota; chỉ chạy khi cần xác minh provider. Các bộ V2.8/form cũ bên dưới là lịch sử, không thay thế nghiệm thu V2.9.

## Lịch sử ngày 18/11/2026

**Tư vấn V2.8 R1 đã được duyệt và triển khai theo feedback nghiệm thu.** Chat nhận nhu cầu, tóm tắt và chờ khách xác nhận; bỏ form/panel thông số và benchmark phía khách hàng. 108/108 kiểm thử, build, 4/4 hành trình Chrome/Edge và 5 trường hợp DeepSeek thật đạt. [Báo cáo](docs/acceptance/results/2026-11-18-advisor-v28.md), [hướng dẫn xem lại tại 5173](docs/handoff/ac41-local/V28-RETEST.md). Admin/nguồn R3 chưa đổi. AC-41 còn mở; ZIP và thư mục nghiệm thu 17/11 là bản lịch sử, chưa chứa V2.8.

Kiểm tra V2.8: `npm test`, `npm run build`; trong `apps/api`, `node ../../node_modules/tsx/dist/cli.mjs test/m1-r3-browser-acceptance.ts --isolated` chạy browser với database riêng và provider offline. `test/advisor-v28-live.ts --live` là bộ 5 lượt có tính phí, chỉ chạy khi cần xác minh provider thật. Bộ `m1-r3-dev-acceptance.ts` lịch sử có các ca form trước V2.8; không dùng làm nghiệm thu luồng chat mới.

## Lịch sử ngày 17/11/2026

R3 V1 đã được duyệt và kích hoạt: 30 sản phẩm đang bán có nguồn nghiệm thu, ba profile hoạt động, bộ 20DEV thật đạt20/20. Đã sửa lỗi xung đột hạn mức AI giữa các phiên độc lập; 10 phiên HTTP/DeepSeek đồng thời đạt, 98/98 kiểm thử hồi quy và build đạt. Chrome/Edge390/1366 đạt các hành trình chính. [Ma trận và giới hạn nghiệm thu](docs/acceptance/results/2026-11-17-m1-matrix.md).

**Để chạy demo R3 ở máy/thư mục mới, dùng [gói và hướng dẫn bàn giao](docs/handoff/m1-r3/README.md).** Gói sạch không chứa tài khoản/phiên/đơn/hội thoại của máy tác giả. Seed trong hướng dẫn lịch sử bên dưới là dữ liệu ứng viên ban đầu, không thay gói R3 có nguồn và tham số đã nghiệm thu. M1 QA R1 đã được duyệt và áp dụng, ba ghi chú AC-38 đã xử lý; Chrome/Edge390/1366 chạy lại đạt4/4. AC-41 cần người khác chạy trên môi trường sạch. Chưa tuyên bố M1 hoàn tất.

## Lịch sử ngày 11/11/2026

Đã bổ sung [phân tích độ nhạy tham số](docs/data-audit/2026-11-11/SENSITIVITY.md):24 nhu cầu,288 biến thể±10%, nguồn và profile vẫn pending. [Hồ sơ nguồn còn thiếu](docs/data-audit/2026-11-11/SOURCE-READINESS.md) chỉ rõ dữ liệu cần có trước kích hoạt. Đây là kết quả nghiên cứu giả định, chưa phải gợi ý laptop được nghiệm thu.

Mốc10/11: tư vấn V2.7 R2 đã nối DeepSeek thật và PostgreSQL, gồm đề xuất nhu cầu, làm rõ đơn vị/mục đích, xác nhận trước khi xếp hạng và giữ phiên khi tải lại. Bộ hội thoại thật chạy lại đạt17/17; kiểm thử tại mốc đó79/79 và build đạt. Nguồn sản phẩm và tham số chưa được duyệt nên danh sách gợi ý thật vẫn báo chưa sẵn sàng. Đã kiểm tra sao lưu/khôi phục20 bảng trên PostgreSQL local. [Báo cáo và giới hạn](docs/acceptance/results/2026-11-10-provider-recovery.md).

Đã triển khai **Admin V1.1 A01–A07 được duyệt**: danh sách/thêm/sửa/xóa mềm sản phẩm, ảnh và ảnh chính, quản lý giá/tồn kho, lọc đơn, chi tiết/lịch sử, chuyển trạng thái và hủy đơn có lý do. Kiểm tra quyền phía server, chặn bản sửa cũ ghi đè tồn kho. Mở http://127.0.0.1:5173/quan-tri/san-pham sau khi đăng nhập admin. [Kết quả kiểm tra và ảnh triển khai](docs/acceptance/results/2026-11-08-admin.md).

Tài khoản đã nối PostgreSQL thật: đăng ký khách hàng, đăng nhập/đăng xuất, giữ phiên khi tải lại, lưu tên/số điện thoại/địa chỉ. Email không đổi. Mật khẩu được băm scrypt; phiên có thể thu hồi và không lưu trong localStorage. Vai trò quản trị do backend kiểm tra. [Kiểm tra tài khoản](docs/acceptance/results/2026-11-07-accounts.md).

Giỏ hàng và đơn hàng đã nối dữ liệu thật: lưu giỏ theo khách, kiểm tra lại giá/tồn kho, đặt hàng có khóa chống lặp, lưu bản sao thông tin mua, xem/hủy đơn và hoàn kho một lần. API quản trị đơn có kiểm tra quyền và chuyển trạng thái hợp lệ, đã nối UI admin. [Kiểm tra mua hàng](docs/acceptance/results/2026-11-07-commerce.md).

Cập nhật V2.6 theo browser comments: bộ lọc tự chạy ngay khi thay đổi, phân trang dùng icon ‹ / ›, bỏ liên kết dư ở tiêu đề trang tư vấn. [Ghi nhận thay đổi và tình trạng đồng bộ Stitch](docs/ui-redesign/2026-11-06-v2.6-browser-notes.md).

Đã áp dụng 12 màn hình desktop Storefront V2.5 đã được duyệt vào React, với các cập nhật tài khoản/commerce/Admin V1.3 và tư vấn V2.7 R2 sau đó. Danh mục/tìm kiếm/lọc/so sánh dùng API và30 cấu hình PostgreSQL. Chưa hoàn thành nghiệm thu M1. Xem [tiến độ](docs/IMPLEMENTATION-STATUS.md), [kết quả kiểm tra UI](docs/acceptance/results/2026-11-06-storefront-v2.5.md) và [12 đường dẫn review](docs/ui-redesign/2026-11-06-v2.5-code-review.md).

Khi chạy môi trường phát triển, mở http://127.0.0.1:5173/__preview/ để xem storefront với dữ liệu mẫu trong bộ nhớ. Tải lại đặt lại dữ liệu mẫu; không có tài khoản thật hoặc đơn hàng được lưu. Đường dẫn này và fixture không tồn tại trong bản build production. Admin dùng phiên và dữ liệu thật; bộ mobile riêng chưa được duyệt.

PostgreSQL local hiện đã kết nối thành công, migration/seed đã chạy và danh mục đã kiểm tra với DB thật. Xem [bằng chứng kết nối](docs/acceptance/results/2026-11-04-local-postgresql.md). Mở http://127.0.0.1:5173 khi `npm run dev` đang chạy.

## Chạy lần đầu

**Cấu hình hiện tại:** PostgreSQL 18 cài trực tiếp trên máy, database `laptop` dùng tiếp cho cả hai capstone. Trong `apps/api/.env`, giữ `DATABASE_URL=postgresql://postgres@127.0.0.1:5432/laptop` và nhập mật khẩu tài khoản postgres vào `PGPASSWORD=` (giá trị có `#` cần đặt trong dấu nháy kép). Sau đó chạy `npm run db:migrate`, `npm run db:seed`, `npm run dev`. Không cần Docker cho cách này. Chưa chạy migration trước khi xác thực kết nối thành công.

Phần Docker bên dưới là lựa chọn thay thế. Nếu dùng Docker, đổi DATABASE_URL thành `postgresql://laptop:laptop_local_only@127.0.0.1:54329/laptop`. Biến POSTGRES_DB chỉ tạo database khi volume còn mới; đổi tên trong compose không tự đổi tên database trên volume cũ.

Yêu cầu Node.js tương thích với phiên bản khóa trong package-lock.json, npm và Docker Desktop chạy Linux containers. Môi trường đã dùng: Node 26.12.1, npm 11.20.0. Cấu hình PostgreSQL mẫu dành riêng localhost, không dùng cho triển khai công khai.

Trong PowerShell tại thư mục `source_code`:

```powershell
npm ci
# Chỉ sao chép nếu chưa có .env; không ghi đè khóa/cấu hình đã nhập.
if (!(Test-Path apps/api/.env)) { Copy-Item apps/api/.env.example apps/api/.env }
docker compose up -d --wait db
npm run db:migrate
npm run db:seed
npm run dev
```

Mở http://127.0.0.1:5173. API ở http://127.0.0.1:3000/api/health. Nếu Docker chưa hoạt động, các lệnh DB không chạy được và giao diện báo lỗi kết nối; ứng dụng không tự thay bằng dữ liệu giả.

Có thể dùng PostgreSQL cài trực tiếp: tạo database riêng và sửa `DATABASE_URL` trong `apps/api/.env`, rồi chạy migration/seed. Tài khoản DB cần được tạo extension `unaccent`. Không dùng database có dữ liệu khác.

## Lệnh kiểm tra

```powershell
npm test
npm run build
# Khi npm run dev đang chạy; 12 màn hình, tương tác và dữ liệu xem thử:
node scripts/check-ui.mjs
# Danh mục PostgreSQL thật, chỉ đọc; một ca hết hàng được chặn phản hồi riêng để kiểm tra UI:
node scripts/check-storefront-live.mjs
# Tạo tài khoản thử có tên duy nhất, kiểm tra luồng thật rồi xóa riêng dữ liệu thử:
node scripts/check-accounts.mjs
node scripts/check-account-races.mjs
node scripts/check-admin-bootstrap.mjs
# Giỏ/đơn trên trình duyệt với sản phẩm và tài khoản dùng thử riêng:
node scripts/check-commerce.mjs
# Cạnh tranh giao dịch trong schema PostgreSQL tạm, tự dọn khi kết thúc:
npm run test:commerce:postgres -w apps/api
# Admin thật, tài khoản/sản phẩm thử riêng và schema kiểm tra cạnh tranh riêng:
node scripts/check-admin.mjs
npm run test:admin:postgres -w apps/api
```

`npm test` chạy cả API/SQL và các hàm xử lý giao diện. Kiểm thử SQL dùng PGlite (PostgreSQL nhúng trong WASM) với database tạm trong bộ nhớ; không chứng minh giao dịch mua hàng đồng thời. Script UI dùng Chrome tại đường dẫn mặc định Windows, kiểm tra hai chiều rộng 1280/390 và lưu ảnh hiện tại vào docs/acceptance/results/screenshots/v2.6 (v2.5 giữ làm lịch sử). Ở 390px, bảng so sánh hiện vẫn cuộn ngang bên trong; bố cục mobile riêng cần hoàn tất vòng thiết kế/duyệt trước khi triển khai.

## Cấu trúc và nguyên tắc

- `apps/api/src/catalog`: kiểm tra bộ lọc, SQL có tham số, API chỉ đọc sản phẩm đang bán/chưa xóa mềm. Giá hiện hành lấy từ cột DB, không lấy giá cũ trong JSON gốc.
- `apps/api/src/database`: migration có giao dịch và khóa; seed kiểm tra dữ liệu, chỉ thêm SKU chưa tồn tại. Nạp lại không đặt lại tồn kho hoặc giá.
- `apps/web/src`: Storefront V2.5 tiếng Việt, tên Huy Laptop, thành phần dùng chung và ảnh giữ chỗ có nhãn.
- `data/m1`: dữ liệu gốc, nguồn, cờ chất lượng, fixture; không dùng fixture để nạp đè DB demo.
- `docs`: đặc tả, kế hoạch, trạng thái và bằng chứng kiểm tra.

DeepSeek: chỉ nhập khóa tại `apps/api/.env`; không gửi qua chat, không đưa vào biến VITE hoặc commit. Đã xác thực model `deepseek-flash`; đặt model và `DEEPSEEK_DAILY_CALL_LIMIT` dương để bật gọi từ ứng dụng. Cấu hình local hiện giới hạn30 lượt/ngày; thay `.env` cần khởi động lại API. [Cấu hình, kiểm thử và giới hạn](docs/advisor-integration.md). Không cài sẵn tài khoản hoặc mật khẩu mặc định; có thể tự đăng ký khách hàng trên trang Đăng ký.

## Tài khoản và quản trị

Tạo tài khoản quản trị đầu tiên trong PowerShell tại `source_code`:

```powershell
node scripts/create-admin.mjs
```

Nhập tên, email chưa tồn tại và mật khẩu 8–128 ký tự; mật khẩu được nhập ẩn và gửi qua stdin. Sau đó đăng nhập tại http://127.0.0.1:5173/quan-tri/san-pham. Không có mật khẩu mặc định; helper không nâng quyền tài khoản khách đã có.

`npm run db:migrate` bổ sung bảng `users` và `user_sessions`, không đặt lại sản phẩm. Phiên có hạn tuyệt đối 7 ngày, cookie HttpOnly/SameSite=Strict; Secure khi NODE_ENV=production. APP_ORIGINS giới hạn nguồn gửi thao tác ghi, mặc định hai địa chỉ Vite localhost ở cổng 5173. Trình duyệt gửi JSON và X-Requested-With: HuyLaptop. Chưa triển khai công khai; môi trường công khai cần HTTPS và cấu hình nguồn chính xác. Giới hạn đăng nhập nằm trong một tiến trình backend, cần kho chung nếu chạy nhiều tiến trình.

Lệnh `npm run admin:create -w apps/api` nhận JSON `{name,email,password}` qua stdin và chỉ tạo email chưa tồn tại. Helper ở trên gọi cùng CLI này. Không có API đăng ký admin, không nâng quyền tài khoản khách hàng sẵn có. Mật khẩu không đặt trong đối số dòng lệnh. Lệnh trả mã 0 khi tạo thành công, 1 khi dữ liệu sai/email trùng/kết nối lỗi. Chưa tạo tài khoản admin sử dụng lâu dài. `/api/admin/session` dùng kiểm tra quyền quản trị.

## Giữ dữ liệu

Giỏ không giữ hàng. Chỉ khi đơn được tạo thành công mới trừ kho; hủy trước giao hoàn kho đúng một lần. Giá đổi cần khách bấm Đặt hàng lại với tổng mới. Khi không nhận được kết quả, trình duyệt giữ yêu cầu đã xác nhận trong sessionStorage riêng theo tài khoản và thử lại cùng khóa; không tạo khóa mới chỉ vì lỗi mạng. Thông tin nhận hàng trong yêu cầu chờ chỉ tồn tại trong phiên trình duyệt và được xóa khi xác định kết quả. Không có kết nối tới cổng thanh toán tiền thật.

Migration v3 thêm các bảng nghiệp vụ, không đặt lại kho/sản phẩm hiện có. Đơn giữ snapshot tên/cấu hình/giá và người nhận. Giới hạn hiện tại: 50 SKU mỗi giỏ, 99 chiếc mỗi dòng; danh sách đơn tải đầy đủ theo chủ tài khoản, phù hợp quy mô demo M1. Giữ các bảng nhật ký thanh toán/chuyển trạng thái/kho cùng đơn khi sao lưu.

Migration v4 thêm `product_media`; ảnh tải lên được giải mã/mã hóa lại WebP và lưu cùng DB. Giữ ảnh đã gắn để các đơn cũ vẫn đọc được. Sản phẩm dùng `record_version` để chặn lưu/xóa/bật bán từ bản cũ; đổi định danh CPU/GPU loại phép đo cũ không còn phù hợp, không tự gán điểm0. Benchmark mới hoặc cấu hình đã đổi vẫn cần kiểm tra nguồn.

Sao lưu PostgreSQL local đang chạy, tại thư mục `source_code`:

```powershell
node scripts/backup-database.mjs create
$latestBackup = Get-Content .runtime/backups/latest.json | ConvertFrom-Json
$backupManifest = Join-Path '.runtime/backups' $latestBackup.manifestPath
node scripts/backup-database.mjs verify $backupManifest
# Kiểm thử hỏng tệp, bộ đếm ID, đường dẫn Unicode và dọn DB thử riêng:
npm run test:backup:postgres
```

Lệnh đọc cấu hình riêng từ `apps/api/.env`, dùng PostgreSQL18 tại `C:/Program Files/PostgreSQL/18/bin` (có thể đặt `PG_BIN`). Tệp dump và manifest nằm trong `.runtime/backups`, đã bỏ qua trong Git. `verify` kiểm tra hash, khôi phục vào DB tạm tên ngẫu nhiên, đối chiếu hàng/schema/bộ đếm ID rồi xóa đúng DB tạm đó; không ghi đè `laptop`. Chỉ dùng với bản sao lưu tin cậy do mình tạo. Tệp chứa tài khoản, phiên và dữ liệu riêng, không chia sẻ hoặc đưa vào mã nguồn.

Đã kiểm tra trên cùng PostgreSQL local, với role đang có quyền tạo DB. Bản sao lưu không bao gồm role/owner/grants; chưa chứng minh khôi phục trên máy sạch. [Phạm vi và bằng chứng](docs/acceptance/results/2026-11-10-provider-recovery.md). Nếu dùng Docker, `docker compose stop` giữ volume; `docker compose down -v` sẽ xóa dữ liệu.

Tài liệu công cụ đã đối chiếu: [NestJS](https://docs.nestjs.com/first-steps), [Vite](https://vite.dev/guide/). Các phiên bản cài thực tế được khóa trong package-lock.json.
