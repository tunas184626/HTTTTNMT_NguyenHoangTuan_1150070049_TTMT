# Hồ sơ khu đất và tra cứu trên bản đồ

**Rà UI 12/11/2026:** thêm hướng dẫn trong ứng dụng, sửa đổi phạm vi bị trống và giao diện di động/biểu mẫu/lỗi tải. Xem [cách dùng](LAND_USER_GUIDE.md) và [kết quả rà giao diện](LAND_UI_AUDIT_2026-11-12.md).

**Cập nhật 11/11/2026:** [bản đồ địa lý vệ tinh/đường phố](LAND_GEOGRAPHIC_MAP.md) là màn mở đầu mới, đọc dữ liệu `land`, có lớp tham chiếu CAD và thẻ mở nguồn/hồ sơ/phiếu. Kiểm tra hiện tại: 20 ca địa lý, 83 API và 41 giao diện; bảng kiểm tra phía dưới ghi lại mốc trước khi thêm bản đồ địa lý.

Bản cập nhật ngày 10/11/2026 nối dữ liệu CAD, hồ sơ, phiếu hiện trạng, tài liệu và lịch sử thành luồng sử dụng. Cần áp dụng migration `012_land_dossiers.sql`; workspace hiện tại đã chạy migration này trên database riêng của dự án ở cổng 55432.

## Bắt đầu từ dữ liệu đang có

Mở **Ứng viên từ CAD**. Có 64 feature nguồn cần đối chiếu trong snapshot hiện tại: 11 nhãn gợi ý công trình/địa danh và 53 polygon cần kiểm tra. Đây là số feature, không phải số khu đất hoặc công trình đã xác nhận. Danh sách ưu tiên các nhãn nhận diện được như Đức Hòa 3, Hòa Khánh Tây, hồ 13ha Mỹ Hạnh và hồ 7ha Hậu Nghĩa; giữ riêng các nhãn lặp để truy nguồn.

Lọc theo bản vẽ, nhóm nhãn/polygon hoặc tên. Mỗi thẻ có file, lớp, loại geometry, mã nguồn và các hồ sơ đang liên kết. Chọn **Xem trên bản đồ** để kiểm tra; chọn **Lập hồ sơ nháp** để bắt đầu:

1. Kiểm tra nguồn và bấm chọn vị trí dự kiến trên bản đồ, hoặc nhập và xác nhận tọa độ dự kiến. Vị trí nhãn không mặc nhiên là tâm công trình.
2. Nhập tên, loại dự kiến, hiện trạng, địa chỉ, đơn vị quản lý, mô tả và diện tích có nguồn nếu có. Mặc định loại chờ xác minh, hiện trạng chưa xác định; không tự suy ra diện tích từ tên có “ha”.
3. Xem lại thông tin và chủ động **Lưu hồ sơ nháp**. Chuyển bước không tự lưu hoặc tự duyệt.

Hồ sơ giữ nguồn ở vai trò bối cảnh và trạng thái nháp. Khi đủ căn cứ, sửa phân loại, chuyển chờ đối chiếu và để admin duyệt. Form đối chiếu tìm nguồn bằng tên/lớp trong cùng bản vẽ, không yêu cầu chép UUID thủ công. Chọn điểm đại diện hoặc polygon theo nguồn và ghi căn cứ đối chiếu.

## Danh mục và trang hồ sơ

**Hồ sơ khu đất** có bảng quản lý, chế độ bản đồ, tìm tên/mã và các bộ lọc loại, hiện trạng, trạng thái, đơn vị quản lý, ranh giới, GPS và sắp xếp. Admin có thêm phạm vi đã xóa mềm. **Xuất CSV theo bộ lọc** lấy đầy đủ dữ liệu từ server, bỏ qua trang đang xem và từ chối khi vượt 50.000 hồ sơ. CSV bảo vệ văn bản bắt đầu bằng ký hiệu công thức. Quay lại từ trang hồ sơ giữ bộ lọc hiện tại.

Mỗi hồ sơ có trang riêng với URL `#ho-so/<UUID>` để mở lại sau refresh, gồm sáu mục:

- **Thông tin chung:** thông tin quản lý, địa chỉ, đơn vị, diện tích theo tài liệu, trạng thái đối chiếu và GPS.
- **Vị trí và phạm vi:** xem geometry hồ sơ trên nền CAD hoặc GPS riêng; phân biệt điểm đại diện với ranh polygon.
- **Nguồn đối chiếu:** file/lớp/feature, vai trò nguồn, căn cứ và liên kết về bản đồ nguồn.
- **Phiếu hiện trạng:** phiếu thuộc hồ sơ, trạng thái, người phụ trách, nội dung và kết quả; mở phiếu hoặc tạo phiếu liên quan.
- **Tài liệu hồ sơ:** tải lên, tải xuống và gỡ mềm tài liệu gắn trực tiếp với hồ sơ.
- **Lịch sử cập nhật:** actor, thời gian, ghi chú và các trường trước/sau. Thông tin tài liệu được ghi bằng metadata/hash, không chép binary vào lịch sử.

