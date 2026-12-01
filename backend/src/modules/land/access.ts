import type { RequestHandler } from 'express'
import { z } from 'zod'
import { env } from '../../config/env.js'
import { getPool } from '../../db/pool.js'
import type { AppRole } from '../../middleware/authorization.js'
import { AppError } from '../../shared/errors.js'

export interface LandActor { id: string; role: AppRole; displayName: string }
export function permissions(role: AppRole) {
  return { canPromote: role === 'admin', canCreateObject: role !== 'technician', canEditObject: role !== 'technician', canDelete: role === 'admin', canAssign: role !== 'technician' }
}
export const landIdentity: RequestHandler = async (_request, response, next) => {
  try {
    let id = String(response.locals.user?.id ?? '')
    if (env.AUTH_MODE === 'disabled') {
      id = env.LAND_DEV_USER_ID
      await getPool().query(`insert into public.app_users(auth_user_id,display_name,role)
        values ($1,'Người dùng phát triển',$2) on conflict (auth_user_id) do update
        set role=excluded.role,active=true`, [id, env.LAND_DEV_ROLE])
    }
    if (!z.uuid().safeParse(id).success) throw new AppError(401, 'INVALID_IDENTITY', 'Phiên đăng nhập không có định danh hợp lệ')
    const user = await getPool().query<{ display_name: string; role: AppRole }>('select display_name,role from public.app_users where auth_user_id=$1 and active=true', [id])
    const profile = user.rows[0]
    if (!profile) throw new AppError(403, 'USER_NOT_PROVISIONED', 'Tài khoản chưa được cấp quyền')
    response.locals.landActor = { id, role: profile.role, displayName: profile.display_name } satisfies LandActor
    next()
  } catch (error) { next(error) }
}
export const landRoles = (...roles: AppRole[]): RequestHandler => (_request, response, next) => {
  const actor = response.locals.landActor as LandActor
  if (!roles.includes(actor.role)) { next(new AppError(403, 'FORBIDDEN', 'Bạn không có quyền thực hiện thao tác này')); return }
  next()
}
