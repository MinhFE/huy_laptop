# Bàn giao sang chat triển khai M1

> Cập nhật triển khai 04/11/2026: đã có nền React/NestJS, migration/seed và danh mục. Đọc [trạng thái mới](IMPLEMENTATION-STATUS.md), [hướng dẫn chạy](../README.md), [kết quả nền](acceptance/results/2026-11-04-foundation.md) trước khi dùng các mô tả “chưa khởi tạo” bên dưới. Phần bên dưới được giữ làm bối cảnh bàn giao ban đầu, không còn là toàn bộ trạng thái hiện tại.

Cập nhật: 03/11/2026. Tệp này chuyển ngữ cảnh từ chat chuẩn bị sang chat viết code; không thay thế đặc tả hoặc kết quả kiểm thử.

## Mục tiêu và phân công đã chốt

- Đề tài: website bán laptop tiếng Việt, có chatbot AI phân tích nhu cầu; backend lọc và xếp hạng laptop; mua hàng mô phỏng và quản trị đơn.
- Giảng viên đã duyệt đề cương v5, không yêu cầu điều chỉnh.
- Hạn nộp/trình diễn M1: **23/11/2026**.
- Project: `D:\Đồ án cá nhân - Huy`. Mọi mã nguồn ứng dụng đặt trong `source_code` của project.
- Công nghệ: **ReactJS + NestJS + PostgreSQL**.
- M1 chạy trên máy cá nhân qua **localhost**; backend, giao diện và cơ sở dữ liệu cùng máy. API chatbot vẫn cần Internet.
- **Phải đăng nhập trước khi thêm sản phẩm vào giỏ hàng**, kiểm tra cả phía backend.
- Người dùng đã tạo khóa **DeepSeek API**; chưa nhập vào project, chưa kiểm tra kết nối hoặc số dư. Không yêu cầu gửi khóa qua chat. Chuẩn bị cấu hình riêng phía backend để người dùng nhập tại máy.
- **Codex viết code chính**, phụ trách thiết kế, triển khai, kiểm thử, sửa lỗi và hướng dẫn chạy. Người dùng quyết định yêu cầu, phản hồi bản demo và xử lý tài khoản riêng. Không hỏi số giờ người dùng tự viết code để lập kế hoạch.
- Chủ động xử lý lựa chọn kỹ thuật thông thường trong phạm vi đã thống nhất. Những lựa chọn mới phải được ghi đúng là lựa chọn của bên triển khai, không gán thành yêu cầu của người dùng hoặc giảng viên.

## Đọc theo thứ tự

1. [Quy tắc trong workspace](../AGENTS.md).
2. [Đặc tả M1 v0.7](superpowers/specs/2026-11-02-m1-design.md): căn cứ nghiệp vụ, quyền, trạng thái đơn, công thức và trạng thái các quyết định.
3. [Bảng kiểm nghiệm thu](acceptance/M1-nghiem-thu.md): 41 ca nghiệm thu và 20 tình huống phát triển, chưa chạy trên ứng dụng.
4. [Hồ sơ bộ dữ liệu](../data/m1/README.md), [JSON chính](../data/m1/laptops.json), [biến thể kiểm thử](../data/m1/fixtures.json), [báo cáo kiểm tra cấu trúc](../data/m1/validation.json).

Đề cương v5 và kế hoạch M1/M2 v2 được liên kết trong đặc tả nếu cần đối chiếu phạm vi gốc. Không dùng tài liệu cũ để ghi đè các quyết định mới đã xác nhận trong chat.

## Trạng thái thực tế khi bàn giao

- Có đặc tả và dữ liệu; **chưa khởi tạo ứng dụng React/NestJS**, chưa có schema PostgreSQL, migration hoặc bộ cài chạy demo.
- Chưa kiểm tra môi trường Node.js/PostgreSQL của máy cho project; không mặc định các công cụ đã được cài đúng phiên bản.
- Chưa có thiết kế kỹ thuật hoàn chỉnh hoặc kế hoạch triển khai chi tiết. Đây là phần đầu của công việc triển khai trong chat mới.
- Bộ dữ liệu có 30 cấu hình ứng viên, 31 nguồn tham chiếu và 10 biến thể dữ liệu thử. Số liệu cấu hình/benchmark có nguồn; giá và tồn kho giả lập. Ảnh là ảnh giữ chỗ tự tạo.
- Kiểm tra cấu trúc bộ dữ liệu đã đạt; **chưa nghiệm thu chất lượng benchmark hoặc chức năng ứng dụng**. Không đổi ca kiểm tra thành Đạt chỉ vì có tài liệu/dữ liệu.
- Chưa xác nhận toàn bộ đặc tả: các phần còn lại của D01 và các phương án D02–D10 vẫn mang trạng thái đề xuất. Công nghệ đã chọn không đồng nghĩa mọi đề xuất nghiệp vụ đã được duyệt.

