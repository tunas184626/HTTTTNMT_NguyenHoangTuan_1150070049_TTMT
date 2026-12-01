import type { PoolClient } from 'pg'
import { getPool } from '../../db/pool.js'
import { AppError } from '../../shared/errors.js'
import { permissions, type LandActor } from './access.js'
import { csvCell } from './reports.js'
import type { AssignmentInput, CreateChangeInput, CreateObjectInput, DeleteInput, GpsInput, ListQuery, PromoteInput, ReviewObjectInput, SpatialQuery, StatusInput, UpdateChangeInput, UpdateObjectInput } from './schemas.js'

const gpsColumns = `ST_AsGeoJSON(gps_point)::jsonb as "gpsPoint",gps_accuracy_m as "gpsAccuracyM",gps_captured_at as "gpsCapturedAt",
  gps_captured_by::text as "gpsCapturedBy",gps_method as "gpsMethod"`
const objectColumns = `${gpsColumns},id::text,land_code as "landCode",name,object_type as "objectType",current_use as "currentUse",
  record_status as "recordStatus",description,cad_space_id::text as "cadSpaceId",is_simulated as "isSimulated",
  address_note as "addressNote",locality_label as "localityLabel",managing_organization as "managingOrganization",
  declared_area_m2::float8 as "declaredAreaM2",area_source as "areaSource",to_char(area_source_date,'YYYY-MM-DD') as "areaSourceDate",
  reviewed_by::text as "reviewedBy",reviewed_at as "reviewedAt",review_note as "reviewNote",
  geometry_role as "geometryRole",ST_AsGeoJSON(geom_cad)::jsonb as geometry,version,created_by::text as "createdBy",
  updated_by::text as "updatedBy",updated_at as "updatedAt",deleted_at as "deletedAt"`
const changeColumns = `${gpsColumns},id::text,change_code as "changeCode",land_id::text as "landId",cad_space_id::text as "cadSpaceId",
  (select lo.land_code from land.land_objects lo where lo.id=land_changes.land_id) as "landCode",
  (select lo.name from land.land_objects lo where lo.id=land_changes.land_id) as "landName",
  is_simulated as "isSimulated",title,change_type as "changeType",priority,status,description,observed_at as "observedAt",
  ST_AsGeoJSON(geom_cad)::jsonb as geometry,assigned_to::text as "assignedTo",resolution_note as "resolutionNote",
  resolved_at as "resolvedAt",version,created_by::text as "createdBy",updated_by::text as "updatedBy",deleted_at as "deletedAt"`
const featureColumns = `f.id::text,f.source_feature_key as "sourceKey",f.cad_space_id::text as "cadSpaceId",
  f.is_simulated as "isSimulated",f.cad_layer as "cadLayer",f.cad_entity_type as "cadEntityType",
  f.cad_space as "cadSpace",f.geometry_status as "geometryStatus",f.disposition,
  coalesce(f.raw_properties->>'name',f.source_feature_key) as name,
  coalesce(f.raw_properties->>'originalText',f.raw_properties->>'Text','') as "sourceText",
  case when f.raw_properties->>'type' in ('water_plant','raw_water_lake') then 'Nhãn công trình/địa danh cần đối chiếu'
    when geometrytype(f.geom_cad) in ('POLYGON','MULTIPOLYGON') then 'Polygon nguồn chưa xác nhận là ranh khu đất' else null end as "candidateReason",
  coalesce((select jsonb_agg(jsonb_build_object('id',o.id::text,'landCode',o.land_code,'name',o.name,'recordStatus',o.record_status))
    from land.land_objects o where o.deleted_at is null and exists(select 1 from land.land_object_sources l where l.land_id=o.id and l.feature_id=f.id)),'[]'::jsonb) as "linkedObjects",
  ST_AsGeoJSON(f.geom_cad)::jsonb as geometry,b.input_filename as "inputFilename",s.original_filename as "sourceFilename"`
const latestBatch = `not exists (select 1 from land.import_batches newer where newer.cad_space_id=b.cad_space_id
  and newer.is_simulated=b.is_simulated and newer.input_filename=b.input_filename
  and (newer.created_at,newer.id)>(b.created_at,b.id))`
