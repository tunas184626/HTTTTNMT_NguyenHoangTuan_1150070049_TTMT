# Cách sử dụng WebGIS khu đất và công trình

Cập nhật 12/11/2026. Trong ứng dụng, nút **Cách sử dụng** ở bên phải thanh điều hướng mở hướng dẫn có nút đi thẳng tới từng màn.

## Thử nhanh bằng bộ hồ sơ mô phỏng

1. Mở **Cách sử dụng → Xem hồ sơ mô phỏng**. Ứng dụng chọn bản vẽ CAD BIWASE và bật **Dữ liệu mô phỏng**.
2. Mở một trong ba hồ sơ minh họa. Xem lần lượt **Thông tin chung**, **Vị trí và phạm vi**, **Nguồn đối chiếu**, **Phiếu hiện trạng**, **Tài liệu hồ sơ** và **Lịch sử cập nhật**.
3. Chọn phiếu liên quan để xem người phụ trách, trạng thái, bằng chứng và kết quả.

Đây là hồ sơ minh họa, không phải hiện trạng thực tế. Các thao tác lưu vẫn được ghi lại trong phạm vi đang chọn. Khi bắt đầu làm với nguồn thật, tắt **Dữ liệu mô phỏng**. Nếu cài mới chưa có bộ demo, người cài đặt chạy `npm --prefix backend run db:seed-land-demo` trước; không đổi dữ liệu thật thành dữ liệu mô phỏng.

## Lập hồ sơ từ nguồn CAD

1. Tắt **Dữ liệu mô phỏng**, mở **Ứng viên từ CAD**. Có thể tìm tên, chọn bản vẽ và nhóm ứng viên.
2. Chọn một nguồn, bấm **Lập hồ sơ nháp**. Hoặc bấm nhãn nhà máy/hồ trên **Bản đồ địa lý**, rồi dùng nút lập nháp trong thẻ.
3. **Bước 1 — Nguồn và vị trí:** kiểm tra nguồn, bấm trên bản vẽ để chọn vị trí dự kiến hoặc nhập X/Y. Đánh dấu xác nhận vị trí. X/Y thuộc bản vẽ, không phải kinh độ/vĩ độ.
4. **Bước 2 — Thông tin hồ sơ:** nhập tên, loại, hiện trạng, mô tả, địa chỉ và đơn vị quản lý. Chỉ nhập diện tích khi có nguồn tài liệu; điền nguồn diện tích tương ứng.
5. **Bước 3 — Kiểm tra và lưu:** đọc lại thông tin, bấm **Lưu hồ sơ nháp**. Bấm **Hủy** hoặc Escape nếu chưa muốn lưu.

Hồ sơ mở ngay sau khi lưu. Về sau, tìm tại **2. Hồ sơ khu đất**. Hồ sơ thuộc bản vẽ nguồn được chọn; kiểm tra đúng bản vẽ và công tắc mô phỏng khi tìm lại.

## Bổ sung thông tin và đối chiếu

- **Sửa hồ sơ:** cập nhật loại, hiện trạng, địa chỉ, đơn vị và mô tả. Hồ sơ “Chờ phân loại” cần chọn loại trước khi đối chiếu.
- **Tài liệu hồ sơ:** chọn ảnh JPG/PNG/WebP hoặc PDF, bấm **Thêm đính kèm**. Tối đa 8 MB/tệp, 20 tệp đang dùng/hồ sơ. Gỡ tài liệu cần ghi lý do; lịch sử vẫn được giữ.
- **GPS thực địa** trong Thông tin chung: chủ động bấm **Lấy GPS từ thiết bị**, cấp quyền, kiểm tra vị trí vừa lấy rồi bấm **Lưu GPS vào hồ sơ**. Lấy vị trí chưa đồng nghĩa đã lưu. Khi bỏ GPS cần ghi lý do.
- **Vị trí và phạm vi:** chuyển giữa bản vẽ CAD và GPS đã lưu. Khi chưa có GPS, nút **Về Thông tin chung** đưa tới chỗ bổ sung.
- **Đối chiếu / duyệt hồ sơ** dành cho quản trị viên: chọn nguồn, cách xác định vị trí/phạm vi, nhập căn cứ và xác nhận. Nếu tìm nguồn không có kết quả, nguồn đang chọn vẫn được giữ; kiểm tra tên nguồn trước khi lưu.
- **Lịch sử cập nhật:** xem người thao tác, thời điểm, ghi chú và phần trước/sau của các trường đã đổi.

