# Thiết kế lại Danh mục hồ sơ khu đất — 12/11/2026

## Bố cục và thao tác

- Tìm tên/mã luôn hiện, Enter hoặc mũi tên để tìm; dấu × xóa riêng từ khóa. Các tab trạng thái lọc ngay, không thêm số đếm giả theo từng tab.
- Sắp xếp, Bộ lọc và chuyển danh sách/bản đồ nằm cùng thanh công cụ. Bộ lọc chi tiết mặc định đóng trên cả desktop/mobile; thay đổi chỉ có hiệu lực khi áp dụng. Đóng/Escape bỏ bản nháp; nhãn điều kiện cho phép bỏ riêng từng điều kiện.
- Bảng desktop ưu tiên mã/tên, phân loại, đơn vị/địa chỉ, diện tích hồ sơ, trạng thái/vị trí và ngày cập nhật. Tên/mã và nút mũi tên đều mở hồ sơ. Tablet/điện thoại dùng thẻ, không cần kéo ngang bảng.
- Trạng thái dùng nhãn màu; thông tin thiếu được rút gọn. Diện tích lấy từ tài liệu, không tính từ CAD. Phạm vi CAD và GPS được phân biệt, không gắn ý nghĩa ranh pháp lý cho polygon nguồn.
- Chế độ bản đồ có danh sách hồ sơ đi kèm; màn hẹp đặt danh sách dưới bản vẽ. Bản đồ hiện tối đa 20 hồ sơ của trang đang xem, trên nền CAD đầy đủ. Đổi cách xem không gọi lại API danh sách. Mở hồ sơ và quay về giữ điều kiện, thứ tự, trang và cách xem.
- Nút Lập hồ sơ đi tới ứng viên nguồn, dùng lại luồng lập nháp. Xuất CSV lấy toàn bộ kết quả và thứ tự theo điều kiện đã áp dụng, không giới hạn trang đang xem.
- Quản trị viên có phạm vi hồ sơ đã xóa mềm và đường quay về hồ sơ hiện có. Nút lập và điều khiển hồ sơ đã xóa theo quyền hiện có.

## Tính đúng và xử lý lỗi

Không thêm bảng, migration, API hoặc hồ sơ vào dữ liệu chính. Giữ hợp đồng `RegistryState` với workspace và các điều kiện lọc server đang hỗ trợ.

Kết quả và lỗi danh sách gắn với khóa yêu cầu; hủy yêu cầu cũ khi điều kiện thay đổi. Lỗi CSV riêng với lỗi tải danh sách, nên một lần tải thành công không che lỗi xuất. Trong lúc tải/lỗi không đưa số 0 thay cho tổng chưa biết; CSV không lấy dữ liệu cũ khi danh sách chưa sẵn sàng.

Khi tập kết quả giảm khiến trang hiện tại vượt giới hạn, danh mục tự tải trang còn hợp lệ. Giá trị mặc định chỉ được lược bỏ theo từng trường, không bỏ nhầm từ khóa hoặc tên đơn vị như `all`/`active`.

Điều khiển CAD gọn được dùng chung qua `workspaceControls`, CSS tách vào `land-cad-controls.css`. Nguồn CAD giữ giao diện đã thiết kế lại; những nơi dùng bản đồ mặc định khác giữ điều khiển cũ.

## File và xác minh

- `src/components/land/LandRegistry.tsx`, `land-registry.css`.
- Điều khiển dùng chung: `LandCadMap.tsx`, `LandCadContext.tsx`, `land-cad-controls.css`; cập nhật tên prop trong `LandSources.tsx` và tách CSS tương ứng khỏi `land-sources.css`.
- Hướng dẫn: `LAND_USER_GUIDE.md`, danh mục bàn giao: `LAND_UI_DESIGN_HANDOFF.md`.
- `npm run build`, `npm run lint`, `git diff --check`: đạt.
- `npm run test:land-registry`: 18 kiểm tra chỉ đọc với hồ sơ mô phỏng có sẵn, API/CSV thật, lọc/sắp xếp, quay về hồ sơ, bản đồ, lỗi/thử lại và giao diện 1366/1100/1024/768/390/360 px. Phân trang 41 dòng/thu hẹp tập kết quả và vai trò UI dùng phản hồi chặn trong trình duyệt; không đổi tài khoản hoặc ghi DB.
- `npm run test:land-usability`: 24 kiểm tra toàn module, gồm các màn và dialog trên điện thoại.
- `npm run test:land-map`: 13 kiểm tra dữ liệu CAD đầy đủ/canvas/chọn nguồn/phân trang/chuyển phạm vi, gồm bản đồ hồ sơ khi danh mục trống.
- `scripts/check-land-ui.mjs`: 43 kiểm tra luồng nghiệp vụ trên DB tạm `land_workflow_test`, gồm lọc danh mục, CSV thật, mở/quay về giữ bộ lọc. DB chính không dùng để chạy các thao tác ghi test.
- Đã xem ảnh desktop, mobile, bộ lọc và bản đồ; ảnh QA trong `output/registry-redesign/` (Git bỏ qua).

Xem tại `http://127.0.0.1:5174/` → 2. Hồ sơ khu đất.
