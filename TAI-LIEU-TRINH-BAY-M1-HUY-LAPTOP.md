# HUY LAPTOP

## Giới thiệu sản phẩm và kết quả thực hiện M1

**Phạm vi trình bày:** website bán laptop, quản trị cửa hàng và tư vấn sản phẩm qua hội thoại.

**Phiên bản tham chiếu:** M1-RC2-HF1-20261130, revision 3. Dữ liệu và trạng thái vận hành khi trình diễn có thể thay đổi theo môi trường đang sử dụng.

**Mã nguồn tham khảo:** các liên kết trong tài liệu mở trực tiếp file tương ứng ở thư mục `source_code`. Tên hàm hoặc thành phần được ghi kèm để dễ tìm trong file. Khi chuyển tài liệu sang máy khác, cần giữ cấu trúc thư mục tương đối với `source_code`; nếu demo bản nghiệm thu riêng, đối chiếu với file cùng đường dẫn trong bản đó.

---

## 1. Mục tiêu của hệ thống

Huy Laptop hỗ trợ khách hàng tìm hiểu và lựa chọn laptop phù hợp với nhu cầu, đồng thời cung cấp công cụ để cửa hàng quản lý sản phẩm và đơn hàng.

Hệ thống kết nối các bước trong một hành trình:

```mermaid
flowchart LR
    A[Tìm laptop] --> B[Trao đổi nhu cầu]
    B --> C[Xem gợi ý và so sánh]
    C --> D[Đặt hàng mô phỏng]
    D --> E[Quản lý đơn hàng]
```

Điểm nổi bật của M1 là chức năng **tư vấn qua chat**: khách hàng mô tả nhu cầu bằng ngôn ngữ tự nhiên, hệ thống xác nhận lại nhu cầu rồi lọc và xếp hạng laptop theo các tiêu chí đã thiết lập.

---

## 2. Các chức năng đã thực hiện

| Nhóm chức năng | Khả năng trong M1 | Giá trị đối với người dùng |
| --- | --- | --- |
| **Danh mục sản phẩm** | Xem danh sách, tìm kiếm, lọc theo hãng, giá, RAM, SSD và tình trạng hàng; sắp xếp và phân trang. | Thu hẹp nhanh danh sách theo điều kiện quan tâm. |
| **Chi tiết và so sánh** | Xem cấu hình và so sánh từ hai đến ba laptop. | Nhìn rõ sự khác biệt giữa các lựa chọn. |
| **Tư vấn qua chat** | Trao đổi nhu cầu, xác nhận, nhận tối đa năm gợi ý và hỏi tiếp về các máy đã đề xuất. | Không cần biết trước đầy đủ thông số kỹ thuật để bắt đầu tìm máy. |
| **Tài khoản** | Đăng ký, đăng nhập, đăng xuất và quản lý thông tin cá nhân. | Gắn giỏ hàng và đơn hàng với từng khách hàng. |
| **Giỏ hàng và đơn hàng** | Thêm sản phẩm, thay đổi số lượng, đặt hàng mô phỏng, xem lịch sử và hủy đơn khi đủ điều kiện. | Trải nghiệm đầy đủ luồng mua hàng trong môi trường demo. |
| **Quản trị** | Quản lý sản phẩm, giá, tồn kho, dữ liệu kỹ thuật, nguồn tham khảo và trạng thái đơn hàng. | Cửa hàng chủ động cập nhật danh mục và theo dõi đơn. |

> Giá, tồn kho và thanh toán trong môi trường M1 là **dữ liệu mô phỏng**. Đặt hàng không tạo giao dịch thu tiền thật.

---

## 3. Hành trình của khách hàng

### 3.1. Tìm hiểu và so sánh laptop

Khách có thể xem danh mục, tìm theo tên sản phẩm hoặc sử dụng các bộ lọc như hãng, khoảng giá, RAM, SSD và tình trạng còn hàng. Khi quan tâm một sản phẩm, khách có thể mở trang chi tiết hoặc đặt hai đến ba máy cạnh nhau để so sánh.

**Kết quả:** khách chủ động tìm và đối chiếu các lựa chọn trước khi quyết định mua.

**Mã nguồn tương ứng:**

- [Giao diện danh mục — Catalog.jsx](source_code/apps/web/src/pages/Catalog.jsx): hiển thị danh sách, tìm kiếm và bộ lọc.
- [Xử lý truy vấn danh mục — catalog/query.ts](source_code/apps/api/src/catalog/query.ts): hàm `buildCatalogQuery` xây dựng điều kiện tìm kiếm, lọc và sắp xếp.
- [Giao diện chi tiết sản phẩm — Product.jsx](source_code/apps/web/src/pages/Product.jsx) và [giao diện so sánh — Compare.jsx](source_code/apps/web/src/pages/Compare.jsx): trình bày thông tin từng máy và bảng so sánh.

