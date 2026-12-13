# Tiến độ M1 — cập nhật 30/11/2026

## RC2 HF1 — sáu nhóm nghiệm thu đạt, sẵn sàng demo local

Ngày 30/11, người dùng xác nhận nhóm 2 đạt sau HF1; năm nhóm 1, 3, 4, 5, 6 đã được xác nhận đạt ngày 28/11. Kiểm tra cuối trên mã nguồn đạt 158/158 kiểm thử (API 130, web 16, dữ liệu 8, vận hành 4), build đạt và browser acceptance đạt 4/4 lượt Chrome/Edge tại 390/1366 px trên database riêng, provider offline. Lượt browser tự động không gọi model trả phí.

Gói ZIP trước HF1 ngày 27/11 được giữ nguyên để đối chiếu. Bản mới M1-RC2-HF1-20261130 nằm tại `.runtime/releases/m1-rc2-hf1-20261130-r3/` cùng receipt/checksum. Hướng dẫn demo khách hàng: [Huong-dan-demo-Huy-Laptop.docx](handoff/m1-rc2/Huong-dan-demo-Huy-Laptop.docx). M1 hiện sẵn sàng trình diễn local; không tuyên bố triển khai công khai hoặc thanh toán thật.

## Lịch sử ngày 28/11/2026

### RC2 HF1 — đã sửa lỗi tư vấn, chờ kiểm tra lại nhóm 2

Người dùng báo thành công cho nhóm 1, 3, 4, 5, 6, gồm Admin V1.5. Nhóm 2 lặp thông báo kết nối do backend bỏ bản tóm tắt chờ xác nhận khi bộ lọc không đổi và model dùng sai định dạng tham chiếu dữ kiện. Đã sửa tại nguồn và bản nghiệm thu cổng 5190; 158/158 test, build và chuỗi hồi phục bằng model thật đạt. [Nguyên nhân, thay đổi và bằng chứng](acceptance/results/2026-11-28-advisor-rc2-hotfix.md).

Còn người dùng kiểm tra lại nhóm 2; AC-41 chưa đóng. ZIP 25/11 được giữ nguyên làm bản gốc, chốt gói bàn giao cập nhật sau nghiệm thu bản vá. Các mục dưới là lịch sử.

## M1 RC2 — đã đóng gói và cài thử, chờ người dùng nghiệm thu

Đã đồng bộ tài liệu/checklist với tư vấn V2.9 và Admin V1.5, đóng ZIP M1-RC2-20261125 revision 2 kèm dữ liệu R3 sạch. Bản giải nén mới qua npm ci, 155/155 kiểm thử, build, restore/migration/tạo admin và các luồng tư vấn offline–mua hàng–Admin V1.5; database nguồn và ZIP cũ giữ nguyên. Không gọi model trả phí trong lượt này. [Báo cáo và gói ZIP](acceptance/results/2026-11-25-m1-rc2-handoff.md).

Tiếp theo: người dùng trực tiếp cài trong thư mục/database mới theo [hướng dẫn RC2](handoff/m1-rc2/README.md) và gửi [checklist sáu nhóm](handoff/m1-rc2/CHECKLIST.md). Lượt cài thử của tác giả không thay nghiệm thu của người dùng; AC-41/M1 chưa đóng. Các mục dưới ghi lịch sử trước khi đóng gói.

## Admin V1.5 — đã duyệt và triển khai

Đã triển khai A02/A07/A09 R2 và A08 R3: điểm CPU/GPU, nguồn review hoặc tài liệu nhà cung cấp, một ghi chú chung và một checkbox xác nhận. Hồ sơ đã xác nhận hiện biên bản/lịch sử trước phần sửa; lịch sử cũ vẫn xem đầy đủ. Giữ chính sách cũ cho hồ sơ R3, áp dụng chính sách mới khi có thay đổi hoặc xác nhận có chủ đích.

155/155 kiểm thử, build và 4/4 Chrome/Edge 390/1366px đạt. PostgreSQL thật kiểm tra lưu giá, lịch sử và cạnh tranh xác nhận đạt; toàn bộ dữ liệu public giữ nguyên. 32 sản phẩm/30 đã xác nhận, fingerprint, nguồn, tham số và kết quả xếp hạng ba mục đích không đổi. [Báo cáo và ảnh runtime](acceptance/results/2026-11-25-admin-v15.md).

Bản nguồn đang chạy ở http://127.0.0.1:5173/quan-tri/san-pham. Người dùng đã duyệt thiết kế; còn xem lại bản triển khai. AC-41 chưa đóng; thư mục nghiệm thu/ZIP cũ chưa cập nhật. Tư vấn V2.9 đã chốt giữ nguyên.

