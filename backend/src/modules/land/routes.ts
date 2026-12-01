import { Router } from 'express'
import { authenticate } from '../../middleware/auth.js'
import { asyncHandler } from '../../shared/async-handler.js'
import { landIdentity, landRoles, type LandActor } from './access.js'
import * as db from './repository.js'
import * as schema from './schemas.js'
import { reportCsv, reportDetails, reportSummary } from './reports.js'
import { addAttachment, listAttachments, readAttachment, receiveLandFile, removeAttachment } from './attachments.js'
import { z } from 'zod'
import { geographicMap } from './geography.js'
import { workQueue, workQueueSchema } from './work-queue.js'

export const landRouter = Router()
landRouter.use(authenticate, landIdentity)
landRouter.get('/catalogs', asyncHandler(async (_req, res) => { res.json(await db.metadata(res.locals.landActor as LandActor)) }))
landRouter.get('/work-queue', asyncHandler(async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store')
  res.json(await workQueue(res.locals.landActor as LandActor, workQueueSchema.parse(req.query)))
}))
landRouter.get('/map/geographic', asyncHandler(async (req,res) => {
  const query = z.object({ cadSpaceId: schema.idSchema.optional(), isSimulated: z.enum(['true','false']).default('false').transform((v) => v==='true') }).strict().parse(req.query)
  res.setHeader('Cache-Control','private, no-store')
  res.json(await geographicMap(query))
}))
landRouter.get('/reports/summary', asyncHandler(async (req, res) => { res.json(await reportSummary(schema.reportSchema.parse(req.query))) }))
landRouter.get('/reports/changes', asyncHandler(async (req, res) => { res.json(await reportDetails(schema.reportSchema.parse(req.query))) }))
landRouter.get('/reports/changes.csv', asyncHandler(async (req, res) => {
  const csv = await reportCsv(schema.reportSchema.parse(req.query))
  res.setHeader('Content-Disposition', 'attachment; filename="bao-cao-hien-trang.csv"')
  res.type('text/csv; charset=utf-8').send(csv)
}))
landRouter.get('/features', asyncHandler(async (req, res) => { res.json(await db.listFeatures(schema.listSchema.parse(req.query))) }))
landRouter.get('/candidates', asyncHandler(async (req,res) => {
  res.json(await db.listFeatures(schema.listSchema.parse({ ...req.query,candidates: 'true' })))
}))
landRouter.get('/spatial/features', asyncHandler(async (req,res) => {
  const spatial = schema.spatialSchema.parse(req.query)
  if (spatial.mode !== 'cad_bbox') { res.status(400).json({ error: { code: 'CAD_ONLY',message: 'Feature CAD chỉ tra cứu trong bản vẽ' } }); return }
  res.json(await db.listFeatures(schema.listSchema.parse({ cadSpaceId: spatial.cadSpaceId,isSimulated: String(spatial.isSimulated),bbox: spatial.bbox.join(','),limit: spatial.limit,offset: spatial.offset })))
}))
landRouter.get('/objects/export.csv', asyncHandler(async (req,res) => {
  res.setHeader('Content-Disposition','attachment; filename="ho-so-khu-dat.csv"')
  res.type('text/csv; charset=utf-8').send(await db.objectCsv(schema.listSchema.parse(req.query),res.locals.landActor as LandActor))
}))
landRouter.get('/features/layers', asyncHandler(async (req,res) => {
  const query = z.object({ cadSpaceId: schema.idSchema,isSimulated: z.enum(['true','false']).default('false') }).strict().parse(req.query)
  res.json(await db.featureLayers(query.cadSpaceId,query.isSimulated === 'true'))
}))
landRouter.get('/features/context', asyncHandler(async (req,res) => {
  res.json(await db.featureContext(schema.contextSchema.parse(req.query)))
}))
landRouter.get('/features/overview', asyncHandler(async (req,res) => {
  const query = z.object({ cadSpaceId: schema.idSchema,isSimulated: z.enum(['true','false']).default('false').transform((v) => v === 'true'),layer: z.string().max(1000).optional() }).strict().parse(req.query)
  res.json(await db.featureOverview(query))
}))
landRouter.get('/features/resolve', asyncHandler(async (req, res) => {
  const query = schema.resolveSchema.parse(req.query); res.json(await db.resolveFeature(query.sourceKey, query.spaceCode))
}))
landRouter.get('/features/:id', asyncHandler(async (req,res) => {
  res.json(await db.getCadFeature(schema.idSchema.parse(req.params.id)))
}))
landRouter.post('/objects/promote', landRoles('admin'), asyncHandler(async (req, res) => {
  res.status(201).json(await db.createObject(res.locals.landActor as LandActor, schema.promoteSchema.parse(req.body), true))
}))
landRouter.post('/objects', landRoles('admin', 'manager'), asyncHandler(async (req, res) => {
  res.status(201).json(await db.createObject(res.locals.landActor as LandActor, schema.createObjectSchema.parse(req.body), false))
}))
landRouter.patch('/objects/:id', landRoles('admin', 'manager'), asyncHandler(async (req, res) => {
  res.json(await db.updateObject(res.locals.landActor as LandActor, schema.idSchema.parse(req.params.id), schema.updateObjectSchema.parse(req.body)))
}))
landRouter.post('/objects/:id/review', landRoles('admin'), asyncHandler(async (req, res) => {
  res.json(await db.reviewObject(res.locals.landActor as LandActor, schema.idSchema.parse(req.params.id), schema.reviewObjectSchema.parse(req.body)))
}))
landRouter.post('/changes', asyncHandler(async (req, res) => {
  res.status(201).json(await db.createChange(res.locals.landActor as LandActor, schema.createChangeSchema.parse(req.body)))
}))
landRouter.patch('/changes/:id', asyncHandler(async (req, res) => {
  res.json(await db.updateChange(res.locals.landActor as LandActor, schema.idSchema.parse(req.params.id), schema.updateChangeSchema.parse(req.body)))
}))
landRouter.patch('/changes/:id/assignment', landRoles('admin', 'manager'), asyncHandler(async (req, res) => {
  res.json(await db.assignChange(res.locals.landActor as LandActor, schema.idSchema.parse(req.params.id), schema.assignmentSchema.parse(req.body)))
}))
landRouter.patch('/changes/:id/status', asyncHandler(async (req, res) => {
  res.json(await db.transitionChange(res.locals.landActor as LandActor, schema.idSchema.parse(req.params.id), schema.statusSchema.parse(req.body)))
}))
landRouter.get('/changes/:id/attachments', asyncHandler(async (req, res) => {
  res.json(await listAttachments(res.locals.landActor as LandActor, schema.idSchema.parse(req.params.id)))
}))
landRouter.post('/changes/:id/attachments', receiveLandFile, asyncHandler(async (req, res) => {
  const body = z.object({ version: z.coerce.number().int().positive() }).strict().parse(req.body)
  res.status(201).json(await addAttachment(res.locals.landActor as LandActor, schema.idSchema.parse(req.params.id), body.version, req.file))
}))
landRouter.get('/changes/:id/attachments/:attachmentId', asyncHandler(async (req, res) => {
  const file = await readAttachment(res.locals.landActor as LandActor, schema.idSchema.parse(req.params.id), schema.idSchema.parse(req.params.attachmentId))
  res.setHeader('Content-Disposition', `attachment; filename="tai-lieu"; filename*=UTF-8''${encodeURIComponent(file.original_name).replace(/['()*]/g, (c) => '%' + c.charCodeAt(0).toString(16))}`)
  res.setHeader('Cache-Control', 'private, no-store')
  res.type(file.mime_type).send(file.content)
}))
landRouter.delete('/changes/:id/attachments/:attachmentId', asyncHandler(async (req, res) => {
  const body = schema.deleteSchema.parse(req.body)
  res.json(await removeAttachment(res.locals.landActor as LandActor, schema.idSchema.parse(req.params.id), schema.idSchema.parse(req.params.attachmentId), body.version, body.note))
}))
for (const kind of ['objects', 'changes'] as const) {
  // Both dossier and change evidence share the same authenticated/versioned contract.
  if (kind === 'objects') {
    landRouter.get(`/${kind}/:id/attachments`,asyncHandler(async (req,res) => { res.json(await listAttachments(res.locals.landActor as LandActor,schema.idSchema.parse(req.params.id),kind)) }))
    landRouter.post(`/${kind}/:id/attachments`,receiveLandFile,asyncHandler(async (req,res) => {
      const body=z.object({ version: z.coerce.number().int().positive() }).strict().parse(req.body)
      res.status(201).json(await addAttachment(res.locals.landActor as LandActor,schema.idSchema.parse(req.params.id),body.version,req.file,kind))
    }))
    landRouter.get(`/${kind}/:id/attachments/:attachmentId`,asyncHandler(async (req,res) => {
      const file=await readAttachment(res.locals.landActor as LandActor,schema.idSchema.parse(req.params.id),schema.idSchema.parse(req.params.attachmentId),kind)
      res.setHeader('Content-Disposition',`attachment; filename="tai-lieu"; filename*=UTF-8''${encodeURIComponent(file.original_name).replace(/['()*]/g,(c) => '%'+c.charCodeAt(0).toString(16))}`)
      res.setHeader('Cache-Control','private, no-store'); res.type(file.mime_type).send(file.content)
    }))
    landRouter.delete(`/${kind}/:id/attachments/:attachmentId`,asyncHandler(async (req,res) => {
      const body=schema.deleteSchema.parse(req.body)
      res.json(await removeAttachment(res.locals.landActor as LandActor,schema.idSchema.parse(req.params.id),schema.idSchema.parse(req.params.attachmentId),body.version,body.note,kind))
    }))
  }
  landRouter.get(`/spatial/${kind}`, asyncHandler(async (req, res) => {
    const query = schema.spatialSchema.parse(req.query)
    const base = schema.listSchema.parse({ cadSpaceId: query.cadSpaceId, isSimulated: String(query.isSimulated), limit: query.limit, offset: query.offset })
    res.json(await db.listRecords(kind, base, res.locals.landActor as LandActor, query))
  }))
  landRouter.patch(`/${kind}/:id/gps`, asyncHandler(async (req, res) => {
    res.json(await db.updateGps(res.locals.landActor as LandActor, kind, schema.idSchema.parse(req.params.id), schema.gpsSchema.parse(req.body)))
  }))
  landRouter.get(`/${kind}`, asyncHandler(async (req, res) => { res.json(await db.listRecords(kind, schema.listSchema.parse(req.query), res.locals.landActor as LandActor)) }))
  landRouter.get(`/${kind}/:id`, asyncHandler(async (req, res) => { res.json(await db.getRecord(kind, schema.idSchema.parse(req.params.id), res.locals.landActor as LandActor)) }))
  landRouter.get(`/${kind}/:id/history`, asyncHandler(async (req, res) => { res.json(await db.history(kind, schema.idSchema.parse(req.params.id), res.locals.landActor as LandActor)) }))
  landRouter.delete(`/${kind}/:id`, landRoles('admin'), asyncHandler(async (req, res) => {
    res.json(await db.deleteRecord(res.locals.landActor as LandActor, kind, schema.idSchema.parse(req.params.id), schema.deleteSchema.parse(req.body)))
  }))
}
