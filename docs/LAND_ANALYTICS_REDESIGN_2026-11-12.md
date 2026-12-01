# Thiết kế lại Tổng quan & báo cáo — 12/11/2026

## Giao diện và thao tác

- Bốn số liệu chính: hồ sơ khu đất, phiếu trong kỳ, chưa phân công và tỷ lệ hoàn tất. Mỗi ô chỉ có một ghi chú cần thiết.
- Chọn kỳ nhanh Tháng này, 7 ngày, 30 ngày hoặc Tất cả. Ô lịch/Bộ lọc mở bảng điều kiện; chỉ cập nhật khi áp dụng. Đóng bỏ bản nháp, dấu × bỏ riêng điều kiện đã áp dụng.
- Một vùng biểu đồ đổi giữa theo ngày và theo loại. Tiến độ, thời gian xử lý và ưu tiên nằm chung một thẻ.
- Chất lượng hồ sơ có bốn chỉ số ngắn; thông tin CAD và phạm vi thống kê nằm trong phần mở rộng.
- Danh sách phiếu có tìm kiếm bằng Enter/nút mũi tên, mã/tiêu đề mở phiếu và phân trang 20 dòng. Điện thoại dùng thẻ thay bảng ngang.
- Làm mới, In báo cáo và Xuất CSV đặt cùng góc trên. CSV lấy toàn bộ kết quả; bản in gồm tổng hợp và trang chi tiết đang xem, có kỳ ngày, bản vẽ, mô phỏng/theo nguồn và điều kiện lọc.

## Tính đúng dữ liệu

Không đổi SQL/API, không tạo hồ sơ hoặc xu hướng giả. Tổng hồ sơ và nguồn CAD luôn tính toàn bản vẽ đang chọn. Kỳ ngày (thời điểm ghi nhận), từ khóa, trạng thái, loại và ưu tiên chỉ lọc phiếu. Tỷ lệ hoàn tất = số phiếu resolved / tổng phiếu phù hợp; không có phiếu thì hiện dấu —. Thời gian trung bình chỉ dùng mẫu hợp lệ do API trả về.

Kỳ nhanh dùng ngày Việt Nam và tính đủ 7/30 ngày, gồm hôm nay. Biểu đồ chèn ngày có số đếm 0 trong kỳ ngắn khi đã có dữ liệu; kỳ dài giữ các ngày thực có ghi nhận. Không suy diễn tăng/giảm so kỳ trước.

Giữ lỗi tổng hợp và lỗi danh sách độc lập, hủy yêu cầu cũ khi đổi điều kiện. Khi tập kết quả giảm khiến trang hiện tại vượt giới hạn, tự tải lại trang hợp lệ. Ngày đảo ngược không thay báo cáo đang áp dụng.

Bản in xử lý riêng xung đột visibility/overflow từ CSS in CAD kế thừa; khôi phục bảng khi in từ điện thoại và cho bảng dài ngắt trang.

## File và kiểm tra

- `src/components/land/LandAnalytics.tsx`, `land-analytics.css`; cập nhật hướng dẫn trong `LandHelp.tsx` và `LAND_USER_GUIDE.md`.
- `npm run build`, `npm run lint`, `git diff --check`: đạt.
- `npm run test:land-analytics`: 16 kiểm tra, dùng dữ liệu mô phỏng có sẵn qua API thật; riêng phân trang 41 dòng và thu hẹp tập kết quả dùng phản hồi chặn trong trình duyệt, không ghi DB.
- `npm run test:land-usability`: 24 kiểm tra, gồm lỗi API độc lập, thử lại và tám màn ở 1366/1024/768/390 px.
- `scripts/check-land-ui.mjs`: 43 kiểm tra hoàn chỉnh trên DB tạm `land_workflow_test`, gồm tạo/xử lý phiếu, lọc báo cáo, CSV và bản in. Không chạy thao tác ghi này vào DB chính.
- Đã xem ảnh desktop, mobile, thẻ phiếu và bản in. Ảnh/PDF QA nằm trong `output/analytics-redesign/` (bị Git bỏ qua).

URL phát triển: `http://127.0.0.1:5174/`, mục Tổng quan & báo cáo. Cấu hình xác thực/API của môi trường hiện tại được giữ nguyên.