Điểm đại diện và nhãn chữ không xác nhận ranh khu đất. Chỉ chọn ranh giới khi có vùng nguồn đã được đối chiếu phù hợp.

## Bắt đầu theo vai trò

Mở ứng dụng sẽ vào **Việc cần làm**. Nhấn thẻ công việc, rồi chọn một dòng để mở hồ sơ/phiếu và thao tác tại chi tiết:

- **Quản lý:** **Hồ sơ cần bổ sung** gồm hồ sơ nháp, chưa phân loại hoặc chưa xác định hiện trạng sử dụng; **Phiếu chưa phân công** dẫn đến thao tác chọn người phụ trách.
- **Nhân viên xử lý:** **Phiếu được giao cho tôi** chỉ gồm phiếu được giao cho tài khoản đang đăng nhập và chưa hoàn tất. Mở phiếu để bắt đầu/tiếp tục xử lý, thêm bằng chứng và ghi kết quả.
- **Quản trị viên:** ưu tiên **Hồ sơ chờ đối chiếu** (trạng thái Chờ đối chiếu); có thêm hai nhóm bổ sung hồ sơ và phân công phiếu.

Mặc định lấy việc từ tất cả nguồn CAD. Dùng **Nguồn CAD** để thu hẹp; công tắc **Dữ liệu mô phỏng** giữ dữ liệu minh họa riêng. Thiếu GPS, diện tích hoặc ranh giới không tự làm hồ sơ thành thiếu thông tin vì cần căn cứ nguồn. Hồ sơ ngừng theo dõi, bản ghi đã xóa và phiếu đã xử lý không nằm trong việc đang chờ.

Nhấn **Quay lại việc cần làm** để giữ nhóm công việc, nguồn và trang đã xem; danh sách được tải lại để phản ánh phân công/duyệt/hoàn tất vừa thực hiện. Mỗi trang 10 việc, ưu tiên cao trước rồi cập nhật cũ nhất. Có thể quay lại mục này từ thanh điều hướng bất cứ lúc nào.

## Ghi nhận hiện trạng và xử lý phiếu

1. Mở đúng hồ sơ, bấm **Ghi nhận hiện trạng** để phiếu tự liên kết với hồ sơ đó.
2. Nhập tiêu đề, loại ghi nhận, mức ưu tiên, nội dung và thời điểm; lưu phiếu.
3. Thêm ảnh/PDF làm bằng chứng trong phiếu. Tài liệu của lần ghi nhận nằm ở phiếu; tài liệu chung của khu đất nằm ở hồ sơ.
4. Quản lý/quản trị viên bấm **Phân công**, chọn người phụ trách và lưu.
5. Người được phép bấm **Chuyển trạng thái** để bắt đầu xử lý. Khi hoàn tất, chọn **Đã xử lý** và nhập kết quả.
6. Xem lại tại **3. Phiếu hiện trạng** hoặc tab Phiếu hiện trạng trong hồ sơ. Bấm mã hồ sơ liên quan trong Tổng quan để quay về hồ sơ đất.

**3. Phiếu hiện trạng:** tìm mã/tiêu đề bằng Enter hoặc mũi tên; các nút **Tất cả / Mới / Đang xử lý / Đã xử lý** lọc ngay. **Đã xóa** dành cho quản trị viên. Chọn dòng bên trái để mở chi tiết, 50 phiếu/trang. Trên điện thoại, phiếu mở thành một vùng đọc riêng; **Danh sách** quay về đúng dòng đang chọn, giữ tìm kiếm và trang.

