import { randomUUID } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'

// Explicit, local-only test target. Never loads the application's .env or pool.
const target = process.env.LAND_TEST_DATABASE_URL
if (!target) throw new Error('Set LAND_TEST_DATABASE_URL to the isolated local land_schema_test database')
const parsed = new URL(target)
if (!['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname) || parsed.pathname !== '/land_schema_test') {
  throw new Error('Land integration checks require a local database named land_schema_test')
}
const client = new pg.Client({ connectionString: target, connectionTimeoutMillis: 5000 })
const migrationDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../db/migrations')
let passed = 0

function check(label: string, condition: unknown): asserts condition {
  if (!condition) throw new Error(`FAIL: ${label}`)
  passed++
  console.log(`PASS ${label}`)
}

async function rejected(label: string, operation: () => Promise<unknown>, codes = ['23514']): Promise<void> {
  await client.query('savepoint rejection_case')
  let failure: unknown
  try {
    await operation()
    await client.query('set constraints all immediate')
  } catch (error) { failure = error }
  await client.query('rollback to savepoint rejection_case')
  await client.query('release savepoint rejection_case')
  const code = (failure as { code?: string } | undefined)?.code
  if (!failure || !code || !codes.includes(code)) {
    throw new Error(`${label}: expected SQLSTATE ${codes.join('/')}, got ${code ?? 'success'}`, { cause: failure })
  }
  check(label, true)
}

async function migrations(): Promise<void> {
  const existing = await client.query<{ present: string | null }>("select to_regclass('land.gis_sources')::text as present")
  if (existing.rows[0]?.present) {
    const records = await client.query<{ count: string }>('select count(*)::text as count from land.gis_sources')
    if (records.rows[0]?.count !== '0') throw new Error('Test database already contains source records; use an empty isolated test database')
  }
  await client.query('create table if not exists public.schema_migrations (name text primary key, applied_at timestamptz not null default now())')
  const files = (await readdir(migrationDir)).filter((name) => name.endsWith('.sql')).sort()
  for (const file of files) {
    const applied = await client.query('select 1 from public.schema_migrations where name=$1', [file])
    if (applied.rowCount) continue
    await client.query('begin')
    try {
      await client.query(await readFile(path.join(migrationDir, file), 'utf8'))
      await client.query('insert into public.schema_migrations(name) values ($1)', [file])
      await client.query('commit')
    } catch (error) { await client.query('rollback'); throw error }
  }
  // Direct replay also verifies the new SQL's idempotency, beyond migration tracking.
  await client.query('begin')
  try {
    for (const file of files.filter((name) => /^(008|009|010|011|012)_/.test(name))) {
      await client.query(await readFile(path.join(migrationDir, file), 'utf8'))
    }
    await client.query('commit')
  } catch (error) { await client.query('rollback'); throw error }
  check('land migrations replay without duplicate catalog/space rows',
    (await client.query('select count(*)::int as n from land.cad_spaces')).rows[0]?.n === 3)
  const catalog = await client.query('select (select count(*) from land.object_types)::int as objects, (select count(*) from land.change_types)::int as changes')
  check('catalog matches the agreed four object types and six change types', catalog.rows[0]?.objects === 4 && catalog.rows[0]?.changes === 6)
}

interface SourceFeature {
  raw: object
  type?: string
  paper?: boolean
  quarantine?: boolean
}

async function source(space: string, features: SourceFeature[], simulated = false): Promise<string[]> {
  const sourceId = randomUUID()
  const batchId = randomUUID()
  await client.query(`insert into land.gis_sources (id,code,name,original_filename,cad_space_id,is_simulated)
    values ($1::uuid,$1::text,'Integration CAD source','fixture.dwg',$2,$3)`, [sourceId, space, simulated])
  await client.query(`insert into land.import_batches
    (id,source_id,cad_space_id,is_simulated,input_filename,input_sha256,recipe_version,coordinate_input,input_feature_count,accepted_feature_count,quarantined_feature_count)
    values ($1,$2,$3,$4,'fixture.geojson',$5,'integration-v1','raw_qgis',$6,$7,$8)`,
  [batchId, sourceId, space, simulated, 'a'.repeat(64), features.length, features.filter((f) => !f.quarantine).length, features.filter((f) => f.quarantine).length])
  const ids: string[] = []
  for (const [index, feature] of features.entries()) {
    const id = randomUUID()
    await client.query(`insert into land.gis_features
      (id,batch_id,cad_space_id,is_simulated,source_feature_key,source_entity_handle,cad_layer,cad_entity_type,cad_space,disposition,raw_geometry,geometry_status,quarantine_reason,geom_cad)
      values ($1,$2,$3,$4,$5,$5,'Integration',$6,$7,$8,$9::jsonb,$10,$11,
        case when $12::boolean then null else ST_SetSRID(ST_Force2D(ST_GeomFromGeoJSON($9::jsonb)),0) end)`,
    [id, batchId, space, simulated, `entity-${index}`, feature.type ?? 'AcDbPolyline', feature.paper ? 'paper' : 'model', feature.paper ? 'excluded' : 'reference_only', JSON.stringify(feature.raw), feature.quarantine ? 'quarantined' : 'accepted', feature.quarantine ? 'Invalid source geometry retained for review' : null, Boolean(feature.quarantine)])
    ids.push(id)
  }
  return ids
}

async function object(space: string, feature?: string): Promise<string> {
  const id = randomUUID()
  await client.query(`insert into land.land_objects
    (id,name,object_type,cad_space_id,geometry_role,geom_cad,created_by,updated_by)
    values ($1,'Integration site','facility_site',$2,'representative_location',ST_GeomFromText('POINT(1000 2000)',0),$3,$3)`,
  [id, space, randomUUID()]) // Stamp trigger must replace this untrusted identity.
  if (feature) {
    await client.query(`insert into land.land_object_sources (land_id,feature_id,cad_space_id,relation_role)
      values ($1,$2,$3,'context')`, [id, feature, space])
  }
  return id
}

async function main(): Promise<void> {
  await client.connect()
  try {
    await migrations()
    await client.query('begin')
    try {
      const actor = randomUUID()
      const technician = randomUUID()
      await client.query(`insert into public.app_users(auth_user_id,display_name,role) values
        ($1,'Land integration admin','admin'),($2,'Land integration technician','technician')`, [actor, technician])
      await client.query("select set_config('app.actor_id',$1,true), set_config('app.change_note','',true)", [actor])
      const spaces = await client.query<{ id: string; code: string }>('select id::text,code from land.cad_spaces')
      const spaceA = spaces.rows.find((s) => s.code === 'cad_base')!.id
      const spaceB = spaces.rows.find((s) => s.code === 'irrigation')!.id
      const point = { type: 'Point', coordinates: [1000, 2000, 9] }
      const [featureA, invalidFeature, paperFeature] = await source(spaceA, [
        { raw: point, type: 'AcDbText' },
        { raw: { type: 'Polygon', coordinates: [[[0, 0], [2, 2], [0, 2], [2, 0], [0, 0]]] }, quarantine: true },
        { raw: point, paper: true },
      ])
      const [featureB] = await source(spaceB, [{ raw: point }])
      const [simulatedFeature] = await source(spaceA, [{ raw: point }], true)
      check('raw Z is retained while accepted CAD geometry is 2D SRID 0',
        (await client.query("select ST_SRID(geom_cad)=0 and ST_NDims(geom_cad)=2 and (raw_geometry->'coordinates'->>2)='9' as ok from land.gis_features where id=$1", [featureA])).rows[0]?.ok)
      check('invalid geometry is quarantined with its original geometry retained',
        (await client.query("select geom_cad is null and geometry_status='quarantined' and raw_geometry is not null as ok from land.gis_features where id=$1", [invalidFeature])).rows[0]?.ok)
      await client.query('set constraints all immediate')
      await client.query('set constraints all deferred')
      const objectA = await object(spaceA, featureA)
      const objectB = await object(spaceB, featureB)
      await client.query('set constraints all immediate')
      await client.query('set constraints all deferred')
      check('record and source-link edits stamp the authenticated actor and version',
        (await client.query('select created_by=$2::uuid and updated_by=$2::uuid and version=2 as ok from land.land_objects where id=$1', [objectA, actor])).rows[0]?.ok)
      check('database generates distinct internal land codes',
        (await client.query("select count(distinct land_code)::int=2 and bool_and(land_code ~ '^KD-[0-9]+$') as ok from land.land_objects where id=any($1::uuid[])", [[objectA, objectB]])).rows[0]?.ok)

      await rejected('actor is required for writes', async () => {
        await client.query("select set_config('app.actor_id','',true)")
        await object(spaceA, featureA)
      }, ['28000'])
      await rejected('land geometry rejects a nonzero SRID', () => client.query('update land.land_objects set geom_cad=ST_SetSRID(geom_cad,4326) where id=$1', [objectA]))
      await rejected('land geometry rejects line-as-site', () => client.query("update land.land_objects set geom_cad=ST_GeomFromText('LINESTRING(0 0,1 1)',0) where id=$1", [objectA]))
      await rejected('land geometry rejects self-intersecting polygons', () => client.query("update land.land_objects set geometry_role='site_extent',geom_cad=ST_GeomFromText('POLYGON((0 0,2 2,0 2,2 0,0 0))',0) where id=$1", [objectA]))
      await rejected('land geometry rejects empty points', () => client.query("update land.land_objects set geom_cad=ST_GeomFromText('POINT EMPTY',0) where id=$1", [objectA]))
      await rejected('land geometry rejects non-finite coordinates', () => client.query("update land.land_objects set geom_cad=ST_SetSRID(ST_MakePoint('Infinity'::float8,2000),0) where id=$1", [objectA]))
      await rejected('land record requires provenance at transaction end', () => object(spaceA))
      await rejected('last source cannot be removed from an active land record', () => client.query('delete from land.land_object_sources where land_id=$1', [objectA]))
      await rejected('reviewed status requires a reviewed source of the matching role', () => client.query("update land.land_objects set record_status='source_reviewed',review_note='Checked' where id=$1", [objectA]))
      await rejected('quarantined geometry cannot be promoted', () => object(spaceA, invalidFeature))
      await rejected('paper-space feature cannot be promoted', () => object(spaceA, paperFeature))
      await rejected('provenance cannot cross CAD spaces', () => object(spaceA, featureB), ['23503'])
      await rejected('provenance cannot mix real and simulated data', () => object(spaceA, simulatedFeature), ['23503'])
      await rejected('duplicate source feature key is rejected', () => client.query(`insert into land.gis_features
        (batch_id,cad_space_id,source_feature_key,cad_layer,cad_entity_type,cad_space,raw_geometry,geometry_status,geom_cad)
        select batch_id,cad_space_id,source_feature_key,cad_layer,cad_entity_type,cad_space,raw_geometry,geometry_status,geom_cad from land.gis_features where id=$1`, [featureA]), ['23505'])
      await rejected('source geometry snapshots cannot be edited', () => client.query('update land.gis_features set cad_layer=\'Changed\' where id=$1', [featureA]))
      await rejected('batch must contain exactly its declared feature count', () => client.query(`insert into land.import_batches
        (source_id,cad_space_id,is_simulated,input_filename,input_sha256,recipe_version,coordinate_input,input_feature_count,accepted_feature_count,quarantined_feature_count)
        select source_id,cad_space_id,is_simulated,'missing.geojson',$2,'integration-v1','raw_qgis',1,1,0
        from land.import_batches where id=(select batch_id from land.gis_features where id=$1)`, [featureA, 'b'.repeat(64)]))
      await rejected('same import snapshot cannot be imported twice', () => client.query(`insert into land.import_batches
        (source_id,cad_space_id,is_simulated,input_filename,input_sha256,recipe_version,coordinate_input,input_feature_count,accepted_feature_count,quarantined_feature_count)
        select source_id,cad_space_id,is_simulated,input_filename,input_sha256,recipe_version,coordinate_input,0,0,0
        from land.import_batches where id=(select batch_id from land.gis_features where id=$1)`, [featureA]), ['23505'])
      await rejected('normalized imports require finite restoration offsets', () => client.query(`insert into land.import_batches
        (source_id,cad_space_id,is_simulated,input_filename,input_sha256,recipe_version,coordinate_input,input_feature_count,accepted_feature_count,quarantined_feature_count)
        select source_id,cad_space_id,is_simulated,'normalized.geojson',$2,'integration-v1','restored_normalized_cad',0,0,0
        from land.import_batches where id=(select batch_id from land.gis_features where id=$1)`, [featureA, 'c'.repeat(64)]))
      await rejected('area requires documentary provenance', () => client.query('update land.land_objects set declared_area_m2=70000 where id=$1', [objectA]))

      await client.query(`insert into land.land_object_sources
        (land_id,feature_id,cad_space_id,relation_role,is_reviewed,review_note)
        values ($1,$2,$3,'location',true,'Manually checked the source anchor')`, [objectA, featureA, spaceA])
      await rejected('approval requires an explicit review operation', () => client.query("update land.land_objects set record_status='source_reviewed',review_note='Unapproved transition' where id=$1", [objectA]))
      await client.query("select set_config('app.review_object_id',$1,true)",[objectA])
      await client.query("update land.land_objects set record_status='source_reviewed',review_note='Source anchor checked' where id=$1", [objectA])
      await client.query("select set_config('app.review_object_id','',true)")
      await client.query('set constraints all immediate')
      await client.query('set constraints all deferred')
      check('manual source review records its actor and allows approval',
        (await client.query('select reviewed_by=$2::uuid and reviewed_at is not null as ok from land.land_objects where id=$1', [objectA, actor])).rows[0]?.ok)
      await rejected('reviewed source cannot be silently removed', () => client.query("delete from land.land_object_sources where land_id=$1 and relation_role='location'", [objectA]))
      const reviewerBeforeFile=(await client.query('select reviewed_at::text as reviewed_at from land.land_objects where id=$1',[objectA])).rows[0].reviewed_at
      await rejected('dossier evidence rejects a false content hash',()=>client.query(`insert into land.object_attachments(land_id,original_name,mime_type,content,sha256) values($1,'fixture.pdf','application/pdf',decode('255044462d','hex'),repeat('0',64))`,[objectA]))
      const file=(await client.query(`insert into land.object_attachments(land_id,original_name,mime_type,content,sha256) values($1,'fixture.pdf','application/pdf',decode('255044462d','hex'),encode(digest(decode('255044462d','hex'),'sha256'),'hex')) returning id`,[objectA])).rows[0].id
      check('dossier file writes preserve the existing review timestamp',(await client.query('select reviewed_at=$2 as ok from land.land_objects where id=$1',[objectA,reviewerBeforeFile])).rows[0]?.ok)
      await rejected('dossier file binary cannot be replaced in place',()=>client.query("update land.object_attachments set content=decode('255044462d32','hex') where id=$1",[file]))
      await rejected('dossier files cannot be hard deleted',()=>client.query('delete from land.object_attachments where id=$1',[file]))
      await rejected('dossier files cannot be truncated',()=>client.query('truncate land.object_attachments'))
      check('dossier attachment audit never persists binary payload',(await client.query("select after_record ? 'content' as binary from land.land_object_history where land_id=$1 and event_type='attachment_added'",[objectA])).rows[0]?.binary===false)

      await rejected('GPS requires accuracy, capture time and collection method', () => client.query('update land.land_objects set gps_point=ST_SetSRID(ST_MakePoint(106.42,10.88),4326) where id=$1', [objectA]))
      await client.query(`update land.land_objects set gps_point=ST_SetSRID(ST_MakePoint(106.42,10.88),4326),
        gps_accuracy_m=5,gps_captured_at=now(),gps_method='browser_geolocation' where id=$1`, [objectA])
      check('GPS remains separate from unchanged raw CAD coordinates',
        (await client.query("select ST_SRID(gps_point)=4326 and ST_AsText(geom_cad)='POINT(1000 2000)' and gps_captured_by=$2::uuid as ok from land.land_objects where id=$1", [objectA, actor])).rows[0]?.ok)
      await rejected('GPS rejects CAD-sized coordinates', () => client.query('update land.land_objects set gps_point=ST_SetSRID(ST_MakePoint(1000,2000),4326) where id=$1', [objectA]))
      await rejected('GPS rejects negative accuracy', () => client.query('update land.land_objects set gps_accuracy_m=-1 where id=$1', [objectA]))
      await rejected('GPS rejects infinite accuracy', () => client.query("update land.land_objects set gps_accuracy_m='Infinity'::float8 where id=$1", [objectA]))
      await rejected('GPS rejects a wrong nonzero SRID', () => client.query('update land.land_objects set gps_point=ST_SetSRID(ST_MakePoint(106.42,10.88),9210) where id=$1', [objectA]), ['22023'])
      check('CAD bbox query filters the requested CAD space',
        (await client.query('select count(*)::int as n from land.land_objects where cad_space_id=$1 and not is_simulated and deleted_at is null and geom_cad && ST_MakeEnvelope(999,1999,1001,2001,0)', [spaceA])).rows[0]?.n === 1)
      check('identical numeric CAD positions in another space stay separate',
        (await client.query('select id::text from land.land_objects where cad_space_id=$1 and geom_cad && ST_MakeEnvelope(999,1999,1001,2001,0)', [spaceB])).rows[0]?.id === objectB)
      check('GPS radius in metres uses geography and returns the expected sample',
        (await client.query('select count(*)::int as n from land.land_objects where gps_point is not null and deleted_at is null and ST_DWithin(gps_point::geography,ST_SetSRID(ST_MakePoint(106.42,10.88),4326)::geography,50)')).rows[0]?.n === 1)
      check('GPS radius excludes a distant centre',
        (await client.query('select count(*)::int as n from land.land_objects where gps_point is not null and deleted_at is null and ST_DWithin(gps_point::geography,ST_SetSRID(ST_MakePoint(107.42,10.88),4326)::geography,50)')).rows[0]?.n === 0)

      const change = randomUUID()
      await client.query(`insert into land.land_changes
        (id,land_id,cad_space_id,title,change_type,priority,description,observed_at,geom_cad)
        values ($1,$2,$3,'Integration observation','needs_verification','medium','Check source data',now(),ST_GeomFromText('POINT(1000 2000)',0))`, [change, objectA, spaceA])
      check('database generates an internal land change code',
        (await client.query("select change_code ~ '^BD-[0-9]+$' as ok from land.land_changes where id=$1", [change])).rows[0]?.ok)
      await rejected('land change cannot reference an unknown land record', () => client.query('update land.land_changes set land_id=$2 where id=$1', [change, randomUUID()]), ['23503'])
      await rejected('land change cannot cross CAD spaces', () => client.query('update land.land_changes set land_id=$2 where id=$1', [change, objectB]), ['23503'])
      await rejected('land change cannot mix simulation flags', () => client.query('update land.land_changes set is_simulated=true where id=$1', [change]), ['23503'])
      await rejected('workflow cannot skip directly from new to resolved', () => client.query("update land.land_changes set status='resolved' where id=$1", [change]))
      await rejected('starting work requires an assignee', () => client.query("update land.land_changes set status='in_progress' where id=$1", [change]))
      await client.query("update land.land_changes set assigned_to=$2,status='in_progress' where id=$1", [change, technician])
      await rejected('completion requires an explicit resolution note', () => client.query("update land.land_changes set status='resolved' where id=$1", [change]))
      await client.query("select set_config('app.change_note','Source checked and record corrected',true)")
      await client.query("update land.land_changes set status='resolved' where id=$1", [change])
      check('completion stores its result, real timestamp and actor',
        (await client.query("select status='resolved' and resolution_note='Source checked and record corrected' and resolved_at is not null and updated_by=$2::uuid as ok from land.land_changes where id=$1", [change, actor])).rows[0]?.ok)
      await client.query("select set_config('app.change_note','',true)")
      await rejected('reopening requires a fresh reason', () => client.query("update land.land_changes set status='in_progress' where id=$1", [change]))
      await client.query("select set_config('app.change_note','Additional evidence received',true)")
      await client.query("update land.land_changes set status='in_progress' where id=$1", [change])
      const history = await client.query('select event_type,from_status,to_status,actor_id::text from land.land_change_history where change_id=$1 order by id', [change])
      check('creation and all three status changes append ordered audit history', history.rows.length === 4 && history.rows[0]?.event_type === 'created' && history.rows[3]?.from_status === 'resolved' && history.rows[3]?.to_status === 'in_progress' && history.rows.every((row) => row.actor_id === actor))
      await rejected('history cannot be edited', () => client.query('update land.land_change_history set note=\'Forged\' where change_id=$1', [change]))
      await rejected('history cannot be deleted', () => client.query('delete from land.land_change_history where change_id=$1', [change]))
      await rejected('history cannot be truncated', () => client.query('truncate land.land_change_history'))
      await rejected('history cannot be inserted directly', () => client.query(`insert into land.land_change_history
        (change_id,event_type,to_status,actor_id,after_record) values ($1,'forged','new',$2,'{}')`, [change, actor]))
      await rejected('land records cannot be hard-deleted', () => client.query('delete from land.land_objects where id=$1', [objectA]))
      await client.query('update land.land_changes set deleted_at=now() where id=$1', [change])
      check('soft deletion retains the change and records its audit event',
        (await client.query("select count(*)::int as n from land.land_change_history where change_id=$1 and event_type='soft_deleted'", [change])).rows[0]?.n === 1)
      await rejected('soft-deleted changes cannot be edited', () => client.query("update land.land_changes set title='Changed after deletion' where id=$1", [change]))
      await client.query('update land.land_objects set deleted_at=now() where id=$1', [objectA])
      await rejected('soft-deleted land records retain their source links', () => client.query('delete from land.land_object_sources where land_id=$1', [objectA]))
      await rejected('new observations cannot link to deleted land records', () => client.query(`insert into land.land_changes
        (land_id,cad_space_id,title,change_type,priority,description,observed_at,geom_cad)
        values ($1,$2,'Invalid new observation','needs_verification','low','Check',now(),ST_GeomFromText('POINT(1000 2000)',0))`, [objectA, spaceA]))
      await client.query('set constraints all immediate')
    } finally {
      await client.query('rollback') // Fixtures, records and audit entries remain isolated to this check.
    }
    check('all business fixtures roll back without polluting the database',
      (await client.query('select count(*)::int as n from land.gis_sources')).rows[0]?.n === 0)
    console.log(`Land database integration check PASS: ${passed} checks`)
  } finally { await client.end() }
}

main().catch((error: unknown) => { console.error(error); process.exitCode = 1 })
