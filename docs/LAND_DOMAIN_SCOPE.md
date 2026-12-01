# Phạm vi quản lý khu đất và công trình của dự án HTTTTNMT

Phạm vi đã được người dùng chọn ngày 09/11/2026: **quản lý khu đất và công trình trên bộ CAD hiện có**. Dự án kế thừa nền tảng WebGIS cấp nước, tổ chức lại hồ sơ khu đất/công trình và ghi nhận thay đổi hiện trạng. Tài liệu này chốt danh mục, thuộc tính, điều kiện sử dụng dữ liệu và nội dung cần sửa trong đề cương để làm đầu vào cho bước thiết kế database.

Đây là đặc tả cho repo `HTTTTNMT_NguyenHoangTuan_1150070049_TTMT`. Các danh mục đã được đưa vào schema `land` trong migration 008/009, xem [thiết kế database](LAND_DATABASE_DESIGN.md). [API/giao diện nghiệp vụ mới](LAND_WORKFLOW.md) đã dùng schema này; màn cấp nước kế thừa được giữ riêng.

## 1. Đối tượng quản lý

Đơn vị quản lý là **hồ sơ khu đất/công trình** (`land_object`), có mã nội bộ và liên kết với các feature CAD nguồn. Mã hồ sơ không phải mã thửa địa chính. Phạm vi hiện tại không gồm đăng ký quyền sử dụng đất, cấp giấy chứng nhận, xác nhận chủ sử dụng hoặc quản lý đầy đủ hồ sơ địa chính.

Tên đề tài hiện tại có thể giữ, nhưng phần phạm vi phải ghi rõ giới hạn khu đất/công trình được cung cấp trong bộ CAD. Không suy rộng kết quả thành hiện trạng sử dụng đất của toàn địa phương.

| Mã loại đối tượng | Tên hiển thị | Điều kiện tạo hồ sơ |
| --- | --- | --- |
| `facility_site` | Khu đất/công trình cấp nước | Đối chiếu được công trình với bản vẽ và nguồn nhận diện; nhãn chữ chỉ là gợi ý tìm kiếm |
| `water_surface_site` | Khu hồ/mặt nước gắn với công trình | Có nguồn xác định đối tượng; nhãn hồ hoặc địa danh không đủ để khẳng định ranh giới |
| `infrastructure_site` | Khu đất/công trình hạ tầng, thủy lợi | Xác định được khu vực/công trình cụ thể; tim tuyến kênh hay đường ống được giữ riêng làm lớp tham chiếu |
| `unclassified_site` | Khu vực chờ xác minh | Chỉ tạo hồ sơ nháp/chờ kiểm tra, không tính vào số đối tượng đã được đối chiếu nguồn |

Không thêm nhóm đất ở, đất nông nghiệp, đất công nghiệp chỉ từ tên layer `VUNG DAN CU`, `VUNG CONG NGHIEP` hoặc hình thức bản vẽ. Khi cần mở rộng các nhóm đó phải có dữ liệu và quy tắc phân loại tương ứng.

### Hiện trạng sử dụng và trạng thái hồ sơ

Các mã sau là danh mục nghiệp vụ của ứng dụng, không phải hệ thống mã loại đất pháp lý.

| Trường | Các giá trị |
| --- | --- |
| `currentUse` | `water_supply` — phục vụ cấp nước; `water_storage` — hồ/trữ nước; `irrigation` — thủy lợi; `other` — mục đích khác có mô tả; `unknown` — chưa xác định |
| `recordStatus` | `draft` — nháp; `pending_review` — chờ đối chiếu; `source_reviewed` — đã đối chiếu nguồn; `archived` — ngừng theo dõi |
| `geometryRole` | `representative_location` — vị trí đại diện; `site_extent` — phạm vi khu đất/công trình |

`source_reviewed` nghĩa là hồ sơ đã được đối chiếu với nguồn và có người thực hiện, không có nghĩa vị trí đã được đo đạc nghiệm thu. Hiện trạng chưa đủ căn cứ phải giữ `unknown`; không tự suy ra từ loại đối tượng.

## 2. Thuộc tính của hồ sơ khu đất và công trình

