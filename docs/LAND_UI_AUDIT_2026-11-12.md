# Rà giao diện và cách sử dụng — 12/11/2026

Đã rà module khu đất/công trình ở 1366×768, 1024×768, 768×768 và 390×844: Bản đồ địa lý, nguồn CAD, danh mục hồ sơ, phiếu hiện trạng, ứng viên CAD, tra cứu không gian, báo cáo và trang hướng dẫn. Kiểm tra sáu tab hồ sơ, chín loại biểu mẫu, thao tác chạm, bàn phím và đường dẫn sang/về màn cấp nước kế thừa. Màn cấp nước kế thừa được kiểm tra đường vào/ra; đợt này không sửa lại toàn bộ module cấp nước cũ.

## Các lỗi đã sửa

| Lỗi / điểm khó sử dụng | Thay đổi |
| --- | --- |
| Đổi bản vẽ hoặc công tắc mô phỏng khi đang xem hồ sơ làm phần nội dung trống | Quay về danh mục với phạm vi mới, xóa lựa chọn cũ, đưa phân trang về đầu. |
| Phản hồi mở hồ sơ/phiếu đến trễ có thể thay màn vừa chọn | Kiểm tra thứ tự yêu cầu trước khi cập nhật; có trạng thái đang mở. Cập nhật GPS/tài liệu đến trễ cũng không ghi đè lựa chọn mới. |
| Thanh điều hướng chiếm nhiều dòng trên điện thoại | Thanh mục cuộn ngang, tự đưa mục đang xem vào vùng nhìn thấy; phạm vi dữ liệu ở hàng riêng và nút Cách sử dụng luôn nhìn thấy. |
| Bảng hồ sơ quá rộng, bộ lọc đẩy nội dung xuống xa trên điện thoại | Thẻ hồ sơ trên màn nhỏ và nút mở/thu gọn bộ lọc; giữ bảng ở màn lớn. |
| Ứng viên, danh mục hoặc báo cáo vẫn báo đang tải sau lỗi | Dừng trạng thái tải khi thất bại, thông báo đúng và cho thử lại. Lỗi sổ chi tiết không bị kết quả tổng hợp thành công xóa mất. |
| Bản đồ mô phỏng trống nhưng không nói cách tiếp tục | Thông báo chưa có GPS/tọa độ địa lý dùng được, có nút mở hồ sơ demo. Không tự gán vị trí giả. |
| Bộ chọn vị trí nháp lại hướng dẫn chọn tâm bán kính, có nút không làm gì | Hướng dẫn đúng mục đích chọn vị trí; bỏ nút lấy vùng trong bước này. |
| Xóa tọa độ dự kiến tự biến thành 0, khó nhập dấu và phần thập phân | Giữ chuỗi đang nhập, kiểm tra đủ và hữu hạn trước khi tiếp tục; không vẽ vùng thủ công sai giới hạn. |
| Tab trong bước xác nhận có thể đi vào trường đã ẩn, nền vẫn tương tác khi mở biểu mẫu | Bẫy focus chỉ gồm điều khiển đang thấy; nền `inert`, có focus tiêu đề bước, Escape/Hủy đóng đúng. |
| Menu CAD che nhiều bản đồ trên màn nhỏ, bản đồ chậm tải trông như thiếu dữ liệu | Thu gọn lớp/chú giải, hiển thị trạng thái chuẩn bị bản vẽ, nền CAD sáng và cột bản đồ rộng hơn ở 1024px. |
| Tìm nguồn đối chiếu không có kết quả nhưng vẫn hiện dữ liệu tìm cũ | Trạng thái tìm theo từ khóa, thông báo không có kết quả; giữ riêng nguồn người dùng đang chọn. |
| Chưa có GPS chỉ hiện chữ, không có đường đi tới chỗ bổ sung | Nút về Thông tin chung ngay tại trạng thái thiếu GPS. |
| Lịch sử mô tả dài bị ghi nhầm thành thay đổi vị trí, enum khó hiểu | Hiển thị nguyên mô tả; chỉ tóm tắt geometry và dịch trạng thái/danh mục. Loại phiếu trong báo cáo dùng tên tiếng Việt. |
| Người dùng chưa rõ bắt đầu từ đâu | Trang Cách sử dụng với luồng sáu bước, nút chuyển màn, demo và giải thích nguồn CAD/hồ sơ/GPS. Có [hướng dẫn riêng](LAND_USER_GUIDE.md). |

## Kết quả kiểm tra

| Nhóm | Kết quả |
| --- | --- |
| `npm run test:land-usability` — lỗi mạng/retry, điều hướng chậm, biểu mẫu, bốn kích thước, vai trò hiển thị | 24/24 |
| `npm run test:land-ui` — tạo/sửa/duyệt hồ sơ, nguồn, tài liệu, GPS, phiếu, 409, CSV/in | 43/43 |
| `npm run test:land-geographic` — nền, marker/thẻ, lớp/tìm kiếm, mobile/chạm/toàn màn hình | 20/20 |
| `npm run test:land-map` — bản vẽ đã nhập ở ba không gian CAD | 13/13 |
| `npm --prefix backend test` | 100/100 |
| Frontend build, lint, `git diff --check` | Đạt |

Kiểm tra lưu dữ liệu sử dụng database tạm `land_workflow_test` ở localhost, tách khỏi database đang dùng. Bộ usability dùng hồ sơ mô phỏng hiện có, không tạo hồ sơ thật; lỗi mạng và profile vai trò UI được mô phỏng có kiểm soát. Kiểm tra vai trò hiển thị không thay thế kiểm tra xác thực/phân quyền API (bộ API JWT/PostGIS đã có trong dự án). Tile bên ngoài được stub khi chạy kiểm tra tự động lặp lại. Đây là kiểm tra Chromium và mô phỏng thao tác chạm, không phải nghiệm thu mọi thiết bị GPS hoặc mọi trình duyệt.
