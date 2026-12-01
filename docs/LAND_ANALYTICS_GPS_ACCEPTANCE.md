# Dashboard báo cáo GPS và nghiệm thu kỹ thuật

Kết quả sau migration 012 và không gian hồ sơ mới được ghi tại [LAND_DOSSIER_WORKSPACE.md](LAND_DOSSIER_WORKSPACE.md): 64 kiểm tra schema, 76 API, 39 UI và 13 bản đồ. Các số trong phần mốc bên dưới được giữ theo lần triển khai trước; file JSON là lần nghiệm thu báo cáo mới nhất.

Bản cập nhật [ngày 10/11/2026](LAND_FIXES_2026-11-10.md) bổ sung review, quyền đọc hồ sơ đã xóa, ảnh/PDF và CAD context. Cần áp dụng migration 011. Bảng kết quả và số đo bên dưới đã cập nhật theo lần nghiệm thu mới.

Hoàn tất trong project HTTTTNMT ngày 10/11/2026: dashboard và báo cáo trên dữ liệu đất đai, thu nhận GPS theo thao tác chủ động, truy vấn không gian tách CAD/GPS và bộ kiểm tra có kết quả thực đo. Module sử dụng schema `land`; màn cấp nước kế thừa không được dùng làm báo cáo đất đai.

## 1. Chạy phiên bản mới

Từ `C:\HTTTTNMT_NguyenHoangTuan_1150070049_TTMT`, dùng database riêng theo [hướng dẫn nghiệp vụ](LAND_WORKFLOW.md):

```powershell
npm ci
npm --prefix backend ci
if (-not (Test-Path backend/.env)) { Copy-Item backend/.env.example backend/.env }
docker compose up -d postgres
# Chờ PostgreSQL sẵn sàng.
npm run db:migrate
npm run db:import-land
npm run dev:backend
```

Terminal khác: `npm run dev`. Migration mới `010_land_analytics_indexes.sql` bổ sung chỉ mục truy vấn ngày, GPS và batch mới nhất; không sửa geometry CAD hoặc dữ liệu của đồ án cũ. Backend mặc định 3002, PostgreSQL riêng 55432 như phiên bản trước.

## 2. Tổng quan và báo cáo

Trang mặc định **Tổng quan & báo cáo** có:

- Tổng hồ sơ chưa xóa, đã đối chiếu nguồn, chờ đối chiếu, chưa có ranh giới và mức đầy đủ GPS.
- Phiếu mới/đang xử lý/đã xử lý/chưa phân công, phân bố theo loại và ưu tiên.
- Kho CAD theo snapshot mới nhất của từng file nhập/không gian/nguồn thật hoặc mô phỏng; đếm geometry bị cách ly riêng, không coi feature thành hồ sơ đất.
- Thời gian trung bình từ ghi nhận đến hoàn tất: `resolved_at - observed_at`, chỉ dùng phiếu đang resolved có thời gian hợp lệ. Hiển thị số mẫu; không có mẫu trả null và ghi “Chưa có mẫu”. Không tái sử dụng SLA cấp nước.
- Sổ chi tiết phân trang 20 phiếu, mở được về hồ sơ và lịch sử thật từ API.

Toàn bộ thống kê được tổng hợp ở PostgreSQL, không đếm theo trang dữ liệu đã tải trên trình duyệt. Truy vấn summary là một SQL snapshot; report detail và CSV dùng transaction `REPEATABLE READ READ ONLY` để số tổng và các dòng trong một lần đọc nhất quán.

### Phạm vi và bộ lọc

Ngày lọc theo `observed_at` tại múi giờ **Asia/Ho_Chi_Minh**: từ đầu ngày bắt đầu đến trước đầu ngày kế tiếp của ngày kết thúc. Hai ngày đều được tính. Trạng thái, loại ghi nhận, ưu tiên, tên/mã phiếu cùng không gian CAD và cờ mô phỏng được áp dụng ở server.

