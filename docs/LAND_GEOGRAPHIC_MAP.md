# Bản đồ địa lý khu đất và công trình — 11/11/2026

**Giao diện mới 12/11/2026:** bản đồ phủ toàn vùng, bảng Khám phá/Lớp dữ liệu nổi, thẻ đối tượng duy nhất và bảng cạnh dưới trên mobile. Xem [thiết kế lại và cách thao tác hiện tại](LAND_MAP_REDESIGN_2026-11-12.md); hướng dẫn/bảng kiểm tra phía dưới ghi nhận phiên bản trước.

Module đất đai mở mặc định ở **Bản đồ địa lý**, đọc dữ liệu trực tiếp từ database `land`.

## Sử dụng

1. Chuyển **Vệ tinh** (Esri World Imagery, kèm nhãn địa danh) hoặc **Đường phố** (OpenStreetMap). Hai nền hiện tại không cần Google API key. Cần Internet để tải nền.
2. Chọn tất cả bản vẽ hoặc một nguồn trong **Nguồn hiển thị**. Bộ chọn này độc lập với không gian CAD dùng để làm việc trên bản vẽ.
3. Bật/tắt các lớp hồ sơ, phiếu, nhãn nhà máy/hồ, vùng thủy lợi, kênh, ranh/vùng và tuyến ống tham chiếu. Màu và số đối tượng có trong chú giải. Ranh/vùng và tuyến ống mặc định tắt.
4. Tìm theo tên, mã hoặc lớp. Kết quả lọc đồng thời trên bản đồ và danh sách. Bấm kết quả hoặc ký hiệu/nét trên bản đồ để xem thẻ.
5. Trong thẻ, mở đúng nguồn CAD, hồ sơ hoặc phiếu. Nhãn nhà máy/hồ có nút **Lập hồ sơ nháp** cho manager/admin; nút này mở trình lập nháp hiện có, chưa tự ghi dữ liệu.
6. Dùng **Xem toàn vùng**, nút toàn màn hình và thanh độ đậm nét CAD. Trên điện thoại, bản đồ ở trước danh sách/lớp dữ liệu.

Các bản đồ GPS trong hồ sơ và tra cứu không gian cũng có nút chuyển đường phố/vệ tinh.

## Nguồn và tọa độ

- Dữ liệu thực đang nhập cung cấp **1.846 feature tham chiếu**: 11 nhãn nhà máy/hồ, 45 vùng thủy lợi, 1.348 đối tượng nhóm kênh, 26 ranh/vùng và 416 tuyến ống. Có **1.404** feature hiển thị với các lớp mặc định. Đây là số feature nguồn, không phải số khu đất/công trình đã xác minh; một công trình có thể có nhiều nhãn.
- Chỉ lấy snapshot nhập mới nhất, model space, geometry được chấp nhận, không bị loại; bỏ Wipeout/Leader và các lớp không phục vụ bản đồ tổng quan.
- Lớp địa lý CAD là dẫn xuất hiển thị, sử dụng cấu hình VN-2000/TM-3 105-45 kế thừa tại `scripts/cad-crs-config.js`. PostGIS dùng chuỗi phép chiếu đầy đủ để chạy được cả trên hệ thống chưa có EPSG:9210 trong `spatial_ref_sys`. Lớp nguồn được chuyển đổi theo lô.
- **Không sửa SRID 0, geometry hay metadata nguồn.** Geometry được giản lược theo đơn vị bản vẽ cho hiển thị, rồi chuyển sang WGS84. Giới hạn vùng giúp không đưa tọa độ bản vẽ cục bộ/layout lên vị trí địa lý giả.
- Hồ sơ/phiếu ưu tiên **điểm GPS đã lưu**, kèm độ chính xác. Điểm GPS không thể hiện ranh giới. Nếu chưa có GPS, chỉ hiển thị dẫn xuất CAD khi tọa độ nằm trong phạm vi chuyển đổi dùng được và ghi rõ **CAD chuyển đổi · tham chiếu**.
- Hồ sơ không đặt được lên bản đồ được đếm và có hướng dẫn bổ sung GPS. Không tạo điểm giả để lấp bản đồ. CAD chuyển đổi không được ghi thành GPS thực địa, không xác nhận ranh đất hoặc tính diện tích hồ sơ.
- Dữ liệu mô phỏng tách riêng. Hồ sơ/phiếu đã xóa mềm không xuất hiện trên bản đồ đang quản lý.

## API

`GET /api/land/map/geographic?isSimulated=false&cadSpaceId=<UUID tùy chọn>`

API dùng xác thực/profile đang hoạt động như các route `land` khác, đọc snapshot nhất quán, trả geometry WGS84 cùng ID nguồn/ID hồ sơ, provenance, trạng thái, tên nguồn và thông tin thẻ. Không trả binary tài liệu hoặc hồ sơ đã xóa. Giới hạn 6.000 feature tham chiếu và 10.000 hồ sơ/phiếu; `meta.truncated` thông báo khi cần thu hẹp bản vẽ. `meta.unplacedRecords` đếm hồ sơ chưa có vị trí dùng được trong tập đã đọc.

## Kiểm tra ngày 11/11/2026

| Kiểm tra | Kết quả |
| --- | --- |
| `npm run test:land-geographic` | 20/20 |
| API workflow với JWT ES256/JWKS và PostGIS thật | 83/83 |
| Giao diện đầy đủ, gồm tìm hồ sơ GPS trên bản đồ và mở thẻ → hồ sơ | 41/41 |
| Bản đồ CAD ba không gian nguồn | 13/13 |
| Backend unit/regression | 100/100 |
| Build và lint frontend/backend | Đạt |

Kiểm tra mới gồm đối chiếu phép chuyển ba nhãn nhà máy với cấu hình kế thừa, giữ nguyên CAD gốc, phân tách bản vẽ/mô phỏng, xác thực, GPS ưu tiên, không tạo vị trí cho CAD cục bộ, ẩn hồ sơ đã xóa, bấm marker, thay thẻ, đổi nền/attribution, lọc/lớp, mở nguồn, lập nháp, bản đồ GPS và màn hình 390px. Tile bên ngoài được stub trong kiểm tra tự động lặp lại để không quét dịch vụ công cộng. Nền vệ tinh thật, nhãn địa danh và thẻ desktop/mobile được kiểm tra riêng trong Chromium.

Fixture API/UI nằm trong database thử `land_workflow_test`, không ghi hồ sơ thử vào database đang dùng. Kiểm tra phần mềm không thay thế nghiệm thu vị trí hoặc ranh giới thực địa.

Nguồn nền: [Esri World Imagery](https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer), [Esri reference labels](https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer), [chính sách tile OpenStreetMap](https://operations.osmfoundation.org/policies/tiles/). Attribution hiển thị trên bản đồ; trình duyệt tải tile theo vùng đang xem, không có tính năng tải hàng loạt/offline.
