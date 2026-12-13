# Huy Laptop — Design system V1

Khởi tạo: 04/11/2026. Cập nhật: 06/11/2026. **Người dùng đã duyệt triển khai bộ 12 màn hình desktop Storefront V2.5 bằng yêu cầu “bạn có thể bắt đầu apply chúng vào code UI hiện tại”. Bộ hiện tại đã được áp dụng vào React; admin và thiết kế mobile riêng vẫn là bản nháp, không nằm trong phê duyệt này.** Xem kết quả tại docs/acceptance/results/2026-11-06-storefront-v2.5.md.

Tên cửa hàng Huy Laptop do người dùng xác nhận trong chat ngày 04/11/2026.

**Chốt giao diện hiện tại ngày 06/11/2026:** người dùng xác nhận “Tôi chốt giao diện này nha” sau khi xem bản React và ba sửa đổi V2.6. Giữ nguyên giao diện cửa hàng hiện tại, bao gồm bảng yêu cầu/gợi ý ở trang tư vấn. Đề xuất đổi tên thành “Nhu cầu của bạn” hoặc chỉ hiện bảng khi có thông tin mới là gợi ý, chưa phải yêu cầu thay đổi; không tự áp dụng. Phê duyệt này không biến các bản admin/mobile chưa được review thành bản đã duyệt. Đồng bộ lưu V2.6 trên Stitch vẫn cần xác minh riêng.
Stitch hiện tại — Huy Laptop — MỚI NHẤT — Storefront V2.5: https://stitch.withgoogle.com/projects/4499153277390744521

Lịch sử và bản nháp (bao gồm admin/mobile): https://stitch.withgoogle.com/projects/10884334846781446310

Quản lý phiên bản từ 05/11/2026: bộ review hiện tại nằm trong dự án MỚI NHẤT, chỉ hiển thị một bản cho mỗi màn hình. Các thử nghiệm và bản đã thay thế giữ ở dự án LỊCH SỬ & BẢN NHÁP. Khi cập nhật phiên bản, thay bộ hiện tại có kiểm tra số màn hình, không tiếp tục chất các bản cũ vào canvas review. Việc sắp xếp dự án không đồng nghĩa với phê duyệt triển khai UI.

## 1. Visual Theme & Atmosphere

Website bán laptop bằng tiếng Việt, đơn giản, dễ tìm và so sánh cấu hình. Storefront đỏ–trắng; admin xanh đậm–trắng. Hai khu vực dùng chung font, khoảng cách, góc bo và quy tắc tương tác, nhưng tách màu thương hiệu. Đây là yêu cầu trực tiếp của người dùng.

Mật độ: storefront 5/10, admin 7/10. Bố cục quen thuộc 2/10 về độ phá cách. Chuyển động 1/10. Nền trắng chiếm phần lớn; hình ảnh, chữ và thông tin sản phẩm tạo chất lượng thị giác. Không gradient, hiệu ứng kính, phát sáng, hình trang trí vô nghĩa hoặc hoạt ảnh lặp.

## 2. Color Palette & Roles

| Vai trò | Màu | Cách sử dụng |
| --- | --- | --- |
| Nền chính | #FFFFFF | Trang và vùng dữ liệu |
| Nền phụ | #F6F7F9 | Ảnh minh họa, nhóm trường, nền ứng dụng |
| Chữ chính | #20252D | Tiêu đề, nội dung |
| Chữ phụ | #5D6673 | Mô tả, nhãn phụ |
| Đường phân cách | #E5E7EB | Bảng, input, ngăn nhóm |
| Đỏ cửa hàng | #BE2634 | CTA chính, giá, liên kết/mục chọn cần nhấn |
| Đỏ hover | #A61F2B | Trạng thái hover CTA |
| Đỏ nhạt | #FBEDEF | Nền chọn nhẹ |
| Xanh đậm admin | #16324F | Sidebar và CTA quản trị |
| Xanh đậm hover | #10263D | Trạng thái hover |
| Xanh nhạt | #EAF0F6 | Hàng hoặc mục đang chọn |

Mỗi khu vực chỉ dùng một màu nhấn thương hiệu. Màu ngữ nghĩa cho lỗi/cảnh báo/thành công dùng tiết chế, luôn kèm chữ hoặc biểu tượng; không dùng chỉ màu để phân biệt trạng thái. Nút phá hủy có nhãn rõ ràng, tách khỏi nút lưu.

## 3. Typography Rules