Số hồ sơ đất và kho CAD là tình trạng hiện có trong phạm vi không gian/nguồn dữ liệu; không bị lọc bởi ngày ghi nhận phiếu. Các trạng thái hồ sơ chưa xóa, kể cả ngừng theo dõi, vẫn nằm trong số tổng hồ sơ. Giao diện ghi rõ sự khác nhau này.

Bản in chứa tên không gian, nguồn thật/mô phỏng, kỳ, bộ lọc và thời điểm tổng hợp. Sổ chi tiết trong bản in là trang đang xem; **CSV chứa đủ phiếu theo bộ lọc**. In/lưu PDF sử dụng trình in của browser với CSS riêng, không phải API sinh PDF server.

CSV có BOM UTF-8, quote/newline đúng định dạng, thời gian ghi rõ UTC, bảo vệ ô văn bản bắt đầu bằng ký hiệu công thức. Không dùng limit/offset của màn danh sách để cắt CSV; trên 50.000 dòng trả lỗi yêu cầu thu hẹp bộ lọc, không xuất âm thầm một phần.

## 3. GPS thực địa

Trong panel hồ sơ/phiếu, chọn **Lấy GPS từ thiết bị**. Ứng dụng gọi `getCurrentPosition` một lần với độ chính xác cao, không dùng cache, timeout 15 giây. Không gọi khi mở trang và không bật theo dõi liên tục.