| Nhóm | Trường | Quy tắc |
| --- | --- | --- |
| Nhận diện | `landCode`, `name`, `objectType` | Bắt buộc; mã nội bộ duy nhất, tên có ý nghĩa, loại thuộc danh mục mục 1 |
| Hiện trạng | `currentUse`, `recordStatus`, `description` | Hai trường danh mục bắt buộc; mô tả bổ sung căn cứ và nội dung chưa rõ |
| Không gian CAD | `geomCad`, `geometryRole` | Bắt buộc khi lưu hồ sơ; Point cho vị trí đại diện, Polygon/MultiPolygon cho phạm vi đã được đối chiếu. Không lưu tim tuyến LineString như một khu đất |
| Nguồn | `sourceLinks` | Liên kết feature nguồn, file/layer, entity handle, đợt nhập; ghi vai trò nguồn là vị trí, ranh giới hoặc bối cảnh |
| Địa điểm | `addressNote`, `localityLabel` | Tùy chọn; giữ nguyên nguồn và ngày của tên địa danh, không tự coi là tên đơn vị hành chính hiện hành |
| Tổ chức | `managingOrganization` | Tùy chọn, chỉ nhập khi có căn cứ; không suy ra chủ sử dụng từ nhãn CAD |
| Diện tích theo hồ sơ | `declaredAreaM2`, `areaSource`, `areaSourceDate` | Có diện tích thì phải kèm nguồn; tên gọi “7ha”, “13ha” được giữ trong tên/mô tả, chưa tự biến thành diện tích xác nhận |
| Đối chiếu | `reviewedBy`, `reviewedAt`, `reviewNote` | Bắt buộc khi chuyển sang `source_reviewed`; có ít nhất một nguồn vị trí/ranh giới đã được kiểm tra, nguồn bối cảnh đơn thuần chưa đủ |
| Quản trị | `createdBy`, `updatedBy`, `createdAt`, `updatedAt`, `version`, `deletedAt` | Backend quản lý actor, phiên bản và xóa mềm |

Quy tắc bổ sung:

- Một hồ sơ có thể liên kết nhiều feature nguồn, nhưng nhiều nhãn cùng nói về một công trình không mặc nhiên tạo nhiều hồ sơ.
- Điểm đặt chữ CAD không tự trở thành vị trí tâm công trình. Muốn dùng làm vị trí đại diện phải đối chiếu trong bản vẽ và lưu ghi chú.
- Hồ sơ chỉ có Point phải hiển thị “Chưa có ranh giới”; không tính diện tích hình học.
- CAD chưa xác nhận CRS giữ SRID 0. Không tính/hiển thị diện tích m², chiều dài mét hoặc bán kính mét từ geometry này. Diện tích có đơn vị từ hồ sơ độc lập phải ghi rõ nguồn.
- Geometry trong `public/data/cad-vector/` đã dịch theo `x - minX`, `y - minY`. Bước import sau phải đọc GeoJSON QGIS gốc hoặc khôi phục phép dịch dựa vào metadata, giữ provenance; không nhầm tọa độ hiển thị với tọa độ CAD gốc.
- GPS thực địa là dữ liệu bổ sung riêng: `gpsPoint` SRID 4326, `gpsAccuracyM`, `gpsCapturedAt`, `gpsCapturedBy`; không thay thế geometry CAD và không lấy điểm chuyển từ CAD làm GPS đo thực địa.
- Đường kính, vật liệu, áp lực, công suất và dung tích không thuộc nhóm trường chính của hồ sơ đất. Chỉ giữ trong metadata công trình tham chiếu nếu nguồn có cung cấp.

## 3. Danh mục ghi nhận thay đổi hiện trạng

`land_change` là **phiếu ghi nhận và theo dõi hiện trạng**, không phải thủ tục đăng ký biến động đất đai. Các loại phiếu dưới đây hỗ trợ nghiệp vụ thử nghiệm; bộ CAD hiện chưa chứng minh có sự kiện thực tế thuộc các loại này.

