# Hoàn thiện hồ sơ khu đất và phiếu hiện trạng ngày 10/11/2026

Bản cập nhật bổ sung luồng duyệt hồ sơ nháp, bảo toàn người đối chiếu, thống nhất quyền đọc dữ liệu đã xóa, nối các thuộc tính hồ sơ và bổ sung ảnh/tài liệu. Module tiếp tục dùng schema `land`, CAD SRID 0 theo từng bản vẽ và GPS SRID 4326 riêng.

## Cập nhật và chạy

Chạy `npm run db:migrate` trên database của riêng dự án HTTTTNMT để áp dụng migration `011_land_review_and_attachments.sql`, sau đó khởi động lại backend. Không sửa hoặc chạy lại riêng migration 009 trên database đang dùng vì migration đó chứa phiên bản trigger cũ.

Trong workspace hiện tại đã tạo `backend/.env` từ cấu hình mẫu vì trước đó chưa có file này, khởi động PostgreSQL riêng bằng Compose ở cổng 55432, áp dụng 001–011 và nhập 21.272 feature (103 geometry cách ly). Không có hồ sơ thực tế nào được importer tự tạo. Đã khởi tạo bộ demo mô phỏng riêng bằng lệnh bên dưới.

Muốn có dữ liệu để trình diễn, chạy `npm --prefix backend run db:seed-land-demo`. Với Supabase, truyền `-- --actor=<ADMIN_UUID>` của admin đang hoạt động. Script tạo 3 polygon, 3 hồ sơ và 3 phiếu ở các trạng thái mới/đang xử lý/đã xử lý; tất cả mang `is_simulated=true`, tên và nguồn ghi rõ MÔ PHỎNG. Chọn **Không gian CAD BIWASE** và bật **Dữ liệu mô phỏng**. Chạy lại cùng phiên bản không tạo trùng, không khôi phục hay ghi đè hồ sơ đã chỉnh sửa/xóa. Script không được gọi tự động khi mở ứng dụng.

## Hồ sơ nháp và đối chiếu

Manager/admin chọn feature CAD, tạo hồ sơ thủ công và điền thông tin. Khi đã phân loại, có thể chuyển sang **Chờ đối chiếu** trong form sửa. Admin mở **Đối chiếu / duyệt hồ sơ**, chọn nguồn, vai trò geometry, tọa độ đại diện hoặc polygon nguồn, nhập căn cứ và xác nhận. Hồ sơ giữ ID, mã nội bộ và lịch sử.

`POST /api/land/objects/:id/review` yêu cầu version hiện tại. Admin được đối chiếu lại có chủ đích. Hồ sơ chưa phân loại hoặc ngừng theo dõi, nguồn sai không gian/cờ mô phỏng và Point dùng làm ranh polygon bị từ chối. Nguồn được liên kết/đánh dấu đối chiếu trong cùng transaction với duyệt hồ sơ. Điểm đại diện nhập trong bước duyệt được giữ theo xác nhận, không tự kéo về vị trí đặt nhãn chữ CAD.

Sửa tên, mô tả, GPS, diện tích hoặc các metadata khác không thay `reviewed_by/reviewed_at`. Trigger chỉ ghi mới khi tạo hồ sơ đã đối chiếu hoặc có thao tác đối chiếu rõ ràng. Migration không tự suy đoán người đối chiếu đúng để sửa ngược dữ liệu lịch sử từ phiên bản cũ.

Các trường địa chỉ, địa danh theo nguồn, đơn vị quản lý, diện tích theo hồ sơ, nguồn và ngày tài liệu đã có trong API, form tạo/sửa và panel chi tiết. Diện tích dương phải kèm nguồn, kể cả khi cập nhật một phần. Diện tích này không được tính từ geometry CAD SRID 0.

## Quyền đọc hồ sơ đã xóa

Chỉ admin đọc danh sách, chi tiết và lịch sử hồ sơ/phiếu đã xóa. Quy tắc áp dụng cả danh sách và tải tệp của phiếu đã xóa. Manager/technician nhận 403 nếu truy cập trực tiếp bằng ID. Việc gỡ tệp không xóa nội dung vật lý; tệp đã gỡ không còn trong danh sách/tải xuống thông thường, còn dấu vết và dữ liệu phục vụ audit.

## Ảnh và tài liệu