- Be Vietnam Pro cho cả hai khu vực, giữ font hiện có và hỗ trợ dấu tiếng Việt.
- Body 16px, dòng 1.5; bảng desktop có thể 14–15px. Nội dung phụ không nhỏ hơn 12px.
- Tiêu đề trang 28–36px/600–700; tiêu đề khối 20–24px; tên laptop 16–18px/600.
- Giá 20–24px/700. Số trong bảng căn phải, tabular numerals; SKU và mã đơn không ngắt tùy tiện.
- Không dùng font serif, chữ hoa kéo dài, heading khổng lồ hoặc nhiều font trang trí.
- Giá VND: 19.900.000 ₫; dung lượng nhất quán 32 GB RAM, 1 TB SSD; ngày hiển thị dd/mm/yyyy.

## 4. Component Stylings

- Nút chính nền đặc; nút phụ viền mảnh; liên kết tác vụ nhẹ. Cao 44–48px, bo 6–8px, có focus rõ. Mỗi nhóm tác vụ chỉ một nút chính.
- Thẻ sản phẩm: ảnh nền đồng nhất, cùng tỷ lệ, tên tối đa hai dòng, thông số ngắn, giá và tồn kho rõ; hạn chế đổ bóng. Không nhồi toàn bộ thông số lên thẻ.
- Bộ lọc: label trên trường, đơn vị rõ; tự lọc ngay khi thay đổi và có Xóa lọc; số kết quả và điều kiện đang chọn dễ thấy. Không có nút Áp dụng trong danh mục (phản hồi 06/11/2026).
- Khoảng giá danh mục chỉ dùng thanh range hai đầu. Bỏ hoàn toàn ô nhập giá tối thiểu/tối đa và hướng dẫn để trống. Khoảng đang chọn hiển thị bằng một dòng chữ chỉ đọc phía trên thanh kéo, ví dụ 15.000.000 ₫ – 30.000.000 ₫; không tạo kiểu như ô nhập. Miền slider lấy từ dữ liệu danh mục, minh họa hiện tại 0–100 triệu, bước kéo 500.000 ₫. Hai đầu không vượt qua nhau; kéo hoặc bấm phím thay đổi giá và tự cập nhật kết quả, về trang 1. Xóa lọc đưa khoảng giá về toàn miền, không giới hạn theo giá. Không thêm lại nút Áp dụng theo yêu cầu trực tiếp ngày 06/11/2026.
- Ở màn hình hẹp, bảng lọc có cùng hành vi tự cập nhật, dòng khoảng giá chỉ đọc và Xóa lọc; không có ô nhập giá hay nút Áp dụng. Đóng bảng không hoàn tác các lựa chọn đang có hiệu lực. Hai nút kéo có nhãn truy cập riêng Giá tối thiểu/Giá tối đa, hỗ trợ bàn phím và vùng chạm tối thiểu 44px.
- Phân trang danh mục chỉ hiển thị biểu tượng chevron trái/phải (‹ / ›) trong nút 44×44px; nhãn truy cập và tooltip Trang trước/Trang sau, vô hiệu hóa ở trang đầu/cuối. Giữ bộ đếm Trang x / y; không dùng chữ Trước/Sau làm nội dung nút.
- Trang tư vấn: giữ nút Tư vấn mới, bỏ liên kết “Hoặc chọn bằng bộ lọc danh mục →” ở tiêu đề theo phản hồi 06/11/2026. Điều hướng Laptop đã có trên header; không thêm lại liên kết trùng này.
- Form: label thường trực, lỗi ngay dưới trường, giữ dữ liệu khi lỗi; không lấy placeholder thay label.
- Bảng admin: nền trắng, đường phân cách mảnh, hàng đủ cao; bộ lọc/tìm kiếm sát bảng. Thao tác nguy hiểm không lẫn nút chính.
- Trạng thái: loading theo hình dạng nội dung; trống có hướng xử lý; lỗi có nút thử lại; hết hàng vẫn xem/so sánh nhưng không mua.
- Theo yêu cầu người dùng ngày 05/11/2026, giao diện dùng ngôn ngữ cửa hàng thông thường; không hiển thị ghi chú thanh toán mô phỏng, cảnh báo không trừ tiền thật hoặc diễn giải cơ chế demo. Không thêm dải thông báo “Bản demo”, “thử nghiệm” hoặc “Giá và tồn kho mô phỏng” vào luồng giỏ hàng/thanh toán/đơn hàng. Việc giải thích tính năng mô phỏng thuộc phần trình bày khi demo và tài liệu nội bộ. Ảnh chưa xác minh ngoại hình đúng model vẫn ghi “Ảnh minh họa”. Không giả đánh giá, ưu đãi, chính sách bảo hành/vận chuyển.

## 5. Layout Principles

