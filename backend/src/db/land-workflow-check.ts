import { randomUUID } from 'node:crypto'
import { createServer, type Server } from 'node:http'
import { exportJWK, generateKeyPair, SignJWT } from 'jose'
import pg from 'pg'

const target = process.env.LAND_WORKFLOW_TEST_DATABASE_URL
if (!target) throw new Error('Set LAND_WORKFLOW_TEST_DATABASE_URL to a local land_workflow_test database')
const parsed = new URL(target)
if (!['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname) || parsed.pathname !== '/land_workflow_test') throw new Error('Workflow checks require an isolated local land_workflow_test database')
const db = new pg.Client({ connectionString: target })
let count = 0
function assert(label: string, value: unknown): asserts value { if (!value) throw new Error(`FAIL ${label}`); count++; console.log(`PASS ${label}`) }
async function listen(server: Server): Promise<number> {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address(); if (!address || typeof address === 'string') throw new Error('No server address')
  return address.port
}
async function close(server: Server) { await new Promise<void>((resolve) => server.close(() => resolve())) }
async function main() {
  await db.connect()
  const keys = await generateKeyPair('ES256')
  const jwk = { ...await exportJWK(keys.publicKey), kid: 'land-test-key', alg: 'ES256', use: 'sig' }
  const identity = createServer((req, res) => {
    if (req.url === '/auth/v1/.well-known/jwks.json') { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ keys: [jwk] })) }
    else { res.statusCode = 404; res.end() }
  })
  const identityPort = await listen(identity)
  process.env.DATABASE_URL = target
  process.env.DATABASE_SSL = 'false'
  process.env.AUTH_MODE = 'supabase'
  process.env.SUPABASE_URL = `http://127.0.0.1:${identityPort}`
  process.env.NODE_ENV = 'test'
  const { createApp } = await import('../app.js')
  const { closePool } = await import('./pool.js')
  const server = createServer(createApp())
  const port = await listen(server)
  const prefix = `API-${randomUUID().slice(0, 8)}`
  const ids = { admin: randomUUID(), manager: randomUUID(), technician: randomUUID(), outsider: randomUUID(), inactive: randomUUID(), unprovisioned: randomUUID() }
  const tokens: Record<string, string> = {}
  const call = async (who: string, method: string, endpoint: string, body?: object, expected = 200) => {
    const response = await fetch(`http://127.0.0.1:${port}/api/land${endpoint}`, {
      method, headers: { ...(tokens[who] ? { authorization: `Bearer ${tokens[who]}` } : {}), 'content-type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    const data = await response.json() as Record<string, unknown>
    if (response.status !== expected) throw new Error(`${who} ${method} ${endpoint}: expected ${expected}, got ${response.status} ${JSON.stringify(data)}`)
    return data
  }
  try {
    for (const [role, id] of Object.entries(ids)) {
      if (role !== 'unprovisioned') await db.query('insert into public.app_users(auth_user_id,display_name,role,active) values ($1,$2,$3,$4)', [id, `${prefix} ${role}`, ['admin', 'manager'].includes(role) ? role : 'technician', role !== 'inactive'])
      tokens[role] = await new SignJWT({ role: 'service_role' }).setProtectedHeader({ alg: 'ES256', kid: jwk.kid }).setSubject(id).setIssuer(`${process.env.SUPABASE_URL}/auth/v1`).setAudience('authenticated').setIssuedAt().setExpirationTime('5m').sign(keys.privateKey)
    }
    tokens.invalid = 'not-a-token'
    const space = (await db.query("select id from land.cad_spaces where code='cad_base'")).rows[0]!.id as string
    const otherSpace = (await db.query("select id from land.cad_spaces where code='irrigation'")).rows[0]!.id as string
    const feature = randomUUID(); const batch = randomUUID(); const source = randomUUID()
    await db.query('begin')
    await db.query("select set_config('app.actor_id',$1,true)", [ids.admin])
    await db.query("insert into land.gis_sources(id,code,name,original_filename,cad_space_id) values ($1,$2,'Workflow fixture','fixture.dwg',$3)", [source, prefix, space])
    await db.query(`insert into land.import_batches(id,source_id,cad_space_id,input_filename,input_sha256,recipe_version,coordinate_input,input_feature_count,accepted_feature_count,quarantined_feature_count)
      values ($1,$2,$3,$4,$5,'workflow-v1','raw_qgis',1,1,0)`, [batch, source, space, `${prefix}.geojson`, 'd'.repeat(64)])
    await db.query(`insert into land.gis_features(id,batch_id,cad_space_id,source_feature_key,cad_layer,cad_entity_type,cad_space,raw_geometry,raw_properties,geometry_status,geom_cad)
      values ($1,$2,$3,$4,'Workflow test','AcDbText','model','{"type":"Point","coordinates":[1000,2000]}',$5::jsonb,'accepted',ST_GeomFromText('POINT(1000 2000)',0))`, [feature, batch, space, prefix, JSON.stringify({ name: `${prefix} source label` })])
    const geographicFeature=randomUUID(); const geographicBatch=randomUUID()
    await db.query(`insert into land.import_batches(id,source_id,cad_space_id,input_filename,input_sha256,recipe_version,coordinate_input,input_feature_count,accepted_feature_count,quarantined_feature_count)
      values ($1,$2,$3,$4,$5,'geographic-fixture','raw_qgis',1,1,0)`,[geographicBatch,source,space,`${prefix}-geographic.geojson`,'c'.repeat(64)])
    await db.query(`insert into land.gis_features(id,batch_id,cad_space_id,source_feature_key,cad_layer,cad_entity_type,cad_space,raw_geometry,raw_properties,geometry_status,geom_cad)
      values($1,$2,$3,$4,'Geographic fixture','AcDbText','model','{"type":"Point","coordinates":[576297.024,1196877.162]}',
      '{"name":"Geographic source fixture","type":"water_plant"}','accepted',ST_GeomFromText('POINT(576297.024 1196877.162)',0))`,[geographicFeature,geographicBatch,space,`GEO-${randomUUID()}`])
    await db.query('commit')
    await call('none','GET','/map/geographic',undefined,401)
    await call('manager','GET','/map/geographic?cadSpaceId=invalid',undefined,400)
    await call('manager','GET','/map/geographic?deleted=deleted',undefined,400)
    assert('geographic map requires authentication and validates the scope',true)
    const geo=await call('technician','GET',`/map/geographic?cadSpaceId=${space}`)
    const geoSource=(geo.items as Array<{id:string;provenance:string;geometry:{coordinates:number[]}}>).find((i)=>i.id===geographicFeature)
    assert('geographic source uses the inherited display transformation with explicit reference provenance',geoSource?.provenance==='cad_reference' && Math.abs(geoSource.geometry.coordinates[0]!-106.44955462)<0.000001 && Math.abs(geoSource.geometry.coordinates[1]!-10.82218259)<0.000001)
    const rawGeo=(await db.query('select ST_SRID(geom_cad) as srid,ST_X(geom_cad) as x from land.gis_features where id=$1',[geographicFeature])).rows[0]
    assert('geographic projection leaves original CAD coordinates and SRID untouched',rawGeo.srid===0 && rawGeo.x===576297.024)
    const otherGeo=await call('manager','GET',`/map/geographic?cadSpaceId=${otherSpace}`)
    const simulatedGeo=await call('manager','GET','/map/geographic?isSimulated=true')
    assert('geographic map separates drawing scope and simulation',(otherGeo.items as Array<{id:string}>).every((i)=>i.id!==geographicFeature) && (simulatedGeo.items as Array<{id:string}>).every((i)=>i.id!==geographicFeature))
    await call('none', 'GET', '/catalogs', undefined, 401); assert('missing token returns 401', true)
    await call('invalid', 'GET', '/catalogs', undefined, 401); assert('invalid JWT returns 401', true)
    await call('inactive', 'GET', '/catalogs', undefined, 403); assert('inactive user returns 403', true)
    await call('unprovisioned', 'GET', '/catalogs', undefined, 403); assert('unprovisioned identity returns 403', true)
    const catalogs = await call('manager', 'GET', '/catalogs')
    assert('role is read from database, not the signed JWT role claim', (catalogs.actor as { role: string }).role === 'manager' && !(catalogs.permissions as { canPromote: boolean }).canPromote)
    await call('none','GET','/work-queue',undefined,401)
    await call('invalid','GET','/work-queue',undefined,401)
    await call('manager','GET','/work-queue?queue=pending_review',undefined,403)
    await call('technician','GET','/work-queue?queue=unassigned',undefined,403)
    await call('technician','GET',`/work-queue?assignedTo=${ids.outsider}`,undefined,400)
    await call('technician','GET','/work-queue?limit=500',undefined,400)
    assert('work queues authenticate, enforce role scope and reject identity overrides',true)
    const queueItems = async (who:string,queue:string,extra='') => (await call(who,'GET',`/work-queue?queue=${queue}&limit=50${extra}`)).items as Array<{id:string;reasons:string[]}>
    const managerHome=await call('manager','GET','/work-queue')
    const adminHome=await call('admin','GET','/work-queue')
    assert('home defaults and available queues follow the database role',managerHome.queue==='incomplete' && adminHome.queue==='pending_review' && JSON.stringify((managerHome.queues as Array<{key:string}>).map(q=>q.key))==='["incomplete","unassigned"]')
    const resolved = await call('admin', 'GET', `/features/resolve?sourceKey=${prefix}&spaceCode=cad_base`)
    assert('source selection resolves the stable CAD key', resolved.id === feature)
    const features = await call('technician', 'GET', `/features?cadSpaceId=${space}&search=${prefix}`)
    assert('technician can read CAD source features', (features.items as unknown[]).length === 1)
    const context = await call('technician','GET',`/features/context?cadSpaceId=${space}&bbox=999,1999,1001,2001&layer=Workflow%20test`)
    assert('viewport context queries independently of list pagination',(context.items as Array<{ id: string }>).some((f) => f.id === feature))
    const otherContext = await call('technician','GET',`/features/context?cadSpaceId=${otherSpace}&bbox=999,1999,1001,2001&layer=Workflow%20test`)
    assert('viewport context cannot mix CAD frames',(otherContext.items as unknown[]).length === 0)
    await call('technician','GET',`/features/context?cadSpaceId=${space}&bbox=1,2,0,0`,undefined,400)
    const layers = await call('technician','GET',`/features/layers?cadSpaceId=${space}`)
    assert('CAD layers are catalogued from the current snapshot',(layers.items as Array<{ name: string }>).some((l) => l.name === 'Workflow test'))
    const promote = { featureId: feature, name: `${prefix} reviewed site`, objectType: 'facility_site', currentUse: 'water_supply', description: 'Original description', geometryRole: 'representative_location', confirmedSource: true, reviewNote: 'Source reviewed for this integration fixture' }
    await call('manager', 'POST', '/objects/promote', promote, 403); assert('manager cannot promote a CAD feature', true)
    await call('technician', 'POST', '/objects/promote', promote, 403); assert('technician cannot promote a CAD feature', true)
    await call('admin', 'POST', '/objects/promote', { ...promote, confirmedSource: false }, 400); assert('promotion requires explicit source confirmation', true)
    let object = await call('admin', 'POST', '/objects/promote', promote, 201)
    const objectId = object.id as string
    assert('admin promotion creates reviewed object with source and raw CAD position', object.recordStatus === 'source_reviewed' && (object.sources as unknown[]).length === 1 && JSON.stringify((object.geometry as { coordinates: unknown }).coordinates) === '[1000,2000]')
    await call('manager', 'DELETE', `/objects/${objectId}`, { version: object.version, note: 'Not allowed' }, 403); assert('manager cannot delete a land object', true)
    await call('technician', 'PATCH', `/objects/${objectId}`, { version: object.version, name: 'Forbidden' }, 403); assert('technician cannot edit land objects', true)
    const oldVersion = object.version
    object = await call('manager', 'PATCH', `/objects/${objectId}`, { version: oldVersion, name: `${prefix} updated site` })
    assert('manager can edit metadata without resetting omitted values', object.currentUse === 'water_supply' && object.description === 'Original description')
    const originalReview = await db.query('select reviewed_by::text from land.land_objects where id=$1',[objectId])
    assert('metadata edit preserves the original reviewing admin', originalReview.rows[0]?.reviewed_by === ids.admin)
    await call('manager', 'PATCH', `/objects/${objectId}`, { version: oldVersion, name: 'Stale edit' }, 409); assert('stale object update returns 409', true)
    let manual = await call('manager', 'POST', '/objects', { featureId: feature, name: `${prefix} manual site`, objectType: 'unclassified_site', currentUse: 'unknown', description: 'Manual draft', position: [1002, 2002],addressNote: 'Địa chỉ từ hồ sơ',localityLabel: 'Địa danh nguồn',managingOrganization: 'Đơn vị thử nghiệm',declaredAreaM2: 123.45,areaSource: 'Hồ sơ thử nghiệm',areaSourceDate: '2026-01-15' }, 201)
    assert('manager can create a manual draft with contextual provenance', true)
    const draftQueue=await queueItems('manager','incomplete')
    assert('draft dossiers show concrete missing-information reasons',draftQueue.some(item=>item.id===manual.id && item.reasons.includes('Chưa phân loại') && item.reasons.includes('Chưa xác định hiện trạng')))
    assert('verified dossiers are not incomplete merely for lacking GPS or area',!draftQueue.some(item=>item.id===objectId))
    assert('work queues separate simulation and CAD source scope',!(await queueItems('manager','incomplete','&isSimulated=true')).some(item=>item.id===manual.id) && !(await queueItems('manager','incomplete',`&cadSpaceId=${otherSpace}`)).some(item=>item.id===manual.id))
    assert('land attributes round-trip with area provenance', manual.addressNote === 'Địa chỉ từ hồ sơ' && manual.declaredAreaM2 === 123.45 && manual.areaSourceDate === '2026-01-15')
    await call('manager','POST','/objects',{ featureId: feature,name: 'Area without provenance',objectType: 'facility_site',position: [0,0],declaredAreaM2: 5 },400)
    assert('area without a source is rejected on creation',true)
    const review = { version: manual.version,featureId: feature,geometryRole: 'representative_location',representativePosition: [1002,2002],confirmedSource: true,reviewNote: 'Nguồn đối chiếu fixture và vị trí đại diện được xác nhận' }
    await call('manager','POST',`/objects/${manual.id}/review`,review,403)
    await call('technician','POST',`/objects/${manual.id}/review`,review,403)
    assert('only admin can approve an existing draft',true)
    await call('admin','POST',`/objects/${manual.id}/review`,review,422)
    assert('unclassified drafts cannot be approved',true)
    manual = await call('manager','PATCH',`/objects/${manual.id}`,{ version: manual.version,objectType: 'facility_site',currentUse:'water_supply',recordStatus: 'pending_review' })
    assert('submitting a classified dossier puts it in the admin review queue',(await queueItems('admin','pending_review')).some(item=>item.id===manual.id))
    await call('admin','POST',`/objects/${manual.id}/review`,{ ...review,version: manual.version,geometryRole: 'site_extent' },422)
    assert('text points cannot be approved as a polygon boundary',true)
    const manualId = manual.id; const manualCode = manual.landCode
    await call('admin','POST',`/objects/${manual.id}/review`,{ ...review,version: manual.version,confirmedSource: false },400)
    await call('admin','POST',`/objects/${manual.id}/review`,{ ...review,version: 1 },409)
    manual = await call('admin','POST',`/objects/${manual.id}/review`,{ ...review,version: manual.version })
    assert('approval preserves draft identity and sets reviewer and status',manual.id === manualId && manual.landCode === manualCode && manual.recordStatus === 'source_reviewed' && manual.reviewedBy === ids.admin)
    assert('review approval removes the dossier from pending work',!(await queueItems('admin','pending_review')).some(item=>item.id===manual.id) && !(await queueItems('manager','incomplete')).some(item=>item.id===manual.id))
    assert('reviewed manual position is not snapped back to the CAD text anchor',JSON.stringify((manual.geometry as { coordinates: unknown }).coordinates) === '[1002,2002]')
    const reviewAt = manual.reviewedAt
    manual = await call('manager','PATCH',`/objects/${manual.id}/gps`,{ version: manual.version,clear: false,longitude: 106.42,latitude: 10.88,accuracyM: 5,capturedAt: new Date().toISOString(),note: 'GPS sau đối chiếu' })
    assert('GPS edit preserves review timestamp and reviewer',manual.reviewedAt === reviewAt && manual.reviewedBy === ids.admin)
    const gpsMap=await call('technician','GET','/map/geographic')
    const gpsObject=(gpsMap.items as Array<{id:string;provenance:string;geometry:{coordinates:number[]}}>).find((i)=>i.id===manual.id)
    assert('geographic dossiers prefer saved GPS over unconfirmed CAD positions',gpsObject?.provenance==='gps' && JSON.stringify(gpsObject.geometry.coordinates)==='[106.42,10.88]')
    assert('unplaced CAD records are counted without fabricating geographic positions',(gpsMap.meta as {unplacedRecords:number}).unplacedRecords>=1 && (gpsMap.items as Array<{id:string}>).every((i)=>i.id!==objectId))
    await call('manager','PATCH',`/objects/${manual.id}`,{ version: manual.version,areaSource: null },422)
    assert('partial updates cannot clear provenance while retaining area',true)
    manual = await call('admin','POST',`/objects/${manual.id}/review`,{ ...review,version: manual.version,reviewNote: 'Đối chiếu lại có chủ đích từ hồ sơ nguồn fixture' })
    assert('explicit re-review refreshes evidence without duplicating source links',(manual.sources as unknown[]).length === 2 && manual.reviewNote === 'Đối chiếu lại có chủ đích từ hồ sơ nguồn fixture')
    const filters=`search=${prefix}&objectType=facility_site&recordStatus=source_reviewed&gps=with&organization=${encodeURIComponent('Đơn vị thử nghiệm')}&sort=name_asc`
    const filtered=await call('manager','GET',`/objects?${filters}`)
    assert('registry combines object type, review state, GPS and organization filters',(filtered.items as Array<{id:string}>).length===1 && (filtered.items as Array<{id:string}>)[0]?.id===manual.id)
    const noBoundary=await call('manager','GET',`/objects?${filters}&boundary=with`)
    assert('point-only dossiers do not match the polygon boundary filter',(noBoundary.items as unknown[]).length===0)
    const csvResponse=await fetch(`http://127.0.0.1:${port}/api/land/objects/export.csv?${filters}&limit=1&offset=99`,{ headers: { authorization: `Bearer ${tokens.manager}` } })
    const objectCsv=await csvResponse.text()
    assert('dossier CSV uses full server filters independently of current list pagination',csvResponse.ok && objectCsv.includes(String(manual.landCode)) && !objectCsv.includes(String(object.landCode)) && objectCsv.includes('Diện tích theo hồ sơ'))
    await call('technician','GET','/objects/export.csv?deleted=deleted',undefined,403)
    assert('CSV cannot bypass the deleted-record permission',true)
    const uploadObject=async (who: string,version: unknown,expected=201) => {
      const body=new FormData(); body.append('version',String(version)); body.append('file',new Blob(['%PDF-1.4\nfixture dossier\n%%EOF'],{type:'application/pdf'}),'Hồ sơ nguồn.pdf')
      const r=await fetch(`http://127.0.0.1:${port}/api/land/objects/${manual.id}/attachments`,{method:'POST',headers:{authorization:`Bearer ${tokens[who]}`},body})
      const value=await r.json() as Record<string,unknown>
      if(r.status!==expected) throw new Error(`object attachment expected ${expected}, got ${r.status}: ${JSON.stringify(value)}`)
      return value
    }
    await uploadObject('technician',manual.version,403)
    const reviewBeforeFile=manual.reviewedAt; const fileVersion=manual.version
    manual=await uploadObject('manager',manual.version)
    assert('dossier attachments are versioned without restamping the reviewer',manual.reviewedAt===reviewBeforeFile && manual.reviewedBy===ids.admin && Number(manual.version)===Number(fileVersion)+1)
    await uploadObject('manager',fileVersion,409)
    const objectFiles=(await call('technician','GET',`/objects/${manual.id}/attachments`)).items as Array<{id:string;name:string}>
    assert('technicians can read dossier evidence and original Vietnamese filenames',objectFiles.length===1 && objectFiles[0]?.name==='Hồ sơ nguồn.pdf')
    const objectFile=objectFiles[0]!
    const downloadedObject=await fetch(`http://127.0.0.1:${port}/api/land/objects/${manual.id}/attachments/${objectFile.id}`,{headers:{authorization:`Bearer ${tokens.manager}`}})
    assert('dossier evidence downloads through private authenticated routes',downloadedObject.ok && downloadedObject.headers.get('cache-control')==='private, no-store' && (await downloadedObject.text()).includes('fixture dossier'))
    await call('manager','GET',`/objects/${objectId}/attachments/${objectFile.id}`,undefined,404)
    await call('technician','DELETE',`/objects/${manual.id}/attachments/${objectFile.id}`,{version:manual.version,note:'Forbidden file removal'},403)
    manual=await call('manager','DELETE',`/objects/${manual.id}/attachments/${objectFile.id}`,{version:manual.version,note:'Thay tài liệu hồ sơ fixture'})
    await call('manager','GET',`/objects/${manual.id}/attachments/${objectFile.id}`,undefined,404)
    assert('dossier evidence cannot cross record IDs and removal is restricted',true)
    const evidenceHistory=(await call('manager','GET',`/objects/${manual.id}/history`)).items as Array<{eventType:string;afterRecord:object}>
    assert('dossier file add/remove audit excludes binary content',evidenceHistory.some((h)=>h.eventType==='attachment_added') && evidenceHistory.some((h)=>h.eventType==='attachment_removed') && evidenceHistory.filter((h)=>h.eventType.startsWith('attachment_')).every((h)=>!('content' in h.afterRecord)))
    const featureQuery=await call('manager','GET',`/spatial/features?mode=cad_bbox&cadSpaceId=${space}&bbox=999,1999,1001,2001`)
    assert('spatial search can query source CAD before business dossiers exist',(featureQuery.items as Array<{id:string}>).some((f)=>f.id===feature))
    await call('manager','GET',`/spatial/features?mode=gps_radius&longitude=106&latitude=10&radiusM=100`,undefined,400)
    assert('CAD source search rejects GPS radius interpretation',true)
    await call('technician', 'POST', '/objects', { featureId: feature, name: 'Forbidden', objectType: 'facility_site', position: [0, 0] }, 403); assert('technician cannot create land objects', true)
    const draft = { landId: objectId, title: `${prefix} observation`, changeType: 'needs_verification', priority: 'medium', description: 'Inspect the source and site', observedAt: new Date().toISOString() }
    let change = await call('technician', 'POST', '/changes', draft, 201)
    const changeId = change.id as string
    assert('technician can create a change linked to one land object', change.landId === objectId && change.createdBy === ids.technician)
    assert('new unassigned observations reach managers but not personal queues',(await queueItems('manager','unassigned')).some(item=>item.id===changeId) && !(await queueItems('technician','assigned_to_me')).some(item=>item.id===changeId))
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jXioAAAAASUVORK5CYII=','base64')
    const upload = async (who: string,version: unknown,bytes: Uint8Array,name: string,type: string,expected=201) => {
      const body = new FormData(); body.append('version',String(version)); body.append('file',new Blob([new Uint8Array(bytes)],{ type }),name)
      const r = await fetch(`http://127.0.0.1:${port}/api/land/changes/${changeId}/attachments`,{ method: 'POST',headers: { authorization: `Bearer ${tokens[who]}` },body })
      const result = await r.json() as Record<string,unknown>
      if (r.status !== expected) throw new Error(`attachment upload: expected ${expected}, got ${r.status}: ${JSON.stringify(result)}`)
      return result
    }
    await upload('outsider',change.version,png,'photo.png','image/png',403)
    await upload('technician',change.version,Buffer.from('fake image'),'fake.png','image/png',415)
    assert('attachments enforce task scope and reject spoofed content',true)
    const beforeUpload = change.version
    change = await upload('technician',change.version,png,'photo.png','image/png')
    assert('adding an attachment bumps the parent version',Number(change.version) === Number(beforeUpload)+1)
    await upload('technician',beforeUpload,png,'stale.png','image/png',409)
    const attached = await call('manager','GET',`/changes/${changeId}/attachments`)
    const photo = (attached.items as Array<{ id: string; sizeBytes: number; createdBy: string }>)[0]!
    assert('attachment metadata includes true byte count and actor',photo.sizeBytes === png.length && photo.createdBy === ids.technician)
    const downloaded = await fetch(`http://127.0.0.1:${port}/api/land/changes/${changeId}/attachments/${photo.id}`,{ headers: { authorization: `Bearer ${tokens.manager}` } })
    assert('authenticated download returns identical bytes as a private attachment',downloaded.status === 200 && Buffer.from(await downloaded.arrayBuffer()).equals(png) && downloaded.headers.get('content-disposition')?.startsWith('attachment;') && downloaded.headers.get('cache-control') === 'private, no-store')
    await call('none','GET',`/changes/${changeId}/attachments/${photo.id}`,undefined,401)
    change = await call('technician','DELETE',`/changes/${changeId}/attachments/${photo.id}`,{ version: change.version,note: 'Gỡ ảnh fixture để đối chiếu' })
    await call('manager','GET',`/changes/${changeId}/attachments/${photo.id}`,undefined,404)
    const retained = (await db.query('select deleted_at,content from land.change_attachments where id=$1',[photo.id])).rows[0]
    assert('removal hides the file while retaining original bytes for audit',retained?.deleted_at && retained.content.equals(png))
    change = await upload('manager',change.version,Buffer.from('%PDF-1.4\n%%EOF\n'),'Bằng chứng.pdf','application/pdf')
    const pdf = ((await call('manager','GET',`/changes/${changeId}/attachments`)).items as Array<{ id: string; name: string }>)[0]!
    assert('Vietnamese multipart filenames retain their accents',pdf.name === 'Bằng chứng.pdf')
    await call('technician','DELETE',`/changes/${changeId}/attachments/${pdf.id}`,{ version: change.version,note: 'Cannot remove manager evidence' },403)
    const fileHistory = (await call('manager','GET',`/changes/${changeId}/history`)).items as Array<{ eventType: string; afterRecord: object }>
    assert('attachment audit contains add/remove events without binary payload',fileHistory.some((h) => h.eventType === 'attachment_added') && fileHistory.some((h) => h.eventType === 'attachment_removed') && fileHistory.filter((h) => h.eventType.startsWith('attachment_')).every((h) => !('content' in h.afterRecord)))
    await call('technician', 'POST', '/changes', { ...draft, createdBy: ids.admin }, 400); assert('payload cannot override actor', true)
    await call('technician', 'POST', '/changes', { ...draft, cadSpaceId: otherSpace }, 422); assert('change cannot cross CAD spaces', true)
    await call('technician', 'PATCH', `/changes/${changeId}`, { version: change.version, priority: 'high' }, 403); assert('technician cannot change priority', true)
    await call('outsider', 'PATCH', `/changes/${changeId}`, { version: change.version, description: 'Unrelated user' }, 403); assert('unrelated technician cannot edit the record', true)
    change = await call('technician', 'PATCH', `/changes/${changeId}`, { version: change.version, description: 'Reporter added detail' })
    assert('reporting technician can edit limited fields while new', change.description === 'Reporter added detail')
    await call('technician', 'PATCH', `/changes/${changeId}/assignment`, { version: change.version, assigneeId: ids.technician }, 403); assert('technician cannot self-assign', true)
    change = await call('manager', 'PATCH', `/changes/${changeId}/assignment`, { version: change.version, assigneeId: ids.technician, note: 'Assigned by manager' })
    assert('assignment moves work from the manager queue to the actual assignee',(await queueItems('technician','assigned_to_me')).some(item=>item.id===changeId) && !(await queueItems('outsider','assigned_to_me')).some(item=>item.id===changeId) && !(await queueItems('manager','unassigned')).some(item=>item.id===changeId))
    const onePage=await call('technician','GET','/work-queue?limit=1&offset=0')
    const nextPage=await call('technician','GET','/work-queue?limit=1&offset=1')
    assert('work queue counts cover the full scope while items are paginated',(onePage.meta as {total:number}).total===1 && (onePage.items as unknown[]).length===1 && (nextPage.meta as {total:number}).total===1 && (nextPage.items as unknown[]).length===0)
    change=await call('manager','PATCH',`/changes/${changeId}/assignment`,{version:change.version,assigneeId:ids.outsider})
    assert('reassignment removes work from the previous user and gives it to the new user',!(await queueItems('technician','assigned_to_me')).some(item=>item.id===changeId) && (await queueItems('outsider','assigned_to_me')).some(item=>item.id===changeId))
    change=await call('manager','PATCH',`/changes/${changeId}/assignment`,{version:change.version,assigneeId:ids.technician})
    await call('outsider', 'PATCH', `/changes/${changeId}/status`, { version: change.version, status: 'in_progress', note: 'Trying to start' }, 403); assert('unassigned technician cannot start another task', true)
    const startVersion = change.version
    change = await call('technician', 'PATCH', `/changes/${changeId}/status`, { version: startVersion, status: 'in_progress', note: 'Started inspection' })
    assert('assigned technician can start the task', change.status === 'in_progress')
    assert('in-progress tasks remain on the assignee home',(await queueItems('technician','assigned_to_me')).some(item=>item.id===changeId))
    await call('technician', 'PATCH', `/changes/${changeId}/status`, { version: startVersion, status: 'resolved', note: 'Stale completion' }, 409); assert('stale transition returns 409', true)
    await call('technician', 'PATCH', `/changes/${changeId}/status`, { version: change.version, status: 'resolved', note: '' }, 400); assert('completion without a note is rejected', true)
    change = await call('technician', 'PATCH', `/changes/${changeId}/status`, { version: change.version, status: 'resolved', note: 'Checked and documented the result' })
    assert('completion stores the actual result and timestamp', change.status === 'resolved' && change.resolutionNote === 'Checked and documented the result' && Boolean(change.resolvedAt))
    assert('completed tasks leave the personal work queue',!(await queueItems('technician','assigned_to_me')).some(item=>item.id===changeId))
    await upload('technician',change.version,png,'after-completion.png','image/png',403)
    assert('technicians cannot add files after resolution',true)
    await call('technician', 'PATCH', `/changes/${changeId}/status`, { version: change.version, status: 'in_progress', note: 'Reopen' }, 403); assert('technician cannot reopen a completed task', true)
    const timeline = await call('technician', 'GET', `/changes/${changeId}/history`)
    const events = timeline.items as Array<{ eventType: string; actorId: string; fromStatus?: string; toStatus: string }>
    assert('history includes reporter, manager and status actors', events.some((e) => e.actorId === ids.manager) && events.some((e) => e.actorId === ids.technician && e.toStatus === 'resolved'))
    const objectTimeline = await call('manager', 'GET', `/objects/${objectId}/history`)
    assert('object history retains source-link and metadata events', (objectTimeline.items as Array<{ eventType: string }>).some((e) => e.eventType === 'source_link_insert'))
    await call('manager', 'DELETE', `/changes/${changeId}`, { version: change.version, note: 'Forbidden delete' }, 403); assert('manager cannot delete changes', true)
    change = await call('admin', 'DELETE', `/changes/${changeId}`, { version: change.version, note: 'Archive integration fixture' })
    assert('admin soft-deletes the change', Boolean(change.deletedAt))
    assert('soft-deleted records never return as work items',!(await queueItems('technician','assigned_to_me')).some(item=>item.id===changeId) && !(await queueItems('manager','unassigned')).some(item=>item.id===changeId))
    const active = await call('manager', 'GET', `/changes?search=${prefix}`)
    assert('deleted changes disappear from the active list', (active.items as unknown[]).length === 0)
    await call('technician', 'GET', '/changes?deleted=deleted', undefined, 403); assert('deleted list is restricted to admin', true)
    for (const who of ['manager','technician']) {
      await call(who,'GET',`/changes/${changeId}`,undefined,403)
      await call(who,'GET',`/changes/${changeId}/history`,undefined,403)
      await call(who,'GET',`/changes/${changeId}/attachments`,undefined,403)
      await call(who,'GET',`/changes/${changeId}/attachments/${pdf.id}`,undefined,403)
    }
    assert('deleted detail, history and files enforce the same admin-only policy',true)
    const removed = await call('admin', 'GET', `/changes?deleted=deleted&search=${prefix}`)
    assert('admin can find the removed change', (removed.items as unknown[]).length === 1)
    const afterDelete = await call('admin', 'GET', `/changes/${changeId}/history`)
    assert('history survives soft deletion', (afterDelete.items as Array<{ eventType: string }>).some((e) => e.eventType === 'soft_deleted'))
    object = await call('admin', 'GET', `/objects/${objectId}`)
    await call('admin', 'DELETE', `/objects/${objectId}`, { version: object.version, note: 'Archive integration object' })
    await call('technician','GET',`/objects/${objectId}`,undefined,403)
    await call('manager','GET',`/objects/${objectId}/history`,undefined,403)
    assert('deleted land objects are also restricted on direct reads',true)
    await call('technician','GET',`/objects/${objectId}/attachments`,undefined,403)
    assert('dossier evidence lists respect parent soft deletion',true)
    await call('technician', 'POST', '/changes', draft, 404); assert('new changes cannot attach to deleted land records', true)
    const stored = await db.query('select ST_SRID(geom_cad) as srid,deleted_at is not null as deleted from land.land_changes where id=$1', [changeId])
    assert('physical data is retained as SRID 0 after deletion', stored.rows[0]?.srid === 0 && stored.rows[0]?.deleted)
    manual=await call('admin','GET',`/objects/${manual.id}`)
    await call('admin','DELETE',`/objects/${manual.id}`,{version:manual.version,note:'Remove geographic fixture from active map'})
    const deletedMap=await call('admin','GET','/map/geographic')
    assert('soft-deleted GPS dossiers disappear from the geographic map for all roles',(deletedMap.items as Array<{id:string}>).every((i)=>i.id!==manual.id))
    console.log(`Land workflow API check PASS: ${count} checks using signed JWT and live PostGIS`)
  } finally {
    await close(server); await close(identity); await closePool(); await db.end()
  }
}
main().catch((error: unknown) => { console.error(error); process.exitCode = 1 })
