# Bộ dữ liệu laptop M1

Ngày chuẩn bị: **03/11/2026**. Mục đích: phát triển website, trình diễn bán hàng mô phỏng và thử bộ xếp hạng M1 trước hạn 23/11/2026.

## Tệp sử dụng

- `laptops.json`: dữ liệu chính, có phiên bản, danh sách sản phẩm và nguồn.
- `catalog.md`: bảng xem nhanh cấu hình, giá demo, điểm CPU/GPU và liên kết nguồn.
- `fixtures.json`: các thay đổi riêng để tạo tình huống hết hàng, thiếu dữ liệu, biên ngân sách; không nạp đè vào bộ mẫu chính.
- `validation.json`: kết quả kiểm tra cấu trúc và tính nhất quán của dữ liệu, không phải kết quả kiểm thử website.
- `validate_data.py`: chạy lại kiểm tra bằng Python 3.9 trở lên, không cần cài thêm thư viện; dùng `python validate_data.py` trong thư mục này.
- `assets/laptop-placeholder.png`: ảnh giữ chỗ tự tạo, dùng chung; không mô phỏng ngoại hình của từng model.
- `research/`: ghi chép thu thập theo nhóm. Dùng `laptops.json` khi nhập dữ liệu; không nhập thêm các tệp này để tránh trùng.

## Dữ liệu thật và dữ liệu giả lập

CPU, GPU, RAM, SSD, màn hình, khối lượng và điểm benchmark được ghi từ cấu hình thử trong các bài review. Đây là kết quả do bên review công bố, **không phải số đo chúng ta tự thực hiện**. Một bản ghi là một cấu hình thử, không khẳng định đó là SKU đang bán tại Việt Nam. SKU `M1L001`… là mã nội bộ của cửa hàng demo.

Giá VND, số lượng tồn kho, trạng thái bán và SKU do chúng ta đặt để chạy demo. **Giá không phải giá khảo sát thị trường**, không được trình bày như báo giá của hãng hoặc nhà bán lẻ. Trường `commercial.origin` ghi rõ `simulated_demo`. Không suy ra hiệu năng theo giá demo.

Mỗi sản phẩm dùng ảnh giữ chỗ có nhãn “Chưa phải ảnh của sản phẩm”. Ảnh được tạo riêng cho project, không sao chép ảnh review. Có thể dùng ngay để dựng danh mục; cần bổ sung ảnh sản phẩm được phép sử dụng nếu muốn trình diễn ngoại hình thực tế. Không dùng nhãn này để đánh dấu đã có ảnh thật.

## Quy tắc benchmark