const featureFrom = 'land.gis_features f join land.import_batches b on b.id=f.batch_id join land.gis_sources s on s.id=b.source_id'
type RecordRow = Record<string, unknown> & { id: string; version: number; deletedAt: Date | null; status?: string; createdBy: string; assignedTo?: string | null }

function mapError(error: unknown): never {
  if (error instanceof AppError) throw error
  const code = (error as { code?: string })?.code
  if (code === '23505') throw new AppError(409, 'LAND_DUPLICATE', 'Hồ sơ hoặc nguồn này đã tồn tại')
  if (['23514', '23503', '22023', 'XX000'].includes(code ?? '')) throw new AppError(422, 'LAND_CONSTRAINT', 'Dữ liệu, vị trí, liên kết nguồn hoặc bước chuyển trạng thái chưa hợp lệ')
  if (code === '28000') throw new AppError(403, 'INACTIVE_ACTOR', 'Tài khoản không còn quyền cập nhật')
  throw error
}
export async function transaction<T>(actor: LandActor, note: string, run: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect()
  try {
    await client.query('begin')
    const current = await client.query('select role from public.app_users where auth_user_id=$1 and active for share', [actor.id])
    if (current.rows[0]?.role !== actor.role) throw new AppError(403, 'ROLE_CHANGED', 'Quyền tài khoản đã thay đổi, vui lòng tải lại')
    await client.query("select set_config('app.actor_id',$1,true),set_config('app.change_note',$2,true)", [actor.id, note])
    const result = await run(client)
    await client.query('commit')
    return result
  } catch (error) { await client.query('rollback'); return mapError(error) }
  finally { client.release() }
}
function forbid(): never { throw new AppError(403, 'FORBIDDEN', 'Bạn không có quyền thực hiện thao tác này') }
export async function locked(client: PoolClient, kind: 'objects' | 'changes', id: string, version: number): Promise<RecordRow> {
  const table = kind === 'objects' ? 'land_objects' : 'land_changes'
  const columns = kind === 'objects' ? objectColumns : changeColumns
  const result = await client.query<RecordRow>(`select ${columns} from land.${table} where id=$1 for update`, [id])
  const row = result.rows[0]
  if (!row || row.deletedAt) throw new AppError(404, 'LAND_NOT_FOUND', 'Hồ sơ không tồn tại hoặc đã bị xóa')
  if (row.version !== version) throw new AppError(409, 'LAND_VERSION_CONFLICT', 'Hồ sơ đã thay đổi. Tải lại trước khi cập nhật')
  return row
}
async function selectedFeature(client: PoolClient, id: string) {
  const row = (await client.query(`select f.*,ST_AsGeoJSON(f.geom_cad)::jsonb as geometry from land.gis_features f where f.id=$1`, [id])).rows[0]
  if (!row) throw new AppError(404, 'FEATURE_NOT_IMPORTED', 'Feature chưa được nhập vào kho dữ liệu')
  if (row.geometry_status !== 'accepted' || row.cad_space !== 'model' || row.disposition === 'excluded') {
    throw new AppError(422, 'FEATURE_NOT_ELIGIBLE', 'Feature chưa đủ điều kiện sử dụng làm nguồn hồ sơ')
  }
  return row
}
export async function metadata(actor: LandActor) {
  const db = getPool()
  const [types, uses, changes, spaces, users] = await Promise.all([
    db.query('select code,label from land.object_types order by code'), db.query('select code,label from land.current_uses order by code'),
    db.query('select code,label from land.change_types order by code'),
    db.query('select id::text,code,name from land.cad_spaces order by code'),
    db.query('select auth_user_id::text as id,display_name as "displayName",role from public.app_users where active order by display_name'),
  ])
  return { actor, permissions: permissions(actor.role), objectTypes: types.rows, currentUses: uses.rows, changeTypes: changes.rows, spaces: spaces.rows, users: users.rows }
}
export async function listFeatures(query: ListQuery) {
  if (!query.cadSpaceId && !query.candidates) throw new AppError(400, 'CAD_SPACE_REQUIRED', 'Chọn không gian CAD trước khi tra cứu')
  const values: unknown[] = [query.isSimulated]
  const add = (v: unknown) => { values.push(v); return `$${values.length}` }
  const conditions = ['f.is_simulated=$1', "f.cad_space='model'", "f.geometry_status='accepted'", "f.disposition<>'excluded'", latestBatch]
  if (query.cadSpaceId) conditions.push(`f.cad_space_id=${add(query.cadSpaceId)}`)
  if (query.search) { const p=add(`%${query.search.replace(/[\\%_]/g, '\\$&')}%`); conditions.push(`(f.source_feature_key ilike ${p} or f.cad_layer ilike ${p} or f.raw_properties->>'name' ilike ${p})`) }
  if (query.layer !== undefined) conditions.push(`f.cad_layer=${add(query.layer)}`)
  if (query.bbox) conditions.push(`ST_Intersects(f.geom_cad,ST_MakeEnvelope(${query.bbox.map(add).join(',')},0))`)
  if (query.candidates) {
    const labels = "f.raw_properties->>'type' in ('water_plant','raw_water_lake')"
    const polygons = "geometrytype(f.geom_cad) in ('POLYGON','MULTIPOLYGON') and f.cad_entity_type !~* '(wipeout|leader)'"
    conditions.push(query.candidateGroup === 'labels' ? labels : query.candidateGroup === 'polygons' ? `(${polygons})` : `(${labels} or (${polygons}))`)
  }
  const where = conditions.join(' and ')
  const total = await getPool().query(`select count(*)::int as n from ${featureFrom} where ${where}`, values)
  values.push(query.limit, query.offset)
  const candidateOrder=query.candidates ? "case when f.raw_properties->>'type'='water_plant' or f.raw_properties->>'name' ~* '[0-9]+ha' then 0 when f.raw_properties->>'type'='raw_water_lake' then 1 else 2 end," : ''
  const rows = await getPool().query(`select ${featureColumns} from ${featureFrom} where ${where} order by ${candidateOrder} f.source_feature_key,f.id limit $${values.length - 1} offset $${values.length}`, values)
  return { items: rows.rows, meta: { total: total.rows[0]?.n ?? 0, limit: query.limit, offset: query.offset } }
}
export async function resolveFeature(sourceKey: string, spaceCode: string) {
  const result = await getPool().query(`select ${featureColumns} from ${featureFrom} join land.cad_spaces cs on cs.id=f.cad_space_id
    where f.source_feature_key=$1 and cs.code=$2 order by b.created_at desc,b.id desc limit 1`, [sourceKey, spaceCode])
  if (!result.rows[0]) throw new AppError(404, 'FEATURE_NOT_IMPORTED', 'Feature chưa có trong kho dữ liệu đất đai')
  return result.rows[0]
}
export async function featureLayers(cadSpaceId: string, simulated: boolean) {
  const result = await getPool().query(`select f.cad_layer as name,count(*)::int as count from ${featureFrom}
    where f.cad_space_id=$1 and f.is_simulated=$2 and f.cad_space='model' and f.geometry_status='accepted'
    and f.disposition<>'excluded' and ${latestBatch} group by f.cad_layer order by f.cad_layer`,[cadSpaceId,simulated])
  return { items: result.rows }
}
export async function getCadFeature(id: string) {
  const result = await getPool().query(`select ${featureColumns} from ${featureFrom} where f.id=$1
    and f.cad_space='model' and f.geometry_status='accepted' and f.disposition<>'excluded'`,[id])
  if (!result.rows[0]) throw new AppError(404,'FEATURE_NOT_FOUND','Không tìm thấy đối tượng CAD hợp lệ')
  return result.rows[0]
}
export async function featureOverview(query: { cadSpaceId: string; isSimulated: boolean; layer?: string | undefined }) {
  const values: unknown[] = [query.cadSpaceId,query.isSimulated]
  if (query.layer !== undefined) values.push(query.layer)
  // A complete drawing for display, independent of the paginated business list.
  // Simplification uses drawing units only; source geometry is never changed.
  const result = await getPool().query(`with scope as materialized (
    select f.id,f.cad_layer,f.geom_cad from ${featureFrom} where f.cad_space_id=$1 and f.is_simulated=$2
    and f.cad_space='model' and f.geometry_status='accepted' and f.disposition<>'excluded' and ${latestBatch}
    ${query.layer !== undefined ? 'and f.cad_layer=$3' : ''}
  ), extent as (select ST_Extent(geom_cad) as box,count(*)::int as total from scope)
  select coalesce((select jsonb_agg(jsonb_build_object('id',id::text,'cadLayer',cad_layer,'geometry',
    ST_AsGeoJSON(ST_SimplifyPreserveTopology(geom_cad,
      greatest(ST_XMax(e.box)-ST_XMin(e.box),ST_YMax(e.box)-ST_YMin(e.box))/15000),3)::jsonb)) from scope),'[]'::jsonb) as items,
    jsonb_build_object('total',e.total,'bounds',case when e.total>0 then jsonb_build_array(ST_XMin(e.box),ST_YMin(e.box),ST_XMax(e.box),ST_YMax(e.box)) else null end,
      'cadSpaceId',$1::text,'isSimulated',$2::boolean,'srid',0,'displaySimplified',true) as meta from extent e`,values)
  return result.rows[0]
}
export async function featureContext(query: { cadSpaceId: string; isSimulated: boolean; bbox: [number,number,number,number]; layer?: string | undefined }) {
  const values: unknown[] = [query.cadSpaceId,query.isSimulated,...query.bbox]
  const where = `f.cad_space_id=$1 and f.is_simulated=$2 and f.cad_space='model' and f.geometry_status='accepted'
    and f.disposition<>'excluded' and f.geom_cad && ST_MakeEnvelope($3,$4,$5,$6,0) and ${latestBatch}${query.layer !== undefined ? ' and f.cad_layer=$7' : ''}`
  if (query.layer !== undefined) values.push(query.layer)
  // Window count keeps the displayed total and the capped result in one snapshot.
  const result = await getPool().query(`select f.id::text,ST_AsGeoJSON(f.geom_cad)::jsonb as geometry,f.cad_layer as "cadLayer",
    count(*) over()::int as total from ${featureFrom} where ${where} order by f.source_feature_key,f.id limit 1000`,values)
  return { items: result.rows.map(({ total: _total,...r }) => { void _total; return r }),meta: { total: result.rows[0]?.total ?? 0,limit: 1000 } }
}
function recordFilter(kind: 'objects' | 'changes',query: ListQuery,actor: LandActor,spatial?: SpatialQuery) {
  if (query.deleted === 'deleted' && actor.role !== 'admin') forbid()
  const table = kind === 'objects' ? 'land_objects' : 'land_changes'
  const values: unknown[] = [query.isSimulated]
  const where = [`is_simulated=$1`, `deleted_at is ${query.deleted === 'deleted' ? 'not ' : ''}null`]
  const add = (value: unknown) => { values.push(value); return `$${values.length}` }
  if (query.cadSpaceId) where.push(`cad_space_id=${add(query.cadSpaceId)}`)
  if (query.search) { const p = add(`%${query.search.replace(/[\\%_]/g, '\\$&')}%`); where.push(`(${kind === 'objects' ? 'name' : 'title'} ilike ${p} or ${kind === 'objects' ? 'land_code' : 'change_code'} ilike ${p})`) }
  if (kind === 'changes' && query.status) where.push(`status=${add(query.status)}`)
  if (kind === 'changes' && query.landId) where.push(`land_id=${add(query.landId)}`)
  if (kind === 'objects') {
    if (query.objectType) where.push(`object_type=${add(query.objectType)}`)
    if (query.currentUse) where.push(`current_use=${add(query.currentUse)}`)
    if (query.recordStatus) where.push(`record_status=${add(query.recordStatus)}`)
    if (query.organization) where.push(`managing_organization ilike ${add(`%${query.organization.replace(/[\\%_]/g,'\\$&')}%`)}`)
    if (query.boundary !== 'all') where.push(`geometry_role ${query.boundary === 'with' ? '<>' : '='} 'representative_location'`)
  }
  if (query.gps !== 'all') where.push(`gps_point is ${query.gps === 'with' ? 'not ' : ''}null`)
  if (query.bbox) where.push(`ST_Intersects(geom_cad,ST_MakeEnvelope(${query.bbox.map(add).join(',')},0))`)
  if (spatial?.mode === 'cad_bbox') where.push(`ST_Intersects(geom_cad,ST_MakeEnvelope(${spatial.bbox.map(add).join(',')},0))`)
  let distanceColumn = ''; let orderBy = 'updated_at desc,id'
  if (query.sort === 'updated_asc') orderBy='updated_at asc,id'
  if (query.sort === 'name_asc' || query.sort === 'name_desc') orderBy=`${kind === 'objects' ? 'name' : 'title'} ${query.sort === 'name_asc' ? 'asc' : 'desc'},id`
  if (spatial?.mode === 'gps_radius') {
    const lng = add(spatial.longitude); const lat = add(spatial.latitude); const radius = add(spatial.radiusM)
    const centre = `ST_SetSRID(ST_MakePoint(${lng},${lat}),4326)::geography`
    where.push(`gps_point is not null and ST_DWithin(gps_point::geography,${centre},${radius})`)
    distanceColumn = `,ST_Distance(gps_point::geography,${centre}) as "distanceM"`; orderBy = '"distanceM",id'
  } else if (spatial?.mode === 'gps_bbox') where.push(`gps_point is not null and ST_Intersects(gps_point,ST_MakeEnvelope(${spatial.bbox.map(add).join(',')},4326))`)
  const filter = where.join(' and ')
  return { table,values,filter,distanceColumn,orderBy,add }
}
export async function listRecords(kind: 'objects' | 'changes', query: ListQuery, actor: LandActor, spatial?: SpatialQuery) {
  const { table,values,filter,distanceColumn,orderBy,add } = recordFilter(kind,query,actor,spatial)
  const count = await getPool().query(`select count(*)::int as n from land.${table} where ${filter}`, values)
  const limit = add(query.limit); const offset = add(query.offset)
  const result = await getPool().query(`select ${kind === 'objects' ? objectColumns : changeColumns}${distanceColumn} from land.${table} where ${filter} order by ${orderBy} limit ${limit} offset ${offset}`, values)
  return { items: result.rows, meta: { total: count.rows[0]?.n ?? 0, limit: query.limit, offset: query.offset, ...(spatial ? { spatial: { mode: spatial.mode, srid: spatial.mode === 'cad_bbox' ? 0 : 4326, distanceUnit: spatial.mode === 'gps_radius' ? 'metre' : null } } : {}) } }
}
export async function objectCsv(query: ListQuery,actor: LandActor) {
  const f=recordFilter('objects',query,actor); const client=await getPool().connect()
  try {
    await client.query('begin isolation level repeatable read read only')
    const n=(await client.query(`select count(*)::int as n from land.land_objects where ${f.filter}`,f.values)).rows[0].n
    if (n>50000) throw new AppError(413,'REPORT_TOO_LARGE','Thu hẹp bộ lọc để xuất tối đa 50.000 hồ sơ')
    const rows=(await client.query(`select ${objectColumns} from land.land_objects where ${f.filter} order by ${f.orderBy}`,f.values)).rows
    await client.query('commit')
    const headers=['Mã hồ sơ','Tên','Loại','Hiện trạng','Trạng thái','Địa chỉ','Địa danh','Đơn vị quản lý','Diện tích theo hồ sơ (m²)','Nguồn diện tích','Ngày tài liệu','Vai trò geometry','Có GPS','Nguồn dữ liệu']
    return '\uFEFF'+[headers,...rows.map((r) => [r.landCode,r.name,r.objectType,r.currentUse,r.recordStatus,r.addressNote,r.localityLabel,r.managingOrganization,r.declaredAreaM2,r.areaSource,r.areaSourceDate,r.geometryRole,r.gpsPoint ? 'Có' : 'Chưa có',r.isSimulated ? 'Mô phỏng' : 'Theo nguồn'])].map((r) => r.map(csvCell).join(',')).join('\r\n')+'\r\n'
  } catch(error) { await client.query('rollback'); throw error }
  finally { client.release() }
}
export async function getRecord(kind: 'objects' | 'changes', id: string, actor: LandActor) {
  const table = kind === 'objects' ? 'land_objects' : 'land_changes'
  const result = await getPool().query(`select ${kind === 'objects' ? objectColumns : changeColumns} from land.${table} where id=$1`, [id])
  if (!result.rows[0]) throw new AppError(404, 'LAND_NOT_FOUND', 'Không tìm thấy hồ sơ')
  if (result.rows[0].deletedAt && actor.role !== 'admin') forbid()
  if (kind === 'changes') return result.rows[0]
  const sources = await getPool().query(`select ${featureColumns},l.relation_role as "relationRole",l.is_reviewed as "isReviewed",l.review_note as "reviewNote"
    from land.land_object_sources l join land.gis_features f on f.id=l.feature_id
    join land.import_batches b on b.id=f.batch_id join land.gis_sources s on s.id=b.source_id where l.land_id=$1`, [id])
  return { ...result.rows[0], sources: sources.rows }
}
export async function history(kind: 'objects' | 'changes', id: string, actor: LandActor) {
  await getRecord(kind, id, actor)
  const table = kind === 'objects' ? 'land_object_history' : 'land_change_history'
  const key = kind === 'objects' ? 'land_id' : 'change_id'
  const result = await getPool().query(`select h.id::text,h.event_type as "eventType",h.actor_id::text as "actorId",u.display_name as "actorName",h.note,
    h.occurred_at as "occurredAt",h.before_record as "beforeRecord",h.after_record as "afterRecord"
    ${kind === 'changes' ? ',h.from_status as "fromStatus",h.to_status as "toStatus"' : ''}
    from land.${table} h join public.app_users u on u.auth_user_id=h.actor_id where h.${key}=$1 order by h.id`, [id])
  return { items: result.rows }
}
export async function createObject(actor: LandActor, input: PromoteInput | CreateObjectInput, promote: boolean) {
  if (promote ? actor.role !== 'admin' : actor.role === 'technician') forbid()
  const id = await transaction(actor, promote ? (input as PromoteInput).reviewNote : 'Tạo hồ sơ thủ công với nguồn CAD tham chiếu', async (client) => {
    const feature = await selectedFeature(client, input.featureId)
    const promotion = input as PromoteInput
    const role = promote ? promotion.geometryRole : 'representative_location'
    if (role === 'site_extent' && !['Polygon', 'MultiPolygon'].includes(feature.geometry.type)) throw new AppError(422, 'BOUNDARY_REQUIRED', 'Feature được chọn chưa có geometry vùng để làm ranh khu đất')
    const position = promote ? promotion.representativePosition : (input as CreateObjectInput).position
    const result = await client.query(`insert into land.land_objects
      (name,object_type,current_use,description,cad_space_id,is_simulated,geometry_role,geom_cad,record_status,review_note,
       address_note,locality_label,managing_organization,declared_area_m2,area_source,area_source_date)
      select $1,$2,$3,$4,cad_space_id,is_simulated,$5,
        case when $5='site_extent' then geom_cad
          when $6::float8 is not null then ${promote ? 'ST_ClosestPoint(geom_cad,ST_SetSRID(ST_MakePoint($6,$7),0))' : 'ST_SetSRID(ST_MakePoint($6,$7),0)'}
          else ST_PointOnSurface(geom_cad) end,
        $8,$9,$11,$12,$13,$14,$15,$16 from land.gis_features where id=$10 returning id::text`,
    [input.name, input.objectType, input.currentUse, input.description, role, position?.[0] ?? null, position?.[1] ?? null, promote ? 'source_reviewed' : 'draft', promote ? promotion.reviewNote : '', feature.id,
      input.addressNote,input.localityLabel,input.managingOrganization,input.declaredAreaM2,input.areaSource,input.areaSourceDate])
    const newId = result.rows[0]!.id as string
    await client.query(`insert into land.land_object_sources
      (land_id,feature_id,cad_space_id,is_simulated,relation_role,is_reviewed,review_note)
      values ($1,$2,$3,$4,$5,$6,$7)`, [newId, feature.id, feature.cad_space_id, feature.is_simulated,
      promote ? (role === 'site_extent' ? 'boundary' : 'location') : 'context', promote, promote ? promotion.reviewNote : ''])
    return newId
  })
  return getRecord('objects', id, actor)
}
export async function reviewObject(actor: LandActor, id: string, input: ReviewObjectInput) {
  if (actor.role !== 'admin') forbid()
  await transaction(actor, input.reviewNote, async (client) => {
    const row = await locked(client, 'objects', id, input.version)
    if (row.objectType === 'unclassified_site' || row.recordStatus === 'archived') throw new AppError(422, 'REVIEW_NOT_READY', 'Cần phân loại hồ sơ và đưa về trạng thái đang theo dõi trước khi đối chiếu')
    const feature = await selectedFeature(client, input.featureId)
    if (feature.cad_space_id !== row.cadSpaceId || feature.is_simulated !== row.isSimulated) throw new AppError(422, 'SOURCE_MISMATCH', 'Nguồn phải cùng không gian CAD và phạm vi thật/mô phỏng')
    if (input.geometryRole === 'site_extent' && !['Polygon','MultiPolygon'].includes(feature.geometry.type)) throw new AppError(422, 'BOUNDARY_REQUIRED', 'Nguồn ranh giới phải là polygon đã đối chiếu')
    await client.query("select set_config('app.review_object_id',$1,true)", [id])
    // Link first; deferred provenance checks see the complete review at commit.
    await client.query(`insert into land.land_object_sources(land_id,feature_id,cad_space_id,is_simulated,relation_role,is_reviewed,review_note)
      values ($1,$2,$3,$4,$5,true,$6) on conflict (land_id,feature_id,relation_role) do update set is_reviewed=true,review_note=excluded.review_note`,
    [id,feature.id,row.cadSpaceId,row.isSimulated,input.geometryRole === 'site_extent' ? 'boundary' : 'location',input.reviewNote])
    await client.query(`update land.land_objects set record_status='source_reviewed',review_note=$2,geometry_role=$3,
      geom_cad=case when $3='site_extent' then (select geom_cad from land.gis_features where id=$4)
        when $5::float8 is not null then ST_SetSRID(ST_MakePoint($5,$6),0) else geom_cad end where id=$1`,
    [id,input.reviewNote,input.geometryRole,feature.id,input.representativePosition?.[0] ?? null,input.representativePosition?.[1] ?? null])
  })
  return getRecord('objects', id, actor)
}
export async function updateObject(actor: LandActor, id: string, input: UpdateObjectInput) {
  if (actor.role === 'technician') forbid()
  await transaction(actor, 'Cập nhật hồ sơ khu đất/công trình', async (client) => {
    await locked(client, 'objects', id, input.version)
    const fields = { name: 'name', objectType: 'object_type', currentUse: 'current_use', description: 'description', recordStatus: 'record_status',
      addressNote: 'address_note',localityLabel: 'locality_label',managingOrganization: 'managing_organization',declaredAreaM2: 'declared_area_m2',areaSource: 'area_source',areaSourceDate: 'area_source_date' }
    const values: unknown[] = [id]
    const changes = Object.entries(fields).filter(([key]) => input[key as keyof UpdateObjectInput] !== undefined).map(([key, column]) => { values.push(input[key as keyof UpdateObjectInput]); return `${column}=$${values.length}` })
    await client.query(`update land.land_objects set ${changes.join(',')} where id=$1`, values)
  })
  return getRecord('objects', id, actor)
}
export async function createChange(actor: LandActor, input: CreateChangeInput) {
  const id = await transaction(actor, 'Ghi nhận hiện trạng', async (client) => {
    let space = input.cadSpaceId; let simulated = input.isSimulated
    let geometry: unknown
    if (input.landId) {
      const object = (await client.query('select *,ST_AsGeoJSON(ST_PointOnSurface(geom_cad))::jsonb as point from land.land_objects where id=$1 and deleted_at is null for update', [input.landId])).rows[0]
      if (!object) throw new AppError(404, 'LAND_NOT_FOUND', 'Hồ sơ liên quan không tồn tại hoặc đã bị xóa')
      if (space && space !== object.cad_space_id) throw new AppError(422, 'CAD_SPACE_MISMATCH', 'Vị trí và hồ sơ không cùng không gian CAD')
      space = object.cad_space_id; simulated = object.is_simulated; geometry = object.point
    }
    if (input.position) geometry = { type: 'Point', coordinates: input.position }
    const result = await client.query(`insert into land.land_changes
      (land_id,cad_space_id,is_simulated,title,change_type,priority,description,observed_at,geom_cad)
      values ($1,$2,$3,$4,$5,$6,$7,$8,ST_SetSRID(ST_GeomFromGeoJSON($9::jsonb),0)) returning id::text`,
    [input.landId ?? null, space, simulated, input.title, input.changeType, input.priority, input.description, input.observedAt, JSON.stringify(geometry)])
    return result.rows[0]!.id as string
  })
  return getRecord('changes', id, actor)
}
export async function updateChange(actor: LandActor, id: string, input: UpdateChangeInput) {
  await transaction(actor, 'Cập nhật phiếu hiện trạng', async (client) => {
    const row = await locked(client, 'changes', id, input.version)
    if (actor.role === 'technician' && (input.priority !== undefined || input.changeType !== undefined
      || row.status === 'resolved' || !(row.assignedTo === actor.id || (row.createdBy === actor.id && row.status === 'new')))) forbid()
    const fields = { title: 'title', description: 'description', priority: 'priority', changeType: 'change_type' }
    const values: unknown[] = [id]
    const changes = Object.entries(fields).filter(([key]) => input[key as keyof UpdateChangeInput] !== undefined).map(([key, column]) => { values.push(input[key as keyof UpdateChangeInput]); return `${column}=$${values.length}` })
    await client.query(`update land.land_changes set ${changes.join(',')} where id=$1`, values)
  })
  return getRecord('changes', id, actor)
}
export async function assignChange(actor: LandActor, id: string, input: AssignmentInput) {
  if (actor.role === 'technician') forbid()
  await transaction(actor, input.note || 'Phân công xử lý', async (client) => {
    await locked(client, 'changes', id, input.version)
    await client.query('update land.land_changes set assigned_to=$2 where id=$1', [id, input.assigneeId])
  })
  return getRecord('changes', id, actor)
}
export async function transitionChange(actor: LandActor, id: string, input: StatusInput) {
  await transaction(actor, input.note, async (client) => {
    const row = await locked(client, 'changes', id, input.version)
    if (row.status === input.status) throw new AppError(422, 'SAME_STATUS', 'Hồ sơ đã ở trạng thái này')
    if (actor.role === 'technician' && (row.assignedTo !== actor.id
      || !((row.status === 'new' && input.status === 'in_progress') || (row.status === 'in_progress' && input.status === 'resolved')))) forbid()
    await client.query('update land.land_changes set status=$2 where id=$1', [id, input.status])
  })
  return getRecord('changes', id, actor)
}
export async function deleteRecord(actor: LandActor, kind: 'objects' | 'changes', id: string, input: DeleteInput) {
  if (actor.role !== 'admin') forbid()
  const table = kind === 'objects' ? 'land_objects' : 'land_changes'
  await transaction(actor, input.note, async (client) => {
    await locked(client, kind, id, input.version)
    await client.query(`update land.${table} set deleted_at=now() where id=$1`, [id])
  })
  return getRecord(kind, id, actor)
}
export async function updateGps(actor: LandActor, kind: 'objects' | 'changes', id: string, input: GpsInput) {
  if (kind === 'objects' && actor.role === 'technician') forbid()
  const table = kind === 'objects' ? 'land_objects' : 'land_changes'
  await transaction(actor, input.note, async (client) => {
    const row = await locked(client, kind, id, input.version)
    if (kind === 'changes' && actor.role === 'technician' && (row.status === 'resolved'
      || !(row.assignedTo === actor.id || (row.createdBy === actor.id && row.status === 'new')))) forbid()
    if (input.clear) {
      await client.query(`update land.${table} set gps_point=null,gps_accuracy_m=null,gps_captured_at=null,gps_captured_by=null,gps_method=null where id=$1`, [id])
    } else {
      await client.query(`update land.${table} set gps_point=ST_SetSRID(ST_MakePoint($2,$3),4326),gps_accuracy_m=$4,
        gps_captured_at=$5,gps_method='browser_geolocation' where id=$1`, [id, input.longitude, input.latitude, input.accuracyM, input.capturedAt])
    }
  })
  return getRecord(kind, id, actor)
}