| Mã loại | Tên hiển thị | Nội dung ghi nhận |
| --- | --- | --- |
| `observed_use_change` | Thay đổi hiện trạng sử dụng | Khác biệt về cách sử dụng so với hồ sơ/lần ghi nhận trước, kèm nguồn đối chiếu |
| `boundary_discrepancy` | Chênh lệch ranh giới cần kiểm tra | Sự không thống nhất giữa bản vẽ, hồ sơ hoặc ghi nhận thực địa; lưu vị trí và căn cứ |
| `construction_activity` | Hoạt động xây dựng hoặc cải tạo | Ghi nhận công trình mới, mở rộng, sửa đổi hoặc tháo dỡ tại khu vực |
| `boundary_impact` | Tác động tại ranh giới hoặc khu vực quản lý | Ghi nhận vật cản, sử dụng chồng lấn hay tác động cần xác minh; không mặc nhiên kết luận vi phạm |
| `surface_condition_change` | Thay đổi bề mặt hoặc cảnh quan | Ghi nhận san lấp, thay đổi bề mặt, ngập hoặc biến đổi cảnh quan có bằng chứng |
| `needs_verification` | Cần xác minh thông tin | Thiếu, mâu thuẫn hoặc chưa đủ căn cứ về hồ sơ, vị trí, ranh giới hoặc mục đích sử dụng |

Thuộc tính bắt buộc: `changeCode`, `title`, `changeType`, `priority`, `status`, `description`, `observedAt`, `geomCad`, `createdBy`. `priority` gồm `low`, `medium`, `high`, thể hiện ưu tiên kiểm tra/xử lý nội bộ.

Thuộc tính bổ sung: `landId` (không liên kết hoặc liên kết một hồ sơ), `assignedTo`, ảnh/tài liệu, ghi chú, GPS riêng và thông tin đối tượng nguồn. `geomCad` là Point đánh dấu ghi nhận hoặc Polygon/MultiPolygon thể hiện phạm vi được ghi nhận; không thay thế ranh giới khu đất gốc.

Giữ workflow `new → in_progress → resolved` để tận dụng nền tảng hiện có. Bắt đầu cần người phụ trách, hoàn tất cần kết quả kiểm tra/xử lý và actor. “Đã xử lý phiếu” không tự sửa hiện trạng/geometry hồ sơ đất; cập nhật hồ sơ là thao tác riêng có quyền và lịch sử.

Không đưa `leak`, `pipe_burst`, `pressure_loss`, `turbid_water` vào danh mục biến động đất. Dữ liệu sự cố cấp nước và dữ liệu demo cũ không được đổi nhãn thành phiếu hiện trạng đất.

## 4. Kết quả kiểm kê dữ liệu nguồn

Kiểm kê bằng `node scripts/audit-land-source-data.mjs`. Kết quả máy đọc được: [LAND_DATA_AUDIT.json](LAND_DATA_AUDIT.json). Đây là kiểm kê cấu trúc và dấu hiệu ngữ nghĩa, chưa phải nghiệm thu geometry hoặc xác nhận hiện trạng thực địa.

| Chỉ tiêu | Kết quả |
| --- | ---: |
| Feature từ 11 GeoJSON QGIS | 21.272 |
| Nhóm nguồn | 3: `cad_base` 8.824; `main_works` 8.159; `irrigation` 4.289 |
| Layer phân biệt theo nhóm nguồn | 162 |
| Geometry | 15.146 MultiLineString; 5.261 Point; 134 Polygon; 731 GeometryCollection |
| Feature loại khỏi nghiệp vụ do paper/layout | 504 |
| Nhãn/chữ trong model-space sau loại layout | 4.885 |
| Đối tượng đồ họa Wipeout/Leader sau loại layout | 78 |
| Polygon còn cần xem nội dung sau loại layout, chữ và Wipeout/Leader | 53 |
| Feature có ID trùng | 0 |
| Feature thiếu file nguồn, nhóm nguồn hoặc entity handle | 0 |
| Feature lặp geometry chính xác so với feature đã gặp | 8.780 |

Số lặp geometry là dấu hiệu để đối chiếu nguồn, không phải số đối tượng nghiệp vụ trùng; không dùng để tự xóa dữ liệu. Phép kiểm chỉ so sánh geometry được serialize giống nhau, chưa kiểm tra trùng topo hay tính hợp lệ PostGIS.

### Dữ liệu dùng được ngay

- Giữ toàn bộ feature và metadata có nguồn làm kho tham chiếu CAD; tách lớp bản đồ theo nguồn để tránh đếm chồng.
- Dùng đường, kênh, sông/hồ, ranh giới và nhãn làm bối cảnh tra cứu đúng bản chất của chúng.
- Dùng nhãn công trình để lập danh sách cần đối chiếu, liên kết về file/layer/entity gốc.
- Dùng các thông tin trích xuất được để kiểm thử tìm kiếm, layer, provenance và các thao tác trong không gian CAD.

