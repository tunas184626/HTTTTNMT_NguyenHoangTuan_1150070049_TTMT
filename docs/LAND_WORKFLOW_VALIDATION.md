# Kết quả kiểm tra luồng nghiệp vụ khu đất và hiện trạng

Các số dưới đây lưu mốc triển khai trước. Kết quả kiểm tra mới sau sửa review/quyền và thêm đính kèm/CAD context nằm tại [LAND_FIXES_2026-11-10.md](LAND_FIXES_2026-11-10.md).

Đây là kết quả tại bước nối luồng nghiệp vụ. Dashboard, GPS và truy vấn không gian được kiểm tra ở bước sau; xem [kết quả nghiệm thu mới nhất](LAND_ANALYTICS_GPS_ACCEPTANCE.md).

Luồng được kiểm tra trên database local dùng một lần `land_workflow_test`, tách khỏi database đồ án. Schema được kiểm tra riêng trên `land_schema_test`. Hướng dẫn chạy và ma trận quyền: [LAND_WORKFLOW.md](LAND_WORKFLOW.md).

## Kết quả

| Hạng mục | Kết quả |
| --- | --- |
| Schema PostGIS | 57/57 kiểm tra đạt |
| API luồng nghiệp vụ và quyền | 40/40 kiểm tra đạt, HTTP server thật + JWKS local + JWT ký ES256 + PostGIS |
| Giao diện headless Chromium | 10/10 kiểm tra đạt |
| Test backend nền tảng | 100/100 test đạt, 11 test file |
| Build/lint frontend | Đạt |
| Build/lint backend | Đạt |
| Compose và backend/.env.example | Cấu hình database/user/password khớp nhau; compose hợp lệ |

## API và quyền đã kiểm tra

- Thiếu token/sai token: 401; tài khoản inactive/chưa provision: 403.
- Role lấy từ database ngay cả khi JWT có claim role quyền cao hơn.
- Admin promote feature với xác nhận và ghi chú; manager/technician bị từ chối. Không xác nhận nguồn bị từ chối.
- Manager tạo nháp thủ công, sửa metadata; technician không tạo/sửa hồ sơ đất; manager không xóa.
- Technician tạo phiếu, sửa giới hạn khi là người ghi nhận ở trạng thái mới; không đổi priority hoặc sửa phiếu người khác.
- Manager phân công; technician không tự phân công, không xử lý phiếu chưa giao cho mình, không mở lại phiếu đã hoàn tất.
- Bắt đầu/hoàn tất có người phụ trách, ghi chú và kết quả thực tế; version cũ trả 409; note trống bị từ chối.
- Actor trong payload không được chấp nhận; CAD space khác bị chặn.
- Lịch sử lưu actor của reporter/manager/technician và liên kết nguồn.
- Admin xóa mềm; bản ghi biến mất khỏi danh sách active, còn ở danh sách deleted và giữ lịch sử. Danh sách deleted chỉ admin được truy cập.
- Không tạo phiếu mới trên hồ sơ đã xóa; geometry gốc vẫn SRID 0.
- PATCH thiếu currentUse/description không làm reset các trường đó.

## Giao diện đã kiểm tra

Trên Chromium headless, API thật ở chế độ local admin, fixture trong database dùng một lần:

1. Module đất đai là trang mặc định.
2. Tìm/chọn feature CAD và tạo hồ sơ có liên kết nguồn.
3. Tạo phiếu gắn hồ sơ vừa chọn.
4. Phân công người phụ trách.
5. Bắt đầu rồi hoàn tất bằng form giao diện.
6. Hiển thị lịch sử có kết quả xử lý và actor.
7. Tạo cập nhật đồng thời ở phiên khác để gây 409; tải lại giữ nguyên textarea đang soạn, lưu lại thành công.
8. Xóa mềm; mục Đã xóa được chọn, lịch sử vẫn đọc được.
9. Bố cục 390×844 không tràn ngang; panel chi tiết không bị co về chiều cao 0. Đã xem PNG desktop 1440×1000 và mobile.
10. Không có pageerror JavaScript chưa xử lý.

Ảnh QA nằm trong `output/land-ui/` được gitignore, không phải dữ liệu nghiệm thu thực địa. Kiểm thử giao diện dùng admin; quyền manager/technician được kiểm tra ở API với các JWT và UUID riêng.

## Kiểm tra importer trên toàn bộ dữ liệu

Importer đã chạy trên snapshot 21.272 feature/11 selector file xuất, giữ geometry input normalized và offset để khôi phục CAD SRID 0:

| Nhóm | Tổng feature | Geometry cách ly |
| --- | ---: | ---: |
| cad_base | 8.824 | 42 |
| main_works | 8.159 | 53 |
| irrigation | 4.289 | 8 |
| Tổng | 21.272 | 103 |

Geometry lỗi còn raw geometry/lý do, không trở thành nguồn tạo hồ sơ. Chạy importer lần hai: **imported 0, skipped 21.272**. Không có hồ sơ đất nào được tự động tạo hoặc duyệt từ import. Các hồ sơ fixture do kiểm thử HTTP/UI tạo chỉ phục vụ kiểm tra luồng.

## Giới hạn và trạng thái triển khai

- Chưa migrate/import vào Supabase hoặc database sử dụng thật; chưa push lên GitHub.
- JWT/JWKS kiểm tra local, chưa kiểm tra tài khoản Supabase của người dùng.
- Chưa nghiệm thu ranh khu đất, vị trí thực địa hoặc hiện trạng sử dụng đất; source_reviewed là đối chiếu nội bộ của hồ sơ.
- GPS trên UI, ảnh/tài liệu, vẽ/chỉnh polygon và dashboard đất đai chưa thuộc bước này.
- Môi trường test được dọn sau khi kiểm tra; xem hướng dẫn để tạo môi trường riêng và chạy lại.
