# Điểm bắt đầu theo vai trò

Màn **Việc cần làm** mở mặc định trong module khu đất/công trình. Bản đồ địa lý và các màn hiện có vẫn mở từ thanh điều hướng. Liên kết trực tiếp `#ho-so/<id>` tiếp tục mở hồ sơ.

## Nghiệp vụ

| Vai trò | Nhóm công việc mặc định | Nhóm bổ sung |
| --- | --- | --- |
| Quản trị viên | Hồ sơ chờ đối chiếu | Hồ sơ cần bổ sung; Phiếu chưa phân công |
| Quản lý | Hồ sơ cần bổ sung | Phiếu chưa phân công |
| Người xử lý | Phiếu được giao cho tôi | Không có hàng đợi quản lý |

- **Chờ đối chiếu:** `record_status=pending_review`.
- **Cần bổ sung:** hồ sơ còn theo dõi, chưa xóa và có ít nhất một điều kiện: `draft`, `unclassified_site` hoặc hiện trạng `unknown`. Dòng công việc ghi rõ lý do. GPS, diện tích và geometry vùng không tự trở thành trường bắt buộc.
- **Chưa phân công:** phiếu chưa hoàn tất, chưa xóa và `assigned_to is null`.
- **Giao cho tôi:** phiếu chưa hoàn tất, chưa xóa và `assigned_to` đúng actor đã xác thực ở backend.

Mặc định xem tất cả nguồn CAD; có bộ chọn nguồn riêng trong hàng đợi. Công tắc mô phỏng dùng chung với module nhưng kết quả luôn tách riêng thật/mô phỏng. Phân trang 10 việc, ưu tiên cao trước, sau đó cập nhật cũ nhất. Hồ sơ ngừng theo dõi và bản ghi đã xóa không xuất hiện.

Chọn dòng mở màn hồ sơ/phiếu hiện có với thao tác theo quyền. **Quay lại việc cần làm** giữ nhóm, nguồn và trang; dữ liệu được tải lại. Nếu công việc đã biến mất khiến trang vượt kết quả, tự trở về trang hợp lệ. Lỗi tải không giữ dòng cũ có thể bấm nhầm; có nút thử lại. Không phát sinh ghi dữ liệu khi chỉ xem hàng đợi.

## API

`GET /api/land/work-queue`

Tham số: `queue`, `cadSpaceId`, `isSimulated`, `limit` (1–50, mặc định 10), `offset`. Role và identity lấy qua `authenticate` + `landIdentity`. Client không được truyền user/assignee/role để thay danh tính. Hàng đợi không thuộc vai trò trả 403; query sai trả 400. Response có `queues` với tổng số từng nhóm, `items`, `meta`, `actor` và `scope`; header `Cache-Control: private, no-store`.

Một truy vấn PostGIS/PostgreSQL lấy tổng và trang dữ liệu trong cùng snapshot, không đếm bằng số dòng đang tải ở trình duyệt. Không cần migration hoặc seed mới.

## Kiểm tra

- Frontend/backend build và lint đạt.
- Backend nền tảng: 100 test đạt.
- Luồng API: 97 kiểm tra đạt, gồm hàng đợi theo vai trò, nguồn/mô phỏng, bổ sung/đối chiếu, phân công/giao lại, xử lý/hoàn tất và phân trang. Chạy với JWT ký ES256, JWKS local và PostGIS trong container thử nghiệm riêng, không ghi vào DB đồ án.
- `npm run test:land-work-home`: 11 nhóm kiểm tra đạt. Dữ liệu admin và mở chi tiết dùng API local; profile manager/technician, lỗi và phân trang dùng response fixture trong trình duyệt. Có kiểm tra mở phiếu mô phỏng đã được giao và nút xử lý theo quyền. Không gửi mutation vào DB đồ án.
- Hồi quy danh mục: 18 kiểm tra đạt; phiếu hiện trạng: 20 kiểm tra đạt.
- Đã xem ảnh desktop và mobile 390 px; kiểm tra không tràn ngang ở 1024/768/390/360 px. Ảnh QA lưu trong `output/work-home/`.
- Hồi quy bản đồ địa lý: 24 kiểm tra đạt. Bộ kiểm tra vào bản đồ qua thanh điều hướng, phân biệt nhãn nguồn với hồ sơ trùng tên, tìm bằng mã nguồn để kiểm tra Enter và xác nhận thẻ chi tiết CAD sau thiết kế lại. Kiểm tra marker chạm dùng nhãn nguồn có tên riêng; khi chuyển desktop sang mobile, thu bảng bản đồ trước khi chạm marker.

Kiểm tra JWT local không thay thế việc cấp tài khoản và kiểm tra triển khai Supabase thực tế.
