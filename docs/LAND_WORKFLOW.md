# Luồng nghiệp vụ khu đất và hiện trạng

Luồng giao diện hiện tại đã mở rộng thành trang hồ sơ riêng, danh mục có bộ lọc, ứng viên CAD, form nháp 3 bước và khoanh vùng trực tiếp: xem [LAND_DOSSIER_WORKSPACE.md](LAND_DOSSIER_WORKSPACE.md). Các bước mô tả panel bên dưới là mốc giao diện trước.

Bản cập nhật mới nhất: [duyệt hồ sơ nháp, đính kèm, quyền đọc hồ sơ đã xóa và CAD tham chiếu](LAND_FIXES_2026-11-10.md). Áp dụng migration 011 trước khi dùng các thao tác này. Chỉ admin đọc được cả danh sách, chi tiết, lịch sử và tệp của hồ sơ/phiếu đã xóa.

Ứng dụng mở mặc định vào **Nguồn CAD** với bản vẽ đầy đủ, bật sẵn và tự lấy khung nhìn. Ba tab **Nguồn CAD**, **Hồ sơ khu đất**, **Phiếu hiện trạng**, tab **Tổng quan & báo cáo** và **Tra cứu không gian** dùng API/PostGIS của schema `land`. Xem [bản đồ CAD](LAND_MAP_2026-11-10.md) và [dashboard, GPS, nghiệm thu](LAND_ANALYTICS_GPS_ACCEPTANCE.md). Bản cấp nước kế thừa được mở riêng bằng liên kết ở đầu trang.

## 1. Chạy trên database riêng của dự án

Từ thư mục `C:\HTTTTNMT_NguyenHoangTuan_1150070049_TTMT`:

```powershell
npm ci
npm --prefix backend ci
Copy-Item backend/.env.example backend/.env
docker compose up -d postgres
# Chờ PostgreSQL sẵn sàng.
npm run db:migrate
npm run db:import-land
npm run dev:backend
```

Mở terminal khác trong cùng thư mục:

```powershell
npm run dev
```

Compose mới dùng project/volume riêng, database `htttnmt`, cổng PostgreSQL **55432** chỉ bind localhost; backend **3002**. Cấu hình mẫu không trỏ vào database đồ án cũ. Không chép nguyên DATABASE_URL của đồ án sang dự án này.

Ở development `AUTH_MODE=disabled`, module đất đai dùng UUID cấu hình trong `LAND_DEV_USER_ID`, cấp profile theo `LAND_DEV_ROLE` từ cấu hình server. Vai trò không lấy từ trình duyệt. Khi `AUTH_MODE=supabase`, backend xác minh JWT và lấy role/active từ `app_users`; cấu hình dev không được sử dụng. Production vẫn bắt buộc bật xác thực.

Importer chỉ nhận admin đang hoạt động. Với Supabase, cấp profile trước rồi chạy `npm --prefix backend run db:import-land -- --actor=<UUID_ADMIN>`. Không đưa secret key vào frontend.

## 2. Từ feature CAD tới hồ sơ khu đất

1. Chọn đúng không gian bản vẽ, tìm theo tên, mã hoặc layer. Danh sách có phân trang 50 feature; bản đồ hiển thị đúng trang đó, không coi là toàn bộ dữ liệu nguồn.
2. Chọn feature trong danh sách hoặc trên bản vẽ để xem file nguồn, layer và mã nguồn.
3. Admin chọn **Tạo hồ sơ từ feature**, nhập loại/hiện trạng, chọn vị trí đại diện hoặc polygon nguồn, ghi chú và xác nhận đã đối chiếu.
4. Vị trí đại diện được đặt trên feature bằng điểm gần tọa độ đã chọn; đây là phép chọn điểm trong cùng không gian CAD, không phải chuyển sang GPS. Polygon chỉ được dùng nếu nguồn có Polygon/MultiPolygon.
5. Transaction tạo hồ sơ và nguồn đã đối chiếu cùng lúc. Nếu điều kiện nguồn không đạt hoặc COMMIT thất bại, không báo tạo thành công. Nhãn chữ luôn cần xác nhận thủ công.

Admin/manager cũng có thể chọn **Tạo hồ sơ thủ công**: nhập tọa độ CAD cụ thể; hồ sơ ở trạng thái Nháp và feature giữ vai trò nguồn bối cảnh, không tự được duyệt thành ranh giới/vị trí xác minh. Manager không được gọi API promote.

