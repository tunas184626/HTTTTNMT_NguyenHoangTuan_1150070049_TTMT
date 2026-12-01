import type { PoolClient } from 'pg'
import { getPool } from '../../db/pool.js'
import { AppError } from '../../shared/errors.js'
import type { ReportQuery } from './schemas.js'

function filters(query: ReportQuery) {
  const values: unknown[] = [query.isSimulated]
  const add = (value: unknown) => { values.push(value); return `$${values.length}` }
  const objects = ['o.deleted_at is null', 'o.is_simulated=$1']
  const changes = ['c.deleted_at is null', 'c.is_simulated=$1']
  const features = ['f.is_simulated=$1']
  if (query.cadSpaceId) { const p = add(query.cadSpaceId); objects.push(`o.cad_space_id=${p}`); changes.push(`c.cad_space_id=${p}`); features.push(`f.cad_space_id=${p}`) }
  if (query.landId) { const p = add(query.landId); objects.push(`o.id=${p}`); changes.push(`c.land_id=${p}`) }
  if (query.from) changes.push(`c.observed_at >= (${add(query.from)}::date::timestamp at time zone 'Asia/Ho_Chi_Minh')`)
  if (query.to) changes.push(`c.observed_at < ((${add(query.to)}::date + 1)::timestamp at time zone 'Asia/Ho_Chi_Minh')`)
  if (query.status) changes.push(`c.status=${add(query.status)}`)
  if (query.changeType) changes.push(`c.change_type=${add(query.changeType)}`)
  if (query.priority) changes.push(`c.priority=${add(query.priority)}`)
  if (query.search) { const p = add(`%${query.search.replace(/[\\%_]/g, '\\$&')}%`); changes.push(`(c.title ilike ${p} or c.change_code ilike ${p})`) }
  features.push(`not exists (select 1 from land.import_batches newer where newer.cad_space_id=b.cad_space_id
    and newer.is_simulated=b.is_simulated and newer.input_filename=b.input_filename
    and (newer.created_at,newer.id)>(b.created_at,b.id))`)
  return { values, objects: objects.join(' and '), changes: changes.join(' and '), features: features.join(' and ') }
}
export async function reportSummary(query: ReportQuery) {
  const f = filters(query)
  const result = await getPool().query(`with object_scope as (select o.* from land.land_objects o where ${f.objects}),
    change_scope as (select c.* from land.land_changes c where ${f.changes}),
    feature_scope as (select f.* from land.gis_features f join land.import_batches b on b.id=f.batch_id where ${f.features})
    select
      (select jsonb_build_object('total',count(*),'reviewed',count(*) filter(where record_status='source_reviewed'),
        'pending',count(*) filter(where record_status in ('draft','pending_review')),
        'withoutBoundary',count(*) filter(where geometry_role='representative_location'),
        'withGps',count(*) filter(where gps_point is not null),
        'withoutSource',count(*) filter(where not exists(select 1 from land.land_object_sources l where l.land_id=object_scope.id))) from object_scope) as objects,
      (select jsonb_build_object('total',count(*),'new',count(*) filter(where status='new'),
        'inProgress',count(*) filter(where status='in_progress'),'resolved',count(*) filter(where status='resolved'),
        'unassigned',count(*) filter(where status<>'resolved' and assigned_to is null),
        'withGps',count(*) filter(where gps_point is not null),
        'resolutionSamples',count(*) filter(where status='resolved' and resolved_at>=observed_at),
        'resolvedMissingTiming',count(*) filter(where status='resolved' and (resolved_at is null or resolved_at<observed_at)),
        'meanResolutionHours',avg(extract(epoch from (resolved_at-observed_at))/3600) filter(where status='resolved' and resolved_at>=observed_at)) from change_scope) as changes,
      (select jsonb_build_object('total',count(*),'accepted',count(*) filter(where geometry_status='accepted'),
        'quarantined',count(*) filter(where geometry_status='quarantined'),'excluded',count(*) filter(where disposition='excluded')) from feature_scope) as sources,
      coalesce((select jsonb_agg(t) from (select ct.code,ct.label,count(c.id)::int as count from land.change_types ct left join change_scope c on c.change_type=ct.code group by ct.code,ct.label order by ct.code) t),'[]') as "byType",
      coalesce((select jsonb_agg(t) from (select status as code,count(*)::int as count from change_scope group by status order by status) t),'[]') as "byStatus",
      coalesce((select jsonb_agg(t) from (select priority as code,count(*)::int as count from change_scope group by priority order by priority) t),'[]') as "byPriority",
      coalesce((select jsonb_agg(t) from (select to_char(observed_at at time zone 'Asia/Ho_Chi_Minh','YYYY-MM-DD') as day,count(*)::int as count from change_scope group by 1 order by 1) t),'[]') as daily,
      coalesce((select jsonb_agg(t) from (select ct.code,ct.label,count(o.id)::int as count from land.object_types ct left join object_scope o on o.object_type=ct.code group by ct.code,ct.label order by ct.code) t),'[]') as "objectsByType",
      clock_timestamp() as "generatedAt"`, f.values)
  return { ...result.rows[0], scope: { timezone: 'Asia/Ho_Chi_Minh', isSimulated: query.isSimulated, cadSpaceId: query.cadSpaceId ?? null,
    from: query.from ?? null, to: query.to ?? null, timeField: 'observed_at', objectsPeriodIndependent: true, sourcesPeriodIndependent: true } }
}
const reportColumns = `c.id::text,c.change_code as "changeCode",c.title,ct.label as "changeType",c.status,c.priority,
  o.land_code as "landCode",o.name as "landName",u.display_name as "assigneeName",c.observed_at as "observedAt",c.resolved_at as "resolvedAt",
  c.description,c.resolution_note as "resolutionNote",ST_X(c.gps_point) as longitude,ST_Y(c.gps_point) as latitude,
  c.gps_accuracy_m as "gpsAccuracyM",c.gps_captured_at as "gpsCapturedAt",c.is_simulated as "isSimulated"`
