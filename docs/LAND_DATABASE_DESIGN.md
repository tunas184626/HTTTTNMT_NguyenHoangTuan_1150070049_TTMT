# Database khu đất và công trình của dự án HTTTTNMT

Migration 012 thêm tài liệu trực tiếp của hồ sơ (`land.object_attachments`), audit bất biến và chỉ mục phục vụ danh mục/truy nguồn. Xem [không gian hồ sơ và kết quả kiểm tra mới](LAND_DOSSIER_WORKSPACE.md).

Migration 011 bổ sung `change_attachments` với kiểm tra nội dung/hash, audit và xóa mềm; sửa trigger để chỉ ghi người/thời điểm đối chiếu khi có thao tác duyệt rõ ràng. API và giao diện hiện đã hỗ trợ duyệt hồ sơ có sẵn cùng các thuộc tính địa chỉ/đơn vị/diện tích có nguồn. Xem [bản cập nhật ngày 10/11](LAND_FIXES_2026-11-10.md).

Schema `land` lưu dữ liệu nguồn CAD, feature GIS, hồ sơ khu đất/công trình và phiếu hiện trạng theo [phạm vi đã chốt](LAND_DOMAIN_SCOPE.md). CAD chưa xác nhận CRS lưu **SRID 0 trong từng không gian CAD riêng**; GPS thực địa lưu **SRID 4326 ở cột riêng**. Không chuyển dữ liệu cấp nước cũ thành hồ sơ đất và không tự duyệt các nhãn CAD thành công trình.

Thiết kế được triển khai trong migration 008/009, thêm chỉ mục báo cáo/không gian ở 010 và review/đính kèm ở 011. API, importer CAD và giao diện nghiệp vụ đất đai đã sử dụng schema này; xem [luồng nghiệp vụ](LAND_WORKFLOW.md) và [dashboard/GPS/nghiệm thu](LAND_ANALYTICS_GPS_ACCEPTANCE.md). Các bảng `public.assets`, `public.incidents` và màn cấp nước kế thừa vẫn hoạt động riêng.

## 1. Quan hệ dữ liệu

```mermaid
erDiagram
    cad_spaces ||--o{ gis_sources : identifies_coordinates
    gis_sources ||--o{ import_batches : exported_as
    import_batches ||--o{ gis_features : contains
    cad_spaces ||--o{ land_objects : locates
    gis_features ||--o{ land_object_sources : supports
    land_objects ||--|{ land_object_sources : traces_to
    land_objects o|--o{ land_changes : relates_to
    land_objects ||--|{ land_object_history : audited_by
    land_changes ||--|{ land_change_history : audited_by
    app_users ||--o{ land_changes : creates_or_handles
```

`app_users` là bảng vai trò/người dùng đã có trong schema `public`. Khóa người thực hiện trong schema mới là UUID có quan hệ tới `public.app_users.auth_user_id`.

| Bảng trong schema `land` | Vai trò và khóa quan trọng |
| --- | --- |
| `object_types`, `current_uses`, `change_types` | Danh mục 4 loại hồ sơ, 5 hiện trạng sử dụng, 6 loại phiếu; các bảng nghiệp vụ tham chiếu bằng FK |
| `cad_spaces` | Không gian tọa độ CAD; `id`, `code` duy nhất, CRS_UNCONFIRMED, SRID 0, đơn vị chưa biết |
| `gis_sources` | Nguồn/bản vẽ, tên file gốc, metadata, `cad_space_id`, cờ mô phỏng; snapshot chỉ thêm mới |
| `import_batches` | Một snapshot GeoJSON xuất từ QGIS và công thức nhập: file, SHA-256, phiên bản công thức, quy tắc khôi phục tọa độ, số lượng; snapshot chỉ thêm mới |
| `gis_features` | Feature nguồn với layer, entity handle/type, model/paper-space, geometry/properties gốc, geometry CAD được chấp nhận hoặc lý do cách ly |
| `land_objects` | Mã nội bộ `KD-…`, loại, hiện trạng, hồ sơ, geometry CAD, GPS riêng, diện tích có nguồn, đối chiếu, phiên bản, actor và xóa mềm |
| `land_object_sources` | Nhiều feature cho một hồ sơ; vai trò nguồn `location`, `boundary`, `context`; thông tin đối chiếu thủ công |
| `land_changes` | Mã `BD-…`, loại phiếu, ưu tiên, workflow, thời điểm, geometry CAD, GPS riêng, người phụ trách và kết quả; liên kết 0 hoặc 1 hồ sơ |
| `land_object_history` | Lịch sử hồ sơ và các thay đổi liên kết nguồn, có actor và snapshot trước/sau |
| `land_change_history` | Lịch sử phiếu và trạng thái, có actor, ghi chú, snapshot trước/sau; ghi tự động cùng transaction |

