import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'
import { env } from '../config/env.js'
import { closePool, getPool } from './pool.js'

interface Feature { geometry: object; properties: Record<string, unknown> }
interface Prepared { key: string; geometry: object; properties: Record<string, unknown>; ewkb: string | null; reason: string | null }
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
const recipe = 'land-normalized-snapshot-v1'

async function main(): Promise<void> {
  const actorArgument = process.argv.find((v) => v.startsWith('--actor='))?.slice(8)
  const actor = z.uuid().parse(actorArgument ?? (env.AUTH_MODE === 'disabled' ? env.LAND_DEV_USER_ID : undefined))
  const db = getPool()
  if (env.AUTH_MODE === 'disabled' && actor === env.LAND_DEV_USER_ID) {
    await db.query(`insert into public.app_users(auth_user_id,display_name,role) values ($1,'Người dùng phát triển',$2)
      on conflict (auth_user_id) do nothing`, [actor, env.LAND_DEV_ROLE])
  }
  const profile = await db.query("select 1 from public.app_users where auth_user_id=$1 and role='admin' and active", [actor])
  if (!profile.rowCount) throw new Error('Import requires an active admin UUID (--actor=<UUID>)')
  const file = await readFile(path.join(root, 'public/data/cad-vector/entities.geojson'), 'utf8')
  if (file.startsWith('version https://git-lfs')) throw new Error('Run git lfs pull before importing CAD')
  const snapshot = createHash('sha256').update(file).digest('hex')
  const entities = JSON.parse(file) as { features: Feature[] }
  const metadata = JSON.parse(await readFile(path.join(root, 'public/data/cad-vector/cad-vector-metadata.json'), 'utf8')) as {
    transform: string; originalBounds: { minX: number; minY: number }; totalFeatures: number
  }
  const dx = metadata.originalBounds.minX; const dy = metadata.originalBounds.minY
  if (metadata.transform !== 'normalizedX = x - minX; normalizedY = y - minY' || !Number.isFinite(dx) || !Number.isFinite(dy)
    || entities.features.length !== metadata.totalFeatures) throw new Error('CAD snapshot/coordinate metadata does not match')
  const groups = new Map<string, Feature[]>()
  for (const feature of entities.features) {
    const p = feature.properties
    if (!['cad_base', 'main_works', 'irrigation'].includes(String(p.sourceGroup)) || !p.id || !p.originalFile) throw new Error('Missing source provenance')
    const key = `${p.sourceGroup}|${p.originalFile}`
    const rows = groups.get(key) ?? []; rows.push(feature); groups.set(key, rows)
  }
  let imported = 0; let skipped = 0; let quarantined = 0
  for (const [key, features] of groups) {
    const [group, originalFile] = key.split('|')
    const space = (await db.query('select id from land.cad_spaces where code=$1', [group])).rows[0]?.id as string | undefined
    if (!space) throw new Error('Run all migrations before importing')
    const sourceCode = `${group}:${snapshot}`
    const connection = await db.connect()
    let sourceId: string
    try {
      await connection.query('begin')
      await connection.query("select set_config('app.actor_id',$1,true)", [actor])
      await connection.query(`insert into land.gis_sources(code,name,original_filename,cad_space_id,metadata)
        values ($1,$2,$3,$4,$5::jsonb) on conflict (code) do nothing`,
      [sourceCode, String(features[0]!.properties.sourceName), String(features[0]!.properties.sourceName), space,
        JSON.stringify({ sourceGroup: group, normalizedSnapshotSha256: snapshot, coordinatePolicy: 'CRS_UNCONFIRMED', sourceCrsClaim: 'Inherited EPSG:9210 claim is not used for land geometry' })])
      sourceId = (await connection.query('select id from land.gis_sources where code=$1', [sourceCode])).rows[0]!.id as string
      await connection.query('commit')
    } catch (error) { await connection.query('rollback'); throw error }
    finally { connection.release() }
    const inputName = `normalized/entities.geojson#${originalFile}`
    const exists = await db.query('select 1 from land.import_batches where source_id=$1 and input_filename=$2 and input_sha256=$3 and recipe_version=$4', [sourceId, inputName, snapshot, recipe])
    if (exists.rowCount) { skipped += features.length; console.log(`Skipped ${key}: ${features.length}`); continue }
    const prepared: Prepared[] = []
    const validate = async (chunk: Feature[]): Promise<void> => {
      try {
        const result = await db.query<{ key: string; ewkb: string | null }>(`with input as (
          select value->'properties'->>'id' as key,
            ST_Translate(ST_SetSRID(ST_Force2D(ST_GeomFromGeoJSON(value->'geometry')),0),$2,$3) as geom
          from jsonb_array_elements($1::jsonb)
        ) select key,case when land.valid_cad_geometry(geom) then encode(ST_AsEWKB(geom),'hex') else null end as ewkb from input`, [JSON.stringify(chunk), dx, dy])
        const byKey = new Map(result.rows.map((row) => [row.key, row.ewkb]))
        for (const f of chunk) { const ewkb = byKey.get(String(f.properties.id)) ?? null; prepared.push({ key: String(f.properties.id), geometry: f.geometry, properties: f.properties, ewkb, reason: ewkb ? null : 'Invalid, empty, non-finite or unsupported CAD geometry' }) }
      } catch (error) {
        if (chunk.length > 1) { for (const feature of chunk) await validate([feature]); return }
        const code = (error as { code?: string }).code
        if (!['XX000', '22023', '22P02'].includes(code ?? '')) throw error
        const f = chunk[0]!
        prepared.push({ key: String(f.properties.id), geometry: f.geometry, properties: f.properties, ewkb: null, reason: `Geometry parse failed (${code})` })
      }
    }
    for (let i = 0; i < features.length; i += 100) await validate(features.slice(i, i + 100))
    const bad = prepared.filter((f) => !f.ewkb).length
    const client = await db.connect()
    try {
      await client.query('begin')
      await client.query("select set_config('app.actor_id',$1,true)", [actor])
      const batch = await client.query(`insert into land.import_batches
        (source_id,cad_space_id,input_filename,input_sha256,recipe_version,coordinate_input,restore_offset_x,restore_offset_y,input_feature_count,accepted_feature_count,quarantined_feature_count)
        values ($1,$2,$3,$4,$5,'restored_normalized_cad',$6,$7,$8,$9,$10) returning id`,
      [sourceId, space, inputName, snapshot, recipe, dx, dy, prepared.length, prepared.length - bad, bad])
      for (let i = 0; i < prepared.length; i += 100) {
        await client.query(`insert into land.gis_features
          (batch_id,cad_space_id,source_feature_key,source_entity_handle,cad_layer,cad_entity_type,cad_space,disposition,raw_geometry,raw_properties,geometry_status,quarantine_reason,geom_cad)
          select $1,$2,value->>'key',value->'properties'->>'sourceEntityHandle',value->'properties'->>'cadLayer',value->'properties'->>'cadEntityType',
            case when value->'properties'->>'cadSpace' in ('model','paper') then value->'properties'->>'cadSpace' else 'unknown' end,
            case when value->'properties'->>'cadSpace' is distinct from 'model' or coalesce((value->'properties'->>'layoutArtifact')::boolean,false)
              or coalesce((value->'properties'->>'isLayoutArtifact')::boolean,false) then 'excluded' else 'reference_only' end,
            value->'geometry',value->'properties',case when value->>'ewkb' is null then 'quarantined' else 'accepted' end,
            value->>'reason',case when value->>'ewkb' is null then null else ST_GeomFromEWKB(decode(value->>'ewkb','hex')) end
          from jsonb_array_elements($3::jsonb)`, [batch.rows[0]!.id, space, JSON.stringify(prepared.slice(i, i + 100))])
      }
      await client.query('commit')
      imported += prepared.length; quarantined += bad
      console.log(`Imported ${key}: ${prepared.length} (${bad} quarantined)`)
    } catch (error) { await client.query('rollback'); throw error }
    finally { client.release() }
  }
  console.log(JSON.stringify({ imported, skipped, quarantined, automaticLandObjectsCreated: 0 }))
}
main().then(closePool).catch(async (error: unknown) => { console.error(error); await closePool(); process.exitCode = 1 })
