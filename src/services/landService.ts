import { ApiRequestError, apiGet, apiRequest, apiUrl } from './apiClient'
import { getAccessToken } from './supabaseClient'
import type { CadLandFeature, LandAttachment, LandCatalogs, LandChange, LandGeographicMap, LandHistory, LandObject, LandPage, LandReportRow, LandSummary, LandWorkQueue } from '../types/land'
const endpoint = (kind: string) => `/land/${kind}`
export const getLandCatalogs = () => apiGet<LandCatalogs>(endpoint('catalogs'))
export const getLandWorkQueue = (query: string, signal?: AbortSignal) => apiGet<LandWorkQueue>(`${endpoint('work-queue')}?${query}`,10000,signal)
export const getLandGeographicMap = (query: string,signal?: AbortSignal) => apiGet<LandGeographicMap>(`${endpoint('map/geographic')}?${query}`,30000,signal)
export const listLandFeatures = (query: string, signal?: AbortSignal) => apiGet<LandPage<CadLandFeature>>(`${endpoint('features')}?${query}`, 10000, signal)
export const getCadSourceFeature = (id: string) => apiGet<CadLandFeature>(endpoint(`features/${id}`),10000)
export const listLandCandidates = (query: string,signal?: AbortSignal) => apiGet<LandPage<CadLandFeature>>(`${endpoint('candidates')}?${query}`,15000,signal)
export const queryCadSpatial = (query: string,signal?: AbortSignal) => apiGet<LandPage<CadLandFeature>>(`${endpoint('spatial/features')}?${query}`,15000,signal)
export const listLandObjects = (query: string, signal?: AbortSignal) => apiGet<LandPage<LandObject>>(`${endpoint('objects')}?${query}`, 10000, signal)
export const listLandChanges = (query: string, signal?: AbortSignal) => apiGet<LandPage<LandChange>>(`${endpoint('changes')}?${query}`, 10000, signal)
export const getLandObject = (id: string) => apiGet<LandObject>(endpoint(`objects/${id}`))
export const getLandChange = (id: string) => apiGet<LandChange>(endpoint(`changes/${id}`))
export const getLandHistory = (kind: 'objects' | 'changes', id: string) => apiGet<{ items: LandHistory[] }>(endpoint(`${kind}/${id}/history`))
export const mutateLand = <T>(path: string, method: string, body: Record<string, unknown>) => apiRequest<T>(endpoint(path), { method, body: JSON.stringify(body) }, 10000)
export const listLandAttachments = (id: string, signal?: AbortSignal,kind: 'objects'|'changes'='changes') => apiGet<{ items: LandAttachment[] }>(endpoint(`${kind}/${id}/attachments`),10000,signal)
export const uploadLandAttachment = <T=LandChange>(id: string, version: number, file: File,kind: 'objects'|'changes'='changes') => {
  const body = new FormData(); body.append('version', String(version)); body.append('file', file)
  return apiRequest<T>(endpoint(`${kind}/${id}/attachments`), { method: 'POST', body },30000)
}
export async function downloadLandAttachment(id: string, file: LandAttachment,kind: 'objects'|'changes'='changes') {
  const token = await getAccessToken()
  const response = await fetch(apiUrl(endpoint(`${kind}/${id}/attachments/${file.id}`)), { headers: token ? { Authorization: `Bearer ${token}` } : {}, signal: AbortSignal.timeout(30000) })
  if (!response.ok) {
    const error = await response.json().catch(() => null) as { error?: { message?: string } } | null
    throw new ApiRequestError(error?.error?.message ?? 'Không tải được tệp',response.status)
  }
  const url = URL.createObjectURL(await response.blob()); const link = document.createElement('a')
  link.href = url; link.download = file.name; link.click(); window.setTimeout(() => URL.revokeObjectURL(url),1000)
}
export async function downloadObjectCsv(query: string) {
  const token=await getAccessToken()
  const response=await fetch(`${apiUrl(endpoint('objects/export.csv'))}?${query}`,{ headers: token ? { Authorization: `Bearer ${token}` } : {},signal: AbortSignal.timeout(60000) })
  if (!response.ok) { const body=await response.json().catch(() => null) as { error?: { message?: string } } | null; throw new ApiRequestError(body?.error?.message ?? 'Không xuất được hồ sơ',response.status) }
  const url=URL.createObjectURL(await response.blob()); const link=document.createElement('a'); link.href=url; link.download='ho-so-khu-dat.csv'; link.click(); window.setTimeout(() => URL.revokeObjectURL(url),1000)
}
export const getLandSummary = (query: string, signal?: AbortSignal) => apiGet<LandSummary>(`${endpoint('reports/summary')}?${query}`, 15000, signal)
export const getLandReport = (query: string, signal?: AbortSignal) => apiGet<LandPage<LandReportRow>>(`${endpoint('reports/changes')}?${query}`, 15000, signal)
export const queryLandSpatial = (kind: 'objects' | 'changes', query: string, signal?: AbortSignal) => apiGet<LandPage<(LandObject | LandChange) & { distanceM?: number }>>(`${endpoint(`spatial/${kind}`)}?${query}`, 15000, signal)
export async function downloadLandCsv(query: string) {
  const token = await getAccessToken()
  const response = await fetch(`${apiUrl(endpoint('reports/changes.csv'))}?${query}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {}, signal: AbortSignal.timeout(60000),
  })
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { error?: { message?: string } } | null
    throw new ApiRequestError(body?.error?.message ?? 'Không thể tải báo cáo', response.status)
  }
  const url = URL.createObjectURL(await response.blob())
  const link = document.createElement('a'); link.href = url; link.download = 'bao-cao-hien-trang.csv'
  link.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