### 3.2. Trao đổi nhu cầu qua chat

Khách có thể bắt đầu bằng câu tự nhiên, chẳng hạn:

> “Tôi cần mua laptop khoảng 20 triệu để học lập trình.”

Hệ thống trao đổi để làm rõ thông tin, sau đó tóm tắt lại. Với ví dụ này, hệ thống có thể đề nghị hiểu ngân sách là **tối đa 20 triệu đồng** và mục đích chính là **lập trình**. Khách kiểm tra và xác nhận trước khi hệ thống tìm máy.

Sau khi có kết quả, khách có thể hỏi tiếp về một máy hoặc điều chỉnh nhu cầu, ví dụ: “Tăng thêm 5 triệu.” Hệ thống tóm tắt nhu cầu mới để khách xác nhận lại trước khi tính gợi ý mới.

**Thông tin tối thiểu để tư vấn:** ngân sách tối đa và một mục đích chính thuộc một trong ba nhóm: **văn phòng/học tập, lập trình, chơi game**. Khách cũng có thể đưa ra các điều kiện đã được hỗ trợ như hãng, khoảng giá, RAM, SSD và giới hạn khối lượng.

**Mã nguồn tương ứng:**

- [Giao diện tư vấn — Advisor.jsx](source_code/apps/web/src/pages/Advisor.jsx): hiển thị hội thoại và kết quả gợi ý.
- [Xử lý hội thoại — advisor/dialogue.ts](source_code/apps/api/src/advisor/dialogue.ts): `interpretDialogue` xử lý lượt trao đổi với model; `validateDialogue` kiểm tra cấu trúc và trạng thái phản hồi.
- [Điều phối tư vấn — advisor/service.ts](source_code/apps/api/src/advisor/service.ts): `send`, `confirm` và `turn` xử lý tin nhắn, xác nhận và trạng thái phiên.

### 3.3. Đặt và theo dõi đơn hàng

Khách đăng nhập, thêm sản phẩm vào giỏ, kiểm tra số lượng và nhập thông tin nhận hàng. Sau khi xác nhận, hệ thống tạo đơn hàng và trạng thái thanh toán **mô phỏng**. Khách có thể xem lại đơn và hủy khi đơn còn trong giai đoạn cho phép.

Một số quy tắc chính:

- Thêm vào giỏ chưa làm giảm tồn kho; tồn kho được kiểm tra và cập nhật khi đặt hàng thành công.
- Nếu giá thay đổi, khách cần kiểm tra và xác nhận lại giá mới.
- Nếu một sản phẩm không đủ hàng hoặc không còn được bán, hệ thống không tạo một đơn hàng chỉ gồm phần còn lại.
- Khi hủy đơn hợp lệ, hệ thống hoàn lại tồn kho và cập nhật trạng thái thanh toán mô phỏng.

**Mã nguồn tương ứng:**

- [Giao diện tài khoản — Account.jsx](source_code/apps/web/src/pages/Account.jsx) và [xử lý tài khoản — auth/service.ts](source_code/apps/api/src/auth/service.ts): đăng nhập, phiên, kiểm tra quyền và cập nhật hồ sơ.
- [Giao diện giỏ hàng và đơn hàng — Commerce.jsx](source_code/apps/web/src/pages/Commerce.jsx): các thành phần `Cart`, `Checkout`, `Orders` và `OrderDetail`.
- [Nghiệp vụ đặt và hủy đơn — commerce/service.ts](source_code/apps/api/src/commerce/service.ts): `checkout` kiểm tra và tạo đơn; `transition` xử lý chuyển trạng thái và hủy hợp lệ.

---

## 4. Tư vấn sản phẩm hoạt động như thế nào?

```mermaid
flowchart TD
    A[1. Khách mô tả nhu cầu] --> B[2. Hệ thống làm rõ và tóm tắt]
    B --> C[3. Khách xác nhận nhu cầu]
    C --> D[4. Lọc máy theo điều kiện bắt buộc]
    D --> E[5. Tính điểm các máy đủ dữ liệu]
    E --> F[6. Xếp hạng và đưa ra tối đa 5 máy]
    F --> G[7. Khách hỏi tiếp hoặc điều chỉnh nhu cầu]
```

### Vai trò của AI và backend