### Dữ liệu cần đối chiếu trước khi tạo hồ sơ

- Cả **3 feature gắn `water_plant` đều là Point từ AcDbText/AcDbMText**. Hai nhãn nói về Hòa Khánh Tây và một nhãn nói về Đức Hòa 3; không được báo cáo là ba nhà máy đã xác minh.
- **8 feature gắn `raw_water_lake` cũng đều là nhãn chữ**; trong đó có nhãn địa danh. Không được coi là tám hồ hoặc tám khu đất.
- 134 Polygon gồm Wipeout che chữ, Leader/mũi chỉ, Trace, BlockReference và Hatch. Polygon không đồng nghĩa ranh khu đất.
- Trong số 53 polygon còn cần xem nội dung, 45 thuộc nhóm thủy lợi với entity BlockReference/Trace; 8 thuộc lớp đường nhựa. Chưa polygon nào được cuộc kiểm kê này xác nhận là ranh khu đất.
- Layer `irrigation::SoThua` có 131 Point; `irrigation::ranhlang` có 551 GeometryCollection. Đây là gợi ý để rà bản vẽ, chưa thiết lập được quan hệ số thửa ↔ ranh giới ↔ chủ sử dụng.
- Các vùng dân cư/công nghiệp có cả hình trong paper-space. Giữ làm lớp tham chiếu; không tự chuyển thành loại đất hoặc diện tích khu đất.

### Danh sách nhận diện ban đầu cần rà bản vẽ

| Tên gợi ý | Hướng phân loại sau đối chiếu | Việc còn thiếu |
| --- | --- | --- |
| Công trình nhà máy nước Đức Hòa 3 | `facility_site` | Vị trí đại diện/phạm vi công trình và nguồn đối chiếu |
| Công trình nhà máy nước Hòa Khánh Tây | `facility_site` | Hợp nhất gợi ý từ hai nhãn khi xác nhận cùng đối tượng; kiểm tra vị trí |
| Hồ nước thô 7ha Hậu Nghĩa | `water_surface_site` | Kiểm tra đối tượng thật, vị trí/phạm vi và nguồn diện tích |
| Hồ nước thô 13ha Mỹ Hạnh | `water_surface_site` | Kiểm tra đối tượng thật, vị trí/phạm vi và nguồn diện tích |

Đây là bốn tên gợi ý, không phải bốn hồ sơ đã duyệt. Không seed tự động thành dữ liệu đã xác minh. Khi có nhu cầu demo workflow trước khi đối chiếu xong, tạo bộ dữ liệu mô phỏng riêng và hiển thị nguồn “Mô phỏng”.

## 5. Nội dung cần sửa trong đề cương

| Vị trí/nội dung hiện có | Nội dung thay thế hoặc cách xử lý |
| --- | --- |
| Phạm vi quản lý đất còn trộn với hạ tầng cấp nước | Nêu rõ giới hạn khu đất/công trình trong bộ CAD, đất đai là hướng tổ chức nghiệp vụ mới; hệ thống cấp nước là nguồn kế thừa |
| “Khu đất/thửa đất - LineString” | Đổi thành hồ sơ khu đất/công trình: Point chỉ vị trí đại diện; Polygon/MultiPolygon chỉ phạm vi đã đối chiếu. Đường ranh/tim tuyến giữ làm feature tham chiếu |
| Đường kính, vật liệu, công suất, dung tích là thuộc tính chính của đất | Dùng bộ thuộc tính mục 2; chuyển thông số công trình sang metadata tham chiếu |
| Mục 1.1.3 nêu rò rỉ, vỡ ống, mất áp, nước đục | Thay bằng danh mục ghi nhận hiện trạng ở mục 3; rà cả hai lần xuất hiện của mục này |
| Mục 3.5 ghi ba nhà máy nước được tạo từ CAD | Báo cáo số hồ sơ thực sự được đối chiếu và nguồn chứng minh; hiện ba feature là nhãn chữ, không phải ba nhà máy độc lập |
| Đề tài thực tập trước bị đổi tên sang “hệ thống sử dụng đất” | Giữ đúng tên nguồn kế thừa về hệ thống cấp nước; phân biệt với tên dự án môn học mới |
| “người cập nhật/người cập nhật” | Đổi thành “người ghi nhận, người phụ trách và người thực hiện cập nhật” phù hợp từng luồng |
| ĐATN, khóa luận, chuẩn bị bảo vệ trong nội dung dự án hiện tại | Đổi theo hình thức báo cáo môn Hệ thống thông tin Tài nguyên và Môi trường; giữ thuật ngữ cũ ở phần trích dẫn/lịch sử dự án gốc nếu đúng nguồn |
| CAD SRID 0 nhưng nhánh kế thừa đã chuyển EPSG:9210 | Giữ nguyên tắc đề cương cho dự án mới: CRS_UNCONFIRMED, CAD SRID 0/GPS 4326 tách biệt; lớp WGS84 kế thừa được tách rõ là lớp tham chiếu |

