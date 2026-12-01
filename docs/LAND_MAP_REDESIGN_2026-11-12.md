# Thiết kế lại bản đồ địa lý — 12/11/2026

Màn bản đồ dùng bố cục phủ toàn vùng làm việc, với bảng điều khiển nổi và một thẻ đối tượng duy nhất. Không thay API, dữ liệu nguồn, geometry hoặc workflow hồ sơ.

## Cách thao tác

- **Tìm kiếm:** nhập tên/mã/lớp, có thể gõ không dấu. Nếu chỉ có một kết quả, Enter mở thẻ và tập trung bản đồ.
- **Khám phá:** ưu tiên hồ sơ/phiếu và các nhãn công trình, hồ có tên nhận diện. **Xem tất cả … đối tượng** mở đầy đủ danh sách theo lớp/bộ lọc; các nét trên bản đồ không bị ẩn chỉ vì danh sách đang xem gợi ý.
- **Lớp dữ liệu:** chọn bản vẽ, bật/tắt nhóm, chỉnh độ đậm nét CAD, bật/tắt tên địa danh khi xem vệ tinh. Khôi phục mặc định trả lại các lớp, độ đậm và nhãn mặc định.
- **Chọn đối tượng:** bấm marker, nét hoặc kết quả. Một thẻ duy nhất hiện thông tin; **Thông tin nguồn** mở các chi tiết phụ. Nút mở hồ sơ/nguồn CAD/lập nháp nằm ở đáy bảng. **Quay lại kết quả** trở về danh sách.
- **Nền và công cụ:** nút đường phố/vệ tinh, phóng to/thu nhỏ, xem toàn vùng và toàn màn hình đặt riêng trên bản đồ. Có thể thu gọn bảng desktop để xem rộng hơn.
- **Điện thoại:** ô tìm ở trên; **Khám phá / Lớp dữ liệu** ở thanh dưới mở bảng từ cạnh dưới. Bảng đóng bằng mũi tên hoặc X. Không cần cuộn trang xuống một sidebar nằm ngoài bản đồ. Hành động của đối tượng luôn ở đáy bảng.

Nhãn CAD tham chiếu và GPS đã lưu vẫn được phân biệt. Nội dung cảnh báo dài được gom vào phần thông tin thay vì lặp ở popup và sidebar. Không còn popup nội dung trùng với thẻ; tooltip chỉ hỗ trợ hover trên thiết bị dùng con trỏ và được đóng khi chọn.

## Thành phần thay đổi

- `src/components/land/LandGeographic.tsx`: khung bản đồ, tìm, bảng hai tab, danh sách, thẻ, camera và công cụ.
- `src/components/land/land-geographic.css`: bố cục, khoảng cách, trạng thái, marker và responsive riêng cho màn này.
- `src/components/land/LandBasemap.tsx`: tùy chọn nhãn vệ tinh; trạng thái lỗi tách theo nền để phản hồi cũ không ảnh hưởng nền mới. Mặc định của các bản đồ GPS khác được giữ.
- `scripts/check-land-geographic.mjs`, `scripts/check-land-ui.mjs`: kiểm tra hành vi thẻ mới, không phụ thuộc popup cũ hoặc số hồ sơ cố định.

## Kiểm tra

| Nhóm | Kết quả |
| --- | --- |
| Bản đồ địa lý, gồm thu gọn bảng, danh sách đầy đủ, tìm không dấu, nhãn, lỗi nền/fallback, mobile/chạm | 24/24 |
| Luồng nghiệp vụ UI đầy đủ, gồm GPS trên bản đồ → mở hồ sơ và lập nháp | 43/43 |
| Usability/lỗi mạng/điều hướng/vai trò/biểu mẫu ở bốn kích thước | 24/24 |
| Frontend build/lint và `git diff --check` | Đạt |

Đã xem ảnh nền vệ tinh thật ở desktop, tablet và mobile, gồm danh sách, lớp và thẻ đã chọn. Kiểm tra tự động dùng tile stub để không quét dịch vụ công cộng. Kiểm tra ghi dữ liệu chạy trong database tạm `land_workflow_test`; không tạo hoặc sửa hồ sơ trong database đang dùng.