## Tư vấn V2.9 — người dùng đã chốt

Đã triển khai thay đổi được người dùng phê duyệt: model nhận lịch sử, tự viết lời đáp/câu hỏi, hiểu đính chính và ngân sách tương đối, trao đổi tiếp về các máy đã gợi ý. Backend kiểm tra dữ kiện, xác nhận nhu cầu và xếp hạng. Giữ giao diện Stitch V2.8 R1. Thêm tối đa một lần model sửa phản hồi sai hợp đồng, có tính quota và giới hạn thời gian.

129/129 kiểm thử toàn bộ và một kiểm thử giới hạn quota bổ sung đạt (130 riêng biệt); build đạt; Chrome/Edge 390/1366 đạt 4/4; chuỗi DeepSeek thật đạt 10/10 lượt, 14 lần gọi; PostgreSQL concurrency/rollback đạt. Hạn mức 60/ngày đã áp dụng theo phê duyệt, ghi nhận 50/60 sau kiểm tra. [Báo cáo và giới hạn](acceptance/results/2026-11-19-advisor-v29.md), [hướng dẫn xem lại](handoff/ac41-local/V29-RETEST.md).

Ngày 19/11 người dùng xác nhận “Tôi chốt tính năng này”; đã ghi vào biên bản. Phần rút gọn Benchmark & nguồn trong admin đã hoàn tất ở mốc 25/11 phía trên. AC-41 còn các mục nghiệm thu chưa báo kết quả; bản nghiệm thu/ZIP cũ giữ nguyên. Các mục dưới đây là lịch sử.

## Tư vấn V2.8 R1 — đã xử lý feedback, chờ người dùng xem lại

Đã triển khai bản V2.8 R1 được duyệt: bỏ form/panel thông số, chat tóm tắt và chờ xác nhận; nhận câu nhu cầu tự nhiên, bỏ benchmark ở chi tiết/so sánh và điểm số trên thẻ tư vấn. 108/108 kiểm thử và build đạt; 4/4 Chrome/Edge 390/1366px, 5/5 trường hợp DeepSeek thật đạt, PostgreSQL concurrency/rollback đạt. Review độc lập tìm các tình huống biên đã được sửa và kiểm tra trong một lượt cuối. [Báo cáo](acceptance/results/2026-11-18-advisor-v28.md), [xem lại feedback](handoff/ac41-local/V28-RETEST.md).

AC-41 đã có phản hồi người dùng, còn xem lại các sửa này và mục 5 chưa báo kết quả; không đánh dấu M1 hoàn tất. Bản nguồn mới ở `source_code`; bản nghiệm thu/ZIP 17/11 giữ nguyên làm lịch sử. Tiếp theo cùng người dùng rà soát [đề xuất rút gọn benchmark/admin](data-audit/2026-11-18/BENCHMARK-SIMPLIFICATION.md); chưa đổi nguồn, thuật toán hoặc hồ sơ R3.

## R3 V1 và M1 QA R1 đã triển khai — còn nghiệm thu bàn giao độc lập

17/11 bổ sung10phiên HTTP/DeepSeek thật đồng thời, sửa lỗi quota bằng PostgreSQL RED→GREEN;98/98test/build đạt. Chrome/Edge390/1366 đã chạy4/4luồng chính. [Ma trận41AC](acceptance/results/2026-11-17-m1-matrix.md) ghi nhận ba chỉnh sửa M1 QA R1 đã được duyệt/triển khai; AC-38 chạy lại4/4 Chrome/Edge,8web tests/build đạt. AC-41chưa độc lập. [Gói R3 sạch/hướng dẫn](handoff/m1-r3/README.md) đã khôi phục local. Review độc lập không cóCritical/Important/Minor trong phạm vi backend/công cụ; không coi đó là duyệt UI hoặc nghiệm thu nguồn lại.

Người dùng đã duyệt kích hoạt đúng bộ mốc024/008/011. Tham số `m1-reference-r3-2026-11-16-v1` hoạt động trên30nguồn đã nghiệm thu;19bảng ngoài tham số giữ nguyên. HTTP thật đã trả `ranked`. Bộ20DEV qua API+DeepSeek thật trên bản sao R3 đạt20/20,27calls/13.584tokens; mua từ gợi ý, gửi lặp và hủy lặp đều đạt trong schema thử.98kiểm thử hồi quy và build đạt. [Kết quả, lỗi bộ chạy đã sửa và việc còn lại](acceptance/results/2026-11-17-r3-progress.md). Chưa đánh dấu41AC hoặc M1 hoàn tất. Các mục dưới là lịch sử trước kích hoạt.