const reportFrom = `land.land_changes c left join land.land_objects o on o.id=c.land_id
  left join public.app_users u on u.auth_user_id=c.assigned_to join land.change_types ct on ct.code=c.change_type`
async function readSnapshot<T>(run: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect()
  try { await client.query('begin isolation level repeatable read read only'); const value = await run(client); await client.query('commit'); return value }
  catch (error) { await client.query('rollback'); throw error }
  finally { client.release() }
}
export async function reportDetails(query: ReportQuery) {
  const f = filters(query)
  return readSnapshot(async (client) => {
    const total = (await client.query(`select count(*)::int as n from land.land_changes c where ${f.changes}`, f.values)).rows[0]!.n as number
    const values = [...f.values, query.limit, query.offset]
    const rows = await client.query(`select ${reportColumns} from ${reportFrom} where ${f.changes} order by c.observed_at desc,c.id limit $${values.length - 1} offset $${values.length}`, values)
    return { items: rows.rows, meta: { total, limit: query.limit, offset: query.offset, timezone: 'Asia/Ho_Chi_Minh', timeField: 'observed_at' } }
  })
}
export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '""'
  let text = value instanceof Date ? value.toISOString() : String(value)
  if (typeof value === 'string' && /^[\s\uFEFF]*[=+@-]/u.test(text)) text = `'${text}`
  return `"${text.split('\u0000').join('').replace(/"/g, '""')}"`
}
export async function reportCsv(query: ReportQuery): Promise<string> {
  const f = filters(query)
  return readSnapshot(async (client) => {
    const total = (await client.query(`select count(*)::int as n from land.land_changes c where ${f.changes}`, f.values)).rows[0]!.n as number
    if (total > 50000) throw new AppError(413, 'REPORT_TOO_LARGE', 'Báo cáo vượt 50.000 hồ sơ; thu hẹp bộ lọc trước khi tải')
    const rows = (await client.query(`select ${reportColumns} from ${reportFrom} where ${f.changes} order by c.observed_at desc,c.id`, f.values)).rows
    if (rows.length !== total) throw new AppError(409, 'REPORT_INCOMPLETE', 'Chưa thể tạo báo cáo đầy đủ, vui lòng tải lại')
    const statuses: Record<string, string> = { new: 'Mới ghi nhận', in_progress: 'Đang xử lý', resolved: 'Đã xử lý' }
    const priorities: Record<string, string> = { low: 'Thấp', medium: 'Trung bình', high: 'Cao' }
    const header = ['ID','Mã phiếu','Tiêu đề','Loại ghi nhận','Trạng thái','Ưu tiên','Mã hồ sơ đất','Tên hồ sơ đất','Người phụ trách','Ghi nhận (UTC)','Hoàn tất (UTC)','Nội dung','Kết quả','Kinh độ GPS','Vĩ độ GPS','Độ chính xác GPS (m)','Lấy GPS (UTC)','Nguồn dữ liệu']
    return '\uFEFF' + [header, ...rows.map((r) => [r.id,r.changeCode,r.title,r.changeType,statuses[r.status],priorities[r.priority],r.landCode,r.landName,r.assigneeName,r.observedAt,r.resolvedAt,r.description,r.resolutionNote,r.longitude,r.latitude,r.gpsAccuracyM,r.gpsCapturedAt,r.isSimulated ? 'Mô phỏng' : 'Theo nguồn'])].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n'
  })
}
