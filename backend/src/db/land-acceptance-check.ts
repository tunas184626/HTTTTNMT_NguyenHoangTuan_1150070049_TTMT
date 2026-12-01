import { randomUUID } from 'node:crypto'
import { createServer, type Server } from 'node:http'
import { writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import os from 'node:os'
import { exportJWK, generateKeyPair, SignJWT } from 'jose'
import pg from 'pg'

const target = process.env.LAND_ACCEPTANCE_DATABASE_URL
if (!target) throw new Error('Set LAND_ACCEPTANCE_DATABASE_URL to a disposable local land_acceptance_test database')
const url = new URL(target)
if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || url.pathname !== '/land_acceptance_test') throw new Error('Acceptance checks only run against local land_acceptance_test')
const db = new pg.Client({ connectionString: target })
const output = fileURLToPath(new URL('../../../docs/LAND_ACCEPTANCE_RESULTS.json', import.meta.url))
const checks: Array<{ name: string; passed: boolean }> = []
const metrics: Array<{ name: string; samples: number; minMs: number; p50Ms: number; p95Ms: number; maxMs: number }> = []
const evidence: Record<string, unknown> = { status: 'running', startedAt: new Date().toISOString(), checks, metrics,
  environment: { node: process.version, cpu: os.cpus()[0]?.model, hostMemoryGiB: Math.round(os.totalmem() / 2 ** 30), database: 'land_acceptance_test', timing: 'HTTP end-to-end after JWT/JWKS warm-up; local, not production performance' } }
