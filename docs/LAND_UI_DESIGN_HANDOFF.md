# Danh mục UI để bàn giao thiết kế lại

Đối chiếu code ngày 12/11/2026. Phạm vi: **module khu đất/công trình đang phát triển**. Màn cấp nước kế thừa tại `#cap-nuoc` là phạm vi riêng, không tính vào số dưới đây.

**Cập nhật S01:** [bản đồ địa lý đã được thiết kế lại](LAND_MAP_REDESIGN_2026-11-12.md) thành bảng Khám phá/Lớp dữ liệu nổi và một thẻ chi tiết, bỏ popup nội dung trùng. Số trang/modal không thay đổi.

**Cập nhật S02:** [tổng quan & báo cáo đã được thiết kế lại](LAND_ANALYTICS_REDESIGN_2026-11-12.md): bốn số liệu chính, kỳ nhanh, bộ lọc thu gọn, hai góc biểu đồ, chất lượng hồ sơ và bảng/thẻ phiếu. Số trang/modal không thay đổi.

**Cập nhật S03:** [Nguồn CAD đã được thiết kế lại](LAND_SOURCES_REDESIGN_2026-11-12.md): danh sách thu gọn, bản vẽ trung tâm, chi tiết chỉ hiện khi chọn và bảng nổi trên mobile. Số trang/modal không thay đổi.

**Cập nhật S04:** [Danh mục hồ sơ đã được thiết kế lại](LAND_REGISTRY_REDESIGN_2026-11-12.md): tìm kiếm luôn hiện, trạng thái lọc nhanh, bộ lọc thu gọn, bảng/thẻ hồ sơ và bản đồ có danh sách đi kèm. Số trang/modal không thay đổi.

**Cập nhật S05:** [Phiếu hiện trạng đã được thiết kế lại](LAND_CHANGES_REDESIGN_2026-11-12.md): danh sách và chi tiết, bốn tab Tổng quan/Vị trí/Tài liệu/Lịch sử, hành động theo trạng thái và giao diện đọc riêng trên điện thoại. Số màn/modal không thay đổi. Cách đếm frame cơ bản bên dưới vẫn coi S05 là một màn; nếu vẽ riêng cả bốn nội dung panel thì thêm ba biến thể S05.

## Cách đếm

| Hạng mục | Số lượng | Ghi chú |
| --- | ---: | --- |
| Màn trong thanh điều hướng | 8 | Gồm cả Cách sử dụng |
| Trang chi tiết hồ sơ | 1 | Mở từ danh mục, bản đồ, ứng viên hoặc phiếu; có URL `#ho-so/:id` |
| Tổng màn nghiệp vụ | **9** | 8 màn điều hướng + 1 chi tiết |
| Tab trong chi tiết hồ sơ | **6** | Là nội dung của một trang, không phải thêm 6 trang độc lập |
| Loại modal nghiệp vụ | **9** | Dùng chung một vỏ dialog; nội dung khác nhau |
| Bước của modal lập nháp | **3** | Nằm trong một modal, không tính thành 3 loại modal |
| Màn đăng nhập | **1** | Ngoài 9 màn nghiệp vụ; hiện khi bật xác thực |

Nếu tính từng nội dung cần vẽ thành một frame thiết kế: **14 frame trang** = 8 màn điều hướng + 6 nội dung tab hồ sơ; **11 frame modal** = 8 modal còn lại + 3 bước lập nháp. Tổng **25 frame nghiệp vụ cơ bản**, hoặc **26 khi có đăng nhập**, trước các biến thể và trạng thái. Đây không phải 26 trang độc lập trong ứng dụng.

## Màn hình