## R3 đã áp dụng —30 nguồn nghiệm thu, tham số chờ duyệt

Người dùng duyệt “Duyệt R3 và nghiệm thu căn cứ đã nêu”. Đã [áp dụng đúng gói R3](data-audit/2026-11-16/closure-proposal/APPLIED.md):32 sản phẩm lưu trữ,30 đang bán/verified,36 nguồn,30 lịch sử xác nhận có snapshot;012/029 inactive nhưng giữ lịch sử và điểm cũ. Phê duyệt qua Codex ghi actor_id=null và tên/kênh rõ ràng, không gán cho phiên admin.17 bảng ngoài phạm vi giữ nguyên hash. Đọc lại/HTTP/ảnh và khôi phục bản sao lưu20 bảng/2sequence đều đạt.

Đã chuẩn bị [ba mức tham khảo R3 V1](data-audit/2026-11-16/reference-profiles/README.md), giữ mốc024/008/011 và sáu trọng số1/6. Kiểm tra24 nhu cầu/288 biến thể trên nguồn thật verified:top1 giữ253/288, tập top5 đổi55/288. Tham số chỉ được giả định bật trong bộ nhớ để kiểm tra; runtime vẫn0 profile và parameters_unavailable. Chờ quyết định tham số trước luồng tư vấn/xếp hạng/mua và20DEV/41AC. Các mục dưới đây là lịch sử trước áp dụng.

## M1 Data R3 — gói đề xuất đủ30, chờ nghiệm thu

Đã chuẩn bị [gói R3 và danh sách30 cấu hình](data-audit/2026-11-16/closure-proposal/README.md): đề xuất M1L017 dùng1,95kg danh định theo ASUS GU605CR-XS97 đúng32GB/2TB; thêm M1L031 GA605WV/4060 và M1L032 Legion Pro5i/5070Ti thay012/029 trong tập30. Hai SKU cũ giữ điểm mâu thuẫn và lịch sử, chỉ đề xuất ngừng bán. Giá/tồn mới là demo và chưa áp dụng. Các khác biệt SSD/khối lượng/profile/giới hạn nhiệt được ghi riêng để con người duyệt.

30/30 **bản nháp** qua evaluator nguồn hiện dùng và số học khoảng làm tròn; hai sản phẩm mới qua schema dữ liệu. [Đối chiếu live READ ONLY](data-audit/2026-11-16/closure-proposal/live-preflight.json) khớp30 bản nền và28 fingerprint sau bản vá giả định, giá hiện tại khớp;031/032 chưa tồn tại. Database vẫn30 sản phẩm/1 ảnh/31 nguồn/0 xác nhận/0 profile. Chưa thay UI, seed hay dữ liệu chạy; chưa nghiệm thu M1. Bước kế: quyết định cụ thể đối với gói R3, lưu/xác nhận từng nguồn theo quy trình, rồi ba mức tham khảo.

## Hồ sơ nguồn thực — đã chuẩn bị bản nháp, chưa nghiệm thu

Đã lập [hồ sơ 30 laptop theo phương pháp A](data-audit/2026-11-16/README.md), có giải trình từng vấn đề, nguồn/ngày/locator, hash và fingerprint. Sau khi người dùng xác nhận metadata GPU của M1L026 là dữ liệu nhập thử, đã trả riêng version/render/settings về null, tăng record_version 8→9. Dữ liệu khác giữ nguyên; đọc lại PostgreSQL và HTTP200 xác nhận thành công. Bản nháp V2 được cập nhật theo bản nền live sau sửa: **27 nháp đủ cấu trúc, 3 còn chặn** (M1L012/M1L017/M1L029), 30 fingerprint khớp. Đủ cấu trúc không phải đã chứng nhận nguồn.

M1L015 có đề xuất dùng khối lượng danh định ASUS 1,85kg; M1L017 có bất đồng khối lượng giữa cấu hình review và cấu hình hãng, chưa tự sửa. Hai triplet mâu thuẫn 012/029 được tìm lại trong chỉ mục nguồn và vẫn chặn. Đã ghi ba cấu hình thay thế để nghiên cứu; chưa chọn/import hoặc giảm yêu cầu 30. Sau sửa dữ liệu nhập thử: 30 sản phẩm/1 ảnh/31 nguồn/0 xác nhận/0 profile. Hồ sơ dữ liệu và ba profile vẫn chưa hoàn tất nghiệm thu.

## Admin V1.4 R2 — đã duyệt và triển khai

