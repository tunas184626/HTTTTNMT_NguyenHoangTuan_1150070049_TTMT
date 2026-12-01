import { createHash } from 'node:crypto'
import { env } from '../config/env.js'
import { closePool, getPool } from './pool.js'
import { z } from 'zod'

// Explicit demo command only. All generated data is marked simulated.
async function main() {
  const actor = z.uuid().parse(process.argv.find((s) => s.startsWith('--actor='))?.slice(8) ?? (env.AUTH_MODE === 'disabled' ? env.LAND_DEV_USER_ID : undefined))
  const db = getPool(); const client = await db.connect()
  try {
    await client.query('begin')
    await client.query("select pg_advisory_xact_lock(hashtext('land-demo-v1'))")
    if (env.AUTH_MODE === 'disabled' && actor === env.LAND_DEV_USER_ID) await client.query(`insert into public.app_users(auth_user_id,display_name,role) values($1,'Người dùng phát triển',$2) on conflict(auth_user_id) do nothing`,[actor,env.LAND_DEV_ROLE])
    if (!(await client.query("select 1 from public.app_users where auth_user_id=$1 and active and role='admin' for share",[actor])).rowCount) throw new Error('An active admin is required; use --actor=<ADMIN_UUID>')
    await client.query("select set_config('app.actor_id',$1,true),set_config('app.change_note','Khởi tạo dữ liệu MÔ PHỎNG cho demo, không phải hiện trạng thực tế',true)",[actor])
    if ((await client.query("select 1 from land.gis_sources where code='land-demo-v1'")).rowCount) {
      await client.query('rollback'); console.log('Demo v1 already exists; no data changed'); return
    }
    const space = (await client.query("select id from land.cad_spaces where code='cad_base'")).rows[0]?.id
    if (!space) throw new Error('Run db:migrate first')
    const source = (await client.query(`insert into land.gis_sources(code,name,original_filename,cad_space_id,is_simulated,metadata)
      values('land-demo-v1','Dữ liệu MÔ PHỎNG để trình diễn','MO_PHONG_KHONG_PHAI_BAN_VE_THUC_TE', $1,true,'{"kind":"simulation","version":1}') returning id`,[space])).rows[0].id
    const batch = (await client.query(`insert into land.import_batches(source_id,cad_space_id,is_simulated,input_filename,input_sha256,recipe_version,coordinate_input,input_feature_count,accepted_feature_count,quarantined_feature_count)
      values($1,$2,true,'land-demo-v1.generated', $3,'demo-v1','raw_qgis',3,3,0) returning id`,[source,space,createHash('sha256').update('land-demo-v1').digest('hex')])).rows[0].id
    const names = ['MÔ PHỎNG · Khu công trình A','MÔ PHỎNG · Khu hồ B','MÔ PHỎNG · Khu hạ tầng C']
    const types = ['facility_site','water_surface_site','infrastructure_site']; const uses = ['water_supply','water_storage','irrigation']
    for (let i=0;i<3;i++) {
      const x=1000+i*300; const y=2000
      const geometry = JSON.stringify({ type: 'Polygon',coordinates: [[[x,y],[x+200,y],[x+200,y+150],[x,y+150],[x,y]]] })
      const feature = (await client.query(`insert into land.gis_features(batch_id,cad_space_id,is_simulated,source_feature_key,cad_layer,cad_entity_type,cad_space,disposition,raw_geometry,raw_properties,geometry_status,geom_cad)
        values($1,$2,true,$3,'MÔ PHỎNG','GeneratedPolygon','model','candidate',$4::jsonb,$5::jsonb,'accepted',ST_SetSRID(ST_GeomFromGeoJSON($4::jsonb),0)) returning id`,[batch,space,`DEMO-${i+1}`,geometry,JSON.stringify({ name: names[i],isSimulated: true })])).rows[0].id
      const object = (await client.query(`insert into land.land_objects(name,object_type,current_use,description,cad_space_id,is_simulated,geometry_role,geom_cad,record_status,review_note,managing_organization)
        values($1,$2,$3,'Hồ sơ mô phỏng phục vụ demo chức năng; không đại diện khu đất thực tế',$4,true,'site_extent',ST_SetSRID(ST_GeomFromGeoJSON($5::jsonb),0),'source_reviewed','Đối chiếu với geometry MÔ PHỎNG do script tạo, không xác nhận thực địa','Đơn vị MÔ PHỎNG') returning id`,[names[i],types[i],uses[i],space,geometry])).rows[0].id
      await client.query(`insert into land.land_object_sources(land_id,feature_id,cad_space_id,is_simulated,relation_role,is_reviewed,review_note)
        values($1,$2,$3,true,'boundary',true,'Nguồn polygon MÔ PHỎNG')`,[object,feature,space])
      const change = (await client.query(`insert into land.land_changes(land_id,cad_space_id,is_simulated,title,change_type,priority,description,observed_at,geom_cad,assigned_to)
        values($1,$2,true,$3,'needs_verification',$4,'Nội dung MÔ PHỎNG để thực hành workflow, không phải sự kiện thật',now(),ST_GeomFromText($5,0),$6) returning id`,[object,space,`MÔ PHỎNG · Kiểm tra hồ sơ ${String.fromCharCode(65+i)}`,['low','medium','high'][i],`POINT(${x+100} ${y+75})`,i>0 ? actor : null])).rows[0].id
      if (i>0) await client.query("update land.land_changes set status='in_progress' where id=$1",[change])
      if (i===2) await client.query("update land.land_changes set status='resolved' where id=$1",[change])
    }
    await client.query('commit')
    console.log('Created 3 SIMULATED source polygons, 3 land records and 3 change records. Select CAD BIWASE and enable Dữ liệu mô phỏng. No real site was verified.')
  } catch(error) { await client.query('rollback'); throw error }
  finally { client.release() }
}
main().then(closePool).catch(async (error: unknown) => { console.error(error); await closePool(); process.exitCode=1 })
