# Thiết kế lại Phiếu hiện trạng — 12/11/2026

## Bố cục và thao tác

- Thay ba cột danh sách/bản đồ/chi tiết bằng danh sách và vùng đọc phiếu rộng. Không tải bản đồ thường trực khi mới vào.
- Tìm mã/tiêu đề bằng Enter/mũi tên; trạng thái lọc bằng một lần bấm. Danh sách có mã, ngày ghi nhận, tiêu đề, trạng thái, ưu tiên và người phụ trách; 50 phiếu/trang. Ngày trên dòng là thời điểm ghi nhận, không suy diễn từ ngày cập nhật.
- Chi tiết có bốn tab Tổng quan, Vị trí, Tài liệu và Lịch sử. Hồ sơ liên quan mở trực tiếp từ Tổng quan. Nội dung và kết quả xuống dòng đầy đủ; không đưa ngày cập nhật không có trong hợp đồng API lên giao diện.
- Phân công và Bắt đầu xử lý/Hoàn tất xử lý/Mở lại phiếu nằm trên đầu chi tiết, tùy quyền và trạng thái. Menu ⋯ chứa sửa/xóa phiếu. Menu Ghi nhận phân biệt từ hồ sơ khu đất và theo vị trí CAD chưa liên kết.
- CAD/GPS nằm trong Vị trí, lấy GPS chỉ khi người dùng chủ động bấm. Tài liệu tải khi được mở lần đầu. Các tab đã mở được giữ trong DOM để không mất tệp đang chọn hoặc GPS chưa lưu khi chuyển tab; làm mới cùng phiếu giữ các bản nháp này và tạm khóa tương tác tới khi có dữ liệu mới.
- Lịch sử mới nhất ở đầu, có chuyển trạng thái, người/thời điểm/ghi chú và phần trước-sau mở rộng. Loại ghi nhận và các mốc thời gian được trình bày bằng nhãn dễ đọc.
- Trên điện thoại/tablet hẹp, phiếu chiếm vùng đọc riêng; Danh sách quay về dòng đang chọn và giữ ngữ cảnh danh sách. Màn ngang thấp cuộn được toàn bộ chi tiết. Tab hỗ trợ mũi tên/Home/End; hủy dialog/đóng menu trả focus về nút phù hợp.

## Tính đúng và xử lý lỗi

Không sửa database, API, tọa độ hoặc quyền nghiệp vụ. Các dialog tiếp tục dùng luồng/kiểm tra phiên bản hiện có.

Chi tiết lấy lại bản ghi từ server trước khi bật thao tác sửa. Yêu cầu chi tiết muộn không thay lựa chọn/điều hướng mới hơn. Lịch sử có trạng thái tải/lỗi/thử lại riêng; lỗi lịch sử sau một lần lưu thành công không được báo thành lỗi lưu. Lần tải lịch sử cũ không ghi đè lần mới hơn.

Tìm kiếm và trạng thái đang lọc được giữ khi sửa/phân công/chuyển trạng thái. Khi phiếu vừa cập nhật ra khỏi điều kiện, chi tiết vẫn mở và danh sách ghi rõ tình trạng này. Lập phiếu mới đặt lại tìm kiếm/trạng thái; xóa mềm chuyển sang phạm vi Đã xóa. Trang vượt giới hạn sau khi kết quả giảm tự quay về trang hợp lệ.

Phiếu đã xóa chỉ xem nội dung/lịch sử và tải bằng chứng theo quyền, không bật sửa/phân công/GPS/gỡ tệp. CAD gốc và GPS giữ riêng; không tự lấy GPS hoặc thay vị trí CAD bằng tọa độ giả.

## File và kiểm tra

- Mới: `src/components/land/LandChanges.tsx`, `land-changes.css`.
- `LandWorkspace.tsx`: bỏ nhánh giao diện ba cột cũ, tích hợp danh sách/chi tiết mới, trạng thái tải/lỗi chi tiết và lịch sử độc lập, giữ bộ lọc sau cập nhật.
- `LandHistoryTimeline.tsx`: dùng lại timeline, thêm cách gọi phiếu, nhãn loại ghi nhận và thời gian. Mặc định cho hồ sơ giữ nguyên.
- Hướng dẫn và bàn giao cập nhật trong `LAND_USER_GUIDE.md`, `LAND_UI_DESIGN_HANDOFF.md`. Không thêm màn hoặc loại modal; bốn tab là nội dung panel S05.
- `npm run build`, `npm run lint`, `git diff --check`: đạt.
- `npm run test:land-changes`: 20 kiểm tra chỉ đọc với phiếu mô phỏng và API thật, bao gồm bộ lọc, bản đồ, trạng thái tải, thử lại, file/GPS chưa lưu, bàn phím, mobile/ngang và phản hồi muộn. Phân trang 101 dòng/thu hẹp kết quả và quyền/phân công dùng phản hồi giả trong trình duyệt; không đổi tài khoản hoặc ghi DB chính.
- `npm run test:land-usability`: 24 kiểm tra toàn module và dialog trên điện thoại.
- `scripts/check-land-ui.mjs`: 43 kiểm tra trên DB tạm `land_workflow_test`, gồm upload/download/gỡ tệp, lỗi lịch sử riêng sau upload thành công và thử lại, phân công/chuyển trạng thái giữ bộ lọc, lịch sử, liên kết hồ sơ/phiếu, xung đột 409 giữ nội dung, GPS, tra cứu, báo cáo và xóa mềm. DB chính không dùng chạy các thao tác ghi test.
- Đã xem ảnh Tổng quan/Vị trí/Tài liệu/Lịch sử desktop và danh sách/chi tiết mobile; ảnh QA trong `output/changes-redesign/` (Git bỏ qua).

Mở `http://127.0.0.1:5174/` → 3. Phiếu hiện trạng. Nội dung trong Word đề cương không bị thay đổi trong đợt UI này.