Người dùng duyệt “Duyệt V1.4 R2, triển khai”. Đã nối phương pháp review có đối chiếu, căn cứ từng vấn đề, kiểm tra bộ ba Time Spy, xác nhận thủ công và lịch sử giữ dữ kiện/suy luận riêng. 98/98 kiểm thử và build đạt; trình duyệt desktop/390px, PostgreSQL cạnh tranh và bảo toàn 20 bảng public đều đạt. Review độc lập tìm hai Important đã sửa RED→GREEN; bổ sung giữ hạn chế tương thích CPU sau sửa benchmark. [Báo cáo và giới hạn](acceptance/results/2026-11-16-review-evidence.md), [thiết kế/ảnh runtime](ui-redesign/admin-v1.4/REVIEW.md).

30 sản phẩm, 1 ảnh, 31 nguồn vẫn giữ nguyên; 0 xác nhận nguồn và 0 ranking parameters. Bước tiếp theo: đối chiếu từng hồ sơ thực theo phương pháp A, rồi nghiệm thu ba bộ tham số và kiểm tra xếp hạng; chưa coi UI được duyệt là chấp nhận dữ liệu.

## Kiểm tra 10 phiên HTTP — 11/11/2026

Đã chạy 10 phiên đã đăng nhập trên Nest/PostgreSQL thật với dữ liệu tổng hợp riêng: 151 request, đúng 5 đơn khi tranh mua 5 chiếc, thử lại không tạo đơn mới, hủy lặp hoàn kho đúng một lần; giữ 10 snapshot tư vấn. Hết hạn mức AI vẫn xác nhận form được; kiểm tra quyền và giới hạn gọi đạt. 88/88 unit test, build và TypeScript riêng của kịch bản đạt. Review đã xử lý hai lỗi bảo vệ runner bằng kiểm thử RED→GREEN: URL ghi đè schema và dọn dẹp bị ngắt khi đóng app lỗi; thêm đối chiếu từng đơn. Schema thử đã dọn, 20 bảng public trước/sau cùng hash. [Báo cáo và giới hạn](acceptance/results/2026-11-11-concurrency.md). AC-39 chỉ có bằng chứng một phần, không phải toàn bộ nghiệm thu M1.

Hồ sơ nguồn bổ sung có hai ảnh Time Spy từ phép đo độc lập, xác định được version 1.2 nhưng còn cảnh báo/phiên bản CPU cần kiểm tra. Không ghép metadata đó vào số điểm của nguồn cũ. [Nguồn thay thế](data-audit/2026-11-11/SOURCE-ALTERNATIVES.md). Việc kích hoạt nguồn và tham số thật vẫn bị chặn; không tự duyệt dữ liệu bằng kết quả fixture.

## Nguồn và độ nhạy tham số — 11/11/2026

Đã rà lại ba máy mốc và hai bản ghi mâu thuẫn, ghi rõ nội dung đọc được/giới hạn403 và metadata GPU chưa có. Thêm bộ tính nghiên cứu24 nhu cầu×12 biến thể mức tham khảo±10%: top1 giữ nguyên253/288 lần, tập top5 đổi47 lần; loạiM1L012/M1L029 không đổi top5 trong24 ca này. Mức văn phòng hiện làm cả30 máy đạt trần CPU/GPU/RAM. Kết quả chỉ giả định trên số liệu candidate, không phải chất lượng gợi ý được nghiệm thu. [Kết quả](data-audit/2026-11-11/SENSITIVITY.md), [đầu vào nguồn còn thiếu](data-audit/2026-11-11/SOURCE-READINESS.md).

84/84 kiểm thử cuối và build đạt (64API,8web,8data,4operations). Hai phát hiện Important trong review độc lập đã sửa với kiểm thử RED→GREEN: mẫu số/tập top5 khi rỗng hoặc thêm thành viên, và từ chối đầu vào lỗi dù các hash khớp. Đối chiếu DB read-only:30 sản phẩm,1 ảnh,31 nguồn giữ nguyên,0source reviews và0ranking parameters. API/web đã khởi động lại và trả HTTP200. Không đổi UI, không gọi AI thêm, không kích hoạt dữ liệu pending. Các mốc dưới đây là lịch sử.

## DeepSeek thật và khôi phục local — đã kiểm tra 10/11/2026

