import type { Geometry, Point } from 'geojson'
export interface LandGps {
  gpsPoint: Point | null; gpsAccuracyM: number | null; gpsCapturedAt: string | null
  gpsCapturedBy: string | null; gpsMethod: string | null
}
export type LandRole = 'admin' | 'manager' | 'technician'
export interface LandCatalogs {
  actor: { id: string; role: LandRole; displayName: string }
  permissions: { canPromote: boolean; canCreateObject: boolean; canEditObject: boolean; canDelete: boolean; canAssign: boolean }
  objectTypes: Array<{ code: string; label: string }>; currentUses: Array<{ code: string; label: string }>; changeTypes: Array<{ code: string; label: string }>
  spaces: Array<{ id: string; code: string; name: string }>
  users: Array<{ id: string; displayName: string; role: LandRole }>
}
export interface CadLandFeature {
  id: string; sourceKey: string; cadSpaceId: string; isSimulated: boolean; name: string; cadLayer: string
  cadEntityType: string; cadSpace: string; geometryStatus: string; disposition: string
  geometry: Geometry; inputFilename: string; sourceFilename: string
  relationRole?: string; isReviewed?: boolean; reviewNote?: string
  sourceText?: string; candidateReason?: string | null
  linkedObjects?: Array<{ id: string; landCode: string; name: string; recordStatus: string }>
}
export interface LandObject extends LandGps {
  id: string; landCode: string; name: string; objectType: string; currentUse: string; recordStatus: string
  description: string; cadSpaceId: string; isSimulated: boolean; geometryRole: string; geometry: Geometry
  addressNote: string; localityLabel: string; managingOrganization: string; declaredAreaM2: number | null
  areaSource: string | null; areaSourceDate: string | null; reviewedBy: string | null; reviewedAt: string | null; reviewNote: string
  version: number; createdBy: string; updatedBy: string; updatedAt: string; deletedAt: string | null; sources?: CadLandFeature[]
}
export interface LandAttachment {
  id: string; name: string; mimeType: string; sizeBytes: number; sha256: string; createdBy: string; createdAt: string
}
export interface LandChange extends LandGps {
  landCode: string | null; landName: string | null
  id: string; changeCode: string; landId: string | null; cadSpaceId: string; isSimulated: boolean; title: string
  changeType: string; priority: 'low' | 'medium' | 'high'; status: 'new' | 'in_progress' | 'resolved'; description: string
  observedAt: string; geometry: Geometry; assignedTo: string | null; resolutionNote: string; resolvedAt: string | null
  version: number; createdBy: string; updatedBy: string; deletedAt: string | null
}
export interface LandHistory {
  id: string; eventType: string; actorId: string; actorName: string; note: string; occurredAt: string
  fromStatus?: string | null; toStatus?: string; beforeRecord: Record<string, unknown> | null; afterRecord: Record<string, unknown> | null
}
export interface LandPage<T> { items: T[]; meta: { total: number; limit: number; offset: number } }
export type LandWorkQueueKey = 'pending_review' | 'incomplete' | 'unassigned' | 'assigned_to_me'
export interface LandWorkItem {
  id: string; kind: 'objects' | 'changes'; code: string; title: string; status: string
  priority: 'low' | 'medium' | 'high' | null; updatedAt: string; cadSpaceId: string; spaceName: string; reasons: string[]
}
export interface LandWorkQueue extends LandPage<LandWorkItem> {
  actor: LandCatalogs['actor']; queue: LandWorkQueueKey
  queues: Array<{ key: LandWorkQueueKey; total: number }>; generatedAt: string
  scope: { isSimulated: boolean; cadSpaceId: string | null }
}
export interface LandSummary {
  objects: { total: number; reviewed: number; pending: number; withoutBoundary: number; withGps: number; withoutSource: number }
  changes: { total: number; new: number; inProgress: number; resolved: number; unassigned: number; withGps: number; resolutionSamples: number; resolvedMissingTiming: number; meanResolutionHours: number | null }
  sources: { total: number; accepted: number; quarantined: number; excluded: number }
  byType: Array<{ code: string; label: string; count: number }>
  byStatus: Array<{ code: string; count: number }>; byPriority: Array<{ code: string; count: number }>
  daily: Array<{ day: string; count: number }>; objectsByType: Array<{ code: string; label: string; count: number }>
  generatedAt: string; scope: { timezone: string; from: string | null; to: string | null; isSimulated: boolean; cadSpaceId: string | null }
}
export interface LandReportRow {
  id: string; changeCode: string; title: string; changeType: string; status: string; priority: string
  landCode: string | null; landName: string | null; assigneeName: string | null; observedAt: string
  resolvedAt: string | null; description: string; resolutionNote: string; longitude: number | null
  latitude: number | null; gpsAccuracyM: number | null; gpsCapturedAt: string | null; isSimulated: boolean
}
export type SpatialMode = 'cad_bbox' | 'gps_radius' | 'gps_bbox'

export interface LandGeographicItem {
  id: string; kind: 'features'|'objects'|'changes'; name: string; code: string; cadSpaceId: string; spaceName: string
  category: string; provenance: 'gps'|'cad_reference'; status: string; geometry: Geometry
  cadLayer?: string; sourceFilename?: string; description?: string; address?: string
  geometryRole?: string; gpsAccuracyM?: number|null; declaredAreaM2?: number|null
}
export interface LandGeographicMap {
  items: LandGeographicItem[]
  meta: { srid: number; isSimulated: boolean; cadSpaceId: string|null; sourceTotal: number; recordTotal: number
    unplacedRecords: number; truncated: boolean; referenceCrs: string; referenceOnly: boolean; warning: string }
}