- Desktop 1440px, nội dung max 1280px; spacing 8/16/24/32/48px, canh lề thẳng hàng.
- Store header dùng duy nhất một cấu trúc chung cho toàn bộ 12 màn hình desktop, kể cả đăng nhập/đăng ký/thanh toán. Không sinh biến thể header theo từng trang. Chuẩn tham chiếu là trang danh mục, được khóa cụ thể ở mục 10 bên dưới.
- Trang chủ kiêm danh mục ưu tiên tìm máy: lời dẫn ngắn, sidebar lọc, danh sách và phân trang. Không banner hero chiếm màn hình.
- Chi tiết có khu ảnh riêng và thông tin mua riêng; thông số đầy đủ bên dưới, không dùng modal làm trang chi tiết chính.
- Admin sidebar 224–240px xanh đậm, nội dung trắng, tiêu đề và tác vụ sát công việc. M1 không thêm màn hình doanh thu hoặc biểu đồ giả thuộc M2.
- Mobile 390px: header gọn, tìm kiếm hàng riêng, bộ lọc mở bằng nút, danh sách một cột, nội dung không tràn ngang. So sánh chuyển thành các nhóm thông số xếp dọc với tên máy rõ ràng. Bảng admin chuyển thành danh sách theo bản ghi; form một cột.
- Thanh cố định nếu có phải dành đủ khoảng đệm, không che nội dung, bàn phím hoặc focus.

## 6. Motion & Interaction

- Chỉ phản hồi thao tác bằng màu/opacity/transform trong 120–180ms khi cần. Tôn trọng reduced-motion.
- Không pulse, float, typewriter, shimmer liên tục, stagger làm chậm danh mục hoặc cuộn tự chạy.
- Điều hướng bàn phím, focus-visible, label, vùng bấm tối thiểu 44px là mục tiêu thiết kế. Kiểm tra tương phản trước triển khai.
- WCAG: chữ thường tối thiểu 4.5:1, chữ lớn 3:1; mục tiêu 44px là lựa chọn thiết kế cao hơn mức tối thiểu 24px của WCAG 2.2 AA.
- Tham khảo: https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html và https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html

## 7. Anti-Patterns (Banned)

Không gradient, glow, glassmorphism, tím AI, nền đen toàn trang, bo tròn kiểu viên thuốc khắp nơi, emoji trang trí, số liệu giả, countdown hoặc chứng thực bịa. Không chữ chồng ảnh, không random stock photos thay ảnh sản phẩm, không chatbot bật tự động che thao tác. Không thêm nút chưa có hành vi rõ ràng trong triển khai. Không lấy khuyến nghị AI làm tuyên bố hiệu năng đã kiểm chứng.

## 8. Phạm vi và ràng buộc nghiệp vụ

Hiện ứng dụng mới có danh mục và chi tiết. Bản thiết kế định hướng các màn hình M1 còn lại; việc duyệt UI không chứng minh backend đã hoạt động, không mở rộng sang M2.

- Danh mục 30 cấu hình demo, lọc hãng/giá/RAM/SSD/tồn kho và sắp xếp/phân trang.
- So sánh 2–3 máy; dữ liệu thiếu ghi rõ, không tự coi bằng 0.
- Đăng nhập trước khi thêm giỏ. Đề xuất quay lại sản phẩm sau đăng nhập, không tự thêm hay đặt hàng.
- Hồ sơ sửa tên, điện thoại, địa chỉ; email không đổi. Không đặt liên kết khôi phục mật khẩu qua email chưa triển khai.
- Nghiệp vụ thanh toán vẫn là mô phỏng, không thực hiện trừ tiền thật; yêu cầu mới chỉ đổi cách trình bày UI. Trên UI dùng tiêu đề “Thanh toán”, nút “Đặt hàng”, kết quả “Đặt hàng thành công”, trạng thái “Đã thanh toán” / “Đã hoàn tiền”; không gắn hậu tố mô phỏng. Tổng bằng tiền sản phẩm, không thêm phí giao hàng/thuế/mã giảm giá, không tự thêm phương thức thanh toán hay cổng thanh toán thật. Thay đổi giá phải xác nhận lại.
- Trạng thái đơn: Chờ xác nhận → Đã xác nhận → Đang giao → Hoàn tất. Khách/admin hủy trước giao; admin ghi lý do. Tách trạng thái thanh toán với xử lý đơn.
- Tư vấn yêu cầu ngân sách và mục đích chính; lọc bắt buộc hãng/RAM/SSD/khối lượng khi có. Không hứa chạy phần mềm chỉ từ tên nhóm; vẫn có bộ lọc khi AI lỗi.
- Admin quản lý sản phẩm/ảnh/thông số/giá/tồn/nguồn/benchmark và đơn. SKU bất biến; benchmark thiếu để trống và cảnh báo; sửa xung đột yêu cầu tải lại.