Khóa đã được người dùng lưu riêng, xác thực thành công; model `deepseek-flash`. Bộ hội thoại thực đầu9/17 đạt, đã giữ báo cáo lỗi và sửa cách làm rõ/kiểm tra bằng chứng câu chữ; lượt chạy lại17/17 đạt với27 phản hồi hợp lệ. Đã kiểm tra HTTP thật, xác nhận nhu cầu, lưu/tải lại và giới hạn nguồn/tham số, tổng58 lượt gọi/25.002 token được provider báo trong toàn đợt.79/79 kiểm thử, build và kiểm thử PostgreSQL khôi phục đạt. Bản sao lưu mới khôi phục20 bảng/2sequence, không đổi sản phẩm/ảnh/nguồn/tài khoản; chỉ nhật ký lượt AI tăng do kiểm thử. [Báo cáo, các quyết định và giới hạn](acceptance/results/2026-11-10-provider-recovery.md).

Mốc tiếp theo: hoàn tất bằng chứng benchmark/nguồn và duyệt tham số, kiểm tra xếp hạng trên dữ liệu thực đủ điều kiện, sau đó nghiệm thu M1 và bàn giao trên môi trường sạch. Chưa đánh dấu AC-41 hoặc toàn bộ DEV/AC là đạt. Không có thay đổi UI ở mốc này.

## Tư vấn V2.7 R2 — đã nối API và UI ngày09/11/2026

Đã có phiên lưu qua tải lại/tư vấn mới, tách phiên khi xác thực thay đổi, xác nhận nhu cầu và xếp hạng trong cùng giao dịch, danh sách top5/giải thích mẫu, adapter DeepSeek và form hoạt động khi AI lỗi. Người dùng duyệt cụ thể V2.7 R2 trước triển khai. 69/69 test, build, PostgreSQL cạnh tranh/rollback và kiểm tra trình duyệt desktop/mobile đạt. Migration7 chỉ bổ sung bảng tư vấn; dữ liệu30 sản phẩm/nguồn/review/parameters giữ nguyên. [Báo cáo](acceptance/results/2026-11-09-advisor-integration.md), [hướng dẫn](advisor-integration.md).

Tại mốc09/11 chưa gọi DeepSeek thật; mốc10/11 ở trên đã hoàn tất kiểm tra đó. Vẫn chưa có tham số active hoặc nguồn verified nên live báo gợi ý chưa sẵn sàng; preview chỉ kiểm tra bố cục. Các mốc bên dưới là lịch sử theo thời điểm hoàn tất.

## Lõi xếp hạng M1 và lịch sử — hoàn tất 09/11/2026

Đã có bộ lọc điều kiện bắt buộc, sáu trọng số đúng 1/6, tính phân số chính xác, thứ tự sáu chữ số/giá/SKU và top 5. Backend kiểm tra trạng thái nguồn còn hiệu lực; không dùng legacy accepted. Snapshot PostgreSQL ghi toàn bộ đầu vào/nguồn/quyết định/điểm và tính lại được sau khi dữ liệu thay đổi. 55/55 kiểm thử, build và kiểm tra cạnh tranh/rollback trên PostgreSQL đạt; review độc lập không có lỗi cần sửa. [Báo cáo](acceptance/results/2026-11-09-ranking-engine.md), [hướng dẫn backend](ranking-backend.md).

Migration6 đã áp dụng tại local, dữ liệu 30 sản phẩm/nguồn/lịch sử giữ nguyên hash. Bảng tham số và lượt xếp hạng vẫn trống; không kích hoạt candidate hay duyệt nguồn thật. Chưa có endpoint HTTP và chưa nối UI tư vấn trong mốc này. Bước tiếp theo là phiên hội thoại, xác nhận/sửa nhu cầu, API và giải thích; xử lý dữ liệu nguồn/hiệu chỉnh vẫn còn mở trước nghiệm thu.

## Dữ liệu và tư vấn — kế hoạch đã duyệt, đang thực hiện bước kiểm tra nguồn

Đợt bổ sung mới nhất: đã đóng gói 30 bộ điểm Time Spy tổng/Graphics/CPU và ba bộ mức tham khảo có cấu hình mốc, nguồn, đơn vị và dấu vân tay. Công cụ offline phát hiện 28 bộ khớp công thức UL trong khoảng làm tròn, 2 mâu thuẫn ở M1L012/M1L029. 20 quan sát từ nội dung nguồn, 10 từ trích đoạn chỉ mục nguồn. Ba bộ tham số vẫn là **candidate, chưa kích hoạt**; cả 30 máy còn thiếu xác nhận metadata GPU. Không thay đổi API/UI hay trạng thái nghiệm thu để bỏ qua thiếu sót. [Hồ sơ, căn cứ và giới hạn](data-audit/2026-11-08/ranking-inputs/README.md), [kết quả chạy lại](data-audit/2026-11-08/ranking-inputs/CHECKS.md).