Chi tiết có bốn tab: **Tổng quan** (nội dung, hồ sơ liên quan, người phụ trách, kết quả); **Vị trí** (CAD/GPS và lấy/lưu GPS chủ động); **Tài liệu** (ảnh/PDF); **Lịch sử** (người thực hiện, mốc thời gian và phần trước/sau có thể mở rộng). Tab hỗ trợ phím mũi tên/Home/End. Tệp đang chọn và GPS vừa lấy chưa lưu được giữ khi đổi tab hoặc làm mới cùng phiếu; đổi sang phiếu khác mở nội dung riêng của phiếu đó.

Nút **Phân công** và **Bắt đầu xử lý / Hoàn tất xử lý / Mở lại phiếu** nằm trên đầu chi tiết, tùy quyền và trạng thái. **⋯ → Sửa nội dung / Xóa phiếu** chứa thao tác phụ. Phiếu chưa phân công cần người phụ trách trước khi xử lý. Tìm kiếm/trạng thái đang lọc được giữ khi sửa, phân công hoặc chuyển trạng thái; nếu phiếu vừa cập nhật không còn phù hợp, chi tiết vẫn mở và danh sách ghi rõ phiếu nằm ngoài bộ lọc. Nút **Ghi nhận** đầu danh sách có hai cách: **Từ hồ sơ khu đất** để liên kết hồ sơ, hoặc **Theo vị trí CAD** để lập phiếu chưa liên kết.

Lỗi tải phiếu có **Thử lại phiếu**; trong lúc chưa tải được bản mới nhất, thao tác sửa bị khóa. Lỗi lịch sử có **Thử lại lịch sử** riêng và không phủ nhận lần lưu đã thành công. Khi xuất hiện xung đột, dùng nút tải lại; nội dung đang soạn trong biểu mẫu được giữ để kiểm tra và lưu lại.
Phân công xử lý
Nút ghi nhận ở ngoài hồ sơ tạo phiếu theo vị trí CAD, chưa liên kết hồ sơ. Để theo dõi theo từng khu đất, nên bắt đầu từ bên trong hồ sơ.

## Bản đồ và tra cứu

**Bản đồ địa lý:** tìm tên/mã bằng ô nổi, có thể gõ không dấu. **Khám phá** hiện hồ sơ và nguồn nổi bật; **Xem tất cả … đối tượng** mở danh sách đầy đủ. **Lớp dữ liệu** chứa chọn bản vẽ, bật/tắt nhóm và độ đậm CAD. Bấm ký hiệu hoặc kết quả để xem một thẻ chi tiết; dùng **Thông tin nguồn** để xem thêm, rồi mở nguồn/hồ sơ/phiếu hoặc lập nháp. Nút **Đường phố / Vệ tinh**, phóng to/thu nhỏ, **Xem toàn vùng** và toàn màn hình nằm trên bản đồ. Trên điện thoại, nút **Khám phá / Lớp dữ liệu** ở cạnh dưới mở bảng; mũi tên/X thu gọn bảng.

**1. Nguồn CAD:** danh sách bên trái tìm theo tên, mã hoặc lớp; bấm Enter/mũi tên để tìm, dấu × để xóa tìm kiếm. Danh sách phân trang 50 nguồn; tìm kiếm và phân trang không làm mất các nét của bản vẽ. Nút thu gọn danh sách ở đầu màn giúp mở rộng vùng vẽ.

Bấm nét vẽ hoặc một dòng nguồn để mở **Chi tiết nguồn**. **Hiện trên bản vẽ** đưa vùng nhìn về nguồn đang chọn. **Lớp bản vẽ** chứa bật/tắt bản vẽ, chọn lớp và chú giải; nút ngôi nhà xem toàn bộ lớp đang chọn. Bộ lọc lớp này chỉ áp dụng cho bản vẽ. Tên lớp và màu nét là thông tin tham chiếu.