| Thành phần | Vai trò trong hệ thống |
| --- | --- |
| **AI hội thoại** | Hiểu nội dung trao đổi theo ngữ cảnh, đặt câu hỏi, tóm tắt nhu cầu và diễn đạt câu trả lời. |
| **Backend** | Kiểm tra nhu cầu đã xác nhận, đọc dữ liệu, lọc sản phẩm, tính điểm và quyết định danh sách cùng thứ tự gợi ý. |
| **Dữ liệu sản phẩm** | Cung cấp giá, tình trạng hàng, cấu hình, điểm benchmark và hồ sơ nguồn để hệ thống đánh giá. |

AI có thể diễn đạt khác nhau giữa các lần trao đổi. Các dữ kiện cụ thể trong lời tư vấn được ràng buộc với dữ liệu do backend cung cấp; danh sách và thứ tự gợi ý do backend quyết định. Khách vẫn cần kiểm tra bản tóm tắt vì hệ thống không bảo đảm hiểu đúng mọi cách diễn đạt.

**Mã nguồn tương ứng:** [điều phối và gọi model — advisor/service.ts](source_code/apps/api/src/advisor/service.ts), [xử lý hội thoại — advisor/dialogue.ts](source_code/apps/api/src/advisor/dialogue.ts) và [kiểm tra dữ kiện trong lời đáp — advisor/grounding.ts](source_code/apps/api/src/advisor/grounding.ts). Trong file kiểm tra dữ kiện, `productFacts` chuẩn bị thông tin và `renderGroundedReply` kiểm tra, điền dữ kiện vào lời đáp.

---

## 5. Thuật toán gợi ý laptop

Thuật toán thực hiện hai bước chính: **lọc điều kiện bắt buộc**, sau đó **tính điểm và xếp hạng** các máy đủ điều kiện.

### 5.1. Bước 1: Lọc điều kiện bắt buộc

Hệ thống kiểm tra từng laptop theo nhu cầu khách đã xác nhận và tình trạng sản phẩm:

| Điều kiện | Cách áp dụng |
| --- | --- |
| **Ngân sách** | Loại máy vượt ngân sách tối đa; áp dụng cả mức giá tối thiểu nếu khách đã xác nhận. |
| **Hãng** | Nếu khách chọn hãng, chỉ giữ máy thuộc các hãng đó. |
| **RAM và SSD** | Nếu khách yêu cầu mức tối thiểu, loại máy thấp hơn mức đã xác nhận. |
| **Khối lượng** | Áp dụng giới hạn khách đã xác nhận; phân biệt “nhỏ hơn” và “không vượt quá”. |
| **Tình trạng bán** | Máy hết hàng, ngừng bán hoặc đã xóa mềm không được đưa vào gợi ý. |
| **Dữ liệu và nguồn** | Máy cần đủ thông tin để tính và có hồ sơ nguồn hợp lệ. Máy thiếu dữ liệu được ghi nhận là chưa đủ điều kiện đánh giá. |

Nếu không tìm được máy, khách có thể chủ động thay đổi điều kiện và xác nhận lại. Hệ thống không tự tăng ngân sách hoặc bỏ điều kiện đã xác nhận.

**Mã nguồn tương ứng:** [quy tắc lọc — ranking/engine.ts](source_code/apps/api/src/ranking/engine.ts), hàm `classify`; [kiểm tra nhu cầu và tham số — ranking/validation.ts](source_code/apps/api/src/ranking/validation.ts), các cấu trúc `needsSchema` và `parametersSchema`.

### 5.2. Bước 2: Tính điểm theo sáu tiêu chí

Các máy vượt qua bước lọc được đánh giá theo **CPU, GPU, RAM, SSD, khối lượng và giá**. Mỗi tiêu chí có trọng số bằng nhau: **1/6 tổng điểm**.

| Tiêu chí | Cách đánh giá |
| --- | --- |
| **CPU** | So sánh điểm hiệu năng CPU với mức tham khảo của nhóm nhu cầu. |
| **GPU** | So sánh điểm hiệu năng đồ họa với mức tham khảo của nhóm nhu cầu. |
| **RAM** | So sánh dung lượng RAM với mức tham khảo. |
| **SSD** | So sánh dung lượng lưu trữ với mức tham khảo. |
| **Khối lượng** | Máy càng nhẹ có lợi hơn, đến mức tối đa khi đạt hoặc nhẹ hơn mức tham khảo. |
| **Giá** | Trong số các máy không vượt ngân sách, giá càng thấp so với trần ngân sách thì điểm thành phần giá càng cao. |

Hệ thống chọn **mức tham khảo** theo nhóm văn phòng/học tập, lập trình hoặc chơi game. Mức này dùng để tính điểm; nó không tự trở thành yêu cầu tối thiểu để loại máy. Mỗi điểm thành phần được đưa về thang từ 0 đến 1, sau đó lấy trung bình và quy đổi về thang 100.