Khóa chính nghiệp vụ là UUID. Mã `KD-…`/`BD-…` được database cấp bằng sequence, duy nhất toàn bảng; mã có thể có khoảng trống khi transaction rollback và không phải số thửa địa chính.

## 2. Quy tắc tọa độ

### CAD gốc và không gian bản vẽ

- Seed ba định nghĩa không gian: `cad_base`, `main_works`, `irrigation`. Đây là cấu hình không gian, không phải hồ sơ đất đã duyệt.
- Chưa có bằng chứng các bản vẽ dùng cùng khung tọa độ thì giữ không gian riêng. Cùng SRID 0 không cho phép mặc nhiên chồng lớp hoặc truy vấn chéo.
- Mỗi nguồn, batch, feature, hồ sơ và phiếu mang `cad_space_id`. FK nhiều cột chặn liên kết nguồn/hồ sơ/phiếu khác không gian.
- `geom_cad` là geometry 2D, SRID 0, không rỗng, hữu hạn và hợp lệ. Có CHECK SRID riêng, không dựa hoàn toàn vào typmod `geometry(Geometry,0)`.
- Hồ sơ: Point cho `representative_location`; Polygon/MultiPolygon cho `site_extent`. Tim tuyến LineString không được lưu như hồ sơ khu đất.
- Phiếu: Point hoặc Polygon/MultiPolygon; không ghi đè ranh khu đất khi hoàn tất phiếu.
- Không dùng CAD SRID 0 để đưa ra diện tích m², chiều dài mét hoặc bán kính mét.

### Quy trình nhập đã chốt cho bước importer

Ưu tiên đọc các file QGIS gốc trong `source-data/converted/geojson/`. Giữ nguyên geometry có Z và thuộc tính nguồn trong `raw_geometry`, `raw_properties`; chỉ geometry đã được chấp nhận mới có bản 2D ở `geom_cad`.

```sql
-- $1 là geometry JSON từ nguồn CAD đã được xác định đúng batch/không gian.
-- Không truyền Feature hoặc FeatureCollection vào ST_GeomFromGeoJSON.
select ST_SetSRID(ST_Force2D(ST_GeomFromGeoJSON($1::jsonb)), 0);
```