Mỗi hồ sơ có mã `KD-…`, trạng thái, nguồn liên kết và lịch sử. Hồ sơ Point hiển thị rõ chưa có ranh giới; không suy ra diện tích từ tọa độ CAD chưa rõ đơn vị.

## 3. Ghi nhận và xử lý hiện trạng

1. Trong hồ sơ khu đất, chọn **Ghi nhận hiện trạng**. Phiếu liên kết tối đa một hồ sơ; vị trí mặc định là điểm trên geometry hồ sơ.
2. Nhập tiêu đề, loại, ưu tiên, nội dung và thời điểm. Có thể tạo phiếu chưa liên kết từ nút ở thanh công cụ bằng tọa độ CAD/không gian cụ thể.
3. Admin/manager phân công người phụ trách đang hoạt động.
4. Người được giao bắt đầu xử lý `new → in_progress`; ghi kết quả để hoàn tất `in_progress → resolved`.
5. Admin/manager có thể mở lại với lý do mới hoặc đưa phiếu đang xử lý về mới. Technician chỉ được bắt đầu/hoàn tất phiếu được giao, không mở lại hoặc phân công.
6. Panel chi tiết hiển thị hồ sơ liên quan, người phụ trách, kết quả và lịch sử người thực hiện/thời gian. Có thể mở ngược về hồ sơ đất từ liên kết trên phiếu.

Lịch sử được ghi trong cùng transaction với thay đổi. Hoàn tất phiếu không tự đổi hiện trạng hoặc ranh giới của hồ sơ đất. Ghi chú/kết quả bắt buộc được kiểm tra cả ở giao diện và backend.

## 4. Ma trận quyền

| Thao tác | Admin | Manager | Technician |
| --- | --- | --- | --- |
| Đọc CAD, hồ sơ, phiếu và lịch sử | Có | Có | Có |
| Tạo hồ sơ trực tiếp từ feature đã đối chiếu | Có | Không | Không |
| Tạo hồ sơ thủ công ở trạng thái nháp | Có | Có | Không |
| Sửa metadata hồ sơ khu đất | Có | Có | Không |
| Tạo phiếu hiện trạng | Có | Có | Có |
| Sửa phiếu | Có | Có | Chỉ title/description của phiếu được giao chưa hoàn tất, hoặc phiếu mình tạo đang mới |
| Đổi loại/ưu tiên phiếu | Có | Có | Không |
| Phân công, đưa về mới, mở lại | Có | Có | Không |
| Bắt đầu/hoàn tất | Theo workflow | Theo workflow | Chỉ phiếu được giao |
| Xóa mềm hồ sơ/phiếu, xem danh sách đã xóa | Có | Không | Không |

Backend kiểm tra role từ database và kiểm tra phạm vi từng phiếu. Ẩn nút trên giao diện không thay thế kiểm tra quyền server. JWT thiếu/sai trả 401; tài khoản chưa cấp quyền/đã vô hiệu hoặc thiếu quyền trả 403. Thêm actor/role ngoài schema vào body bị từ chối.

## 5. Xóa mềm và xung đột cập nhật

- Xóa cần lý do và version hiện tại, chỉ dành cho admin. Bản ghi chuyển sang **Đã xóa**, giữ nguyên nguồn/lịch sử; API không hard delete.
- Phiếu đã xóa không chỉnh sửa; phiếu mới không gắn vào hồ sơ đất đã xóa. Có thể đọc lịch sử của hồ sơ đã xóa bằng định danh đã biết; danh sách đã xóa chỉ admin được tra cứu.
- Cập nhật/phân công/chuyển trạng thái dùng version và khóa dòng trong transaction. Version cũ trả 409.
- Giao diện cho **Tải lại hồ sơ, giữ nội dung đang soạn**; tải version mới rồi người dùng lưu lại bản nháp. Không tự ghi đè phiên bản mới trên server.
- Mỗi transaction đặt actor/ghi chú riêng, chỉ trả thành công sau COMMIT. Actor không lấy từ input client.

## 6. API đã triển khai

Tất cả endpoint nằm dưới `/api/land`, có xác thực/kiểm tra profile.