```text
Điểm tổng = (CPU + GPU + RAM + SSD + khối lượng + giá) / 6 × 100
```

Điểm của CPU, GPU, RAM và SSD đạt tối đa khi bằng hoặc vượt mức tham khảo; phần vượt mốc không cộng thêm vào tiêu chí đó. Điểm giá thể hiện khoảng cách so với trần ngân sách, không phải điểm hiệu năng trên giá.

**Mã nguồn tương ứng:** [tính điểm và sắp xếp — ranking/engine.ts](source_code/apps/api/src/ranking/engine.ts): hàm `score` tính sáu điểm thành phần và điểm tổng; `rankCandidates` xếp thứ tự và chọn tối đa năm máy. [Số học và làm tròn — ranking/decimal.ts](source_code/apps/api/src/ranking/decimal.ts) hỗ trợ phép tính chính xác.

### 5.3. Ví dụ tính điểm

Giả sử khách chọn nhu cầu văn phòng/học tập, ngân sách tối đa **20 triệu đồng**. Máy A có giá **15 triệu đồng**, đủ điều kiện bán và đủ dữ liệu. Các mức và thông số sau là **số liệu giả lập để minh họa công thức**.

| Tiêu chí | Máy A | Mức tham khảo giả lập | Điểm thành phần |
| --- | ---: | ---: | ---: |
| CPU | 10.000 điểm | 10.000 điểm | 1,00 |
| GPU | 2.500 điểm | 5.000 điểm | 0,50 |
| RAM | 16 GB | 16 GB | 1,00 |
| SSD | 512 GB | 512 GB | 1,00 |
| Khối lượng | 1,5 kg | 1,5 kg | 1,00 |
| Giá | 15 triệu đồng | Trần ngân sách 20 triệu đồng | 0,25 |

Điểm giá được tính: `1 − 15 / 20 = 0,25`.

**Điểm tổng của máy A:**

```text
(1 + 0,5 + 1 + 1 + 1 + 0,25) / 6 × 100 = 79,166667 điểm
```

Máy khác được tính theo cùng nguyên tắc. Sau đó hệ thống sắp xếp theo điểm từ cao xuống thấp và chọn tối đa năm máy. Nếu điểm bằng nhau theo quy tắc làm tròn của hệ thống, máy có giá thấp hơn được ưu tiên; nếu giá cũng bằng nhau, hệ thống dùng mã sản phẩm để xác định thứ tự ổn định.

**Lưu ý:** điểm số phản ánh công thức và dữ liệu hiện có; đây không phải cam kết laptop đáp ứng mọi phần mềm hoặc tình huống sử dụng. Giao diện khách hàng tập trung trình bày sản phẩm và thông tin cần thiết, không yêu cầu khách đọc điểm benchmark hay điểm xếp hạng kỹ thuật.

**Mã nguồn tương ứng:** [kiểm thử ví dụ tính điểm — ranking.test.ts](source_code/apps/api/test/ranking.test.ts), ca `M1 hand example uses all six exact weights and half-up totals`; [dữ liệu giả lập — ranking-fixture.ts](source_code/apps/api/test/ranking-fixture.ts) chứa giá, cấu hình và mức tham khảo dùng trong ví dụ.

---

## 6. Quản trị cửa hàng

### 6.1. Quản lý sản phẩm và dữ liệu tư vấn

Người quản trị có thể quản lý thông tin sản phẩm, giá, tồn kho, tình trạng bán, hình ảnh và cấu hình. Dữ liệu phục vụ tư vấn còn có thông tin benchmark và nguồn tham khảo để người phụ trách kiểm tra, xác nhận.

| Thay đổi | Tác động đến xác nhận dữ liệu kỹ thuật |
| --- | --- |
| Giá, tồn kho hoặc hình ảnh | Giữ xác nhận kỹ thuật hiện có. |
| Cấu hình, điểm benchmark hoặc nguồn | Cần kiểm tra lại trước khi tiếp tục dùng dữ liệu đó cho xếp hạng. |

Sản phẩm chưa đủ điểm benchmark vẫn có thể được lưu và bán, nhưng chưa đủ điều kiện tham gia xếp hạng. Hệ thống lưu lịch sử xác nhận để phục vụ đối chiếu.

**Mã nguồn tương ứng:**