1. CPU dùng **Geekbench 6 Multi-Core**. Bộ mẫu chỉ chọn phiên bản 6.1–6.3 trên nền tảng x86; giữ bản cụ thể trong từng sản phẩm. Theo [Primate Labs](https://www.geekbench.com/blog/2024/04/geekbench-63/), điểm CPU 6.3 so sánh được với 6.1/6.2 trên hệ thống không dùng SME. Không trộn Geekbench 5, 6.0, 6.4+, điểm đơn nhân hoặc GPU Compute vào cột này.
2. GPU dùng **3DMark Time Spy Graphics**, không dùng điểm tổng, CPU subscore, Time Spy Extreme, Steel Nomad hoặc Night Raid. [UL phân biệt điểm tổng và các điểm thành phần](https://ul-benchmarks.freshdesk.com/support/solutions/articles/44002136143-how-is-the-3dmark-time-spy-score-calculated-).
3. Giữ cấu hình máy và chế độ đo đi kèm cả hai điểm. Ưu tiên bộ kết quả trên preset Performance/Turbo của nhà sản xuất; ghi rõ preset có tăng xung sẵn nếu nguồn công bố. Không lấy một điểm ở chế độ Manual ép xung rồi ghép với điểm còn lại ở chế độ khác.
4. Nguồn thường ghi “3DMark 13”; đây không phải số phiên bản chi tiết của ứng dụng hoặc của bài đo. Các trường không công bố được giữ `null`. [UL có lịch sử phiên bản riêng cho Time Spy](https://support.benchmarks.ul.com/support/solutions/articles/44002136153-time-spy-version-history); không tự gán bản 1.2 cho một lần đo chỉ vì đó là bản mới nhất trong tài liệu.
5. Độ phân giải màn hình trong bài review không phải bằng chứng về độ phân giải render của Time Spy. Theo [UL](https://support.benchmarks.ul.com/support/solutions/articles/44002132650-which-3dmark-benchmark-should-i-use-), bài Time Spy tiêu chuẩn render 2560×1440; bộ dữ liệu vẫn để thiết lập lần đo là chưa xác minh nếu thiếu chứng cứ. UL cũng lưu ý [điểm custom không so sánh với điểm mặc định](https://ul-benchmarks.freshdesk.com/support/solutions/articles/44001789016-does-my-desktop-resolution-affect-my-3dmark-score-).

Các điểm có thể dùng làm đầu vào phát triển với giới hạn đã công khai. **Chưa đánh dấu đạt điều kiện nghiệm thu FR-RANK-02/DATA-01** chỉ vì đủ 30 dòng: vẫn cần chốt chính sách tương thích/thiết lập, kiểm tra các ghi chú cấu hình và thử bộ xếp hạng. Không dùng tập này làm bằng chứng đánh giá chính thức M2. Mẫu phụ thuộc nguồn review tìm được, không đại diện thị trường laptop hoặc thị phần hãng.

## Từ điển trường

| Trường | Ý nghĩa |
| --- | --- |
| `dataset_version`, `as_of` | Phiên bản và ngày cố định của bộ dữ liệu |
| `products[].sku` | Mã nội bộ ổn định; không phải mã bán lẻ của hãng |
| `brand`, `model` | Hãng và tên cấu hình/model theo bài thử |
| `hardware.cpu`, `hardware.gpu` | Linh kiện của cấu hình thử; GPU là thiết bị được lấy điểm Graphics |
| `hardware.ram_gb` | RAM danh nghĩa GB |
| `hardware.ssd_gb` | Tổng SSD danh nghĩa; quy đổi 1 TB = 1.000 GB, không đổi 512 GB thành 500 GB |
| `hardware.weight_kg`, `weight_basis` | Khối lượng chưa tính sạc; ghi rõ khi dùng giá trị công bố tối thiểu/nhà sản xuất thay cho cân mẫu |
| `hardware.display` | Kích cỡ, độ phân giải và tần số quét của màn hình |
| `commercial` | Giá VND nguyên dương, tồn kho nguyên không âm, trạng thái bán; tất cả giả lập |
| `benchmarks.cpu.score` | Geekbench 6 Multi-Core, số cao hơn là tốt hơn trong cùng nhóm tương thích |
| `benchmarks.gpu.score` | Time Spy Graphics, số cao hơn là tốt hơn trong cùng nhóm tương thích |
| `benchmarks.test_profile` | Preset của máy được review; tên giống nhau không đồng nghĩa cùng công suất giữa hãng |
| `benchmarks.gpu_tgp_w_if_reported` | Giới hạn/công suất GPU theo nguồn; `null` không phải 0 W. Không thay bằng công suất package của CPU+iGPU |
| `provenance.review_source_id` | Tham chiếu tới bảng `sources` trong cùng tệp |
| `provenance.notes` | Điều kiện đo, khác biệt hoặc lỗi trong bài nguồn và cách chọn trường |
| `quality` | Phân biệt đủ sáu giá trị số với đủ chứng cứ nghiệm thu |
| `media` | Đường dẫn ảnh tính từ thư mục này, nhãn ảnh giữ chỗ và quyền sử dụng |

Khối lượng giữ độ chính xác của nguồn; viết thêm số 0 thập phân không làm số đo chính xác hơn. `null` nghĩa là chưa biết/không công bố, không tự đổi thành 0. Thông số benchmark không phải cam kết FPS hoặc khả năng chạy mọi phần mềm.

## Cách nạp khi có ứng dụng

Đây là dữ liệu đầu vào độc lập công nghệ; chưa có ứng dụng hoặc lệnh nhập cơ sở dữ liệu để chạy ở giai đoạn này.

1. Đọc JSON UTF-8, kiểm tra phiên bản, SKU duy nhất, các giá trị bắt buộc và liên kết nguồn.
2. Hiển thị và lưu rõ nhãn demo cho giá/tồn kho; giữ nguồn và preset cùng benchmark.
3. Nạp vào cơ sở dữ liệu demo mới. Nếu đã có SKU thì mặc định bỏ qua và báo lại; cập nhật phải là thao tác riêng. Không tự đặt lại kho/giá của cơ sở dữ liệu đã phát sinh đơn.
4. Sao chép ảnh giữ chỗ vào nơi ứng dụng phục vụ ảnh, giữ nhãn minh họa.
5. Trước nghiệm thu, xử lý `quality` và các vấn đề nguồn, chốt bộ tham số ba nhóm nhu cầu, rồi chạy ca kiểm tra. Chưa có mức tham khảo được phê duyệt trong bộ dữ liệu này.
6. Giữ bản JSON và mã kiểm tra trong `validation.json` theo phiên bản để đối chiếu; sửa bộ mẫu thì tăng phiên bản, không dùng cùng mã phiên bản cho nội dung khác.

`fixtures.json` chỉ áp dụng trên bản sao dùng kiểm thử. Những điểm bị đặt thiếu trong fixture không được coi là benchmark thật và không đưa vào bảng 30 cấu hình chính.