42/42 kiểm thử đạt, review độc lập không còn phát hiện; dữ liệu gốc giữ nguyên hash, web/API đang trả 200. [Báo cáo bàn giao bước hồ sơ](acceptance/results/2026-11-08-ranking-inputs.md). Bước xây bộ lọc/xếp hạng thuần có thể tiếp tục với fixture; việc nghiệm thu nguồn và kích hoạt profile vẫn còn mở.

Người dùng duyệt kế hoạch rà soát dữ liệu → bộ lọc/xếp hạng → nối hội thoại/nghiệm thu. Đã rà soát chỉ đọc 30 bản ghi và PostgreSQL: 30 đủ số, 30 còn thiếu metadata/chứng cứ GPU, 14 có ghi chú bổ sung. Định vị lại điểm CPU/GPU trên 22 bài nguồn; 8 trang chặn tải trực tiếp. Chưa bản ghi nào được xác nhận nghiệm thu. [Báo cáo từng sản phẩm](data-audit/2026-11-08/README.md), [căn cứ và việc còn thiếu](data-audit/2026-11-08/methodology.md).

Người dùng đã duyệt và đã triển khai [Admin V1.3 A02 R2/A08 R3/A09 R2](ui-redesign/admin-v1.3/REVIEW.md): điều kiện nguồn, xác nhận có ghi chú/người/thời điểm, lịch sử, mở lại và tự mất hiệu lực sau thay đổi kỹ thuật/nguồn. Migration5 chỉ thêm lịch sử; giữ nguyên 30 máy và ảnh/version M1L026. 34/34 kiểm thử, build, PostgreSQL và hai bộ kiểm tra trình duyệt đạt; hai phát hiện Important ở review cuối đã sửa với kiểm thử hồi quy. [Báo cáo và ảnh triển khai](acceptance/results/2026-11-08-source-review.md). Các màn ngoài phạm vi vẫn theo V1.2/V1.1 tương ứng.

## Admin V1.2 — bốn ghi chú đã duyệt và áp dụng ngày 08/11/2026

Người dùng duyệt “Duyệt V1.2, áp dụng vào code” cho A01/A02/A06/A07 trên Stitch. Danh sách chỉ còn menu ⋮, tên sản phẩm mở form admin; form thêm/sửa chỉ giữ hành động ở cuối; mỗi sản phẩm cần tối thiểu một ảnh, ẩn xóa ảnh cuối và kiểm tra ở cả UI/API. 29/29 kiểm thử đạt, build đạt, kiểm tra trình duyệt đầy đủ đạt và ảnh triển khai đã đối chiếu. [Thiết kế hiện hành và bằng chứng](ui-redesign/admin-v1.2/REVIEW.md). A03/A04/A05 kế thừa V1.1.

## Admin V1.1 — đã duyệt và triển khai ngày 08/11/2026

Người dùng đã duyệt rõ 7 màn A01–A07 ngày 07/11. Đã áp dụng shell navy/trắng, breadcrumb dùng chung, danh sách/form/ảnh sản phẩm, danh sách/chi tiết/lịch sử và tác vụ đơn hàng; API kiểm tra vai trò/CSRF, phiên bản sản phẩm và giao dịch tồn kho. Migration4 bổ sung ảnh, giữ 30 sản phẩm gốc. 28/28 kiểm thử đạt, build đạt, kiểm tra trình duyệt và cạnh tranh PostgreSQL đạt; 4 phát hiện từ review cuối đã sửa và kiểm tra hồi quy. [Báo cáo, ảnh triển khai và giới hạn](acceptance/results/2026-11-08-admin.md). [Bộ thiết kế đã duyệt](ui-redesign/admin-v1.1/REVIEW.md).

Chưa có tài khoản admin dùng lâu dài; helper `scripts/create-admin.mjs` cho người dùng nhập riêng tại máy. Chưa triển khai công khai hay duyệt mobile riêng. Các đoạn mô tả admin chưa có ở các mốc bên dưới là lịch sử. Bước chức năng tiếp theo là backend tư vấn/xếp hạng dựa trên dữ liệu, kiểm tra nguồn benchmark và nghiệm thu M1; không làm lại tài khoản/commerce/admin đã hoàn thành.

## Mốc giỏ hàng và đơn hàng ngày 07/11/2026