## 9. Duyệt và triển khai

Phản hồi 05/11/2026: người dùng chấp thuận nền tảng giao diện/màu sắc V1 và giao tiếp tục các màn hình còn lại; yêu cầu thay bộ lọc giá. Sau khi xem V2, người dùng yêu cầu giữ thanh kéo hai đầu và bỏ hai ô nhập giá; yêu cầu mới này thay thế phương án kết hợp slider + ô nhập trước đó, kể cả hướng dẫn cũ trên Stitch. Không cần hỏi lại về nền tảng màu sắc. Màn hình admin danh sách giữ nguyên V1-A01; danh mục cần xem lại bản sửa khoảng giá V2.2-S01. Các màn hình chưa được xem chưa có phê duyệt riêng. Ghi screen ID/version vào tài liệu review tương ứng trong docs/ui-redesign/. Chỉ triển khai các màn hình/phiên bản đã duyệt; thay đổi ngoài bản duyệt quay lại Stitch theo AGENTS.md.

Hướng cửa hàng tập trung sản phẩm và quản trị tập trung tác vụ tiếp tục theo phản hồi chấp thuận nền tảng V1. Hai hướng đã cân nhắc: nhiều banner khuyến mãi (chật và cần nội dung chưa có); showroom ảnh lớn (ít thông tin máy trên mỗi màn hình).

Phản hồi bổ sung ngày 05/11/2026: bỏ ghi chú thanh toán mô phỏng khỏi giao diện; trình bày tính năng mô phỏng bằng lời khi demo. Yêu cầu này thay thế các chỉ dẫn cũ về cảnh báo/nhãn thanh toán trong tài liệu và bộ quy chuẩn Stitch. Nhóm chỉnh sửa liên quan là V2.3-S08–S12; chỉ ghi nhận là đã cập nhật khi nhận và kiểm tra được kết quả Stitch.

## 10. Header cửa hàng dùng chung — hiệu chỉnh V2.4

Người dùng phát hiện phần điều hướng trên cùng khác nhau giữa các màn hình. Đối chiếu bản Stitch đã xuất: danh mục V2.2-S01 có 2 hàng, biểu tượng laptop cạnh logo, tìm kiếm tối đa 560px; thanh toán V2.3-S09 lại có 1 hàng, logo không biểu tượng, tìm kiếm tối đa 340px và giỏ hàng dạng nút có viền. Nguyên nhân thiết kế: quy chuẩn cũ chỉ liệt kê thành phần mà không khóa cấu trúc/kích thước chung, trong khi mỗi màn hình được sinh độc lập. Các bản đã gửi trước đó chưa được kiểm tra đầy đủ tính nhất quán này.

Quy chuẩn thay thế áp dụng cho mọi màn hình desktop cửa hàng:

- Header trắng bắt đầu từ đỉnh trang, không có dải thông báo demo phía trên; cùng Be Vietnam Pro, cùng hai hàng trên mọi trang. Admin có cấu trúc riêng, không nhận header cửa hàng.
- Hàng trên cao 72px, vùng nội dung max 1280px, lề ngang 24px. Logo bên trái gồm biểu tượng laptop_mac 24px và chữ HUY LAPTOP 20px/700 màu #BE2634, cách nhau 8px.
- Cột logo rộng 248px, cột tìm kiếm tối đa 560px, cột thao tác chiếm phần còn lại; khoảng cách cột 40px. Đây là quy chuẩn khung desktop 1280px logic (ảnh Stitch xuất 2560px).
- Tìm kiếm cao 44px, nền #F6F7F9, viền #E5E7EB, bo 6px; chữ 14px. Placeholder thống nhất chính xác “Tìm tên máy hoặc hãng...”.
- Tài khoản và Giỏ hàng cùng là biểu tượng 20px + nhãn 14px/500 trên nền trắng, không có khung/nền tô riêng theo trang. Hai tác vụ cách nhau 16px, vùng bấm cao 44px. Nhãn luôn giữ nguyên, không rút gọn trên desktop.
- Giỏ hàng luôn có một badge đỏ cùng kiểu, kể cả khi bằng 0: tối thiểu rộng 20px, cao 20px, chữ trắng 11px/700; không thay badge bằng dấu chấm. Chỉ số lượng thay đổi theo trạng thái giỏ hàng.
- Hàng dưới cao 44px, đường chia #E5E7EB 1px, cùng lề và chiều rộng với hàng trên. Thứ tự cố định Laptop / So sánh / Tư vấn chọn máy, gap 32px, nhãn 14px/500. Mục hiện tại dùng chữ đỏ #BE2634, độ đậm 600 và gạch dưới 2px; vị trí không đổi.
- Danh mục/chi tiết laptop: Laptop đang chọn. So sánh: So sánh đang chọn. Tư vấn: Tư vấn chọn máy đang chọn. Các màn hình tài khoản/giỏ/thanh toán/đơn hàng: ba mục điều hướng đều trung tính.
- Các liên kết Quay lại chỉ nằm trong phần nội dung, không được thay thế hay thêm vào header tùy trang.
- Khi triển khai sau phê duyệt, dùng một thành phần header dùng chung với dữ liệu mục hiện tại/số giỏ hàng. Không sao chép riêng markup/style cho mỗi trang. Trước khi báo hoàn tất, kiểm tra các trang cùng viewport có cùng hình học header, font, icon, nhãn và vị trí.