## Những phần cần giải quyết trong giai đoạn triển khai

| Phần việc | Cách tiếp tục |
| --- | --- |
| Tổ chức ứng dụng và công cụ hỗ trợ | Chuẩn bị thiết kế kỹ thuật ngắn, sơ đồ dữ liệu và các mốc triển khai; giữ ReactJS/NestJS/PostgreSQL và chạy cục bộ. Phiên bản, công cụ build, thư viện giao diện, cách truy cập DB và cách cài PostgreSQL chưa được chốt. |
| Các đề xuất nghiệp vụ còn mở | Rà mục 12.1 của đặc tả; trình bày gọn các quyết định thực sự ảnh hưởng hành vi trước phần triển khai phụ thuộc. Không yêu cầu người dùng kể lại đề tài hoặc xác nhận lại các quyết định đã chốt. |
| API DeepSeek | Tạo mẫu cấu hình không chứa bí mật, hướng dẫn nhập khóa cục bộ; kiểm tra kết nối sớm khi có cấu hình và số dư phù hợp. Xác minh model hiện có qua tài liệu chính thức; không dùng tên model từ trí nhớ. |
| Tham số xếp hạng | Chưa có mức tham khảo CPU/GPU/RAM/SSD/khối lượng cho ba nhóm nhu cầu. Chuẩn bị bộ thử có căn cứ và phiên bản trước khi chạy nghiệm thu xếp hạng. Các số trong ca tính tay chỉ dùng kiểm thử toán. |
| Chất lượng dữ liệu | Giữ các trường `quality` và nguồn. Xử lý metadata Time Spy, mâu thuẫn cấu hình và khối lượng tối thiểu trước nghiệm thu dữ liệu. Không tự chuyển `null` thành 0, không tuyên bố benchmark đã kiểm soát đầy đủ. |
| Tên và hình thức cửa hàng | Chưa có tên chính thức hoặc mẫu giao diện được chọn; dùng tên tạm/ảnh giữ chỗ có nhãn trong bản phát triển, cập nhật khi có phản hồi. |

## Những quy tắc dễ bị làm sai

- AI chỉ phân tích yêu cầu và giải thích dữ liệu. **Backend quyết định lọc, điểm và thứ tự**; bộ xếp hạng phải chạy độc lập với AI.
- M1 dùng sáu trọng số bằng nhau `1/6`; lấy tối đa 5 máy. Giữ nguyên công thức, điều kiện loại và quy tắc hòa điểm trong mục 7 của đặc tả. Không thay bằng mức độ giống văn bản hoặc để AI tự chấm điểm.
- Giá demo không phải báo giá thị trường. Không chuyển điểm benchmark giữa cấu hình RAM/SSD khác nhau.
- Chạy nạp dữ liệu lại không tự đặt lại tồn kho hoặc ghi đè dữ liệu đã phát sinh đơn. Bản ghi mẫu có SKU ổn định; các fixture chỉ dùng trên bản sao kiểm thử.
- Giỏ không giữ chỗ tồn kho. Tạo đơn và trừ kho phải cùng giao dịch, chống mua trùng và mua đồng thời chiếc cuối. Hủy hợp lệ chỉ hoàn kho/tiền mô phỏng một lần.
- Lưu bản sao cấu hình/giá trong đơn và toàn bộ dữ liệu đầu vào cần thiết của mỗi lần xếp hạng để có thể đối chiếu về sau.
- Khi AI lỗi, biểu mẫu vẫn hoạt động. Không dùng phản hồi AI giả thay bằng chứng tích hợp API thật khi nghiệm thu.
- M2 gồm trọng số theo ưu tiên, bộ 80–100 cấu hình và đánh giá nghiên cứu chính thức. Không đưa toàn bộ M2 vào công việc M1.

## Cách tiến hành trong chat mới

Đọc tài liệu và kiểm tra môi trường hiện có; hoàn thiện thiết kế kỹ thuật và kế hoạch đủ ngắn để bắt đầu triển khai. Tiếp tục theo các quyết định đã chốt, tránh lặp lại vòng hỏi về công nghệ, nơi chạy hoặc ai viết code. Khi cần quyết định nghiệp vụ hoặc thao tác tài khoản, hỏi cụ thể và tiếp tục phần độc lập trong lúc chờ.

Mỗi phần chức năng phải đi kèm kiểm tra phù hợp và trạng thái trung thực. Giữ mã nguồn trong `source_code`, cập nhật hướng dẫn chạy và giải thích cấu trúc/thuật toán để người dùng hiểu khi trình bày đồ án. Không coi tệp bàn giao này là bằng chứng ứng dụng đã chạy hoặc toàn bộ đề xuất đã được duyệt.