Chi tiết giữ tên, file gốc và lớp CAD; **Truy nguồn** chứa mã có nút sao chép, định danh, file nhập, thực thể và tọa độ gốc. Nếu đã có hồ sơ liên kết, bấm tên hồ sơ để mở. **Lập hồ sơ nháp** dành cho quản lý/quản trị viên; **Tạo & đối chiếu** dành cho quản trị viên. **Thao tác khác → Ghi nhận theo vị trí CAD** tạo phiếu chưa liên kết hồ sơ; nhân viên xử lý thấy nút Ghi nhận hiện trạng trực tiếp.

Trên điện thoại, dùng hai nút **Danh sách / Chi tiết** dưới bản vẽ để mở bảng nổi. **Xem bản vẽ** thu bảng mà vẫn giữ nguồn đang chọn; dấu × ở Chi tiết bỏ chọn nguồn. Khu vực nội dung chi tiết có thể cuộn, còn nút lập hồ sơ nằm ở cuối bảng. Khi đổi bản vẽ hoặc công tắc mô phỏng, tìm kiếm nguồn được xóa để tránh giữ mã của nguồn cũ.

**Tra cứu không gian:**

1. Chọn nhóm cần tìm: nguồn CAD, hồ sơ hoặc phiếu.
2. Với **Khoanh vùng CAD**, chọn đúng bản vẽ ở thanh trên. Bấm **Khoanh vùng trên bản đồ**, rồi bấm hai góc đối diện; hoặc dùng **Lấy vùng đang xem**.
3. Với **Bán kính quanh điểm GPS**, nhập bán kính rồi chọn tâm trên bản đồ hoặc chủ động lấy vị trí thiết bị. Tra cứu GPS chỉ tìm các hồ sơ/phiếu đã lưu GPS.
4. Với **Khoanh vùng GPS**, bấm hai góc vùng cần tìm trên nền bản đồ địa lý.
5. Bấm tên kết quả để tập trung bản đồ, hoặc **Mở nguồn CAD / Mở hồ sơ** để xem chi tiết.

CAD chuyển đổi trên nền vệ tinh chỉ dùng tham chiếu. GPS là điểm lưu riêng. Bộ demo dùng tọa độ CAD cục bộ nên không tự xuất hiện trên nền địa lý; dùng hồ sơ/bản vẽ CAD để xem demo nếu chưa có GPS.

## Lọc danh mục và xuất báo cáo