Panel **Ảnh và tài liệu** hỗ trợ JPG/PNG/WebP/PDF, tối đa 8 MB/tệp và 20 tệp đang sử dụng/phiếu. Kiểm tra MIME và chữ ký nội dung, bảo toàn tên tiếng Việt, sinh ID và SHA-256 trên server. Tệp được lưu ở `land.change_attachments` dạng bytea, không có đường dẫn public và không phụ thuộc bucket cấp nước cũ.

- `GET /api/land/changes/:id/attachments`: danh sách metadata.
- `POST /api/land/changes/:id/attachments`: multipart `file` và `version`.
- `GET /api/land/changes/:id/attachments/:attachmentId`: tải có xác thực, `Content-Disposition: attachment`, `Cache-Control: private, no-store`.
- `DELETE /api/land/changes/:id/attachments/:attachmentId`: body `version`, `note`, gỡ mềm.

Admin/manager cập nhật theo quyền sửa phiếu. Technician chỉ thêm/gỡ trong phạm vi phiếu được phép sửa và chỉ gỡ tệp do mình thêm; không thao tác khi phiếu đã hoàn tất. Mỗi lần thêm/gỡ tăng version phiếu, kiểm tra xung đột 409 và ghi lịch sử cùng transaction. Lịch sử chứa metadata/hash, không nhân bản binary của tệp. Cần tính dung lượng tệp vào kế hoạch sao lưu database; khi khối lượng lớn có thể chuyển nội dung sang private object storage và giữ metadata/hash tại đây.

## CAD tham chiếu theo vùng xem

Bật **CAD tham chiếu quanh vùng xem** trên bản đồ CAD và chọn lớp. Lớp nền lấy dữ liệu theo bbox/không gian/cờ mô phỏng, độc lập với phân trang 50 mục của danh sách. API trả tối đa 1.000 feature/vùng và số tổng; nếu bị giới hạn, giao diện yêu cầu phóng to hoặc chọn lớp. Không ghép khung CAD khác nhau, không chuyển CRS và không cộng feature nền vào số hồ sơ nghiệp vụ. Giới hạn này giúp tránh tải toàn bộ hình học nặng vào trình duyệt.

## Kết quả kiểm tra local

Chạy trên ba database thử riêng trong container PostGIS, cổng localhost 55440; không dùng database đồ án. Đã chạy migration mới, replay 008–011 và kiểm tra rollback fixture. JWT ký ES256/JWKS local cho kiểm tra API; Chromium headless cho giao diện.

| Nhóm | Kết quả |
| --- | --- |
| Schema, geometry, provenance và replay migration | 58/58 đạt |
| API nghiệp vụ, review, RBAC, đính kèm và CAD context | 64/64 đạt |
| Nghiệm thu báo cáo/GPS/spatial trên 21.272 feature | 40/40 đạt; 103 geometry cách ly, 0 geometry accepted sai điều kiện |
| Giao diện desktop/mobile, gồm review và upload/download/gỡ tệp | 30/30 đạt |
| Unit/regression backend | 100/100 đạt |
| Build/lint frontend và backend | Đạt |
| Seed demo chạy lần hai | Không thêm hoặc ghi đè dữ liệu |

Số đo báo cáo/GPS mới nằm trong [LAND_ACCEPTANCE_RESULTS.json](LAND_ACCEPTANCE_RESULTS.json); đây là số đo local với fixture và quy mô ghi rõ trong JSON. Chưa phải nghiệm thu tài khoản Supabase thật, GPS điện thoại ngoài hiện trường hay ranh khu đất thực tế.

## Đề cương

Bản Word đã chỉnh được lưu riêng, giữ nguyên bản gốc trong Downloads. Đã chỉnh phạm vi khu đất/công trình, geometry, danh mục phiếu, thông tin đối chiếu, đính kèm, quyền, tên đề tài cấp nước kế thừa và thuật ngữ báo cáo môn học; bỏ phần tổng quan và tiêu đề bị lặp. Đã render bằng Word/Windows PDF thành 14 trang và xem từng trang. Danh mục tài liệu tham khảo được giữ từ nguồn; chưa rà lại thông tin xuất bản và văn bản pháp luật của từng tài liệu.

## Dữ liệu cần đối chiếu ngoài phần mềm

Ba feature water_plant là nhãn chữ, không phải bằng chứng ba nhà máy độc lập. Chưa tạo hoặc tự duyệt hồ sơ thực tế từ các ứng viên này. Khi có người đối chiếu bản vẽ/hồ sơ, dùng luồng nháp → chờ đối chiếu → duyệt, ghi rõ nguồn và vị trí; chỉ sau đó mới báo cáo là hồ sơ thực tế đã đối chiếu.
