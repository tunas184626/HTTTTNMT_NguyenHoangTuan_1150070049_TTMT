import { z } from 'zod'

export const objectTypes = ['facility_site', 'water_surface_site', 'infrastructure_site', 'unclassified_site'] as const
export const currentUses = ['water_supply', 'water_storage', 'irrigation', 'other', 'unknown'] as const
export const changeTypes = ['observed_use_change', 'boundary_discrepancy', 'construction_activity', 'boundary_impact', 'surface_condition_change', 'needs_verification'] as const
export const idSchema = z.uuid()
const text = z.string().trim().min(1).max(255)
const coordinate = z.number().finite()
const position = z.tuple([coordinate, coordinate])
const flag = z.enum(['true', 'false']).default('false').transform((v) => v === 'true')
export const bboxSchema = z.string().transform((value, context) => {
  const parts = value.split(',')
  const numbers = parts.map(Number)
  if (parts.length !== 4 || parts.some((p) => !p.trim()) || numbers.some((n) => !Number.isFinite(n))
    || numbers[0]! >= numbers[2]! || numbers[1]! >= numbers[3]!) {
    context.addIssue({ code: 'custom', message: 'Bbox cần minX,minY,maxX,maxY hữu hạn và đúng thứ tự' }); return z.NEVER
  }
  return numbers as [number, number, number, number]
})
export const listSchema = z.object({
  cadSpaceId: idSchema.optional(), search: z.string().trim().max(100).default(''),
  limit: z.coerce.number().int().min(1).max(200).default(50), offset: z.coerce.number().int().min(0).default(0),
  deleted: z.enum(['active', 'deleted']).default('active'), isSimulated: flag,
  status: z.enum(['new', 'in_progress', 'resolved']).optional(), landId: idSchema.optional(),
  objectType: z.enum(objectTypes).optional(), currentUse: z.enum(currentUses).optional(),
  recordStatus: z.enum(['draft','pending_review','source_reviewed','archived']).optional(),
  organization: z.string().trim().max(1000).optional(), gps: z.enum(['all','with','without']).default('all'),
  boundary: z.enum(['all','with','without']).default('all'), sort: z.enum(['updated_desc','updated_asc','name_asc','name_desc']).default('updated_desc'),
  layer: z.string().max(1000).optional(), candidates: flag,
  candidateGroup: z.enum(['all','labels','polygons']).default('all'),
  bbox: bboxSchema.optional(),
}).refine((v) => !v.bbox || Boolean(v.cadSpaceId), { message: 'Bbox CAD cần chọn không gian bản vẽ' })
export const resolveSchema = z.object({ sourceKey: text, spaceCode: text })
export const contextSchema = z.object({ cadSpaceId: idSchema,isSimulated: flag,bbox: bboxSchema,layer: z.string().max(1000).optional() }).strict()
const optionalNote = z.string().trim().max(1000)
const areaFields = {
  addressNote: optionalNote, localityLabel: optionalNote, managingOrganization: optionalNote,
  declaredAreaM2: z.number().finite().positive().nullable(),
  areaSource: optionalNote.nullable(), areaSourceDate: z.iso.date().nullable(),
}
const areaComplete = (v: { declaredAreaM2?: number | null; areaSource?: string | null }) => v.declaredAreaM2 == null || Boolean(v.areaSource?.trim())
const objectFields = {
  name: text, objectType: z.enum(objectTypes), currentUse: z.enum(currentUses).default('unknown'),
  description: z.string().trim().max(5000).default(''),
  addressNote: optionalNote.default(''), localityLabel: optionalNote.default(''), managingOrganization: optionalNote.default(''),
  declaredAreaM2: areaFields.declaredAreaM2.default(null), areaSource: areaFields.areaSource.default(null), areaSourceDate: areaFields.areaSourceDate.default(null),
}
export const promoteSchema = z.object({
  ...objectFields, featureId: idSchema,
  geometryRole: z.enum(['representative_location', 'site_extent']),
  representativePosition: position.optional(), confirmedSource: z.literal(true),
  reviewNote: z.string().trim().min(8).max(2000),
}).strict().refine((v) => v.objectType !== 'unclassified_site', { message: 'Khu vực chưa phân loại chỉ được tạo hồ sơ nháp' })
  .refine(areaComplete, { message: 'Diện tích theo hồ sơ phải kèm nguồn' })
export const reviewObjectSchema = z.object({
  version: z.number().int().positive(), featureId: idSchema,
  geometryRole: z.enum(['representative_location', 'site_extent']), representativePosition: position.optional(),
  confirmedSource: z.literal(true), reviewNote: z.string().trim().min(8).max(2000),
}).strict()
export const createObjectSchema = z.object({ ...objectFields, featureId: idSchema, position }).strict().refine(areaComplete, { message: 'Diện tích theo hồ sơ phải kèm nguồn' })
export const updateObjectSchema = z.object({
  name: text.optional(), objectType: z.enum(objectTypes).optional(), currentUse: z.enum(currentUses).optional(),
  description: z.string().trim().max(5000).optional(),
  addressNote: areaFields.addressNote.optional(), localityLabel: areaFields.localityLabel.optional(), managingOrganization: areaFields.managingOrganization.optional(),
  declaredAreaM2: areaFields.declaredAreaM2.optional(), areaSource: areaFields.areaSource.optional(), areaSourceDate: areaFields.areaSourceDate.optional(),
  recordStatus: z.enum(['draft', 'pending_review', 'archived']).optional(),
}).extend({ version: z.number().int().positive() }).strict()
  .refine((v) => Object.keys(v).length > 1, { message: 'Chưa có nội dung cập nhật' })