Đã nối giỏ theo tài khoản và checkout vào PostgreSQL, giữ UI V2.6. Mua hàng kiểm tra lại giá/giỏ/tồn kho; giao dịch tạo đơn, snapshot, thanh toán, trừ kho và dọn giỏ cùng thành công hoặc rollback. Khóa yêu cầu lưu tại DB chống lặp; yêu cầu chưa rõ kết quả được giữ theo tài khoản để khôi phục sau mất mạng/tải lại. Khách xem/hủy đơn của mình trước giao, hoàn kho/tiền nội bộ một lần. API admin xử lý chuyển trạng thái và hủy có lý do đã có; chưa áp dụng UI quản trị. [Bằng chứng và giới hạn](acceptance/results/2026-11-07-commerce.md).

Migration v3 đã áp dụng trên database `laptop`. Kiểm thử cạnh tranh chạy ở schema riêng, kiểm thử trình duyệt dùng SKU/tài khoản riêng rồi xóa; không đặt lại 30 sản phẩm gốc. Phần admin UI và tư vấn thật là mốc tiếp theo. Các mô tả “giỏ/đơn chưa có backend” bên dưới là lịch sử trước mốc này.

## Mốc tài khoản ngày 07/11/2026

Đã nối các biểu mẫu hiện có với PostgreSQL: đăng ký khách hàng, đăng nhập, khôi phục phiên, đăng xuất có thu hồi, lưu hồ sơ của chính mình. Migration v2 chỉ thêm users/user_sessions, giữ 30 sản phẩm. Có kiểm tra vai trò customer/admin tại backend và lệnh tạo admin qua stdin, không tự tạo tài khoản quản trị mặc định. Kiểm thử tài khoản chạy trên SQL nhúng và PostgreSQL thật; các màn hình vẫn giữ bố cục V2.6 đã chốt. [Bằng chứng và giới hạn](acceptance/results/2026-11-07-accounts.md).

Nghiệp vụ giỏ hàng, checkout/đơn hàng, admin UI và tư vấn thật còn ở các mốc tiếp theo. Các mô tả “tài khoản chưa có backend” phía dưới là lịch sử trước ngày 07/11.

## Cập nhật môi trường mới nhất

**Đã kết nối thành công sau khi người dùng nhập mật khẩu:** PostgreSQL 18.6, database `laptop`, tài khoản `postgres`. Database ban đầu không có bảng public. Migration và seed đã chạy thành công: thêm 30 sản phẩm; chạy lại migration thành công và seed bỏ qua 30, thêm 0. Đã khởi động lại ứng dụng để nhận cấu hình mới. API health ready; danh mục trả tổng 30, 12 máy/trang; hai trang đầu không trùng; ngân sách 20 triệu có 7 máy; chi tiết M1L001 đúng giá; query sai 400 và SKU không có 404. Chrome đã tải 12 thẻ và mở chi tiết từ API/DB thật. Không còn bị chặn ở môi trường PostgreSQL; xem báo cáo `acceptance/results/2026-11-04-local-postgresql.md`.

PostgreSQL 18 cài trực tiếp đã chạy tại 127.0.0.1:5432. pgAdmin có kết nối `laptop_huy` dùng tài khoản postgres. Người dùng cho biết đã tạo database `laptop` để dùng xuyên suốt hai capstone; dùng tên này thay `laptop_m1`. Đã cập nhật cấu hình local và mẫu; cần nhập PGPASSWORD trong apps/api/.env. Kiểm tra bằng psql bị chặn ở xác thực vì chưa có mật khẩu; chưa xác minh database hoặc chạy migration/seed. Các mô tả Docker bị lỗi bên dưới là lịch sử, không còn là phương án chạy chính.

Người dùng đã chốt D03 trong chat: tổng bằng tiền sản phẩm; thanh toán mô phỏng; khách/admin hủy trước giao; admin ghi lý do. Đã xác nhận email không đổi, chưa khôi phục mật khẩu qua email, chat giữ trong cùng trình duyệt, điều kiện bắt buộc gồm ngân sách/hãng/RAM/SSD/khối lượng. Không tự xác nhận các phần khác của D01–D10.

Node 26.12.1, npm 11.20.0; chưa thấy PostgreSQL service/psql. Docker có CLI nhưng engine chưa kết nối được sau khi mở Desktop. Không có Git repository. CodeGraph có thư mục nhưng CLI không có trong PATH. Python alias không chạy được; dùng công cụ Node cho ứng dụng.

Kế hoạch: docs/superpowers/plans/2026-11-03-m1-foundation.md. Chưa đổi dữ liệu gốc hoặc trạng thái nghiệm thu.

## Đã triển khai