Vị trí vừa nhận được hiển thị kinh/vĩ độ, độ chính xác thiết bị và thời điểm ở trạng thái **chưa lưu**. Người dùng bấm **Lưu GPS vào hồ sơ** để ghi vào API. Có xử lý riêng từ chối quyền, không xác định được vị trí và quá thời gian; không lấy tọa độ CAD thay thế khi GPS lỗi. Theo [MDN](https://developer.mozilla.org/en-US/docs/Web/API/Geolocation/getCurrentPosition), chức năng cần secure context và quyền vị trí; triển khai web bằng HTTPS, hoặc dùng localhost khi phát triển.

- GPS lưu vào `gps_point` SRID 4326, kèm accuracy/time/method/actor. Geometry CAD SRID 0 được giữ nguyên.
- Actor do backend lấy từ phiên đã xác minh. API chặn tọa độ vượt bounds, accuracy âm/vô hạn, thời gian tương lai, metadata thiếu và payload tự gán actor.
- Mọi cập nhật có version và lịch sử; xung đột 409 tải lại được hồ sơ, không tự ghi đè dữ liệu mới.
- Bỏ GPS phải có lý do, xóa trọn bộ cột GPS hiện tại; tọa độ cũ vẫn nằm trong lịch sử, CAD không bị xóa.
- Admin/manager cập nhật GPS của hồ sơ đất. Technician chỉ cập nhật GPS của phiếu được giao chưa hoàn tất hoặc phiếu mình tạo đang mới; không sửa GPS của hồ sơ đất, phiếu người khác hoặc phiếu đã hoàn tất.

Độ chính xác hiển thị là giá trị thiết bị trả về, không phải chứng nhận sai số khảo sát. Vị trí do client báo cần được đối chiếu trong quy trình thực địa khi sử dụng nghiệp vụ.

## 4. Truy vấn không gian

Tab **Tra cứu không gian** hỗ trợ hồ sơ khu đất và phiếu:

| Chế độ | Đầu vào | Phép truy vấn và cách hiển thị |
| --- | --- | --- |
| Khung tọa độ CAD | cadSpaceId, minX/minY/maxX/maxY | Bbox trên geom_cad SRID 0, bắt buộc đúng không gian; CRS.Simple, không có đơn vị mét |
| Bán kính GPS | Kinh/vĩ độ tâm, bán kính >0 và ≤100.000 m | `ST_DWithin(gps_point::geography, centre::geography, radius)`; trả khoảng cách mét, xếp gần trước |
| Vùng GPS chữ nhật | Kinh/vĩ độ nhỏ/lớn nhất | `ST_Intersects` với envelope SRID 4326, gồm điểm nằm trên biên |

Nguồn tham khảo: [ST_DWithin](https://postgis.net/docs/ST_DWithin.html), [ST_Intersects](https://postgis.net/docs/ST_Intersects.html). Đơn vị mét chỉ áp dụng cho geography GPS, không áp dụng cho CAD chưa rõ CRS/đơn vị.

Giao diện giữ bộ lọc không gian bản vẽ. API GPS có thể bỏ cadSpaceId để tìm các điểm WGS84 thuộc nhiều bản vẽ; điều này không tạo quan hệ tọa độ giữa các bản vẽ CAD. API CAD luôn yêu cầu không gian cụ thể. Bbox rỗng/không hữu hạn/sai thứ tự và vùng GPS vượt bounds bị từ chối.

Kết quả phân trang và mở được về hồ sơ nguồn. Bản đồ GPS chỉ vẽ `gps_point`, nền OpenStreetMap cần Internet; bản đồ CAD chỉ vẽ `geom_cad`. Không chồng CAD SRID 0 lên nền địa lý khi chưa xác minh CRS.

## 5. Endpoint bổ sung

Tất cả tiếp tục qua middleware JWT/profile và quyền của module:

| Endpoint | Nội dung |
| --- | --- |
| `GET /api/land/reports/summary` | KPI, phân bố, chất lượng nguồn/GPS và phạm vi thống kê |
| `GET /api/land/reports/changes` | Sổ chi tiết có count, limit, offset |
| `GET /api/land/reports/changes.csv` | CSV đầy đủ theo cùng bộ lọc, snapshot nhất quán |
| `PATCH /api/land/objects/:id/gps` | Cập nhật/bỏ GPS có version và quyền |
| `PATCH /api/land/changes/:id/gps` | Cập nhật/bỏ GPS theo phạm vi từng phiếu |
| `GET /api/land/spatial/objects` | Tra cứu không gian hồ sơ đất |
| `GET /api/land/spatial/changes` | Tra cứu không gian phiếu |

Danh sách feature/hồ sơ/phiếu thông thường cũng nhận bbox CAD khi có cadSpaceId. Report ngày không tự áp dụng vào các danh sách khác; dùng bộ lọc hiển thị ở đúng màn.

## 6. Kết quả nghiệm thu kỹ thuật

| Nhóm kiểm tra | Kết quả |
| --- | --- |
| Schema và toàn vẹn PostGIS, gồm replay 008/009/010/011 | 58/58 đạt |
| Luồng nghiệp vụ/RBAC/review/đính kèm/CAD context với JWT ký thật và JWKS local | 64/64 đạt |
| Nghiệm thu mới GPS, báo cáo, không gian, dữ liệu và thời gian phản hồi | 40/40 đạt |
| Giao diện Chromium headless | 30/30 đạt |
| Backend unit/regression | 100/100 đạt, 11 test file |
| Build/lint frontend và backend | Đạt |

Bộ nghiệm thu mới đọc toàn bộ snapshot **21.272 feature**, xác nhận **103 quarantined**, không có geometry accepted sai điều kiện SRID/2D/finite/validity. Fixture nghiệp vụ có 3 hồ sơ và 240 phiếu mô phỏng theo loại/ưu tiên/trạng thái, cùng một phiếu thử quyền reporter. Các mốc ở hai phía nửa đêm Việt Nam cho đúng **238** phiếu trong ngày 15/01/2026. Chi tiết phân trang và CSV đều được đối chiếu đủ/không trùng ID.

Kiểm tra GPS bao gồm role, actor, accuracy, future time, giữ nguyên CAD, xóa metadata, audit và version conflict. Kiểm tra không gian đối chiếu vị trí bằng nhau ở hai CAD frame, mẫu GPS gần/xa, điểm trên biên vùng, bounds và radius. Kiểm tra report có tập rỗng, không bịa trung bình, không trộn thật/mô phỏng, quote/newline/công thức trong CSV.

UI đã chạy qua luồng nghiệp vụ cũ, GPS chỉ gọi khi bấm nút, cả ba lỗi permission/unavailable/timeout, preview/save/clear, 409 giữ bản nháp, report filter/download, print media, ba chế độ không gian và xóa mềm. Đã xem ảnh desktop/mobile/print; 390px không tràn ngang, không có pageerror chưa xử lý. Geolocation dùng tọa độ fixture của browser và lỗi giả lập; tile OSM được stub để kiểm tra không phụ thuộc mạng. Không dùng vị trí thật của người dùng để chạy test.

### Thời gian phản hồi thực đo

Kết quả máy đọc được, gồm timestamp/checklist/môi trường: [LAND_ACCEPTANCE_RESULTS.json](LAND_ACCEPTANCE_RESULTS.json).

| Endpoint/khối dữ liệu | Số mẫu | p50 | p95 |
| --- | ---: | ---: | ---: |
| Dashboard trên 21.272 feature nguồn, không gồm hồ sơ mô phỏng | 10 | 14,15 ms | 19,22 ms |
| Sổ chi tiết 238 phiếu theo bộ lọc từ 240 phiếu mô phỏng | 10 | 14,78 ms | 38,03 ms |
| Bán kính GPS trên mẫu fixture | 10 | 4,89 ms | 5,88 ms |

Môi trường: Node 24.12.0, PostgreSQL 16.9/PostGIS 3.5.2 trong Docker local, host Intel Core i7-13620H/RAM 16 GiB. Đo HTTP end-to-end sau warm-up JWT/JWKS/cache; p95 theo nearest-rank, với 10 mẫu là mẫu lớn nhất. Mẫu GPS có 3 điểm phiếu và 2 điểm hồ sơ; không phải tải 21.272 điểm GPS. Mục tiêu p95 <2.000 ms là tiêu chí thử nội bộ của project, không phải cam kết môi trường thật hay tiêu chí pháp lý/khảo sát.

## 7. Chạy lại bộ nghiệm thu

Ba database local dùng một lần, cùng PostGIS, đã migrate:

```powershell
$env:LAND_TEST_DATABASE_URL = 'postgresql://land_test:land_test_only@127.0.0.1:55439/land_schema_test'
npm --prefix backend run test:land-db
$env:LAND_WORKFLOW_TEST_DATABASE_URL = 'postgresql://land_test:land_test_only@127.0.0.1:55439/land_workflow_test'
npm --prefix backend run test:land-workflow
$env:LAND_ACCEPTANCE_DATABASE_URL = 'postgresql://land_test:land_test_only@127.0.0.1:55439/land_acceptance_test'
npm --prefix backend run test:land-acceptance
```

Acceptance database phải mới về dữ liệu nghiệp vụ, đã chạy `db:migrate` và `db:import-land` để có snapshot 21.272 feature. Script kiểm tra tên/host database, từ chối nếu đã có hồ sơ. Nếu chạy lại acceptance, tạo lại database thử nghiệm này; không xóa schema hoặc database của dự án đang dùng. Chỉ dùng `DATABASE_URL` trỏ đúng database thử khi migrate/import. Các password trên là giá trị fixture local.

UI check cần backend local admin trỏ `land_workflow_test`, frontend local đang chạy:

```powershell
$env:LAND_UI_DATABASE_URL = 'postgresql://land_test:land_test_only@127.0.0.1:55439/land_workflow_test'
$env:LAND_UI_BASE_URL = 'http://127.0.0.1:5174'
npm run test:land-ui
```

Script API/UI commit fixture để kiểm tra nhiều HTTP request; chỉ chạy trên database dùng một lần và dọn container khi hoàn tất. Thư mục ảnh QA `output/land-ui/` được gitignore. JSON nghiệm thu ghi `running`, `failed` hoặc `passed` để tránh dùng nhầm kết quả cũ khi lần chạy mới lỗi.

## 8. Giới hạn còn lại

Chưa migrate/import lên Supabase, chưa push lên GitHub; không thay đổi project DATN. Chưa kiểm tra GPS bằng điện thoại ở hiện trường, tài khoản Supabase thật hoặc độ chính xác địa lý của CAD. Các kết quả kỹ thuật/fixture không xác nhận hiện trạng đất ngoài thực tế. Đính kèm ảnh/PDF đã bổ sung ở migration 011; vẽ/chỉnh ranh polygon thủ công vẫn chưa triển khai.
