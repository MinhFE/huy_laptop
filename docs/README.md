# Tài liệu phát triển website laptop

Mã nguồn ứng dụng đặt trong `source_code`. Thư mục `docs` chứa yêu cầu, thiết kế và bằng chứng kiểm tra đi cùng các phiên bản mã nguồn.

**Mốc mới nhất 11/11/2026:** [Kiểm tra 10 phiên đồng thời](acceptance/results/2026-11-11-concurrency.md), [nguồn thay thế](data-audit/2026-11-11/SOURCE-ALTERNATIVES.md), [độ nhạy tham số](data-audit/2026-11-11/SENSITIVITY.md), [nguồn còn thiếu trước kích hoạt](data-audit/2026-11-11/SOURCE-READINESS.md). Mốc10/11: [DeepSeek thật và khôi phục PostgreSQL local](acceptance/results/2026-11-10-provider-recovery.md). [Trạng thái hiện tại](IMPLEMENTATION-STATUS.md). Các mô tả chưa thử API/chưa có kết quả bên dưới thuộc hồ sơ ban đầu; không thay thế kết quả mới nhất.

**Bắt đầu chat viết code:** đọc [tệp bàn giao triển khai M1](CODING-HANDOFF.md) để nắm các quyết định đã chốt, trạng thái project và phần việc còn lại.

## Mốc M1

Hạn trình diễn hoặc nộp đã xác nhận: **23/11/2026**.

1. [Đặc tả M1 phiên bản 0.7](<superpowers/specs/2026-11-02-m1-design.md>): phạm vi, quyền, luồng mua và hủy đơn, chatbot, bộ lọc và xếp hạng, dữ liệu, các quyết định đã chốt hoặc còn đề xuất và đầu vào còn thiếu.
2. [Bảng kiểm nghiệm thu M1](<acceptance/M1-nghiem-thu.md>): 41 ca nghiệm thu và khung 20 tình huống phát triển; hiện chưa có kết quả chạy phần mềm.
3. [Bộ dữ liệu demo M1](<../data/m1/README.md>): 30 cấu hình ứng viên có nguồn, giá/tồn kho giả lập, ảnh giữ chỗ và 10 biến thể dữ liệu kiểm thử. [Bảng xem nhanh](<../data/m1/catalog.md>) dành cho rà soát; [JSON](<../data/m1/laptops.json>) dành cho nhập dữ liệu sau này.

Đặc tả đang ở trạng thái cùng rà soát. Đề cương đã được giảng viên duyệt. Ngày 03/11/2026, người thực hiện đã chốt phải đăng nhập trước khi thêm sản phẩm vào giỏ hàng; phần này của D01 đã được cập nhật trong đặc tả và AC-13. Đã chọn **ReactJS cho giao diện, NestJS cho backend và PostgreSQL cho cơ sở dữ liệu** theo S6; **M1 chạy trên máy cá nhân qua localhost** theo S7. Chatbot gọi API bên ngoài qua Internet. Các nội dung còn lại của D01 và các phương án D02–D10, bao gồm cách tổ chức backend D08, vẫn là đề xuất. Dữ liệu đã qua kiểm tra cấu trúc nhưng còn các cờ nguồn và metadata benchmark trước nghiệm thu. Người thực hiện đã tạo khóa DeepSeek API theo S8; số dư, ngân sách sử dụng và kết quả gọi thử chưa được xác nhận. Giá trị khóa không được lưu trong tài liệu.

**Phân công theo S9:** Codex là bên viết code chính, phụ trách thiết kế kỹ thuật, triển khai, kiểm thử, sửa lỗi và hướng dẫn chạy. Người thực hiện trao đổi yêu cầu, phản hồi bản chạy và xử lý tài khoản hoặc thông tin bí mật của mình. Không lấy số giờ người thực hiện tự viết code làm điều kiện lập kế hoạch.

Sau khi thống nhất nghiệp vụ: hoàn thiện thiết kế kỹ thuật và sơ đồ dữ liệu, chốt bộ dữ liệu thử cùng tham số có căn cứ, rồi lập kế hoạch theo phần việc, phụ thuộc và các mốc kiểm tra M1.