### Đoạn thay cho phạm vi và nhóm đối tượng

> Đề tài tập trung quản lý hồ sơ khu đất và công trình được nhận diện, đối chiếu từ bộ dữ liệu CAD/GIS kế thừa, gồm khu đất/công trình cấp nước, khu hồ/mặt nước và khu đất/công trình hạ tầng thủy lợi. Mỗi hồ sơ có mã quản lý nội bộ, tên, loại đối tượng, hiện trạng sử dụng, trạng thái hồ sơ, geometry CAD và liên kết truy vết nguồn. Điểm CAD dùng làm vị trí đại diện khi đã được đối chiếu; phạm vi khu đất chỉ biểu diễn bằng Polygon/MultiPolygon có căn cứ từ bản vẽ hoặc hồ sơ. Các tuyến ống, tim kênh, đường giao thông, nhãn và ranh giới tham chiếu được giữ riêng, không tự chuyển thành hồ sơ thửa đất. Phạm vi nghiên cứu không bao gồm quản lý đầy đủ hồ sơ địa chính hay xác nhận quyền sử dụng đất.

### Đoạn thay cho nhóm biến động và hiện trạng

> Hệ thống hỗ trợ ghi nhận thay đổi hiện trạng sử dụng, chênh lệch ranh giới cần kiểm tra, hoạt động xây dựng/cải tạo, tác động tại khu vực quản lý, thay đổi bề mặt/cảnh quan và yêu cầu xác minh thông tin. Mỗi phiếu có mã, loại, ưu tiên, trạng thái, thời điểm, mô tả, vị trí CAD và người thực hiện; có thể liên kết tối đa một hồ sơ khu đất/công trình và bổ sung ảnh, tài liệu, GPS thực địa. Phiếu được theo dõi qua các trạng thái mới ghi nhận, đang xử lý và đã xử lý, lưu lịch sử và kết quả. Dữ liệu thử nghiệm được phân biệt với sự kiện thực tế; hoàn tất phiếu không tự thay đổi hiện trạng của hồ sơ gốc.

## 6. Điều kiện chuyển sang thiết kế database

Đầu vào đã có: phạm vi do người dùng chọn; danh mục đối tượng, thuộc tính và loại phiếu; quy tắc CAD/GPS; kiểm kê có thể chạy lại; quy tắc giữ riêng dữ liệu tham chiếu và mô phỏng.

Database đã được thiết kế trong migration 008/009 với `cad_spaces`, `gis_sources`, `import_batches`, `gis_features`, `land_objects`, `land_object_sources`, `land_changes`, hai bảng lịch sử cùng danh mục và tham chiếu người dùng. Quan hệ nguồn hỗ trợ nhiều feature cho một hồ sơ; `land_changes.land_id` tùy chọn và chỉ liên kết một hồ sơ. Có xóa mềm, lịch sử append-only, actor, CAD/GPS tách cột và kiểm tra toàn vẹn. API/RBAC và giao diện đã được nối theo [luồng nghiệp vụ](LAND_WORKFLOW.md).

Schema có thể được xây dựng với dữ liệu kiểm thử được ghi nhãn rõ. Việc công bố hồ sơ khu đất/công trình thực tế phải chờ đối chiếu ứng viên; kết quả kiểm kê hiện có **0 hồ sơ được tự động duyệt**.
