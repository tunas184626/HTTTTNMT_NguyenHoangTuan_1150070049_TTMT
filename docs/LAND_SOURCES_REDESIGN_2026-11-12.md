# Thiết kế lại Nguồn CAD — 12/11/2026

## Giao diện và thao tác

- Bản vẽ làm trung tâm; danh sách bên trái có thể thu gọn. Chi tiết bên phải chỉ hiện khi chọn nguồn, thay cho cột rỗng chiếm chỗ.
- Tìm tên/mã/lớp bằng Enter hoặc mũi tên. Danh sách 50 dòng/trang, có biểu tượng hình học, dòng đang chọn và tổng kết quả. Tên tự sinh theo mẫu `lớp + mã nguồn` bỏ phần lớp lặp trên giao diện; dữ liệu và tên truy cập vẫn giữ nguyên.
- Chọn một nét trên bản vẽ mở đúng nguồn, giữ từ khóa và trang danh sách đang duyệt. Nguồn ngoài trang hiện tại vẫn được chọn, làm nổi bật và đưa vào vùng nhìn.
- Lớp bản vẽ, bật/tắt CAD và chú giải nằm trong bảng thu gọn. Nút ngôi nhà xem toàn bộ lớp đang chọn; tìm kiếm/phân trang chỉ lọc danh sách. Bản vẽ hiển thị đầy đủ dữ liệu model hợp lệ, không phụ thuộc 50 dòng của danh sách.
- Chi tiết giữ tên/file/lớp và một ghi chú cần đối chiếu. Truy nguồn chứa mã có nút sao chép, định danh, file nhập, thực thể và tọa độ gốc. Với đường/vùng, cặp tọa độ được ghi rõ là điểm đầu hình học.
- Hồ sơ đã liên kết có đường mở trực tiếp. Lập hồ sơ nháp là hành động chính của quản lý/admin; tạo & đối chiếu dành cho admin. Tạo phiếu theo vị trí CAD nằm trong Thao tác khác; nhân viên xử lý thấy nút Ghi nhận hiện trạng trực tiếp.
- Điện thoại/tablet hẹp dùng hai nút Danh sách/Chi tiết mở bảng nổi. Nội dung cuộn riêng, hành động nằm cuối bảng. Xem bản vẽ giữ lựa chọn; đóng chi tiết bỏ chọn và trả focus về danh sách/nút điều hướng. Màn ngang thấp có thể cuộn đến thanh thao tác và mở bảng gần đầy màn hình.

## Sửa lỗi kèm theo

- Đổi bản vẽ hoặc công tắc mô phỏng xóa từ khóa nguồn cũ, tránh danh sách trống vì mã thuộc phạm vi khác.
- Tìm kiếm/phân trang trên điện thoại giữ bảng danh sách mở khi lựa chọn cũ bị xóa.
- Thu danh sách thực sự mở rộng bản vẽ, không để cột chi tiết tạo thêm cột ngầm.
- Camera cập nhật kích thước Leaflet trước khi fit nguồn, tránh dùng chiều rộng cũ khi cột chi tiết vừa xuất hiện. Nút Hiện trên bản vẽ có thể tập trung lại cùng một nguồn.
- Lỗi danh sách và lỗi bản vẽ có nút thử lại riêng. Lỗi bản vẽ gắn với yêu cầu hiện tại, không giữ lỗi của lớp cũ trong lúc tải lớp mới.
- Tooltip đóng khi chọn nguồn và không bật tooltip chạm trong bố cục mới.

## Phạm vi dữ liệu

Không sửa database, API, quy tắc quyền hoặc dữ liệu CAD/GPS. CAD gốc giữ SRID 0; không suy ra quyền sở hữu, diện tích hay ranh pháp lý từ nét CAD. Màu nét chỉ gợi ý theo tên lớp.

API bản vẽ đã kiểm tra đủ 8.314 đối tượng BIWASE, 4.251 thủy lợi và 8.105 công trình chính; dữ liệu mô phỏng vẫn tách riêng. Bộ lọc lớp chỉ tác động bản vẽ; giao diện ghi rõ điều này.

## File và xác minh

- Mới: `src/components/land/LandSources.tsx`, `land-sources.css`.
- Tích hợp: nhánh features trong `LandWorkspace.tsx`. Nhánh phiếu và các dialog dùng chung giữ nguyên.
- `LandCadMap.tsx` / `LandCadContext.tsx`: bố cục điều khiển mới bật riêng qua `workspaceControls`; các nơi dùng CAD khác giữ bộ điều khiển hiện có.
- `npm run build`, `npm run lint`, `git diff --check`: đạt.
- `npm run test:land-sources`: 17 kiểm tra chỉ đọc, gồm tìm kiếm, sao chép mã thật, lớp, lỗi/thử lại, hồ sơ liên kết, hủy dialog, quyền UI và desktop/mobile/màn ngang. Vai trò manager/technician dùng phản hồi catalog chặn trong trình duyệt, không đổi tài khoản hoặc DB.
- `npm run test:land-map`: 13 kiểm tra API, canvas vẽ đủ dữ liệu, chọn nét ngoài trang, giữ danh sách, chuyển bản vẽ/mô phỏng và mobile.
- `npm run test:land-usability`: 24 kiểm tra toàn module, gồm 1366/1024/768/390 px và các dialog trên điện thoại.
- `scripts/check-land-ui.mjs`: 43 kiểm tra luồng hoàn chỉnh trên DB tạm `land_workflow_test`, gồm lập/duyệt hồ sơ, phiếu, GPS, tài liệu, báo cáo và tra cứu. Không ghi dữ liệu test vào DB chính.
- Đã xem ảnh dữ liệu CAD thật và mô phỏng ở desktop/mobile; ảnh QA trong `output/source-redesign/` (Git bỏ qua).

Mở `http://127.0.0.1:5174/` → 1. Nguồn CAD. Hướng dẫn thao tác cập nhật tại `LAND_USER_GUIDE.md`.
