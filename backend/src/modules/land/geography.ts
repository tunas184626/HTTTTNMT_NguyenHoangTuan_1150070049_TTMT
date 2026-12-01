import { getPool } from '../../db/pool.js'

// Display derivative only. Source CAD remains SRID 0. This is the inherited
// model-space CRS hypothesis, not a survey-certified position or a GPS sample.
export async function geographicMap(query: { cadSpaceId?: string | undefined; isSimulated: boolean }) {
  const client = await getPool().connect()
  // Explicit operation also supports installations whose spatial_ref_sys predates
  // EPSG:9210. Keep parameters aligned with scripts/cad-crs-config.js.
  const sourceProjection = '+proj=tmerc +lat_0=0 +lon_0=105.75 +k=0.9999 +x_0=500000 +y_0=0 +ellps=WGS84 +towgs84=-191.90441429,-39.30318279,-111.45032835,-0.00928836,0.01975479,-0.00427372,0.252906278 +units=m +no_defs +type=crs'
  const values = [query.isSimulated, query.cadSpaceId ?? null,sourceProjection]
  const transform = (geometry: string) => `ST_Transform(ST_SimplifyPreserveTopology(${geometry},2),$3::text,4326)`
  const eligible = (geometry: string) => `ST_CoveredBy(${geometry},ST_MakeEnvelope(400000,900000,800000,1500000,0))`
  try {
    await client.query('begin isolation level repeatable read read only')
    const sources = await client.query(`with candidates as materialized (
      select f.id::text, 'features'::text as kind, coalesce(f.raw_properties->>'name',f.source_feature_key) as name,
        f.source_feature_key as code,f.cad_space_id::text as "cadSpaceId",cs.name as "spaceName",
        f.cad_layer as "cadLayer",s.original_filename as "sourceFilename",
        f.raw_properties->>'type' as category,'cad_reference'::text as provenance,
        'Chờ đối chiếu'::text as status,f.geom_cad
      from land.gis_features f join land.import_batches b on b.id=f.batch_id
        join land.gis_sources s on s.id=b.source_id join land.cad_spaces cs on cs.id=f.cad_space_id
      where f.is_simulated=$1 and ($2::uuid is null or f.cad_space_id=$2) and f.cad_space='model'
        and f.geometry_status='accepted' and f.disposition<>'excluded' and ${eligible('f.geom_cad')}
        and f.cad_entity_type !~* '(wipeout|leader)'
        and f.raw_properties->>'type' in ('water_plant','raw_water_lake','canal','irrigation_canal','irrigation_area','boundary','supply_zone','pipeline')
        and not exists(select 1 from land.import_batches newer where newer.cad_space_id=b.cad_space_id
          and newer.is_simulated=b.is_simulated and newer.input_filename=b.input_filename
          and (newer.created_at,newer.id)>(b.created_at,b.id))
    ), scope as materialized (
      select *,row_number() over(order by id)::int as n,count(*) over()::int as total from candidates
      order by case when category in ('water_plant','raw_water_lake') then 0 else 1 end,id limit 6000
    ), numbered as materialized (
      select *,row_number() over(order by id)::int as position from scope
    ), projected as (
      select ST_Transform(ST_ForceCollection(ST_Collect(array_agg(ST_SimplifyPreserveTopology(geom_cad,2) order by id))),$3::text,4326) as collection from numbered
    ), mapped as (
      select n.*,ST_GeometryN(p.collection,n.position) as geom from numbered n cross join projected p
    ) select *,ST_AsGeoJSON(geom,7)::jsonb as geometry from mapped
      where ST_CoveredBy(geom,ST_MakeEnvelope(105,9,108,12,4326))
      order by case when category in ('water_plant','raw_water_lake') then 0 else 1 end,id limit 6000`, values)
    const records = await client.query(`with records as (
      select id,'objects'::text as kind,name,land_code as code,cad_space_id,object_type as category,
        record_status as status,description,address_note as address,geometry_role as "geometryRole",
        gps_point,gps_accuracy_m as "gpsAccuracyM",geom_cad,declared_area_m2 as "declaredAreaM2"
        from land.land_objects where deleted_at is null and is_simulated=$1 and ($2::uuid is null or cad_space_id=$2)
      union all
      select id,'changes',title,change_code,cad_space_id,change_type,status,description,''::text,
        null::text,gps_point,gps_accuracy_m,geom_cad,null::numeric from land.land_changes
        where deleted_at is null and is_simulated=$1 and ($2::uuid is null or cad_space_id=$2)
    ), mapped as (
      select r.id::text,r.kind,r.name,r.code,r.cad_space_id::text as "cadSpaceId",cs.name as "spaceName",
        r.category,r.status,r.description,r.address,r."geometryRole",r."gpsAccuracyM",r."declaredAreaM2",
        case when gps_point is not null then 'gps' else 'cad_reference' end as provenance,
        case when gps_point is not null then gps_point when ${eligible('geom_cad')} then ${transform('geom_cad')} end as geom
        from records r join land.cad_spaces cs on cs.id=r.cad_space_id
    ) select *,case when geom is not null then ST_AsGeoJSON(geom,7)::jsonb end as geometry,
      count(*) over()::int as total from mapped order by kind,id limit 10000`, values)
    await client.query('commit')
    const clean = (rows: typeof sources.rows) => rows.map(({ geom: _geom, geom_cad: _cad, n: _n, position: _position, total: _total, ...row }) => { void _geom; void _cad; void _n; void _position; void _total; return row })
    const sourceTotal = sources.rows[0]?.total ?? 0
    const recordTotal = records.rows[0]?.total ?? 0
    const allRecords = clean(records.rows)
    const placed = allRecords.filter((r) => r.geometry)
    return {
      items: [...clean(sources.rows), ...placed],
      meta: { srid: 4326, isSimulated: query.isSimulated, cadSpaceId: query.cadSpaceId ?? null,
        sourceTotal, recordTotal, unplacedRecords: allRecords.length - placed.length,
        truncated: sourceTotal > sources.rows.length || recordTotal > records.rows.length,
        referenceCrs: 'EPSG:9210', referenceOnly: true,
        warning: 'CAD chuyển đổi chỉ dùng tham chiếu; chưa xác nhận vị trí và ranh giới thực địa.' },
    }
  } catch (error) { await client.query('rollback'); throw error }
  finally { client.release() }
}
