# Kết quả kiểm tra database khu đất và công trình

Mốc kiểm tra cũ được giữ bên dưới. Bản mới đã replay 008–011, thêm kiểm tra duyệt hồ sơ rõ ràng và đạt 58 kiểm tra schema; xem [kết quả ngày 10/11/2026](LAND_FIXES_2026-11-10.md).

Đây là kết quả tại bước thiết kế schema. API, importer và giao diện đã được nối trong bước sau; xem [kết quả kiểm tra luồng nghiệp vụ mới](LAND_WORKFLOW_VALIDATION.md) để biết trạng thái hiện tại.

Ngày kiểm tra: 09/11/2026. Phạm vi: migration 008/009 và các quy tắc toàn vẹn trong schema `land` của repo HTTTTNMT. Xem [thiết kế database](LAND_DATABASE_DESIGN.md) để biết cấu trúc, quy tắc tọa độ và cách chạy lại.

## Môi trường

- Database local tách biệt `land_schema_test`, cổng chỉ bind `127.0.0.1:55439`.
- PostgreSQL 16.9, PostGIS 3.5.2.
- Container `postgis/postgis:16-3.5`, image digest `sha256:94146ac37bc61e2322f88016056c5920729cb8c64c8542ed590af8fc2abdac07`.
- Dữ liệu PostgreSQL kiểm thử dùng tmpfs; fixture nghiệp vụ trong script được rollback sau kiểm tra.

## Kết quả

| Kiểm tra | Kết quả |
| --- | --- |
| `npm --prefix backend run test:land-db` | 57/57 kiểm tra đạt trên PostGIS thật |
| Replay trực tiếp migration 008/009 | Thành công, không tạo trùng danh mục hoặc không gian CAD |
| Chạy lại migration runner `db:migrate` | Thành công, không có migration phải áp dụng lại |
| `npm --prefix backend test` | 100/100 test đạt, 11 test file |
| `npm --prefix backend run build` | Đạt |
| `npm --prefix backend run lint` | Đạt |

Các ca PostGIS kiểm tra:

- Danh mục đúng phạm vi; mã `KD-…`/`BD-…` được cấp tự động.
- Geometry CAD giữ SRID 0/2D; raw geometry có Z được lưu riêng; chặn SRID sai, geometry rỗng, tự cắt, tọa độ vô hạn và dùng LineString như khu đất.
- Geometry lỗi được cách ly; paper-space/quarantined không được chuyển thành nguồn hồ sơ.
- Bắt buộc provenance, đối chiếu đúng vai trò nguồn; không xóa nguồn cuối cùng hoặc làm mất nguồn của hồ sơ đã duyệt/xóa mềm.
- Ngăn liên kết khác không gian CAD hoặc trộn dữ liệu mô phỏng/thật.
- Ngăn trùng feature key và batch snapshot; kiểm tra số lượng feature của batch; offset khôi phục là bắt buộc với nguồn đã dịch tọa độ.
- Actor đang hoạt động, UUID, version; metadata người tạo do trigger đặt.
- GPS đủ metadata, SRID 4326, bounds/accuracy hợp lệ; ghi GPS không thay đổi CAD.
- Bbox chỉ trả đối tượng của không gian CAD được yêu cầu; bán kính geography trả đúng mẫu gần và loại mẫu xa.
- Workflow, phân công, kết quả hoàn tất và lý do mở lại; lịch sử tạo và đổi trạng thái có actor, thứ tự.
- Chặn sửa/xóa/truncate/insert trực tiếp lịch sử; soft delete giữ bản ghi và lịch sử; phiếu mới không liên kết tới hồ sơ đã xóa.

Sau kiểm tra, database có 9 migration đã ghi nhận; số nguồn GIS, hồ sơ đất và phiếu hiện trạng đều bằng 0. Các danh mục/định nghĩa không gian được giữ; fixture không trở thành dữ liệu nghiệp vụ.

## Phạm vi chưa kiểm tra hoặc triển khai

- Chưa migrate lên Supabase hoặc database đồ án; chưa đẩy thay đổi lên GitHub.
- Chưa có API/giao diện sử dụng schema `land`; chưa kiểm tra JWT, RBAC hoặc Geolocation thực tế trong luồng mới.
- Chưa nhập toàn bộ 21.272 feature, đo hiệu năng hoặc xác nhận geometry/ranh giới thực địa.
- Kiểm kê nguồn, schema và fixture kỹ thuật không thay thế việc đối chiếu nhãn CAD thành hồ sơ khu đất/công trình thực tế.
