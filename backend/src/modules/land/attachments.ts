import { createHash } from 'node:crypto'
import multer from 'multer'
import { getPool } from '../../db/pool.js'
import { AppError } from '../../shared/errors.js'
import type { LandActor } from './access.js'
import { getRecord, locked, transaction } from './repository.js'

export const receiveLandFile = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024, files: 1, fields: 2 } }).single('file')
export function validateLandFile(file: Express.Multer.File | undefined): asserts file is Express.Multer.File {
  if (!file?.buffer.length) throw new AppError(400, 'FILE_REQUIRED', 'Chọn ảnh hoặc tài liệu PDF')
  const b = file.buffer
  const signatures: Record<string, boolean> = {
    'image/jpeg': b.length >= 3 && b[0] === 255 && b[1] === 216 && b[2] === 255,
    'image/png': b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])),
    'image/webp': b.length >= 12 && b.subarray(0,4).toString() === 'RIFF' && b.subarray(8,12).toString() === 'WEBP',
    'application/pdf': b.subarray(0,5).toString() === '%PDF-',
  }
  if (!signatures[file.mimetype]) throw new AppError(415, 'INVALID_FILE_CONTENT', 'Chỉ nhận JPG, PNG, WebP hoặc PDF có nội dung khớp định dạng')
  if (b.length > 8 * 1024 * 1024) throw new AppError(413, 'FILE_TOO_LARGE', 'Tệp không được vượt quá 8 MB')
}
const columns = `id::text,original_name as name,mime_type as "mimeType",octet_length(content) as "sizeBytes",sha256,
  created_by::text as "createdBy",created_at as "createdAt"`
type Kind = 'objects' | 'changes'
const target = (kind: Kind) => kind === 'objects' ? { table: 'object_attachments',key: 'land_id' } : { table: 'change_attachments',key: 'change_id' }
function assertEditable(actor: LandActor, row: { status?: string; assignedTo?: string | null; createdBy: string },kind: Kind) {
  if (actor.role === 'technician' && (kind === 'objects' || row.status === 'resolved' || !(row.assignedTo === actor.id || (row.createdBy === actor.id && row.status === 'new')))) {
    throw new AppError(403, 'FORBIDDEN', 'Bạn không có quyền cập nhật đính kèm của phiếu này')
  }
}
export async function listAttachments(actor: LandActor, id: string,kind: Kind='changes') {
  await getRecord(kind, id, actor)
  const t=target(kind)
  return { items: (await getPool().query(`select ${columns} from land.${t.table} where ${t.key}=$1 and deleted_at is null order by created_at,id`, [id])).rows }
}
export async function addAttachment(actor: LandActor, id: string, version: number, file: Express.Multer.File | undefined,kind: Kind='changes') {
  validateLandFile(file)
  // Browsers send multipart filenames as UTF-8; Busboy defaults to Latin-1.
  const decoded = [...file.originalname].every((c) => c.charCodeAt(0) <= 255) ? Buffer.from(file.originalname,'latin1').toString('utf8') : file.originalname
  const originalName = decoded.includes('\uFFFD') ? file.originalname : decoded
  const name = [...originalName.split(/[\\/]/).pop()!].filter((c) => c.charCodeAt(0) >= 32 && c.charCodeAt(0) !== 127).join('').slice(0,255).trim() || 'tai-lieu'
  const t=target(kind)
  await transaction(actor, `Thêm đính kèm: ${name}`, async (client) => {
    const row = await locked(client, kind, id, version); assertEditable(actor, row,kind)
    const count = (await client.query(`select count(*)::int as n from land.${t.table} where ${t.key}=$1 and deleted_at is null`, [id])).rows[0].n
    if (count >= 20) throw new AppError(422, 'ATTACHMENT_LIMIT', 'Mỗi phiếu nhận tối đa 20 tệp đang sử dụng')
    await client.query(`insert into land.${t.table}(${t.key},original_name,mime_type,content,sha256) values ($1,$2,$3,$4,$5)`,
      [id,name,file.mimetype,file.buffer,createHash('sha256').update(file.buffer).digest('hex')])
  })
  return getRecord(kind, id, actor)
}
export async function removeAttachment(actor: LandActor, id: string, attachmentId: string, version: number, note: string,kind: Kind='changes') {
  const t=target(kind)
  await transaction(actor, note, async (client) => {
    const row = await locked(client, kind, id, version); assertEditable(actor, row,kind)
    const attachment = (await client.query(`select created_by::text from land.${t.table} where id=$1 and ${t.key}=$2 and deleted_at is null for update`, [attachmentId,id])).rows[0]
    if (!attachment) throw new AppError(404, 'ATTACHMENT_NOT_FOUND', 'Không tìm thấy tệp')
    if (actor.role === 'technician' && attachment.created_by !== actor.id) throw new AppError(403, 'FORBIDDEN', 'Bạn chỉ được gỡ tệp do mình thêm')
    await client.query(`update land.${t.table} set deleted_at=clock_timestamp(),deleted_by=$2 where id=$1`, [attachmentId,actor.id])
  })
  return getRecord(kind, id, actor)
}
export async function readAttachment(actor: LandActor, id: string, attachmentId: string,kind: Kind='changes') {
  await getRecord(kind, id, actor)
  const t=target(kind)
  const file = (await getPool().query(`select original_name,mime_type,content from land.${t.table} where id=$1 and ${t.key}=$2 and deleted_at is null`, [attachmentId,id])).rows[0]
  if (!file) throw new AppError(404, 'ATTACHMENT_NOT_FOUND', 'Không tìm thấy tệp')
  return file as { original_name: string; mime_type: string; content: Buffer }
}