V2.4 là hiệu chỉnh thiết kế trên Stitch tại thời điểm review. Header này được giữ trong V2.5 và đã được duyệt triển khai cùng bộ V2.5 sau đó.

## 11. Breadcrumb và chân trang cửa hàng dùng chung — hiệu chỉnh V2.5

Phản hồi ngày 05/11/2026: breadcrumb thiếu nhất quán là lỗi thiết kế, không phải chủ đích. Các bản sinh độc lập chưa được đối chiếu đầy đủ thành phần dùng chung. Quy chuẩn này áp dụng cho 12 màn hình desktop cửa hàng, không thay đổi quy chuẩn màu đã được chấp thuận.

- Một breadcrumb duy nhất ngay sau header, trước nội dung, bên ngoài form/card. Trang chủ kiêm danh mục không có breadcrumb hoặc spacer thay thế.
- Khung nền #F6F7F9, không viền/thẻ; cao 56px, chiều rộng tối đa 1280px, lề ngang 24px, căn giữa. Be Vietnam Pro; các mục cách nhau 8px.
- Cấp cha: 14px/400, dòng 20px, màu #5D6673, vùng bấm cao tối thiểu 44px. Hover đỏ #BE2634 và gạch dưới; focus có viền đỏ 2px, cách 3px.
- Phân cách duy nhất chevron_right 16px, màu #5D6673. Không dùng lẫn dấu / hoặc mũi tên quay lại.
- Trang hiện tại: 14px/500, màu #20252D, không phải liên kết, aria-current=page. Tên dài rút gọn bằng ellipsis và có title đầy đủ.
- Breadcrumb mô tả phân cấp trang, không mô tả lịch sử nhấn. Không thêm cấp Laptop/ASUS khi chưa có trang đích. Trang thành công không dẫn ngược vào checkout.
- Khi triển khai, dùng một thành phần Breadcrumb với danh sách nhãn/đường dẫn; không tự viết một bản cho mỗi trang. Component phải có nhãn truy cập Đường dẫn trang.
- Footer cùng một mẫu trên mọi màn hình: nền trắng, viền trên #E5E7EB 1px, cao tối thiểu 80px, padding 24px; chữ Huy Laptop 14px/400 màu #5D6673, căn giữa. Không tự thêm chính sách, hotline hoặc thông báo demo.

| Màn hình | Đường dẫn |
| --- | --- |
| S01 | Không có |
| S02 | Trang chủ › ASUS Zenbook 14 OLED UX3405MA |
| S03 | Trang chủ › So sánh |
| S04 | Trang chủ › Tư vấn chọn máy |
| S05 | Trang chủ › Đăng nhập |
| S06 | Trang chủ › Đăng ký |
| S07 | Trang chủ › Hồ sơ cá nhân |
| S08 | Trang chủ › Giỏ hàng |
| S09 | Trang chủ › Giỏ hàng › Thanh toán |
| S10 | Trang chủ › Đơn hàng của tôi |
| S11 | Trang chủ › Đơn hàng của tôi › HL-20261105-001 |
| S12 | Trang chủ › Đặt hàng thành công |

V2.5 đã được người dùng duyệt triển khai sau khi xem đủ 12 màn hình. Bản React dùng chung Header/Breadcrumb/Footer, nối route thực và đã kiểm tra tương tác. Nội dung thông số/giá lấy từ dữ liệu sản phẩm; không sao chép chính sách, ưu đãi hoặc ghi chú demo chưa được duyệt trong phần thân HTML do Stitch sinh. Kiểm tra thiết kế và UI không thay thế nghiệm thu các nghiệp vụ còn thiếu backend.