- [Giao diện quản lý sản phẩm — Products.jsx](source_code/apps/web/src/pages/admin/Products.jsx) và [biểu mẫu sản phẩm — ProductForm.jsx](source_code/apps/web/src/pages/admin/ProductForm.jsx).
- [Nghiệp vụ sản phẩm — admin/products.ts](source_code/apps/api/src/admin/products.ts): các hàm `create`, `update`, `verifySource` và `reopenSource`.
- [Kiểm tra hồ sơ nguồn — admin/source-review.ts](source_code/apps/api/src/admin/source-review.ts): `technicalSnapshot`, `technicalFingerprint` và `sourceReviewState` phục vụ kiểm tra dữ liệu kỹ thuật và trạng thái xác nhận.

### 6.2. Quản lý đơn hàng

Người quản trị có thể tìm đơn, xem chi tiết và cập nhật trạng thái theo luồng:

```mermaid
flowchart LR
    A[Chờ xác nhận] --> B[Đã xác nhận]
    B --> C[Đang giao]
    C --> D[Hoàn tất]
    A --> E[Đã hủy]
    B --> E
```

Đơn được phép hủy trước giai đoạn đang giao; khi admin hủy cần có lý do. Hệ thống giữ thông tin sản phẩm tại thời điểm đặt hàng và lịch sử thay đổi trạng thái.

**Mã nguồn tương ứng:** [giao diện danh sách đơn quản trị — Orders.jsx](source_code/apps/web/src/pages/admin/Orders.jsx), [chi tiết đơn quản trị — OrderDetail.jsx](source_code/apps/web/src/pages/admin/OrderDetail.jsx) và [xử lý trạng thái đơn — commerce/service.ts](source_code/apps/api/src/commerce/service.ts), các hàm `listAdminOrders`, `transition` và `adminTransition`.

---

## 7. Kiến trúc và tổ chức mã nguồn

```mermaid
flowchart LR
    A[React: giao diện website] --> B[NestJS: API và nghiệp vụ]
    B --> C[(PostgreSQL: dữ liệu)]
    B --> D[DeepSeek API: hội thoại]
    B --> E[Bộ lọc và xếp hạng sản phẩm]
```

| Thành phần | Trách nhiệm chính |
| --- | --- |
| **React** | Hiển thị cửa hàng, chat, tài khoản, giỏ hàng và khu vực quản trị. |
| **NestJS** | Xử lý API, phân quyền, nghiệp vụ bán hàng và điều phối tư vấn. |
| **PostgreSQL** | Lưu dữ liệu sản phẩm, tài khoản, giỏ hàng, đơn hàng và phiên tư vấn. |
| **DeepSeek API** | Hỗ trợ xử lý ngôn ngữ tự nhiên và diễn đạt trong hội thoại. |
| **Bộ xếp hạng** | Kiểm tra điều kiện, tính điểm, sắp xếp và lưu thông tin của lần gợi ý. |

Mỗi lần xếp hạng có thể lưu lại nhu cầu, tham số, dữ liệu đã xét và kết quả để phục vụ đối chiếu. Các lần tư vấn mới sử dụng dữ liệu hiện tại; đơn hàng giữ thông tin sản phẩm tại thời điểm mua.

**Mã nguồn tương ứng:** [thu thập dữ liệu và lưu lần xếp hạng — ranking/repository.ts](source_code/apps/api/src/ranking/repository.ts), hàm `captureRanking`; [tạo và tính lại snapshot — ranking/snapshot.ts](source_code/apps/api/src/ranking/snapshot.ts), các hàm `createSnapshot` và `replaySnapshot`.

---

## 8. Phạm vi M1 và hướng phát triển tiếp theo

**Trong phạm vi M1:** website chạy local, dữ liệu demo, chức năng tư vấn và xếp hạng, mua hàng mô phỏng, cùng các chức năng quản trị nêu trên.

**Có thể trao đổi ở giai đoạn tiếp theo:**

- Triển khai website trên môi trường trực tuyến và tích hợp thanh toán thật.
- Mở rộng và cập nhật dữ liệu sản phẩm, hình ảnh và thông tin thương mại.
- Đánh giá chất lượng gợi ý trên bộ tình huống và dữ liệu mở rộng, bao gồm chỉ số nDCG@5 theo kế hoạch M2.
- Xem xét thêm tiêu chí hoặc cách ưu tiên phù hợp với nhu cầu thực tế, sau khi thống nhất yêu cầu và dữ liệu hỗ trợ.

Các nội dung tiếp theo cần được thống nhất phạm vi trước khi triển khai. Ở M1, sáu tiêu chí vẫn có trọng số bằng nhau; hệ thống chưa tự tăng trọng số GPU cho nhu cầu chơi game hoặc chấm theo FPS của từng trò chơi.