Workspace React/Vite + NestJS, cấu hình PostgreSQL 17, migration, seed bỏ qua SKU đã tồn tại, API danh mục và chi tiết, tìm không dấu, lọc giá/RAM/SSD/hãng/tồn kho, phân trang. Giao diện có nhãn giá/ảnh demo và dữ liệu chưa nghiệm thu. Chặn phản hồi chi tiết cũ ghi đè lựa chọn mới. 7 kiểm thử backend/SQL nhúng đạt, build đạt, UI fixture 390/1366 đạt; xem kết quả riêng trong acceptance/results.

## Cập nhật UI ngày 06/11/2026

Người dùng đã chốt giao diện cửa hàng hiện tại sau các sửa đổi V2.6. Bước tiếp theo ưu tiên chức năng thật: tài khoản/phiên đăng nhập/phân quyền → giỏ hàng và vòng đời đơn hàng → admin → tư vấn dựa trên dữ liệu → kiểm thử nghiệm thu. Đây là thứ tự triển khai đề xuất; chưa ghi nhận các nghiệp vụ này hoàn tất. Giữ giao diện hiện tại khi nối backend; các UI admin/mobile mới vẫn theo quy trình Stitch và duyệt riêng.

V2.6 sau review trực tiếp: bộ lọc danh mục tự cập nhật và reset trang 1, không có nút Áp dụng; nút phân trang dùng chevron có nhãn truy cập; bỏ liên kết thừa trong tiêu đề trang tư vấn. `npm test` (14 ca), build và hai script kiểm tra UI/dữ liệu thật đạt sau sửa. [Chi tiết](ui-redesign/2026-11-06-v2.6-browser-notes.md). Đồng bộ Stitch đã gửi nhưng chưa xác nhận lưu, nên vẫn giữ chỉ mục bản duyệt V2.5.

Đã áp dụng 12 màn hình desktop Storefront V2.5 được người dùng duyệt, thương hiệu Huy Laptop, màu đỏ/trắng; một header/breadcrumb/footer dùng chung. Bộ lọc giá chỉ có thanh kéo hai đầu; danh mục hỗ trợ chọn nhiều hãng. So sánh 2–3 sản phẩm dùng API thật; chi tiết dùng route riêng. Tài khoản, giỏ hàng, thanh toán, đơn hàng và tư vấn có UI và dữ liệu xem thử chỉ trong môi trường phát triển; backend nghiệp vụ chưa triển khai. Không còn ghi chú thanh toán mô phỏng trên giao diện theo yêu cầu người dùng.

Kiểm tra mới: 8 test API + 6 test frontend đạt; build API/web đạt; 12 màn hình được chụp ở 1280/390, không tràn ngang toàn trang; thanh giá được kiểm tra bàn phím và kéo hai đầu trùng nhau. Danh mục thật có 30 sản phẩm và 12 kết quả với bộ lọc kết hợp đã kiểm tra. Xem [bằng chứng và giới hạn](acceptance/results/2026-11-06-storefront-v2.5.md).

Admin chưa áp dụng. Thiết kế mobile riêng chưa duyệt; bảng so sánh vẫn cuộn ngang trong khung ở màn hình nhỏ. Đây chưa phải nghiệm thu toàn bộ UI mobile hoặc hoàn thành M1.

## Bước kế tiếp

1. Hoàn thiện và kiểm tra nguồn benchmark/mức tham khảo; tách dữ liệu thiếu/chưa kiểm chứng khỏi điều kiện dùng để xếp hạng.
2. Nối phiên hội thoại/API với bộ lọc, xếp hạng và snapshot đã triển khai, rồi nối UI tư vấn đã duyệt; xác minh model và giữ khóa ở backend.
3. Chạy bộ nghiệm thu M1 gồm 41 ca + 20 tình huống, đối chiếu dữ liệu, sao lưu/khôi phục và bàn giao trước hạn 23/11.
4. Mọi thay đổi bố cục/thao tác ngoài các phiên bản UI đã duyệt vẫn cần Stitch và phê duyệt; mobile riêng chưa nằm trong mốc admin này.

Không coi nền ứng dụng là hoàn tất M1. Chưa có Git repository/commit; mã nguồn và lockfile nằm trực tiếp trong source_code.

## Chẩn đoán Docker 04/11

Log backend ghi: `initializing Inference manager` không truy cập được tệp `C:\Users\ADMIN\AppData\Local\Docker\run\dockerInference`, sau đó backend tự tắt. Tệp là reparse point 0 byte. Thử đổi tên sang bản dự phòng cũng bị Windows từ chối với `The file cannot be accessed by the system`; chưa đổi hoặc xóa được tệp. Không xóa volume/container, không reset Docker. Cần xử lý môi trường Docker này hoặc cài PostgreSQL trực tiếp trước kiểm thử toàn tuyến.