| ID | Màn | Nội dung và hành động cần giữ | Nguồn code |
| --- | --- | --- | --- |
| S01 | Bản đồ địa lý | Đường phố/vệ tinh, chọn nguồn, tìm tên/mã, bật/tắt lớp, chú giải, độ đậm CAD, toàn vùng, toàn màn hình, danh sách, thẻ duy nhất và mở nguồn/hồ sơ/phiếu/lập nháp | `src/components/land/LandGeographic.tsx` |
| S02 | Tổng quan & báo cáo | Chọn bản vẽ, kỳ ngày, loại/trạng thái/ưu tiên/từ khóa; thống kê, biểu đồ, chất lượng dữ liệu, sổ chi tiết, phân trang, CSV và bản in | `src/components/land/LandAnalytics.tsx` |
| S03 | Nguồn CAD | Danh sách thu gọn/tìm kiếm/phân trang, bản vẽ đầy đủ, lớp/chú giải, chi tiết nguồn, truy nguồn/sao chép mã, hồ sơ liên kết, lập nháp, tạo/đối chiếu và phiếu theo vị trí; mobile dùng bảng nổi | `LandSources.tsx`, `LandWorkspace.tsx`, `LandCadMap.tsx`, `LandCadContext.tsx` |
| S04 | Danh mục hồ sơ khu đất | Tìm kiếm, tab trạng thái, bộ lọc thu gọn/nhãn điều kiện, sắp xếp, bảng desktop/thẻ tablet/mobile, bản đồ CAD có danh sách đi kèm, CSV, phân trang, hồ sơ đã xóa cho admin và nút lập hồ sơ | `src/components/land/LandRegistry.tsx`, `land-registry.css` |
| S05 | Phiếu hiện trạng | Tìm/lọc trạng thái/phân trang, danh sách và chi tiết bốn tab, hồ sơ liên quan, CAD/GPS, ảnh/PDF, lịch sử/trước-sau, phân công/chuyển trạng thái/menu sửa-xóa, hai cách lập phiếu, mobile quay về danh sách | `LandChanges.tsx`, `land-changes.css`, `LandWorkspace.tsx` |
| S06 | Ứng viên từ CAD | Tìm, lọc nguồn/nhóm, thẻ ứng viên, bằng chứng nguồn, hồ sơ đã liên kết, xem bản vẽ và lập nháp | `src/components/land/LandCandidates.tsx` |
| S07 | Tra cứu không gian | Nhóm nguồn/hồ sơ/phiếu, ba cách tra cứu, chọn vùng/tâm trên map, tọa độ thủ công, kết quả/khoảng cách/phân trang và mở chi tiết | `src/components/land/LandSpatial.tsx` |
| S08 | Cách sử dụng | Luồng sáu bước, nút đi tới các màn, mở hồ sơ mô phỏng, phân biệt CAD/GPS/hồ sơ, quyền tài khoản và giải thích dữ liệu trống | `src/components/land/LandHelp.tsx` |
| S09 | Chi tiết hồ sơ khu đất | Header mã/tên/loại/trạng thái, thông tin tóm tắt, sáu tab bên dưới, quay về danh mục, sửa/đối chiếu/tạo phiếu/xóa theo quyền | `src/components/land/LandDossier.tsx` |
| A01 | Đăng nhập | Email, mật khẩu, đang gửi, lỗi thông tin, lỗi kết nối; tài khoản được cấp sẵn | `src/components/auth/LoginPage.tsx` |

Các đường dẫn tên file rút gọn trong bảng đều nằm trong `src/components/land/`.

## Sáu tab của S09

| ID | Tab | Nội dung |
| --- | --- | --- |
| D01 | Thông tin chung | Thông tin quản lý, địa chỉ/địa danh/đơn vị, diện tích có nguồn, trạng thái đối chiếu, người/thời điểm/căn cứ và GPS |
| D02 | Vị trí và phạm vi | Chuyển CAD/GPS, vị trí đại diện hoặc phạm vi, trạng thái chưa có GPS và đường về nơi bổ sung |
| D03 | Nguồn đối chiếu | File gốc/file nhập, lớp, loại hình học, vai trò nguồn, đã/chưa đối chiếu, mã nguồn và mở bản vẽ |
| D04 | Phiếu hiện trạng | Các lần ghi nhận liên quan, trạng thái/người/thời điểm/kết quả, mở phiếu, tạo phiếu và phân trang |
| D05 | Tài liệu hồ sơ | Danh sách ảnh/PDF, tải xuống, chọn/tải tệp, giới hạn dung lượng/số tệp, gỡ có lý do và lỗi |
| D06 | Lịch sử cập nhật | Timeline, người/thời điểm/ghi chú, mở phần so sánh trước/sau; đọc được mô tả dài và danh mục tiếng Việt |

