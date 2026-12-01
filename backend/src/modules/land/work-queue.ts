import { z } from 'zod'
import { getPool } from '../../db/pool.js'
import { AppError } from '../../shared/errors.js'
import type { LandActor } from './access.js'
import { idSchema } from './schemas.js'

const queues = ['pending_review', 'incomplete', 'unassigned', 'assigned_to_me'] as const
type Queue = typeof queues[number]
const roleQueues: Record<LandActor['role'], Queue[]> = {
  admin: ['pending_review', 'incomplete', 'unassigned'],
  manager: ['incomplete', 'unassigned'],
  technician: ['assigned_to_me'],
}
export const workQueueSchema = z.object({
  queue: z.enum(queues).optional(), cadSpaceId: idSchema.optional(),
  isSimulated: z.enum(['true', 'false']).default('false').transform(value => value === 'true'),
  limit: z.coerce.number().int().min(1).max(50).default(10),
  offset: z.coerce.number().int().min(0).default(0),
}).strict()

export async function workQueue(actor: LandActor, query: z.infer<typeof workQueueSchema>) {
  const allowed = roleQueues[actor.role]
  const queue = query.queue ?? allowed[0]!
  if (!allowed.includes(queue)) throw new AppError(403, 'FORBIDDEN', 'Hàng đợi này không thuộc vai trò của bạn')
  // A single snapshot supplies counts and the page. Identity always comes from
  // authenticated landActor, never an assignee/user ID supplied by the browser.
  const result = await getPool().query(`with objects as materialized (
    select o.id::text,'objects'::text as kind,o.land_code as code,o.name as title,o.record_status as status,
      null::text as priority,o.updated_at as "updatedAt",o.cad_space_id::text as "cadSpaceId",s.name as "spaceName",
      array_remove(array[case when o.record_status='draft' then 'Hồ sơ nháp' end,
        case when o.object_type='unclassified_site' then 'Chưa phân loại' end,
        case when o.current_use='unknown' then 'Chưa xác định hiện trạng' end],null) as reasons
    from land.land_objects o join land.cad_spaces s on s.id=o.cad_space_id
    where o.deleted_at is null and o.record_status<>'archived' and o.is_simulated=$1
      and ($2::uuid is null or o.cad_space_id=$2)
  ), changes as materialized (
    select c.id::text,'changes'::text as kind,c.change_code as code,c.title,c.status,c.priority,
      c.updated_at as "updatedAt",c.cad_space_id::text as "cadSpaceId",s.name as "spaceName",c.assigned_to
    from land.land_changes c join land.cad_spaces s on s.id=c.cad_space_id
    where c.deleted_at is null and c.status<>'resolved' and c.is_simulated=$1
      and ($2::uuid is null or c.cad_space_id=$2)
  ), tasks as (
    select 'pending_review'::text as queue,id,kind,code,title,status,priority,"updatedAt","cadSpaceId","spaceName",
      array['Chờ quản trị viên đối chiếu nguồn']::text[] as reasons from objects where status='pending_review'
    union all
    select 'incomplete',* from objects where cardinality(reasons)>0
    union all
    select 'unassigned',id,kind,code,title,status,priority,"updatedAt","cadSpaceId","spaceName",
      array['Cần chọn người phụ trách']::text[] from changes where assigned_to is null
    union all
    select 'assigned_to_me',id,kind,code,title,status,priority,"updatedAt","cadSpaceId","spaceName",
      array[case when status='new' then 'Sẵn sàng bắt đầu xử lý' else 'Tiếp tục và ghi kết quả xử lý' end]::text[]
      from changes where assigned_to=$4::uuid
  ), visible as materialized (select * from tasks where queue=any($3::text[])), page as (
    select * from visible where queue=$5
    order by case priority when 'high' then 0 when 'medium' then 1 else 2 end,"updatedAt",id limit $6 offset $7
  ) select
    (select coalesce(jsonb_agg(jsonb_build_object('key',q,'total',(select count(*)::int from visible where queue=q)) order by ord),'[]'::jsonb)
      from unnest($3::text[]) with ordinality as allowed(q,ord)) as queues,
    coalesce((select jsonb_agg(to_jsonb(p) order by case priority when 'high' then 0 when 'medium' then 1 else 2 end,"updatedAt",id) from page p),'[]'::jsonb) as items,
    (select count(*)::int from visible where queue=$5) as total,now() as "generatedAt"`,
  [query.isSimulated, query.cadSpaceId ?? null, allowed, actor.id, queue, query.limit, query.offset])
  const row = result.rows[0]!
  return {
    actor, queue, queues: row.queues, items: row.items,
    meta: { total: row.total, limit: query.limit, offset: query.offset }, generatedAt: row.generatedAt,
    scope: { isSimulated: query.isSimulated, cadSpaceId: query.cadSpaceId ?? null },
  }
}