- **Hồ sơ khu đất:** ô tìm tên/mã luôn hiện; bấm Enter hoặc mũi tên để tìm. Dùng các tab **Tất cả / Nháp / Chờ đối chiếu / Đã đối chiếu / Ngừng theo dõi** để lọc nhanh. **Bộ lọc** chứa loại, hiện trạng, đơn vị, phạm vi CAD và GPS; chọn điều kiện rồi bấm **Áp dụng bộ lọc**. Đóng/Escape bỏ thay đổi chưa áp dụng; dấu × trên nhãn bỏ riêng điều kiện, **Xóa bộ lọc** trả về danh mục rộng hơn. **Sắp xếp** nằm cạnh ô tìm kiếm.
- Màn lớn dùng bảng, tablet/điện thoại dùng thẻ. Bấm mã/tên hoặc mũi tên để mở hồ sơ. Ngày hiển thị là lần cập nhật cuối; diện tích lấy từ tài liệu, không tính từ CAD. Nút **Lập hồ sơ** mở danh sách ứng viên nguồn. Tài khoản có quyền mới thấy nút lập và phạm vi **Đã xóa mềm**.
- Hai nút danh sách/bản đồ đổi cách xem cùng một kết quả. **Bản đồ CAD chỉ hiển thị hồ sơ của trang hiện tại** trên nền CAD đầy đủ; danh sách bên cạnh (bên dưới trên điện thoại) mở được hồ sơ trực tiếp. Khi quay về danh mục, điều kiện, sắp xếp, trang và cách xem được giữ. Mỗi trang tối đa 20 hồ sơ. **Xuất CSV** lấy toàn bộ hồ sơ theo điều kiện và thứ tự đang áp dụng, không chỉ trang hiện tại.
- **Tổng quan & báo cáo:** chọn nhanh **Tháng này / 7 ngày / 30 ngày / Tất cả**. Mở **Bộ lọc** hoặc ô lịch để nhập kỳ riêng, trạng thái, loại và ưu tiên; bấm **Áp dụng bộ lọc**. Đóng bảng bỏ các điều kiện chưa áp dụng. Tìm mã/tiêu đề ở **Danh sách phiếu**, bấm Enter hoặc mũi tên; bấm dấu × trên nhãn điều kiện để bỏ riêng điều kiện đó. Hai nút nhỏ trên biểu đồ đổi giữa theo ngày và theo loại. Bấm mã/tiêu đề phiếu để xem chi tiết.
- Bốn ô đầu trang gồm tổng hồ sơ, phiếu trong kỳ, chưa phân công và tỷ lệ hoàn tất. **Hồ sơ và nguồn CAD tính toàn bản vẽ; kỳ ngày và bộ lọc chỉ áp dụng cho phiếu.** Mở **Chi tiết nguồn & phạm vi thống kê** nếu cần xem thêm. Điện thoại dùng thẻ phiếu thay bảng ngang.
- Nút mũi tên tròn **Làm mới số liệu** tải lại bộ lọc đang áp dụng. **Xuất CSV** lấy toàn bộ phiếu phù hợp; **In báo cáo** mở hộp thoại in/lưu PDF của trình duyệt, gồm tổng hợp và trang chi tiết đang xem. Bản in ghi rõ bản vẽ, dữ liệu mô phỏng/theo nguồn, kỳ ngày và điều kiện lọc.

## Nếu chưa thấy dữ liệu hoặc gặp lỗi

| Tình huống | Cách kiểm tra |
| --- | --- |
| Bản đồ có nhiều nét nhưng hồ sơ bằng 0 | Nét/nhãn nguồn chưa tự thành hồ sơ. Lưu một hồ sơ nháp từ nguồn đã kiểm tra. |
| Đã lưu nhưng không tìm thấy hồ sơ | Kiểm tra bản vẽ, công tắc mô phỏng và bộ lọc; dùng Xóa bộ lọc. |
| Bản đồ địa lý mô phỏng trống | Các hồ sơ demo chưa có vị trí địa lý dùng được; bấm Xem hồ sơ mô phỏng trong thông báo. |
| Không thấy nút duyệt hoặc xóa | Quản trị viên mới được duyệt và xóa mềm; hồ sơ chờ phân loại cần được phân loại trước. |
| Không lấy được GPS | Kiểm tra quyền vị trí và kết nối/tín hiệu thiết bị. Trình duyệt cần HTTPS hoặc localhost. |
| Lỗi tải danh sách hoặc báo cáo | Dùng nút Thử lại tại màn đang xem. Lỗi không làm mất dữ liệu đã lưu. |
| Hồ sơ thay đổi trong lúc đang sửa | Dùng Tải lại hồ sơ, giữ nội dung đang soạn, kiểm tra lại rồi lưu. |
| Màn điện thoại chỉ thấy một số mục | Vuốt ngang thanh điều hướng; nút Cách sử dụng luôn có ở bên phải. |

Nhân viên quản lý được lập/sửa hồ sơ, bổ sung tài liệu và phân công phiếu. Nhân viên xử lý xem hồ sơ và tạo/xử lý phiếu trong phạm vi được phép. Những nút không thuộc quyền sẽ được ẩn hoặc vô hiệu hóa.