## Chín loại modal

Được khai báo trong union `Modal` và render trong `src/components/land/LandWorkspace.tsx`.

| ID | Modal | Key | Nội dung chính / biến thể |
| --- | --- | --- | --- |
| M01 | Lập hồ sơ nháp từ CAD | `createObject` | Wizard 3 bước: chọn nguồn/vị trí → thông tin hồ sơ → kiểm tra/lưu. Manager/admin. |
| M02 | Tạo hồ sơ từ feature CAD | `promote` | Tạo và đối chiếu ngay từ nguồn; thông tin hồ sơ, cách xác định vị trí/phạm vi, X/Y, căn cứ và xác nhận. Chỉ admin. Khác M01 lưu nháp. |
| M03 | Sửa hồ sơ khu đất/công trình | `editObject` | Tên, loại, hiện trạng, mô tả, địa chỉ, địa danh, đơn vị, diện tích/nguồn/ngày và trạng thái. Manager/admin. |
| M04 | Đối chiếu và duyệt hồ sơ | `review` | Nguồn đã liên kết/tìm nguồn khác, cách xác định vị trí, X/Y, căn cứ, xác nhận; giữ mã hồ sơ hiện có. Admin, cần phân loại trước. |
| M05 | Ghi nhận hiện trạng | `createChange` | Tiêu đề, loại, ưu tiên, nội dung, thời điểm. Hai biến thể: từ hồ sơ đã liên kết hoặc theo vị trí CAD chưa liên kết; trường hợp sau có X/Y. |
| M06 | Sửa phiếu hiện trạng | `editChange` | Tiêu đề/nội dung; loại và ưu tiên theo quyền. Trạng thái/người được phân công ảnh hưởng khả năng sửa. |
| M07 | Phân công xử lý | `assign` | Người phụ trách và ghi chú. Manager/admin. |
| M08 | Chuyển trạng thái | `status` | Trạng thái tiếp theo + ghi chú bắt đầu / kết quả hoàn tất / lý do mở lại. Một loại modal với các trạng thái nội dung khác nhau. |
| M09 | Xóa hồ sơ hoặc phiếu | `delete` | Xác nhận xóa mềm và lý do. Một loại modal dùng cho hai đối tượng. Chỉ admin. |

### Ba frame của M01

| Frame | Nội dung |
| --- | --- |
| M01-1 | Nguồn đang chọn, cảnh báo nhãn chữ, bản đồ CAD chọn điểm, X/Y có thể nhập, checkbox xác nhận, Hủy/Tiếp tục |
| M01-2 | Tên, loại, hiện trạng, mô tả, địa chỉ/địa danh/đơn vị, diện tích có nguồn, Bước trước/Tiếp tục |
| M01-3 | Tóm tắt tên/loại/vị trí/nguồn, thông báo lưu nháp, Bước trước/Lưu hồ sơ nháp |

Tất cả modal cần có lỗi theo trường, lỗi máy chủ, đang lưu/vô hiệu hóa, xung đột phiên bản 409 và tải lại giữ nội dung. Giữ focus trong dialog, không cho tương tác nền, Escape/Hủy không lưu và không tự submit khi chuyển bước.

## Biến thể và thành phần không tính thành trang/modal mới