PostGIS mặc định geometry đọc từ GeoJSON là SRID 4326 khi không có khai báo khác, nên pipeline CAD phải đặt SRID 0 một cách tường minh. `ST_SetSRID` chỉ đặt metadata, không chuyển tọa độ. Nguồn: [ST_GeomFromGeoJSON](https://postgis.net/docs/ST_GeomFromGeoJSON.html), [ST_SetSRID](https://postgis.net/docs/ST_SetSRID.html).

Các file đã chuẩn hóa trong `public/data/cad-vector/` sử dụng `normalizedX = x - minX`, `normalizedY = y - minY`. Nếu nhập từ đây phải khôi phục phép dịch và ghi lại công thức:

```sql
select ST_Translate(
  ST_SetSRID(ST_Force2D(ST_GeomFromGeoJSON($1::jsonb)), 0),
  $2::double precision, -- originalBounds.minX
  $3::double precision  -- originalBounds.minY
);
```

Batch `raw_qgis` không có offset; batch `restored_normalized_cad` bắt buộc có hai offset hữu hạn. Đây là khôi phục phép dịch hiển thị, không phải phép biến đổi CRS. Không tự chạy `ST_Transform` hoặc sử dụng lớp WGS84 kế thừa làm geometry CAD/GPS nguồn.

API CAD sau này phải trả `cadSpaceId`, `srid: 0` và loại tọa độ cùng geometry. Không trình bày tọa độ CAD như GeoJSON địa lý WGS84; client dùng Leaflet CRS.Simple với phép dịch hiển thị riêng.

### GPS thực địa

GPS có bộ trường độc lập trên cả hồ sơ và phiếu:

| Trường | Quy tắc |
| --- | --- |
| `gps_point` | Point 2D, SRID 4326, thứ tự kinh độ/vĩ độ; kinh độ từ -180 tới 180, vĩ độ từ -90 tới 90 |
| `gps_accuracy_m` | Bắt buộc cùng GPS, không âm, hữu hạn |
| `gps_captured_at` | Bắt buộc cùng GPS; thời điểm thực tế, không được ở tương lai quá 1 phút |
| `gps_captured_by` | Trigger ghi actor hiện tại khi geometry hoặc metadata GPS thay đổi |
| `gps_method` | `browser_geolocation` hoặc `field_device`; không có phương thức chuyển từ CAD |

Toàn bộ bộ trường GPS phải có đủ hoặc đều null. Lưu GPS không thay đổi `geom_cad`; GPS không bắt buộc để tạo hồ sơ/phiếu trong không gian CAD. Chỉ yêu cầu quyền Geolocation khi người dùng chủ động lấy GPS ở bước giao diện sau này.

Timestamps dùng `timestamptz`; API lưu mốc thời gian đầy đủ, client hiển thị theo giờ Việt Nam. Không bỏ timezone hoặc thay thời gian thực bằng chuỗi ngày.

## 3. Truy nguồn và toàn vẹn

- Chuỗi truy vết: `land_object → land_object_sources → gis_feature → import_batch → gis_source → cad_space`.
- Một batch gồm một file xuất và một công thức nhập; khóa `(source_id, input_filename, input_sha256, recipe_version)` ngăn nhập lại cùng snapshot/công thức.
- Feature duy nhất theo `(batch_id, source_feature_key)`; không coi entity handle hay geometry giống nhau ở các nguồn khác nhau là cùng đối tượng nghiệp vụ.
- Batch và toàn bộ feature phải được tạo trong cùng transaction. `created_xid` chặn việc thêm feature vào batch đã commit; kiểm tra cuối transaction đối chiếu số tổng/accepted/quarantined một lần cho mỗi batch.
- Geometry không hợp lệ được giữ ở `raw_geometry` với `geometry_status='quarantined'`, `geom_cad=null`, lý do không trống. Không sửa ngầm geometry nguồn để vượt kiểm tra.
- Paper-space/unknown-space bắt buộc `disposition='excluded'`. Liên kết nghiệp vụ chỉ nhận feature model-space, accepted, không excluded; chưa có importer duyệt tự động nhãn chữ hoặc polygon thành khu đất.
- Mọi hồ sơ phải có ít nhất một liên kết nguồn ở cuối transaction, kể cả hồ sơ đã xóa mềm. Hồ sơ `source_reviewed` cần nguồn đã được đối chiếu với đúng vai trò location/boundary tùy geometry của hồ sơ, cùng ghi chú đối chiếu. Liên kết nguồn của hồ sơ đã xóa mềm không sửa/xóa tiếp.
- Liên kết nguồn khóa dòng hồ sơ cha để tuần tự hóa thay đổi; thay đổi nguồn tăng version của hồ sơ và ghi lịch sử.
- `is_simulated` đi theo chuỗi nguồn/batch/feature/hồ sơ/phiếu. FK chặn trộn hồ sơ thật và dữ liệu mô phỏng; báo cáo/API sau này phải lọc cờ này tường minh.
- Snapshot nguồn/import/feature chỉ thêm mới. Muốn sửa dữ liệu nguồn thì tạo revision/batch mới, giữ bản cũ để truy vết.
- Hồ sơ và phiếu xóa mềm bằng `deleted_at`; hard delete và truncate bị chặn. Lịch sử chặn update/delete/truncate và insert trực tiếp; chỉ các trigger nghiệp vụ tạo lịch sử.

`land.valid_cad_geometry` kiểm tra 2D/SRID/validity/empty/finite. Việc đạt kiểm tra kỹ thuật không chứng minh ranh giới thực địa, mục đích sử dụng hay độ chính xác khảo sát.

## 4. Giao dịch và actor của backend

Backend phải xác minh JWT, tra UUID người dùng và vai trò đang hoạt động trước khi mở transaction. Không lấy actor từ body request.

```sql
begin;
select set_config('app.actor_id', $1, true);   -- UUID từ JWT đã xác minh
select set_config('app.change_note', $2, true); -- ghi chú của thao tác hiện tại
-- INSERT hồ sơ, INSERT liên kết nguồn hoặc UPDATE phiếu theo version.
commit; -- Chỉ trả thành công cho client sau khi COMMIT và kiểm tra deferred đã thành công.
```

`true` làm cấu hình chỉ tồn tại trong transaction, tránh lẫn actor/ghi chú khi tái sử dụng connection pool. API đặt lại hai giá trị cho mỗi transaction. Identity local cũ `development-user` không phải UUID; khi AUTH_MODE=disabled, module mới dùng LAND_DEV_USER_ID/LAND_DEV_ROLE từ cấu hình server để cấp profile local. Khi bật Supabase, chỉ UUID từ JWT đã xác minh và profile đang hoạt động được chấp nhận.

Trigger đặt `created_by`, `updated_by`, thời gian và version; client không tự gán các trường này. Cập nhật dùng `where id=$id and version=$expected`; không có dòng cập nhật thì xử lý xung đột 409 ở API. Khi tạo hồ sơ kèm nguồn, version có thể lớn hơn 1 vì thêm nguồn cũng là một thay đổi; API trả version thực tế từ database.

Workflow:

- Tạo phiếu chỉ ở `new`; bắt đầu `new → in_progress` cần người phụ trách đang hoạt động.
- `in_progress → resolved` cần ghi chú hiện tại trong `app.change_note`; trigger lưu `resolution_note` và `resolved_at`.
- `resolved → in_progress` cần lý do mở lại mới; xóa mốc hoàn tất/kết quả hiện tại nhưng bản cũ vẫn còn trong lịch sử.
- Có thể đưa `in_progress → new`; không nhảy thẳng `new → resolved`.
- Hồ sơ đã xóa mềm không sửa tiếp; phiếu mới không được liên kết vào hồ sơ đã xóa mềm.

Actor và audit ở database không thay thế RBAC: API kiểm tra ma trận admin/manager/technician, quyền promote/xóa mềm và phạm vi/giới hạn cập nhật từng phiếu. Không gọi schema này trực tiếp từ trình duyệt.

Schema `land` thu hồi quyền PUBLIC và các vai trò Supabase `anon`, `authenticated` nếu có. Không cấp quyền đọc/ghi trực tiếp cho JWT role. Migration chạy bằng tài khoản owner; backend dùng kết nối server được cấu hình riêng. Không đưa mật khẩu database hoặc service key vào frontend.

## 5. Truy vấn không gian mẫu

### Bbox CAD trong một không gian

```sql
select id, land_code, name, ST_AsGeoJSON(geom_cad)::jsonb as geometry
from land.land_objects
where cad_space_id = $1::uuid
  and is_simulated = $2::boolean
  and deleted_at is null
  and geom_cad && ST_MakeEnvelope($3, $4, $5, $6, 0);
```

Bbox dùng đơn vị tọa độ CAD chưa biết, không phải kinh/vĩ độ hoặc bán kính mét. API kiểm tra min/max hữu hạn, min nhỏ hơn max và không gian người dùng đang xem; không áp dụng giới hạn [-180,180]/[-90,90] cho CAD.

### Bán kính GPS theo mét

```sql
select id, change_code, title
from land.land_changes
where is_simulated = $1::boolean
  and deleted_at is null
  and gps_point is not null
  and ST_DWithin(
    gps_point::geography,
    ST_SetSRID(ST_MakePoint($2, $3), 4326)::geography,
    $4
  );
```

`$2/$3` là kinh/vĩ độ WGS84, `$4` là bán kính mét đã được backend kiểm tra hợp lệ và giới hạn theo nhu cầu. PostGIS dùng mét cho `ST_DWithin` với geography; geometry dùng đơn vị của CRS. Nguồn: [ST_DWithin](https://postgis.net/docs/ST_DWithin.html).

Đã có GiST cho geometry CAD và biểu thức `gps_point::geography`, B-tree cho không gian/layer, hàng đợi, liên kết và lịch sử. Hai đường truy vấn không gian được kiểm tra riêng, không trộn GPS và CAD.

## 6. Chạy migration và kiểm tra

Migration chuẩn:

```powershell
npm --prefix backend ci
# Cấu hình DATABASE_URL riêng của dự án HTTTTNMT, không dùng database đồ án cũ.
npm run db:migrate
```

Không tự chuyển hoặc ghi đè bảng/geometry cấp nước cũ. 008/009 mới chỉ được chạy trong database kiểm thử riêng ở phiên làm việc này; chưa áp dụng lên Supabase hoặc database đồ án.

Kiểm tra có thể chạy lại với PostGIS local tách biệt:

```powershell
docker run --detach --name httttnmt-land-schema-check --publish 127.0.0.1:55439:5432 --env POSTGRES_DB=land_schema_test --env POSTGRES_USER=land_test --env POSTGRES_PASSWORD=land_test_only --tmpfs /var/lib/postgresql/data postgis/postgis:16-3.5
$env:LAND_TEST_DATABASE_URL = 'postgresql://land_test:land_test_only@127.0.0.1:55439/land_schema_test'
npm --prefix backend run test:land-db
```

Mật khẩu trên chỉ là giá trị cho container kiểm thử local. Nếu cổng/tên container đã được dùng, chọn tên/cổng khác rồi sửa URL tương ứng; không dừng container của dự án khác. Chờ PostgreSQL sẵn sàng trước khi chạy kiểm tra.

Script chỉ nhận database local tên `land_schema_test`, không nạp `.env` ứng dụng; từ chối nếu đã có nguồn nghiệp vụ. Nó chạy các migration còn thiếu, replay 008/009 để kiểm tra idempotency, thử các ràng buộc trên fixture rồi rollback toàn bộ fixture. Migrations và danh mục cấu hình được giữ lại. Sequence có thể tăng trong các ca kiểm tra dù dữ liệu fixture đã rollback.

Các nhóm kiểm tra: danh mục, nguồn/đợt nhập/feature, geometry lỗi và SRID, CAD space, mô phỏng/thật, provenance, GPS, bbox, bán kính geography, workflow, actor, version, lịch sử và xóa mềm. Kiểm tra này chưa thay thế kiểm thử JWT/RBAC thật, tải toàn bộ 21.272 feature, hiệu năng hoặc chạy thử trên Supabase.

Kết quả thực đo của phiên này: [57 kiểm tra PostGIS và 100 test backend đạt](LAND_DATABASE_VALIDATION.md).