Từ phiếu có thể mở ngược hồ sơ liên quan. Tài liệu của từng sự kiện nằm trong phiếu; tài liệu nguồn chung nằm trong hồ sơ. Cập nhật hoặc đính kèm không làm thay người/thời điểm đối chiếu. Khi xung đột 409, tải lại phiên bản hiện tại và lịch sử, giữ bản nháp trong form; nút lưu chờ tải lại xong.

## Tra cứu bằng thao tác trên bản đồ

Mặc định tra cứu **Feature CAD nguồn**, nên dùng được trước khi có hồ sơ nghiệp vụ. Có thể đổi sang hồ sơ khu đất hoặc phiếu hiện trạng:

- **Khoanh vùng CAD:** bấm hai góc trên bản vẽ, hoặc bấm **Lấy vùng đang xem**. Kết quả gồm các đối tượng thực sự giao với hình chữ nhật, không chỉ giao bbox của geometry.
- **Bán kính GPS:** bấm chọn tâm trên bản đồ địa lý hoặc chủ động lấy vị trí thiết bị, nhập bán kính rồi tra cứu. Có vòng tròn phạm vi và khoảng cách kết quả theo mét.
- **Khoanh vùng GPS:** chọn vùng trên bản đồ địa lý để tìm các điểm GPS trong vùng.

Tọa độ thủ công nằm trong phần mở rộng. Bản vẽ phải tải và căn khung xong mới cho lấy vùng đang xem. Nút và bộ lọc trong bản đồ chặn sự kiện chuột/touch tới Leaflet để tránh bấm điều khiển lại gây chọn hoặc kéo bản đồ. Có xử lý kết quả rỗng, hủy lựa chọn, phân trang và yêu cầu bị thay thế khi người dùng đổi truy vấn.

CAD luôn giữ SRID 0, bắt buộc bản vẽ cụ thể; GPS dùng WGS84/SRID 4326. Không dùng bán kính mét trên feature CAD và không lấy điểm chuyển từ CAD làm GPS thực địa.

## Database và API bổ sung

Migration 012 thêm chỉ mục truy nguồn/lọc hồ sơ và bảng `land.object_attachments`. Tệp JPG/PNG/WebP/PDF tối đa 8 MB, 20 tệp đang dùng/hồ sơ, lưu private trong database cùng SHA-256. Trigger chặn sửa binary, sai hash, hard delete và truncate; thêm/gỡ tăng version hồ sơ và ghi audit cùng transaction. Manager/admin được cập nhật tài liệu hồ sơ; technician được đọc hồ sơ đang theo dõi nhưng không thêm/gỡ tài liệu hồ sơ. Quyền đọc hồ sơ đã xóa áp dụng cả tài liệu.

Các endpoint mới/mở rộng:

- `GET /api/land/candidates`: ứng viên từ snapshot nguồn, lọc và phân trang.
- `GET /api/land/objects`: thêm các bộ lọc và sắp xếp của danh mục.
- `GET /api/land/objects/export.csv`: cùng bộ lọc/quyền, đọc snapshot nhất quán.
- `GET|POST /api/land/objects/:id/attachments` và `GET|DELETE /api/land/objects/:id/attachments/:attachmentId`: hợp đồng version/xác thực tương tự tài liệu phiếu.
- `GET /api/land/spatial/features`: tra cứu nguồn CAD theo vùng, giữ geometry/provenance gốc và phân trang.

## Kết quả kiểm tra

Database thử riêng tại localhost:55441; không ghi fixture vào database đang dùng. JWT ký ES256/JWKS local, PostGIS thật và Chromium headless:

| Nhóm | Kết quả |
| --- | --- |
| Schema, geometry, replay 008–012, file immutability và rollback | 64/64 đạt |
| API workflow, quyền, lọc/CSV, GPS, tài liệu hồ sơ và phiếu | 76/76 đạt |
| Giao diện: ứng viên → nháp → duyệt → tài liệu → phiếu, spatial, 409 và mobile | 39/39 đạt |
| Bản đồ trên ba không gian CAD đã nhập | 13/13 đạt |
| Nghiệm thu báo cáo/GPS/spatial, 21.272 feature nguồn | 40/40 đạt |
| Backend unit/regression | 100/100 đạt |
| Build/lint frontend và backend | Đạt |

Kết quả báo cáo và thời gian local mới nằm trong [LAND_ACCEPTANCE_RESULTS.json](LAND_ACCEPTANCE_RESULTS.json). Đã xem ảnh màn ứng viên, hồ sơ, bản đồ vị trí, phiếu liên quan, tra cứu và mobile. Các kết quả này xác nhận luồng phần mềm; việc đối chiếu vị trí/ranh giới và hiện trạng thực tế vẫn cần bản vẽ/hồ sơ hoặc người kiểm tra nguồn.