function check(name: string, condition: unknown): asserts condition {
  checks.push({ name, passed: Boolean(condition) }); if (!condition) throw new Error(`FAIL ${name}`); console.log(`PASS ${name}`)
}
interface Row { id: string; version: number; status: string; gpsPoint: { coordinates: number[] } | null; gpsCapturedBy: string | null; geometry: object; distanceM?: number }
interface Summary { objects: { total: number; withGps: number }; changes: { total: number; new: number; inProgress: number; resolved: number; withGps: number; resolutionSamples: number; meanResolutionHours: number | null }; sources: { total: number; quarantined: number }; byType: Array<{ count: number }>; byPriority: Array<{ count: number }> }
interface Page { items: Row[]; meta: { total: number; limit: number; offset: number } }
async function listen(server: Server) { await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve)); const a = server.address(); if (!a || typeof a === 'string') throw new Error('Missing server port'); return a.port }
async function close(server: Server) { await new Promise<void>((resolve) => server.close(() => resolve())) }
function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = []; let cell = ''; let quoted = false
  const input = text.replace(/^\uFEFF/u, '')
  for (let i = 0; i < input.length; i++) {
    const c = input[i]
    if (c === '"') { if (quoted && input[i + 1] === '"') { cell += '"'; i++ } else quoted = !quoted }
    else if (c === ',' && !quoted) { row.push(cell); cell = '' }
    else if ((c === '\r' || c === '\n') && !quoted) { if (c === '\r' && input[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = '' }
    else cell += c
  }
  if (cell || row.length) { row.push(cell); rows.push(row) }
  if (quoted) throw new Error('Invalid quoted CSV')
  return rows
}
async function main() {
  await writeFile(output, JSON.stringify(evidence, null, 2) + '\n')
  await db.connect()
  const key = await generateKeyPair('ES256')
  const jwk = { ...await exportJWK(key.publicKey), kid: 'acceptance-key', alg: 'ES256', use: 'sig' }
  const jwks = createServer((_req, res) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ keys: [jwk] })) })
  const issuer = `http://127.0.0.1:${await listen(jwks)}`
  process.env.DATABASE_URL = target; process.env.DATABASE_SSL = 'false'; process.env.AUTH_MODE = 'supabase'; process.env.SUPABASE_URL = issuer; process.env.NODE_ENV = 'test'
  const { createApp } = await import('../app.js'); const { closePool } = await import('./pool.js')
  const server = createServer(createApp()); const base = `http://127.0.0.1:${await listen(server)}/api/land`
  const ids = { admin: randomUUID(), manager: randomUUID(), technician: randomUUID(), outsider: randomUUID() }
  const tokens: Record<string, string> = {}
  const prefix = `ACC-${randomUUID().slice(0, 8)}`
  async function raw(who: string, path: string, method = 'GET', body?: object) {
    return fetch(base + path, { method, headers: { Authorization: `Bearer ${tokens[who] ?? 'invalid'}`, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) })
  }
  async function call<T = Row>(who: string, path: string, method = 'GET', body?: object, status = 200): Promise<T> {
    const response = await raw(who, path, method, body); const data = await response.json() as T
    if (response.status !== status) throw new Error(`${method} ${path}: expected ${status}, got ${response.status} ${JSON.stringify(data)}`)
    return data
  }
  try {
    const existing = (await db.query('select count(*)::int as n from land.land_objects')).rows[0]?.n
    if (existing !== 0) throw new Error('Acceptance requires a fresh business database; recreate the disposable land_acceptance_test database, migrate and import CAD before retrying')
    for (const [role, id] of Object.entries(ids)) {
      await db.query('insert into public.app_users(auth_user_id,display_name,role) values ($1,$2,$3)', [id, `${prefix} ${role}`, role === 'outsider' ? 'technician' : role])
      tokens[role] = await new SignJWT({ role: 'authenticated' }).setProtectedHeader({ alg: 'ES256', kid: jwk.kid }).setSubject(id).setIssuer(`${issuer}/auth/v1`).setAudience('authenticated').setIssuedAt().setExpirationTime('10m').sign(key.privateKey)
    }
    const version = (await db.query('select version() as postgres,postgis_lib_version() as postgis')).rows[0]
    evidence.databaseVersion = version
    const quality = (await db.query(`select count(*)::int as total,count(*) filter(where geometry_status='quarantined')::int as quarantined,
      count(*) filter(where geometry_status='accepted' and not land.valid_cad_geometry(geom_cad))::int as invalid_accepted
      from land.gis_features f join land.import_batches b on b.id=f.batch_id where b.input_filename like 'normalized/entities.geojson#%' and not f.is_simulated`)).rows[0]
    evidence.sourceAudit = quality
    check('full CAD snapshot has 21,272 features and 103 quarantined geometries', quality?.total === 21272 && quality?.quarantined === 103)
    check('accepted CAD geometries are valid, finite, 2D SRID 0', quality?.invalid_accepted === 0)
    const spaces = (await db.query<{ id: string; code: string }>('select id::text,code from land.cad_spaces')).rows
    const space = spaces.find((s) => s.code === 'cad_base')!.id; const other = spaces.find((s) => s.code === 'irrigation')!.id
    async function source(frame: string, positions: number[][]) {
      const sourceId = randomUUID(); const batchId = randomUUID(); const featureIds = positions.map(() => randomUUID())
      await db.query('begin'); await db.query("select set_config('app.actor_id',$1,true)", [ids.admin])
      await db.query("insert into land.gis_sources(id,code,name,original_filename,cad_space_id,is_simulated) values ($1,$2,'Acceptance simulation','acceptance.dwg',$3,true)", [sourceId, `${prefix}-${sourceId}`, frame])
      await db.query(`insert into land.import_batches(id,source_id,cad_space_id,is_simulated,input_filename,input_sha256,recipe_version,coordinate_input,input_feature_count,accepted_feature_count,quarantined_feature_count)
        values ($1,$2,$3,true,$4,$5,'acceptance-v1','raw_qgis',$6,$6,0)`, [batchId, sourceId, frame, `${prefix}-${sourceId}.geojson`, 'f'.repeat(64), positions.length])
      for (let i = 0; i < positions.length; i++) await db.query(`insert into land.gis_features
        (id,batch_id,cad_space_id,is_simulated,source_feature_key,cad_layer,cad_entity_type,cad_space,raw_geometry,geometry_status,geom_cad)
        values ($1,$2,$3,true,$4,'Acceptance','AcDbPoint','model',$5::jsonb,'accepted',ST_SetSRID(ST_GeomFromGeoJSON($5::jsonb),0))`, [featureIds[i], batchId, frame, `${prefix}-${i}`, JSON.stringify({ type: 'Point', coordinates: positions[i] })])
      await db.query('commit'); return featureIds
    }
    const features = await source(space, [[1000, 2000], [5000, 7000]])
    const cross = await source(other, [[1000, 2000]])
    const promote = (featureId: string, name: string) => call<Row>('admin', '/objects/promote', 'POST', { featureId, name, objectType: 'facility_site', currentUse: 'unknown', description: 'Acceptance simulation', geometryRole: 'representative_location', confirmedSource: true, reviewNote: 'Fixture source checked in disposable acceptance environment' }, 201)
    let a = await promote(features[0]!, `${prefix} A`); const b = await promote(features[1]!, `${prefix} B`); let c = await promote(cross[0]!, `${prefix} C`)
    const fixtures = Array.from({ length: 240 }, (_, i) => ({ id: randomUUID(), landId: i % 2 ? b.id : a.id,
      title: i === 4 ? `=1+1 ${prefix}` : `${prefix} observation ${i}`, priority: ['low', 'medium', 'high'][i % 3],
      changeType: ['observed_use_change', 'boundary_discrepancy', 'construction_activity', 'boundary_impact', 'surface_condition_change', 'needs_verification'][i % 6],
      description: i === 4 ? 'Ghi chú "kiểm tra"\nDòng hai' : 'Acceptance simulation',
      observedAt: ['2026-01-14T16:59:59.999Z','2026-01-14T17:00:00.000Z','2026-01-15T16:59:59.999Z','2026-01-15T17:00:00.000Z'][i] ?? '2026-01-15T05:00:00.000Z', state: i % 3 }))
    await db.query('begin'); await db.query("select set_config('app.actor_id',$1,true),set_config('app.change_note','Acceptance fixture',true)", [ids.admin])
    await db.query(`insert into land.land_changes(id,land_id,cad_space_id,is_simulated,title,change_type,priority,description,observed_at,geom_cad,assigned_to)
      select (v->>'id')::uuid,(v->>'landId')::uuid,$2,true,v->>'title',v->>'changeType',v->>'priority',v->>'description',(v->>'observedAt')::timestamptz,
        ST_GeomFromText('POINT(1000 2000)',0),case when (v->>'state')::int=0 then null else $3::uuid end
      from jsonb_array_elements($1::jsonb) v`, [JSON.stringify(fixtures), space, ids.technician])
    await db.query("update land.land_changes set status='in_progress' where id=any($1::uuid[])", [fixtures.filter((f) => f.state !== 0).map((f) => f.id)])
    await db.query("update land.land_changes set status='resolved' where id=any($1::uuid[])", [fixtures.filter((f) => f.state === 2).map((f) => f.id)])
    await db.query('commit')
    const q = `cadSpaceId=${space}&isSimulated=true&from=2026-01-15&to=2026-01-15&search=${prefix}`
    const summary = await call<Summary>('admin', `/reports/summary?${q}`)
    check('Vietnam midnight boundaries include exactly 238 records', summary.changes.total === 238)
    check('status counts and valid completion sample denominator match fixtures', summary.changes.new === 78 && summary.changes.inProgress === 80 && summary.changes.resolved === 80 && summary.changes.resolutionSamples === 80 && Number.isFinite(summary.changes.meanResolutionHours))
    check('type and priority totals equal the filtered server total', summary.byType.reduce((n, r) => n + r.count, 0) === 238 && summary.byPriority.reduce((n, r) => n + r.count, 0) === 238)
    const empty = await call<Summary>('manager', `/reports/summary?${q}&status=new&priority=high`)
    check('empty cohorts return zero and no fabricated timing average', empty.changes.total === 0 && empty.changes.meanResolutionHours === null)
    const real = await call<Summary>('technician', '/reports/summary?isSimulated=false')
    check('real CAD and simulated business records remain separate', real.sources.total === 21272 && real.changes.total === 0 && real.objects.total === 0)
    const first = await call<Page>('admin', `/reports/changes?${q}&limit=20`)
    check('report pagination uses total filtered database count', first.meta.total === 238 && first.items.length === 20)
    const pages: string[] = []
    for (let offset = 0; offset < 238; offset += 100) pages.push(...(await call<Page>('admin', `/reports/changes?${q}&limit=100&offset=${offset}`)).items.map((r) => r.id))
    check('report pages contain all filtered records without duplicates', pages.length === 238 && new Set(pages).size === 238)
    const csvResponse = await raw('manager', `/reports/changes.csv?${q}&limit=1&offset=20`)
    const csv = parseCsv(await csvResponse.text())
    check('CSV exports the entire snapshot despite list pagination parameters', csvResponse.status === 200 && csv.length === 239 && new Set(csv.slice(1).map((r) => r[0])).size === 238)
    check('CSV escapes formulas, quotes and multiline content', csv.some((r) => r[2]?.startsWith("'=1+1")) && csv.some((r) => r[11] === 'Ghi chú "kiểm tra"\nDòng hai'))
    check('CSV declares UTC timestamps and an attachment filename', Boolean(csvResponse.headers.get('content-disposition')?.includes('bao-cao-hien-trang.csv')) && csv[0]?.[9] === 'Ghi nhận (UTC)')
    await call('admin', '/reports/summary?from=2026-02-01&to=2026-01-01', 'GET', undefined, 400); check('reversed date ranges are rejected', true)
    await call('admin', '/reports/summary?from=2026-02-30', 'GET', undefined, 400); check('invalid calendar dates are rejected', true)
    const gps = { clear: false, longitude: 106.42, latitude: 10.88, accuracyM: 5, capturedAt: new Date().toISOString(), note: 'Acceptance GPS sample' }
    await call('technician', `/objects/${a.id}/gps`, 'PATCH', { ...gps, version: a.version }, 403); check('technician cannot modify land-object GPS', true)
    const rawCad = JSON.stringify(a.geometry)
    a = await call<Row>('manager', `/objects/${a.id}/gps`, 'PATCH', { ...gps, version: a.version })
    check('manager GPS capture retains CAD and stamps actor independently', JSON.stringify(a.geometry) === rawCad && a.gpsPoint?.coordinates[0] === 106.42 && a.gpsCapturedBy === ids.manager)
    await call('manager', `/objects/${a.id}/gps`, 'PATCH', { ...gps, version: a.version - 1 }, 409); check('GPS updates enforce optimistic version checks', true)
    await call('manager', `/objects/${a.id}/gps`, 'PATCH', { ...gps, version: a.version, longitude: 1000 }, 400); check('CAD-sized values cannot be saved as GPS', true)
    await call('manager', `/objects/${a.id}/gps`, 'PATCH', { ...gps, version: a.version, accuracyM: -1 }, 400); check('GPS negative accuracy is rejected', true)
    await call('manager', `/objects/${a.id}/gps`, 'PATCH', { ...gps, version: a.version, capturedAt: new Date(Date.now() + 3600000).toISOString() }, 400); check('future GPS capture time is rejected', true)
    await call('manager', `/objects/${a.id}/gps`, 'PATCH', { ...gps, version: a.version, gpsCapturedBy: ids.admin }, 400); check('GPS actor cannot be supplied by client', true)
    c = await call<Row>('admin', `/objects/${c.id}/gps`, 'PATCH', { ...gps, version: c.version })
    const captures = [[106.42, 10.88], [106.4201, 10.8801], [106.5, 10.9]]
    for (let i = 0; i < captures.length; i++) {
      const record = await call<Row>('admin', `/changes/${fixtures[i + 4]!.id}`)
      await call('admin', `/changes/${record.id}/gps`, 'PATCH', { ...gps, version: record.version, longitude: captures[i]![0], latitude: captures[i]![1] })
    }
    let own = await call<Row>('technician', '/changes', 'POST', { landId: a.id, title: `${prefix} reporter GPS`, description: 'Own GPS test', changeType: 'needs_verification', priority: 'low', observedAt: '2026-01-16T05:00:00Z' }, 201)
    await call('outsider', `/changes/${own.id}/gps`, 'PATCH', { ...gps, version: own.version }, 403); check('unrelated technician cannot edit another record GPS', true)
    own = await call<Row>('technician', `/changes/${own.id}/gps`, 'PATCH', { ...gps, version: own.version, longitude: 105 })
    check('reporting technician can save GPS while new', own.gpsCapturedBy === ids.technician && own.gpsPoint?.coordinates[0] === 105)
    own = await call<Row>('technician', `/changes/${own.id}/gps`, 'PATCH', { version: own.version, clear: true, note: 'Incorrect sample removed' })
    check('clearing GPS clears its metadata without clearing CAD', own.gpsPoint === null && own.gpsCapturedBy === null && Boolean(own.geometry))
    const completed = await call<Row>('admin', `/changes/${fixtures[5]!.id}`)
    await call('technician', `/changes/${completed.id}/gps`, 'PATCH', { ...gps, version: completed.version }, 403); check('technician cannot change GPS on resolved tasks', true)
    const updated = await call<Summary>('admin', `/reports/summary?${q}`)
    check('GPS coverage is counted from stored fields', updated.objects.withGps === 1 && updated.changes.withGps === 3)
    const bbox = `mode=cad_bbox&cadSpaceId=${space}&isSimulated=true&bbox=999,1999,1001,2001`
    const cad = await call<Page>('admin', `/spatial/objects?${bbox}`)
    check('CAD bbox does not mix equal coordinates from other frames', cad.meta.total === 1 && cad.items[0]?.id === a.id)
    await call('admin', '/spatial/objects?mode=cad_bbox&bbox=0,0,1,1', 'GET', undefined, 400); check('CAD bbox requires a frame identifier', true)
    await call('admin', `/objects?cadSpaceId=${space}&bbox=2,0,1,1`, 'GET', undefined, 400); check('reversed CAD bbox is rejected', true)
    const radius = `mode=gps_radius&cadSpaceId=${space}&isSimulated=true&longitude=106.42&latitude=10.88&radiusM=100`
    const nearby = await call<Page>('technician', `/spatial/changes?${radius}`)
    check('GPS geography radius matches the two known nearby samples', nearby.meta.total === 2 && nearby.items[0]?.distanceM === 0 && (nearby.items[1]?.distanceM ?? 1000) < 30)
    const global = await call<Page>('manager', '/spatial/objects?mode=gps_radius&isSimulated=true&longitude=106.42&latitude=10.88&radiusM=100')
    check('GPS can compare WGS84 positions across CAD frames when no frame filter is requested', global.meta.total === 2 && global.items.some((r) => r.id === c.id))
    const area = await call<Page>('admin', `/spatial/changes?mode=gps_bbox&cadSpaceId=${space}&isSimulated=true&bbox=106.42,10.88,106.421,10.881`)
    check('GPS rectangular area includes boundary points and excludes distant samples', area.meta.total === 2)
    await call('admin', '/spatial/objects?mode=gps_radius&longitude=&latitude=10&radiusM=100', 'GET', undefined, 400); check('blank radius-query coordinate is not coerced to zero', true)
    await call('admin', '/spatial/objects?mode=gps_radius&longitude=106&latitude=10&radiusM=100001', 'GET', undefined, 400); check('unbounded GPS radius is rejected', true)
    await call('admin', '/spatial/objects?mode=gps_bbox&bbox=106,90,107,91', 'GET', undefined, 400); check('GPS area validates geographic bounds', true)
    const timeline = await call<{ items: Array<{ beforeRecord: { geom_cad?: unknown } | null; afterRecord: { geom_cad?: unknown; gps_point?: unknown } | null; actorId: string }> }>('admin', `/objects/${a.id}/history`)
    check('GPS audit records preserve the original CAD snapshot and responsible actor', timeline.items.some((r) => r.actorId === ids.manager && JSON.stringify(r.beforeRecord?.geom_cad) === JSON.stringify(r.afterRecord?.geom_cad) && Boolean(r.afterRecord?.gps_point)))
    const orphan = (await db.query(`select count(*)::int as n from land.land_objects o left join land.land_object_sources l on l.land_id=o.id where l.land_id is null`)).rows[0]
    check('no business object is orphaned from its source', orphan?.n === 0)
    async function measure(name: string, path: string) {
      const samples: number[] = []
      for (let i = 0; i < 10; i++) { const start = performance.now(); await call('admin', path); samples.push(performance.now() - start) }
      samples.sort((x, y) => x - y)
      const round = (n: number) => Math.round(n * 100) / 100
      const metric = { name, samples: samples.length, minMs: round(samples[0]!), p50Ms: round(samples[4]!), p95Ms: round(samples[9]!), maxMs: round(samples[9]!) }
      metrics.push(metric); check(`${name}: local p95 below the project's 2000 ms test target`, metric.p95Ms < 2000)
    }
    await measure('dashboard_21272_source_features', '/reports/summary?isSimulated=false')
    await measure('report_238_filtered_records', `/reports/changes?${q}`)
    await measure('gps_radius', `/spatial/changes?${radius}`)
    evidence.fixtureScale = { simulatedObjects: 3, cohortChanges: 240, timezoneFilteredChanges: 238, additionalReporterChange: 1 }
  } finally { await close(server); await close(jwks); await closePool(); await db.end() }
}
main().then(async () => { evidence.status = 'passed'; evidence.completedAt = new Date().toISOString(); await writeFile(output, JSON.stringify(evidence, null, 2) + '\n'); console.log(`Land acceptance PASS: ${checks.length} checks`) }).catch(async (error: unknown) => { evidence.status = 'failed'; evidence.error = error instanceof Error ? error.message : String(error); await writeFile(output, JSON.stringify(evidence, null, 2) + '\n'); console.error(error); process.exitCode = 1 })