| Method và đường dẫn | Chức năng |
| --- | --- |
| `GET /catalogs` | Danh mục, không gian, người dùng đang hoạt động, actor và quyền giao diện |
| `GET /features` | Feature model-space hợp lệ, không excluded; bắt buộc cadSpaceId; lọc nguồn mô phỏng/thật và phân trang |
| `GET /features/resolve` | Tìm feature theo sourceKey và spaceCode |
| `GET /objects`, `GET /changes` | Danh sách phân trang, tìm kiếm, không gian, mô phỏng, đã xóa; phiếu thêm status/landId |
| `GET /objects/:id`, `GET /changes/:id` | Chi tiết, geometry CAD; hồ sơ kèm provenance, phiếu kèm mã/tên hồ sơ liên quan |
| `POST /objects/promote` | Admin tạo hồ sơ có nguồn đối chiếu và xác nhận |
| `POST /objects` | Admin/manager tạo nháp thủ công với nguồn bối cảnh |
| `PATCH /objects/:id`, `PATCH /changes/:id` | Cập nhật có version và quyền từng trường |
| `POST /changes` | Ghi nhận phiếu ở trạng thái mới |
| `PATCH /changes/:id/assignment` | Phân công |
| `PATCH /changes/:id/status` | Chuyển trạng thái có ghi chú |
| `GET /objects/:id/history`, `GET /changes/:id/history` | Lịch sử theo thứ tự tạo sự kiện |
| `DELETE /objects/:id`, `DELETE /changes/:id` | Xóa mềm với version/lý do |

Lỗi ràng buộc không gian/geometry/workflow trả 422; trùng dữ liệu/xung đột version trả 409; input không hợp lệ trả 400. Danh sách tách dữ liệu thật/mô phỏng theo cờ, không tự trộn.

## 7. Nhập CAD và giới hạn hiện tại

`db:import-land` nhập snapshot `entities.geojson` với metadata phép dịch của pipeline kế thừa. `raw_geometry` giữ geometry input đã normalized; `geom_cad` khôi phục về CAD gốc theo offset batch và giữ SRID 0. SHA-256 toàn snapshot, selector file xuất QGIS, công thức nhập, layer và entity handle được giữ để truy vết. Không dùng lớp WGS84 chuyển đổi làm nguồn CAD/GPS.

Mỗi batch và toàn bộ feature được commit cùng transaction. Geometry được kiểm tra trước, geometry lỗi giữ raw/lý do cách ly và không xuất hiện trong danh sách tạo hồ sơ. Paper/layout bị excluded. Import lặp cùng snapshot/công thức được bỏ qua cả batch; không append vào batch đã chốt.

Kết quả trên database thử nghiệm: **21.272 feature**, **103 quarantined**, không tự tạo hồ sơ đất. Chạy lại: imported 0, skipped 21.272. Các hồ sơ do kiểm thử API/UI tạo chỉ tồn tại trong môi trường dùng một lần.

GPS trên giao diện, dashboard/báo cáo và truy vấn không gian đã được bổ sung theo [hướng dẫn mới](LAND_ANALYTICS_GPS_ACCEPTANCE.md). Đính kèm ảnh cho module mới và chỉnh ranh polygon thủ công chưa thuộc phần này; không dùng màn sự cố/báo cáo cấp nước để khẳng định đã hoàn tất nghiệp vụ đất đai.

## 8. Kiểm tra có thể chạy lại

- `npm --prefix backend run test:land-db`: 57 kiểm tra schema trên local `land_schema_test`, fixture rollback.
- `npm --prefix backend run test:land-workflow`: đặt `LAND_WORKFLOW_TEST_DATABASE_URL` tới local `land_workflow_test` đã migrate. Script chạy API thật, JWKS local và JWT ký ES256 cho các vai trò; không dùng tài khoản Supabase thật.
- `npm run test:land-ui`: đặt `LAND_UI_DATABASE_URL` tới cùng local `land_workflow_test`, `LAND_UI_BASE_URL` tới frontend local; backend chạy `AUTH_MODE=disabled`, role admin và cùng database. Cài browser kiểm thử bằng `npx playwright install chromium --only-shell`.

Workflow/UI check commit fixture để kiểm tra qua nhiều HTTP request; chỉ chạy trong database dùng một lần và hủy container thử nghiệm sau khi xong. Script không nạp database đồ án để tạo fixture. UI check lưu PNG phục vụ QA trong thư mục `output/land-ui/` được gitignore.

Kết quả thực chạy: [40 kiểm tra API, 10 kiểm tra UI, 57 kiểm tra schema và 100 test backend đạt](LAND_WORKFLOW_VALIDATION.md).