export const createChangeSchema = z.object({
  landId: idSchema.optional(), cadSpaceId: idSchema.optional(),
  position: position.optional(), isSimulated: z.boolean().default(false),
  title: text, changeType: z.enum(changeTypes), priority: z.enum(['low', 'medium', 'high']),
  description: z.string().trim().min(1).max(5000),
  observedAt: z.iso.datetime().refine((v) => Date.parse(v) <= Date.now() + 60000, 'Thời điểm ghi nhận nằm trong tương lai'),
}).strict().refine((v) => Boolean(v.landId || (v.cadSpaceId && v.position)), { message: 'Chọn hồ sơ đất hoặc nhập vị trí CAD và không gian nguồn' })
export const updateChangeSchema = z.object({
  title: text.optional(), description: z.string().trim().min(1).max(5000).optional(),
  priority: z.enum(['low', 'medium', 'high']).optional(), changeType: z.enum(changeTypes).optional(),
  version: z.number().int().positive(),
}).strict().refine((v) => Object.keys(v).length > 1, { message: 'Chưa có nội dung cập nhật' })
export const statusSchema = z.object({
  status: z.enum(['new', 'in_progress', 'resolved']), version: z.number().int().positive(),
  note: z.string().trim().min(1).max(2000),
}).strict()
export const assignmentSchema = z.object({ assigneeId: idSchema, version: z.number().int().positive(), note: z.string().trim().max(2000).default('') }).strict()
export const deleteSchema = z.object({ version: z.number().int().positive(), note: z.string().trim().min(3).max(2000) }).strict()
const gpsBase = { version: z.number().int().positive(), note: z.string().trim().min(3).max(2000) }
export const gpsSchema = z.discriminatedUnion('clear', [
  z.object({ ...gpsBase, clear: z.literal(true) }).strict(),
  z.object({ ...gpsBase, clear: z.literal(false), longitude: z.number().finite().min(-180).max(180), latitude: z.number().finite().min(-90).max(90),
    accuracyM: z.number().finite().min(0), capturedAt: z.iso.datetime().refine((v) => Date.parse(v) <= Date.now() + 60000, 'Thời gian GPS nằm trong tương lai'),
  }).strict(),
])
const spatialBase = {
  cadSpaceId: idSchema.optional(), isSimulated: flag,
  limit: z.coerce.number().int().min(1).max(200).default(50), offset: z.coerce.number().int().min(0).default(0),
}
const queryNumber = (schema: z.ZodNumber) => z.preprocess((value) => typeof value === 'string' && !value.trim() ? undefined : value, z.coerce.number().pipe(schema))
export const spatialSchema = z.discriminatedUnion('mode', [
  z.object({ ...spatialBase, mode: z.literal('cad_bbox'), cadSpaceId: idSchema, bbox: bboxSchema }).strict(),
  z.object({ ...spatialBase, mode: z.literal('gps_radius'), longitude: queryNumber(z.number().finite().min(-180).max(180)),
    latitude: queryNumber(z.number().finite().min(-90).max(90)), radiusM: queryNumber(z.number().finite().positive().max(100000)) }).strict(),
  z.object({ ...spatialBase, mode: z.literal('gps_bbox'), bbox: bboxSchema }).strict(),
]).refine((v) => v.mode !== 'gps_bbox' || (v.bbox[0] >= -180 && v.bbox[2] <= 180 && v.bbox[1] >= -90 && v.bbox[3] <= 90), { message: 'Vùng GPS nằm ngoài kinh/vĩ độ hợp lệ' })
export const reportSchema = z.object({
  cadSpaceId: idSchema.optional(), isSimulated: flag,
  from: z.iso.date().optional(), to: z.iso.date().optional(),
  search: z.string().trim().max(100).default(''), status: z.enum(['new', 'in_progress', 'resolved']).optional(),
  changeType: z.enum(changeTypes).optional(), priority: z.enum(['low', 'medium', 'high']).optional(), landId: idSchema.optional(),
  limit: z.coerce.number().int().min(1).max(200).default(20), offset: z.coerce.number().int().min(0).default(0),
}).strict().refine((v) => !v.from || !v.to || v.from <= v.to, { message: 'Ngày bắt đầu phải trước hoặc bằng ngày kết thúc' })
export type ListQuery = z.infer<typeof listSchema>
export type PromoteInput = z.infer<typeof promoteSchema>
export type CreateObjectInput = z.infer<typeof createObjectSchema>
export type UpdateObjectInput = z.infer<typeof updateObjectSchema>
export type ReviewObjectInput = z.infer<typeof reviewObjectSchema>
export type CreateChangeInput = z.infer<typeof createChangeSchema>
export type UpdateChangeInput = z.infer<typeof updateChangeSchema>
export type StatusInput = z.infer<typeof statusSchema>
export type AssignmentInput = z.infer<typeof assignmentSchema>
export type DeleteInput = z.infer<typeof deleteSchema>
export type GpsInput = z.infer<typeof gpsSchema>
export type SpatialQuery = z.infer<typeof spatialSchema>
export type ReportQuery = z.infer<typeof reportSchema>
