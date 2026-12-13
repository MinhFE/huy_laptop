# Backend lọc/xếp hạng M1

Đã triển khai lõi nội bộ và lưu lịch sử để nối vào bước hội thoại kế tiếp. Chưa thêm HTTP endpoint, chưa nối UI tư vấn, chưa kích hoạt bộ tham số nghiên cứu hoặc xác nhận nguồn cho sản phẩm thật.

## Cách gọi nội bộ

`runRanking(pool, sessionId, needs)` trong `apps/api/src/ranking/repository.ts` nhận pool PostgreSQL và UUID phiên do backend cấp. Khi nối HTTP/chat, lớp gọi phải xác định chủ phiên và kiểm tra quyền; không nhận một UUID tùy ý từ người dùng để đọc lịch sử của phiên khác. Hiện không có endpoint công khai đọc/chạy snapshot.

Ví dụ nhu cầu đã xác nhận:

```json
{
  "confirmed": true,
  "budgetVnd": 20000000,
  "purpose": "office_study",
  "brands": ["ASUS", "Lenovo"],
  "minRamGb": 16,
  "minSsdGb": 512,
  "weight": {"operator": "lt", "kg": 1.6},
  "unresolved": []
}
```

Mục đích hỗ trợ: `office_study`, `programming`, `gaming`. Ngân sách là số nguyên VND, không tự đổi đơn vị. `minPriceVnd` là cận dưới tùy chọn. `lt` nghĩa là nhỏ hơn, `lte` nghĩa là không vượt quá. Điều kiện ngoài schema, chưa xác nhận hoặc `unresolved` còn phần tử sẽ bị từ chối; lớp hội thoại cần hỏi lại trước khi gọi.

## Kết quả và phạm vi đã xét

| Trạng thái | Ý nghĩa |
|---|---|
| `ranked` | Có kết quả, tối đa 5 máy; xem `summary.incomplete` để biết phần dữ liệu chưa đủ điều kiện đánh giá |
| `no_match` | Không tìm thấy máy thỏa điều kiện trong tập đã xét; không tự tăng ngân sách/bỏ điều kiện |
| `insufficient_data` | Không có kết quả và còn máy chưa thể đánh giá do dữ liệu hoặc nguồn |
| `parameters_unavailable` | Chưa có bộ tham số được kích hoạt; bộ candidate cũng thuộc trường hợp này |
| `invalid_parameters` | Bản cấu hình đang dùng sai schema, đơn vị, nhóm, trọng số, căn cứ hoặc xác nhận nguồn |

`items` chứa hạng, SKU/tên/giá/thông số chụp tại thời điểm chạy, điểm thành phần, tổng sáu chữ số và điểm hiển thị hai chữ số. `decisions` giữ quyết định cho toàn bộ sản phẩm, kể cả lý do loại và điểm thành phần của máy hợp lệ ngoài top 5. Không suy ra lý do từ văn bản AI.

Một điều kiện bắt buộc đã biết là sai đủ để loại sản phẩm dù trường khác còn thiếu. Ví dụ máy chắc chắn vượt ngân sách không được tính là một máy có khả năng phù hợp nhưng thiếu điểm GPU. Ngược lại, chưa xác nhận nguồn hoặc thiếu giá trị cần thiết thì không được chấm điểm bằng cách bỏ tiêu chí.

## Số học và lịch sử

CPU/GPU/RAM/SSD dùng `min(x/t,1)`; khối lượng dùng `min(t/x,1)`; giá dùng `1−price/budget` sau khi đã loại máy vượt ngân sách. Sáu trọng số bằng đúng `1/6`. Mức tham khảo không phải mức tối thiểu để loại máy.

Các phép chia/cộng dùng phân số BigInt từ chuỗi thập phân chuẩn của giá trị số. Tổng làm tròn half-up đến sáu chữ số trước khi xếp hạng; hòa thì giá tăng dần rồi SKU ASCII tăng dần. Điểm hiển thị được làm tròn từ tổng đã lưu đến hai chữ số. Điểm thành phần lưu dạng chuỗi 12 chữ số để xem; tổng không được tính lại từ các chuỗi đã làm tròn này. Thuật toán có mã `m1-equal-six-decimal-v1`.

Migration6 thêm `ranking_parameters` (tối đa một dòng đang dùng, ban đầu trống) và `ranking_runs` (lịch sử riêng tư). Một giao dịch REPEATABLE READ đọc bộ tham số, toàn bộ sản phẩm, nguồn và lần kiểm tra gần nhất; trạng thái nguồn do `sourceReviewState` tính lại, không dùng cờ legacy accepted. Giao dịch lưu snapshot hoàn chỉnh hoặc rollback.

Snapshot lưu yêu cầu, tham số, toàn bộ đầu vào, nguồn kỹ thuật và mã lần kiểm tra, kết quả, thời điểm/phiên/thuật toán. Không lấy tên người kiểm tra, tài khoản, địa chỉ giao hàng hoặc cấu hình AI. Trạng thái AI của bước này là `not_called`, model/prompt/token là null.

`replaySnapshot(snapshot)` kiểm tra schema, phiên bản thuật toán, checksum rồi tính lại từ dữ liệu đã chụp và so với kết quả lưu. Không đọc DB/nguồn hiện tại vì điều đó sẽ làm thay đổi lịch sử. Checksum giúp phát hiện hỏng/sửa nhầm; nó không phải chữ ký chống một người có quyền viết lại toàn bộ DB. Các snapshot ghi một lần qua repository; chưa có chức năng cập nhật/xóa qua ứng dụng.

## Điều kiện trước khi dùng cho tư vấn thật

Bộ tham số candidate tại `data/m1/reference-profiles/m1-v1.candidate.json` vẫn chưa dùng được. Sau khi hoàn tất căn cứ và hiệu chỉnh, quy trình cấu hình nội bộ phải kiểm tra nguồn, đơn vị, ba nhóm/năm mức và trọng số, ghi phiên bản/căn cứ xác nhận. Schema chạy thật yêu cầu `status: accepted_experimental_m1`, `active: true`, nguồn của từng profile `verified`, và `acceptance` có thời điểm/căn cứ. Chỉ đổi các cờ này không thay thế việc nghiệm thu; không có lệnh tự chuyển candidate thành active.

Các sản phẩm phải có xác nhận nguồn còn hiệu lực riêng. Thay đổi nguồn dùng chung/cấu hình hoặc mở lại kiểm tra sẽ loại chúng khỏi kết quả mới; lịch sử cũ vẫn tính lại được. Hồ sơ thiếu và mâu thuẫn hiện hành: [đầu vào nghiên cứu](data-audit/2026-11-08/ranking-inputs/README.md).

## Kiểm tra

```powershell
npm test
npm run build
npm run test:ranking:postgres -w apps/api
```

Bộ PostgreSQL dùng schema ngẫu nhiên riêng và dữ liệu tổng hợp, dọn chính schema đó trong `finally`. Không tạo đơn, đổi sản phẩm, duyệt nguồn hoặc kích hoạt tham số trên dữ liệu thật. Bộ kiểm thử tính tay là fixture được đánh dấu tổng hợp, không phải mức tham khảo thương mại.