| Thành phần | Biến thể cần thể hiện |
| --- | --- |
| Khung ứng dụng | Desktop/tablet/mobile, mục đang chọn, tài khoản/vai trò, bản vẽ, dữ liệu thật/mô phỏng |
| Bản đồ địa lý | Đường phố/vệ tinh, các lớp, popup/thẻ, tìm không có kết quả, thiếu tọa độ/GPS, lỗi nền/lỗi dữ liệu |
| Chi tiết nguồn CAD | Panel trong S03, có thông tin truy nguồn; không phải modal |
| Chi tiết phiếu | Panel trong S05, có tài liệu/GPS/timeline; không phải modal |
| Danh mục | Bảng/thẻ/bản đồ, bộ lọc mở/đóng, trang đầu/giữa/cuối, rỗng, đã xóa |
| Tra cứu | CAD bbox, GPS radius, GPS bbox; đang vẽ/chọn góc thứ nhất/chọn tâm; kết quả/không có kết quả |
| GPS | Chưa có, đang xin vị trí, bị từ chối, timeout, xem trước chưa lưu, đang lưu, đã lưu, bỏ GPS có lý do |
| Tài liệu | Chưa có, tải danh sách, chọn tệp, tải lên, tải xuống, quá dung lượng/số lượng, loại tệp sai, gỡ cần lý do |
| Hồ sơ | Nháp, chờ đối chiếu, đã đối chiếu, ngừng theo dõi, chờ phân loại, đã xóa mềm |
| Phiếu | Mới, chưa phân công, đang xử lý, đã xử lý, mở lại, đã xóa mềm |
| Phân quyền | Admin, manager, technician; ẩn/vô hiệu hóa nút phù hợp |
| Toàn ứng dụng | Loading, rỗng, lỗi mạng/retry, không có quyền, phiên đăng nhập đang kiểm tra |
| Bản in báo cáo | Layout in/PDF, khác layout màn hình; hộp thoại in do trình duyệt cung cấp |

Hộp thoại chọn file, xin quyền vị trí và in là UI hệ thống/trình duyệt, **không** nằm trong 9 modal tự xây. Popup Leaflet, bộ lọc thu gọn và chế độ toàn màn hình cũng không phải modal nghiệp vụ.

## Yêu cầu bàn giao cho người thiết kế

- Vẽ đủ S01–S09, A01, D01–D06 và M01–M09; M01 có ba bước. Có thể dùng component/variant để tránh vẽ lặp khung giống nhau.
- Giữ các hành động, dữ liệu hiển thị, phân quyền và workflow hiện tại. Chưa thay API/schema hay bỏ trường nghiệp vụ khi chỉ thiết kế lại UI.
- Không biến nhãn/nét CAD thành khu đất đã xác minh; không biến CAD chuyển đổi thành GPS thực địa. Hiển thị rõ dữ liệu mô phỏng.
- Kiểm tra ít nhất các bề rộng 1366, 1024, 768 và 390px. Ưu tiên đủ không gian cho bản đồ; tránh menu/phần lọc che hết nội dung trên điện thoại.
- Thể hiện đủ loading/empty/error/success/disabled và trạng thái 409. Không chỉ thiết kế bộ dữ liệu đẹp, đầy đủ.
- Chọn tệp, tải tài liệu và GPS vẫn nằm trong panel/tab hiện tại; nếu đề xuất đổi sang drawer/modal phải ghi rõ đó là thay đổi thiết kế, không nhầm với kiểm kê hiện trạng.

## Prompt có thể gửi kèm

> Thiết kế lại giao diện WebGIS quản lý khu đất/công trình theo danh mục trong file này. Phạm vi có 9 màn nghiệp vụ, 1 đăng nhập, 6 tab chi tiết hồ sơ và 9 loại modal; modal lập nháp có 3 bước. Ưu tiên trải nghiệm bản đồ và quản lý hồ sơ, bố cục rõ ràng trên desktop/mobile. Giữ API, trường dữ liệu, phân quyền, luồng lưu/duyệt/xử lý phiếu và nguồn dữ liệu hiện có. Không tự thêm nghiệp vụ địa chính chưa có dữ liệu. Bàn giao danh sách frame/component/variant và các trạng thái loading, rỗng, lỗi, đang lưu, không có quyền, xung đột 409; phân biệt CAD tham chiếu với GPS đã lưu và dữ liệu mô phỏng. Chưa triển khai thay logic backend trong bước thiết kế UI.

Tài liệu đi cùng: [cách sử dụng](LAND_USER_GUIDE.md), [kết quả rà giao diện](LAND_UI_AUDIT_2026-11-12.md), [bản đồ địa lý](LAND_GEOGRAPHIC_MAP.md).
