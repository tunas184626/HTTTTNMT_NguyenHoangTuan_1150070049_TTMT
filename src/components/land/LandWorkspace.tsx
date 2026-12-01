import { cloneElement,useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactElement } from 'react'
import { AlertTriangle, ArrowLeft, ArrowRight, Building2, Check, CheckCircle2, ClipboardList, Compass, ShieldCheck, Trash2, UserCheck, X } from 'lucide-react'
import { useAuth } from '../../auth/AuthContext'
import { ApiRequestError } from '../../services/apiClient'
import * as api from '../../services/landService'
import type { CadLandFeature, LandCatalogs, LandChange, LandHistory, LandObject, LandPage } from '../../types/land'
import type { Geometry } from 'geojson'
import { LandCadMap, type LandMapItem } from './LandCadMap'
import LandAnalytics from './LandAnalytics'
import LandSources from './LandSources'
import LandGpsPanel from './LandGpsPanel'
import LandSpatial from './LandSpatial'
import LandAttachments from './LandAttachments'
import LandCandidates from './LandCandidates'
import LandRegistry,{ type RegistryState } from './LandRegistry'
import LandDossier from './LandDossier'
import LandSourcePicker from './LandSourcePicker'
import LandGeographic from './LandGeographic'
import LandHelp,{type LandHelpTarget} from './LandHelp'
import LandWorkHome, { type WorkHomeState } from './LandWorkHome'

type Tab = 'features' | 'objects' | 'changes'
type View = Exclude<LandHelpTarget, 'demo'> | 'help' | 'records' | 'dossier'
type Selection = { kind: 'features'; value: CadLandFeature } | { kind: 'objects'; value: LandObject } | { kind: 'changes'; value: LandChange }
type Modal = 'promote' | 'createObject' | 'createChange' | 'editObject' | 'editChange' | 'assign' | 'status' | 'delete' | 'review'
const labels: Record<string, string> = { new: 'Mới ghi nhận', in_progress: 'Đang xử lý', resolved: 'Đã xử lý', draft: 'Nháp', pending_review: 'Chờ đối chiếu', source_reviewed: 'Đã đối chiếu nguồn', archived: 'Ngừng theo dõi', low: 'Thấp', medium: 'Trung bình', high: 'Cao', created: 'Tạo hồ sơ', updated: 'Cập nhật thông tin', status_changed: 'Chuyển trạng thái', soft_deleted: 'Xóa hồ sơ', source_link_insert: 'Liên kết nguồn', source_link_update: 'Cập nhật nguồn', source_link_delete: 'Bỏ liên kết nguồn', admin: 'Quản trị viên', manager: 'Nhân viên quản lý', technician: 'Nhân viên xử lý' }
const modalTitles: Record<Modal, string> = { promote: 'Tạo hồ sơ từ feature CAD', createObject: 'Lập hồ sơ nháp từ CAD', createChange: 'Ghi nhận hiện trạng', editObject: 'Sửa hồ sơ khu đất/công trình', editChange: 'Sửa phiếu hiện trạng', assign: 'Phân công xử lý', status: 'Chuyển trạng thái', delete: 'Xác nhận xóa mềm', review: 'Đối chiếu và duyệt hồ sơ' }
labels.attachment_added = 'Thêm đính kèm'
labels.attachment_removed = 'Gỡ đính kèm'
const errorMessage = (e: unknown) => e instanceof Error ? e.message : 'Không thể hoàn tất yêu cầu'
const dateText = (date: string) => new Date(date).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })
function firstPosition(g: Geometry | undefined): [number, number] {
  if (!g) return [0, 0]
  if (g.type === 'GeometryCollection') return firstPosition(g.geometries[0])
  const walk = (value: unknown): [number, number] | null => {
    if (!Array.isArray(value)) return null
    if (typeof value[0] === 'number' && typeof value[1] === 'number') return [value[0], value[1]]
    for (const child of value) { const pair = walk(child); if (pair) return pair }
    return null
  }
  return walk(g.coordinates) ?? [0, 0]
}
function Field({ label, children }: { label: string; children: ReactElement<{ id?: string }> }) {
  const id = useId()
  return <div className="text-sm font-medium text-slate-700"><label htmlFor={id} className="mb-1 block">{label}</label>{cloneElement(children, { id })}</div>
}
const inputClass = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100'
const buttonClass = 'rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40'
const primaryClass = 'rounded-lg bg-blue-700 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-40'
function dossierAddress(id: string|null) {
  const hash=id ? '#ho-so/'+id : ''
  if(window.location.hash!==hash) window.history.replaceState(null,'',window.location.pathname+window.location.search+hash)
}

export default function LandWorkspace() {
  const { configured, signOut } = useAuth()
  const [catalogs, setCatalogs] = useState<LandCatalogs | null>(null)
  const [bootError, setBootError] = useState<string | null>(null)
  const [retry, setRetry] = useState(0)
  const [tab, setTab] = useState<Tab>('features')
  const [view, setView] = useState<View>('home')
  const [workHomeState, setWorkHomeState] = useState<WorkHomeState>({ spaceId: '', offset: 0 })
  const [returnToWorkHome, setReturnToWorkHome] = useState(false)
  const [registryState,setRegistryState]=useState<RegistryState>({ filters: {},offset: 0,map: false })
  const [spaceId, setSpaceId] = useState('')
  const [searchDraft, setSearchDraft] = useState('')
  const [search, setSearch] = useState('')
  const [offset, setOffset] = useState(0)
  const [simulated, setSimulated] = useState(false)
  const [deleted, setDeleted] = useState(false)
  const [statusFilter, setStatusFilter] = useState('')
  const [revision, setRevision] = useState(0)
  const [pageState, setPageState] = useState<{ key: string; page: LandPage<CadLandFeature | LandObject | LandChange> | null; error: string | null } | null>(null)
  const [selection, setSelection] = useState<Selection | null>(null)
  const [history, setHistory] = useState<LandHistory[]>([])
  const [modal, setModal] = useState<Modal | null>(null)
  const [observedDefault, setObservedDefault] = useState('')
  const [draftStep,setDraftStep]=useState(0)
  const [draftPosition,setDraftPosition]=useState<[number,number]|null>(null)
  const [draftCoordinates,setDraftCoordinates]=useState<[string,string]>(['',''])
  const [positionConfirmed,setPositionConfirmed]=useState(false)
  const [draftSummary,setDraftSummary]=useState<Record<string,string>>({})
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [conflict, setConflict] = useState(false)
  const [opening,setOpening]=useState(false)
  const selectionRequest = useRef(0)
  const navigationRef=useRef<HTMLElement>(null)
  const dialogRef = useRef<HTMLElement>(null)
  const detailPanelRef = useRef<HTMLElement>(null)
  const selectionRef=useRef<Selection|null>(null)
  useEffect(()=>{selectionRef.current=selection},[selection])
  const selectedId = selection?.value.id
  useEffect(() => { navigationRef.current?.querySelector<HTMLElement>('[aria-current="page"]')?.scrollIntoView({block:'nearest',inline:'nearest'}) },[view,tab])
  useEffect(() => {
    if (selectedId && window.innerWidth < 1024) detailPanelRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }, [selectedId])
  useEffect(() => {
    if (!modal) return
    const previous = document.activeElement as HTMLElement | null
    dialogRef.current?.querySelector<HTMLElement>('input,select,textarea,button')?.focus()
    return () => previous?.focus()
  }, [modal])
  useEffect(() => { if(modal==='createObject') dialogRef.current?.querySelector<HTMLElement>('#land-dialog-title')?.focus({preventScroll:true}) },[draftStep,modal])
  useEffect(() => {
    let alive = true
    api.getLandCatalogs().then((value) => { if (alive) { setCatalogs(value); setSpaceId((id) => id || value.spaces[0]?.id || ''); setBootError(null) } }).catch((e: unknown) => { if (alive) setBootError(errorMessage(e)) })
    return () => { alive = false }
  }, [retry])
  const query = new URLSearchParams({ cadSpaceId: spaceId, search, limit: '50', offset: String(offset), isSimulated: String(simulated), deleted: deleted && tab !== 'features' ? 'deleted' : 'active', ...(tab === 'changes' && statusFilter ? { status: statusFilter } : {}) }).toString()
  const pageKey = `${tab}|${query}|${revision}`
  useEffect(() => {
    if (!spaceId || view !== 'records') return
    const controller = new AbortController()
    const request = tab === 'features' ? api.listLandFeatures(query, controller.signal) : tab === 'objects' ? api.listLandObjects(query, controller.signal) : api.listLandChanges(query, controller.signal)
    request.then((page) => { if (!controller.signal.aborted) setPageState({ key: pageKey, page, error: null }) }).catch((e: unknown) => { if (!controller.signal.aborted) setPageState({ key: pageKey, page: null, error: errorMessage(e) }) })
    return () => controller.abort()
  }, [spaceId, tab, query, pageKey, view])
  const page = pageState?.key === pageKey ? pageState.page : null
  const pending = pageState?.key !== pageKey
  const pageError = pageState?.key === pageKey ? pageState.error : null
  const items = page?.items
  const mapItems = useMemo<LandMapItem[]>(() => (items ?? []).map((item) => ({ id: item.id, kind: tab, geometry: item.geometry, label: 'title' in item ? item.title : item.name })), [items, tab])
  const clearSelection = () => {
    dossierAddress(null)
    selectionRequest.current++
    setOpening(false)
    setSelection(null)
    setHistory([])
    setError(null)
    setMessage(null)
    setConflict(false)
    setReturnToWorkHome(false)
  }
  function changeScope() { clearSelection(); setOffset(0); setRegistryState((old)=>({...old,offset:0})); if(view==='dossier') setView('registry') }
  function helpNavigate(target: LandHelpTarget) {
    clearSelection()
    if(target==='demo') { setSimulated(true); setSpaceId(catalogs?.spaces.find((s)=>s.code==='cad_base')?.id ?? spaceId); setRegistryState({filters:{},offset:0,map:false}); setTab('objects'); setView('registry') }
    else setView(target)
  }
  function switchTab(next: Tab) { setView(next==='objects' ? 'registry' : 'records'); setTab(next); setOffset(0); setSearch(''); setSearchDraft(''); setDeleted(false); clearSelection() }
  async function select(id: string) {
    const row = page?.items.find((item) => item.id === id)
    if (!row) return
    const request = ++selectionRequest.current
    setError(null); setHistory([])
    if (tab === 'features') { setSelection({ kind: 'features', value: row as CadLandFeature }); return }
    setSelection(tab === 'objects' ? { kind: 'objects', value: row as LandObject } : { kind: 'changes', value: row as LandChange })
    try {
      const [detail, timeline] = await Promise.all([tab === 'objects' ? api.getLandObject(id) : api.getLandChange(id), api.getLandHistory(tab, id)])
      if (request !== selectionRequest.current) return
      setSelection(tab === 'objects' ? { kind: 'objects', value: detail as LandObject } : { kind: 'changes', value: detail as LandChange }); setHistory(timeline.items)
    } catch (e) { if (request === selectionRequest.current) setError(errorMessage(e)) }
  }
  async function selectCadSource(id: string,createDraft=false,preserveList=false) {
    const request = ++selectionRequest.current
    setError(null); setOpening(true)
    try {
      const feature = await api.getCadSourceFeature(id)
      if (request !== selectionRequest.current) return
      dossierAddress(null)
      setView('records'); setTab('features'); setSpaceId(feature.cadSpaceId); setSimulated(feature.isSimulated)
      if(!preserveList || feature.cadSpaceId!==spaceId || feature.isSimulated!==simulated){setSearch(feature.sourceKey);setSearchDraft(feature.sourceKey);setOffset(0)}
      setDeleted(false)
      setSelection({ kind: 'features',value: feature }); setHistory([])
      if (createDraft) open('createObject',feature)
    } catch (e) { if (request === selectionRequest.current) setError(errorMessage(e)) }
    finally { if(request===selectionRequest.current) setOpening(false) }
  }
  async function reloadSelected() {
    if (!selection || selection.kind === 'features') return
    const request=++selectionRequest.current
    setBusy(true)
    try {
      const [detail,timeline] = await Promise.all([selection.kind === 'objects' ? api.getLandObject(selection.value.id) : api.getLandChange(selection.value.id),api.getLandHistory(selection.kind,selection.value.id)])
      if (request!==selectionRequest.current) return
      setSelection(selection.kind === 'objects' ? { kind: 'objects', value: detail as LandObject } : { kind: 'changes', value: detail as LandChange }); setHistory(timeline.items); setConflict(false); setError(null); setRevision((v) => v + 1)
    } catch (e) { if(request===selectionRequest.current) setError(errorMessage(e)) }
    finally { setBusy(false) }
  }
  const openRelatedObject=useCallback(async (id: string) => {
    const request=++selectionRequest.current
    setOpening(true); setError(null)
    try {
      const [detail, timeline] = await Promise.all([api.getLandObject(id), api.getLandHistory('objects', id)])
      if (request!==selectionRequest.current) return
      dossierAddress(detail.id)
      setView('dossier'); setTab('objects'); setSpaceId(detail.cadSpaceId); setSearch(detail.landCode); setSearchDraft(detail.landCode)
      setOffset(0); setDeleted(Boolean(detail.deletedAt)); setSimulated(detail.isSimulated); setSelection({ kind: 'objects', value: detail }); setHistory(timeline.items); setError(null)
    } catch (e) { if(request===selectionRequest.current) setError(errorMessage(e)) }
    finally { if(request===selectionRequest.current) setOpening(false) }
  },[])
  useEffect(() => {
    if(!catalogs) return
    const navigate=() => { const match=window.location.hash.match(/^#ho-so\/([a-f0-9-]{36})$/i); if(match) void openRelatedObject(match[1]!) }
    navigate(); window.addEventListener('hashchange',navigate)
    return () => window.removeEventListener('hashchange',navigate)
  },[catalogs,openRelatedObject])
  async function openFromQuery(kind: 'features'|'objects' | 'changes', id: string) {
    if (kind==='features') { await selectCadSource(id); return }
    if (kind === 'objects') { await openRelatedObject(id); return }
    const request=++selectionRequest.current
    setOpening(true); setError(null)
    try {
      const [detail, timeline] = await Promise.all([api.getLandChange(id), api.getLandHistory('changes', id)])
      if(request!==selectionRequest.current) return
      dossierAddress(null)
      setView('records'); setTab('changes'); setSpaceId(detail.cadSpaceId); setSearch(detail.changeCode); setSearchDraft(detail.changeCode)
      setOffset(0); setDeleted(Boolean(detail.deletedAt)); setSimulated(detail.isSimulated); setStatusFilter(''); setSelection({ kind: 'changes', value: detail }); setHistory(timeline.items); setError(null)
    } catch (e) { if(request===selectionRequest.current) setError(errorMessage(e)) }
    finally { if(request===selectionRequest.current) setOpening(false) }
  }
  function openWorkItem(kind: 'objects' | 'changes', id: string) {
    setReturnToWorkHome(true)
    void openFromQuery(kind, id)
  }
  async function saveGps(body: Record<string, unknown>) {
    if (!selection || selection.kind === 'features') return
    const request=selectionRequest.current
    try {
      const value = await api.mutateLand<LandObject | LandChange>(`${selection.kind}/${selection.value.id}/gps`, 'PATCH', body)
      if(request!==selectionRequest.current) return
      setSelection(selection.kind === 'objects' ? { kind: 'objects', value: value as LandObject } : { kind: 'changes', value: value as LandChange })
      const history=await api.getLandHistory(selection.kind,value.id)
      if(request!==selectionRequest.current) return
      setHistory(history.items); setRevision((v) => v + 1); setMessage('Đã cập nhật GPS. Vị trí CAD được giữ riêng.'); setError(null); setConflict(false)
    } catch (e) { if(request===selectionRequest.current) {setError(errorMessage(e)); setConflict(e instanceof ApiRequestError && e.status === 409)} throw e }
  }
  function open(next: Modal,source?: CadLandFeature) {
    if (next==='createObject') {
      const selected=source ?? (selection?.kind==='features' ? selection.value : null)
      const position=selected ? firstPosition(selected.geometry) : null
      setDraftStep(0); setDraftPosition(position); setDraftCoordinates(position ? [String(position[0]),String(position[1])] : ['','']); setPositionConfirmed(false); setDraftSummary({})
    }
    if (next === 'createChange') { const now = new Date(); setObservedDefault(new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16)) }
    setModal(next); setError(null); setConflict(false); setMessage(null)
  }
  const object = selection?.kind === 'objects' ? selection.value : null
  const change = selection?.kind === 'changes' ? selection.value : null
  const feature = selection?.kind === 'features' ? selection.value : null
  const [defaultX, defaultY] = firstPosition(selection?.value.geometry)
  const draftItems=useMemo<LandMapItem[]>(() => feature ? [{ id: feature.id,geometry: feature.geometry,kind: 'features',label: feature.name }] : [],[feature])
  function chooseDraftPosition(position: [number,number]) {setDraftPosition(position);setDraftCoordinates([String(position[0]),String(position[1])]);setPositionConfirmed(true)}
  function editDraftCoordinate(index: 0|1,value: string) {
    const next: [string,string]=[...draftCoordinates];next[index]=value;setDraftCoordinates(next);setPositionConfirmed(false)
    const position=next.map(Number) as [number,number];setDraftPosition(next.every((v)=>v.trim()) && position.every(Number.isFinite) ? position : null)
  }
  function advanceDraft(form: HTMLFormElement) {
    if (draftStep===0) {
      const position=draftCoordinates.map(Number) as [number,number]
      if (!positionConfirmed || draftCoordinates.some((v)=>!v.trim()) || !position.every(Number.isFinite)) { setError('Chọn vị trí dự kiến trên bản đồ hoặc nhập đủ tọa độ hợp lệ và xác nhận để tiếp tục.'); return }
      setDraftPosition(position)
      setError(null); setDraftStep(1); return
    }
    if (!form.reportValidity()) return
    const data=new FormData(form); const summary: Record<string,string>={}; data.forEach((v,k) => { summary[k]=String(v) })
    if (summary.declaredAreaM2 && !summary.areaSource?.trim()) { setError('Nhập nguồn diện tích khi bổ sung diện tích theo hồ sơ.'); return }
    setError(null); setDraftSummary(summary); setDraftStep(2)
  }
  async function attachmentChanged(value: LandChange) {
    if(selectionRef.current?.kind!=='changes' || selectionRef.current.value.id!==value.id || selectionRef.current.value.version>value.version) return
    const request=selectionRequest.current
    setSelection({ kind: 'changes', value }); setRevision((n) => n+1)
    const history=await api.getLandHistory('changes',value.id)
    if(request!==selectionRequest.current) return
    setHistory(history.items)
    setMessage('Đã cập nhật đính kèm và lịch sử'); setError(null); setConflict(false)
  }
  async function objectChanged(value: LandObject) {
    if(selectionRef.current?.kind!=='objects' || selectionRef.current.value.id!==value.id || selectionRef.current.value.version>value.version) return
    const request=selectionRequest.current
    setSelection({ kind: 'objects',value }); setRevision((n) => n+1)
    const history=await api.getLandHistory('objects',value.id)
    if(request!==selectionRequest.current) return
    setHistory(history.items); setMessage('Đã cập nhật hồ sơ và lịch sử'); setError(null); setConflict(false)
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !modal) return
    if (modal==='createObject' && draftStep<2) { advanceDraft(event.currentTarget); return }
    const data = new FormData(event.currentTarget)
    const str = (name: string) => String(data.get(name) ?? '').trim()
    const position = [Number(str('x')), Number(str('y'))]
    let path: string; let method = 'POST'; let body: Record<string, unknown>; let kind: 'objects' | 'changes' = 'objects'
    const objectDetails = { addressNote: str('addressNote'), localityLabel: str('localityLabel'), managingOrganization: str('managingOrganization'),
      declaredAreaM2: str('declaredAreaM2') ? Number(str('declaredAreaM2')) : null, areaSource: str('areaSource') || null, areaSourceDate: str('areaSourceDate') || null }
    if (['promote','createObject','editObject'].includes(modal) && objectDetails.declaredAreaM2 !== null && !objectDetails.areaSource) { setError('Nhập nguồn diện tích khi bổ sung diện tích theo hồ sơ.'); return }
    if ((modal === 'promote' || modal === 'createObject') && feature) {
      path = modal === 'promote' ? 'objects/promote' : 'objects'
      body = { featureId: feature.id, name: str('name'), objectType: str('objectType'), currentUse: str('currentUse'), description: str('description'), ...objectDetails,
        ...(modal === 'promote' ? { geometryRole: str('geometryRole'), representativePosition: position, confirmedSource: data.get('confirmedSource') === 'on', reviewNote: str('reviewNote') } : { position: draftPosition }) }
    } else if (modal === 'createChange') {
      kind = 'changes'; path = 'changes'
      body = { title: str('title'), changeType: str('changeType'), priority: str('priority'), description: str('description'), observedAt: new Date(str('observedAt')).toISOString(),
        ...(object ? { landId: object.id } : { cadSpaceId: spaceId, position, isSimulated: simulated }) }
    } else if (modal === 'review' && object) {
      path = `objects/${object.id}/review`; body = { version: object.version,featureId: str('featureId'),geometryRole: str('geometryRole'),representativePosition: position,confirmedSource: data.get('confirmedSource') === 'on',reviewNote: str('reviewNote') }
    } else if (modal === 'editObject' && object) {
      path = `objects/${object.id}`; method = 'PATCH'; body = { version: object.version, name: str('name'), objectType: str('objectType'), currentUse: str('currentUse'), description: str('description'), ...objectDetails,
        ...(str('recordStatus') !== 'source_reviewed' ? { recordStatus: str('recordStatus') } : {}) }
    } else if (modal === 'editChange' && change) {
      kind = 'changes'; path = `changes/${change.id}`; method = 'PATCH'; body = { version: change.version, title: str('title'), description: str('description'), ...(catalogs?.actor.role === 'technician' ? {} : { changeType: str('changeType'), priority: str('priority') }) }
    } else if (modal === 'assign' && change) {
      kind = 'changes'; path = `changes/${change.id}/assignment`; method = 'PATCH'; body = { version: change.version, assigneeId: str('assigneeId'), note: str('note') }
    } else if (modal === 'status' && change) {
      kind = 'changes'; path = `changes/${change.id}/status`; method = 'PATCH'; body = { version: change.version, status: str('status'), note: str('note') }
    } else if (modal === 'delete' && selection && selection.kind !== 'features') {
      kind = selection.kind; path = `${kind}/${selection.value.id}`; method = 'DELETE'; body = { version: selection.value.version, note: str('note') }
    } else return
    setBusy(true); setError(null)
    try {
      const result = await api.mutateLand<LandObject | LandChange>(path, method, body)
      selectionRequest.current++
      setSelection(kind === 'objects' ? { kind, value: result as LandObject } : { kind, value: result as LandChange })
      setView(kind==='objects' ? 'dossier' : 'records')
      dossierAddress(kind==='objects' ? result.id : null)
      setTab(kind); setOffset(0); setSearch(''); setSearchDraft(''); setDeleted(Boolean(result.deletedAt)); setStatusFilter(''); setSimulated(result.isSimulated)
      setRevision((v) => v + 1); setModal(null); setConflict(false); setMessage(result.deletedAt ? 'Đã chuyển hồ sơ sang mục Đã xóa. Lịch sử được giữ lại.' : 'Đã lưu hồ sơ')
      const timeline = await api.getLandHistory(kind, result.id); setHistory(timeline.items)
    } catch (e) { setError(errorMessage(e)); setConflict(e instanceof ApiRequestError && e.status === 409) }
    finally { setBusy(false) }
  }
  const catalogLabel = (list: Array<{ code: string; label: string }>, code: string) => list.find((v) => v.code === code)?.label ?? code
  const optionList = (list: Array<{ code: string; label: string }>) => list.map((item) => <option key={item.code} value={item.code}>{item.label}</option>)
  const editableChange = change && !change.deletedAt && catalogs && (catalogs.actor.role !== 'technician' || (change.status !== 'resolved' && (change.assignedTo === catalogs.actor.id || (change.createdBy === catalogs.actor.id && change.status === 'new'))))
  const canTransition = change && !change.deletedAt && change.assignedTo && catalogs && (catalogs.actor.role !== 'technician' || (change.assignedTo === catalogs.actor.id && change.status !== 'resolved'))
  if (!catalogs) return <main className="flex min-h-dvh items-center justify-center bg-slate-100 p-6"><section className="max-w-lg rounded-2xl bg-white p-8 shadow-sm"><h1 className="text-xl font-bold">WebGIS khu đất và công trình</h1><p className="mt-4 text-sm text-slate-600">{bootError ?? 'Đang tải không gian làm việc…'}</p>{bootError && <button className={`${primaryClass} mt-5`} onClick={() => { setBootError(null); setRetry((v) => v + 1) }}>Thử lại</button>}</section></main>
  return <main className="land-app flex h-dvh flex-col bg-slate-100 text-slate-900">
    <div className="flex min-h-0 flex-1 flex-col" inert={Boolean(modal)}>
    <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b bg-white px-4 py-2 sm:px-5 sm:py-3">
      <div><h1 className="text-base font-bold sm:text-lg">WebGIS khu đất & công trình</h1><p className="hidden text-xs text-slate-500 sm:block">Tra cứu nguồn · Quản lý hồ sơ · Theo dõi hiện trạng</p></div>
      <div className="flex flex-wrap items-center gap-3 text-xs"><span className="rounded-full bg-blue-50 px-3 py-1.5 text-blue-800" title={catalogs.actor.displayName}><span className="hidden sm:inline">{catalogs.actor.displayName} · </span>{labels[catalogs.actor.role]}</span><a className="text-slate-500 underline" href="#cap-nuoc">Bản cấp nước kế thừa</a>{configured && <button onClick={() => { void signOut() }}>Đăng xuất</button>}</div>
    </header>
    <div className="flex shrink-0 items-center gap-2 border-b bg-white pl-4 pr-3 sm:pl-5">
    <nav ref={navigationRef} className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto py-2 [&>button]:shrink-0 [&>button]:whitespace-nowrap" aria-label="Không gian làm việc">
      <button aria-current={view === 'home' ? 'page' : undefined} className={view === 'home' ? primaryClass : buttonClass} onClick={() => helpNavigate('home')}>Việc cần làm</button>
      <button aria-current={view==='geographic' ? 'page' : undefined} className={view==='geographic' ? primaryClass : buttonClass} onClick={() => { clearSelection(); setView('geographic') }}>Bản đồ địa lý</button>
      <button aria-current={view==='analytics' ? 'page' : undefined} className={view === 'analytics' ? primaryClass : buttonClass} onClick={() => { setView('analytics'); clearSelection() }}>Tổng quan & báo cáo</button>
      {(['features', 'objects', 'changes'] as const).map((value, i) => { const active=value==='objects' ? view==='registry'||view==='dossier' : view==='records' && tab===value; return <button key={value} aria-current={active ? 'page' : undefined} className={active ? primaryClass : buttonClass} onClick={() => switchTab(value)}>{['1. Nguồn CAD', '2. Hồ sơ khu đất', '3. Phiếu hiện trạng'][i]}</button> })}
      <button aria-current={view==='candidates' ? 'page' : undefined} className={view==='candidates' ? primaryClass : buttonClass} onClick={() => { clearSelection(); setView('candidates') }}>Ứng viên từ CAD</button>
      <button aria-current={view==='spatial' ? 'page' : undefined} className={view === 'spatial' ? primaryClass : buttonClass} onClick={() => { setView('spatial'); clearSelection() }}>Tra cứu không gian</button>
    </nav>
    <button className={`${view==='help' ? primaryClass : buttonClass} shrink-0 whitespace-nowrap !px-2 !text-xs sm:!px-3`} aria-current={view==='help' ? 'page' : undefined} onClick={() => {clearSelection();setView('help')}}>Cách sử dụng</button>
    </div>
    <div className={`flex shrink-0 items-center gap-3 border-b px-4 py-2 sm:px-5 ${simulated ? 'border-amber-200 bg-amber-50' : 'bg-white'}`}>
      <label className="flex shrink-0 items-center gap-2 text-xs"><input type="checkbox" checked={simulated} onChange={(e) => { changeScope();setSimulated(e.target.checked) }} />Dữ liệu mô phỏng</label>
      {!['home','geographic','candidates','help'].includes(view) && <select aria-label="Không gian CAD" className={`${inputClass} ml-auto min-w-0 !w-auto max-w-[240px] flex-1 !py-1.5 !text-xs`} value={spaceId} onChange={(e) => {changeScope();setSpaceId(e.target.value)}}>{catalogs.spaces.map((space) => <option key={space.id} value={space.id}>{space.name}</option>)}</select>}
      {simulated && ['home','geographic','candidates','help'].includes(view) && <span className="text-xs font-semibold text-amber-900">Đang xem dữ liệu minh họa</span>}
    </div>
    {opening && <p role="status" className="shrink-0 border-b bg-blue-50 px-5 py-2 text-sm text-blue-800">Đang mở thông tin đối tượng…</p>}
    {view!=='records' && (error||message) && <div role={error ? 'alert' : 'status'} className={`mx-4 mt-3 shrink-0 rounded-lg px-4 py-3 text-sm ${error ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-800'}`}>{error||message}{conflict && <button className="ml-3 underline" onClick={() => { void reloadSelected() }}>Tải lại hồ sơ</button>}</div>}
    {returnToWorkHome && selection && view !== 'home' && <div className="shrink-0 px-4 pt-2"><button className={buttonClass} onClick={() => helpNavigate('home')}>Quay lại việc cần làm</button></div>}
    {view === 'home' && <LandWorkHome catalogs={catalogs} simulated={simulated} state={workHomeState} onState={setWorkHomeState} opening={opening} onOpen={openWorkItem} onMap={() => helpNavigate('geographic')} />}
    {view==='help' && <LandHelp catalogs={catalogs} onNavigate={helpNavigate} />}
    {view==='geographic' && <LandGeographic key={String(simulated)} catalogs={catalogs} simulated={simulated} onOpen={(kind,id) => { void openFromQuery(kind,id) }} onDraft={(id) => { void selectCadSource(id,true) }} onRegistry={()=>helpNavigate(simulated ? 'demo' : 'registry')} />}
    {view === 'analytics' && spaceId && <LandAnalytics key={`${spaceId}:${simulated}`} catalogs={catalogs} spaceId={spaceId} simulated={simulated} onOpen={(id) => { void openFromQuery('changes', id) }} />}
    {view==='candidates' && <LandCandidates catalogs={catalogs} simulated={simulated} onSource={(id,create) => { void selectCadSource(id,create) }} onObject={(id) => { void openRelatedObject(id) }} />}
    {view==='registry' && spaceId && <LandRegistry key={`${spaceId}:${simulated}`} catalogs={catalogs} spaceId={spaceId} simulated={simulated} state={registryState} onState={setRegistryState} onOpen={(id) => { void openRelatedObject(id) }} onCandidates={() => { clearSelection(); setView('candidates') }} />}
    {view==='dossier' && object && <LandDossier key={object.id} record={object} catalogs={catalogs} history={history} onBack={() => { clearSelection(); setView('registry') }} onEdit={() => open('editObject')} onReview={() => open('review')} onDelete={() => open('delete')} onCreateChange={() => open('createChange')} onOpenChange={(id) => { void openFromQuery('changes',id) }} onSource={(id) => { void selectCadSource(id) }} onGps={saveGps} onChanged={objectChanged} onConflict={() => setConflict(true)} />}
    {view === 'spatial' && spaceId && <LandSpatial key={`${spaceId}:${simulated}`} spaceId={spaceId} simulated={simulated} onOpen={(kind, id) => { void openFromQuery(kind, id) }} />}
    {view==='records' && tab==='features' && <LandSources key={spaceId+':'+simulated} catalogs={catalogs} spaceId={spaceId} simulated={simulated} page={page as LandPage<CadLandFeature>|null} pending={pending} pageError={pageError} notice={message} error={error} selected={feature} search={search} searchDraft={searchDraft} offset={offset} opening={opening} onSearchDraft={setSearchDraft} onSearch={(value)=>{setSearch(value);setSearchDraft(value);setOffset(0);clearSelection()}} onPage={(value)=>{setOffset(value);clearSelection()}} onSelect={(id)=>{void select(id)}} onMapSelect={(id)=>{void selectCadSource(id,false,true)}} onClear={clearSelection} onRefresh={()=>setRevision(v=>v+1)} onCandidates={()=>helpNavigate('candidates')} onDraft={()=>open('createObject')} onPromote={()=>open('promote')} onCreateChange={()=>open('createChange')} onObject={(id)=>{void openRelatedObject(id)}} />}
    {view === 'records' && ['objects','changes'].includes(tab) && <>
    <div className="flex flex-wrap items-center gap-3 px-5 py-3">
      <form className="flex w-full gap-2 sm:w-auto sm:flex-1" onSubmit={(e) => { e.preventDefault(); setSearch(searchDraft); setOffset(0); clearSelection() }}><input className={inputClass} aria-label="Tìm kiếm hồ sơ hoặc feature" placeholder="Tìm theo tên, mã hoặc lớp CAD…" value={searchDraft} onChange={(e) => setSearchDraft(e.target.value)} /><button className={buttonClass}>Tìm</button></form>
      {search && <button className={buttonClass} onClick={()=>{setSearch('');setSearchDraft('');setOffset(0);clearSelection()}}>Xóa tìm kiếm</button>}
      {tab !== 'features' && catalogs.permissions.canDelete && <label className="flex gap-2 text-xs"><input type="checkbox" checked={deleted} onChange={(e) => { setDeleted(e.target.checked); setOffset(0); clearSelection() }} />Đã xóa</label>}
      {tab === 'changes' && <select aria-label="Lọc trạng thái" className={`${inputClass} !w-auto`} value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setOffset(0); clearSelection() }}><option value="">Tất cả trạng thái</option>{['new', 'in_progress', 'resolved'].map((v) => <option key={v} value={v}>{labels[v]}</option>)}</select>}
      <button className={buttonClass} onClick={() => setRevision((v) => v + 1)}>Tải lại</button>
      <button className={primaryClass} onClick={() => open('createChange')}>Ghi nhận hiện trạng</button>
    </div>
    {(message || error || pageError) && <div role={error || pageError ? 'alert' : 'status'} className={`mx-5 mb-2 rounded-lg px-4 py-3 text-sm ${error || pageError ? 'bg-rose-50 text-rose-800' : 'bg-emerald-50 text-emerald-800'}`}>{error || pageError || message}{conflict && <button className={`${buttonClass} ml-3`} onClick={() => { void reloadSelected() }}>Tải lại hồ sơ</button>}</div>}
    <section aria-label="Danh sách, bản vẽ và chi tiết" className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-auto px-4 pb-4 sm:px-5 lg:grid-cols-[240px_minmax(280px,1fr)_300px] xl:grid-cols-[270px_minmax(300px,1fr)_320px]">
      <aside className="flex min-h-[240px] flex-col overflow-hidden rounded-xl border bg-white">
        <div className="border-b p-3 text-sm font-semibold">{pending ? 'Đang tải…' : pageError ? 'Chưa tải được danh sách' : `${page?.meta.total ?? 0} ${tab === 'features' ? 'đối tượng nguồn' : 'phiếu hiện trạng'}`}<span className="ml-2 text-xs font-normal text-slate-500">{simulated ? 'Mô phỏng' : 'Theo nguồn'}</span></div>
        <div className="max-h-[45vh] flex-1 overflow-auto lg:max-h-none">{(page?.items ?? []).map((item) => <button key={item.id} onClick={() => { void select(item.id) }} className={`block w-full border-b p-3 text-left hover:bg-blue-50 ${selection?.value.id === item.id ? 'border-l-4 border-l-blue-600 bg-blue-50' : ''}`}>
          <span className="block truncate text-sm font-semibold">{'title' in item ? item.title : item.name}</span>
          <span className="mt-1 block truncate text-xs text-slate-500">{'sourceKey' in item ? item.cadLayer : 'changeCode' in item ? `${item.changeCode} · ${labels[item.status]}` : `${item.landCode} · ${labels[item.recordStatus]}`}</span>
        </button>)}{!pending && !pageError && !page?.items.length && <p className="p-5 text-sm text-slate-500">Chưa có dữ liệu phù hợp. Chọn không gian hoặc từ khóa khác.</p>}</div>
        <div className="flex items-center justify-between gap-2 border-t p-2 text-xs"><button className={buttonClass} disabled={pending || offset === 0} onClick={() => { setOffset(Math.max(0, offset - 50)); clearSelection() }}>Trước</button><span>Trang {Math.floor(offset / 50) + 1}</span><button className={buttonClass} disabled={pending || offset + 50 >= (page?.meta.total ?? 0)} onClick={() => { setOffset(offset + 50); clearSelection() }}>Sau</button></div>
      </aside>
      <div className="order-first h-[420px] min-h-[320px] lg:order-none lg:h-full lg:min-h-0"><LandCadMap items={mapItems} selectedId={selection?.value.id ?? null} onSelect={(id) => { void select(id) }} contextScope={{ spaceId,simulated }} onCadSelect={tab==='features' ? (id) => { void selectCadSource(id) } : undefined} /></div>
      <aside ref={detailPanelRef} className="min-h-[360px] overflow-auto rounded-xl border bg-white p-4 lg:min-h-0">
        {!selection ? <div className="py-5 text-sm leading-6 text-slate-500"><h2 className="mb-2 font-semibold text-slate-800">{tab==='features' ? 'Chọn nguồn để xem chi tiết' : 'Theo dõi các lần ghi nhận'}</h2><p>{tab==='features' ? 'Bấm đối tượng trên bản vẽ hoặc trong danh sách để xem nguồn. Để lập hồ sơ, danh sách Ứng viên từ CAD giúp tìm công trình dễ hơn.' : 'Chọn phiếu trong danh sách để xem nội dung, bằng chứng và người phụ trách. Nên tạo phiếu từ bên trong hồ sơ để liên kết đúng khu đất.'}</p><button className="mt-4 text-left font-semibold text-blue-700 underline" onClick={()=>helpNavigate(tab==='features' ? 'candidates' : 'registry')}>{tab==='features' ? 'Xem ứng viên từ CAD' : 'Chọn hồ sơ để ghi nhận'}</button></div> : <>
          <button className="mb-3 text-xs font-semibold text-slate-500 underline" onClick={clearSelection}>Đóng chi tiết</button>
          <div className="text-xs font-semibold uppercase tracking-wide text-blue-700">{feature ? 'Feature nguồn CAD' : object ? object.landCode : change?.changeCode}</div>
          <h2 className="mt-2 break-words text-lg font-bold">{feature?.name ?? object?.name ?? change?.title}</h2>
          {selection.kind !== 'features' && selection.value.deletedAt && <p className="mt-2 rounded bg-rose-50 p-2 text-sm text-rose-700">Hồ sơ đã xóa · {dateText(selection.value.deletedAt)}</p>}
          <dl className="mt-4 space-y-3 text-sm">
            {feature && <><div><dt className="text-xs text-slate-500">Nguồn bản vẽ</dt><dd className="break-words">{feature.sourceFilename}</dd></div><div><dt className="text-xs text-slate-500">Lớp dữ liệu</dt><dd className="break-words">{feature.cadLayer}</dd></div><div><dt className="text-xs text-slate-500">Thông tin truy nguồn</dt><dd><details className="mt-1 text-xs"><summary className="cursor-pointer font-semibold text-blue-700">Xem mã và định danh nguồn</summary><p className="mt-2 break-all">{feature.sourceKey}</p><p className="mt-1 break-all text-slate-500">{feature.id}</p></details></dd></div><p className="rounded-lg bg-amber-50 p-3 text-xs leading-5 text-amber-900">Đây là dữ liệu CAD tham chiếu. Vị trí nhãn chữ và hình vẽ cần được đối chiếu trước khi tạo hồ sơ khu đất/công trình.</p></>}
            {object && <><div><dt className="text-xs text-slate-500">Loại hồ sơ</dt><dd>{catalogLabel(catalogs.objectTypes, object.objectType)}</dd></div><div><dt className="text-xs text-slate-500">Hiện trạng sử dụng</dt><dd>{catalogLabel(catalogs.currentUses, object.currentUse)}</dd></div><div><dt className="text-xs text-slate-500">Tình trạng hồ sơ</dt><dd>{labels[object.recordStatus]}</dd></div><p className="rounded bg-slate-50 p-2 text-xs text-slate-600">{object.geometryRole === 'representative_location' ? 'Vị trí đại diện · Chưa có ranh giới khu đất' : 'Phạm vi khu đất theo nguồn đã đối chiếu'}</p>{object.sources?.map((s) => <div key={`${s.id}:${s.relationRole}`} className="rounded border p-2 text-xs"><div className="font-semibold">{s.sourceFilename}</div><div>{s.cadLayer} · {s.isReviewed ? 'Đã đối chiếu' : 'Nguồn tham chiếu'}</div><div className="mt-1 break-all text-slate-500">{s.sourceKey}</div></div>)}</>}
            {change && <><div><dt className="text-xs text-slate-500">Hồ sơ liên quan</dt><dd>{change.landId ? <button className="text-left text-blue-700 underline" onClick={() => { void openRelatedObject(change.landId!) }}>{change.landCode} · {change.landName}</button> : 'Ghi nhận theo vị trí, chưa liên kết hồ sơ'}</dd></div><div><dt className="text-xs text-slate-500">Trạng thái · ưu tiên</dt><dd>{labels[change.status]} · {labels[change.priority]}</dd></div><div><dt className="text-xs text-slate-500">Loại ghi nhận</dt><dd>{catalogLabel(catalogs.changeTypes, change.changeType)}</dd></div><div><dt className="text-xs text-slate-500">Thời điểm ghi nhận</dt><dd>{dateText(change.observedAt)}</dd></div><div><dt className="text-xs text-slate-500">Người phụ trách</dt><dd>{catalogs.users.find((u) => u.id === change.assignedTo)?.displayName ?? 'Chưa phân công'}</dd></div>{change.resolutionNote && <div><dt className="text-xs text-slate-500">Kết quả xử lý</dt><dd className="whitespace-pre-wrap">{change.resolutionNote}</dd></div>}</>}
            {(object || change) && <p className="whitespace-pre-wrap text-slate-600">{object?.description ?? change?.description}</p>}
          </dl>
          {selection.kind !== 'features' && <LandGpsPanel key={`${selection.kind}:${selection.value.id}`} record={selection.value} canEdit={Boolean(object ? !object.deletedAt && catalogs.permissions.canEditObject : editableChange)} onSave={saveGps} />}
          {object && <dl className="mt-4 space-y-2 text-xs"><div><dt className="text-slate-500">Địa chỉ / địa danh theo nguồn</dt><dd>{[object.addressNote,object.localityLabel].filter(Boolean).join(' · ') || 'Chưa bổ sung'}</dd></div><div><dt className="text-slate-500">Đơn vị quản lý</dt><dd>{object.managingOrganization || 'Chưa xác định'}</dd></div>{object.declaredAreaM2 !== null && <div><dt className="text-slate-500">Diện tích theo hồ sơ (không tính từ CAD)</dt><dd>{object.declaredAreaM2?.toLocaleString('vi-VN')} m² · {object.areaSource}{object.areaSourceDate ? ` · ${object.areaSourceDate}` : ''}</dd></div>}{object.reviewedAt && <div><dt className="text-slate-500">Đối chiếu nguồn</dt><dd>{catalogs.users.find((u) => u.id === object.reviewedBy)?.displayName ?? object.reviewedBy} · {dateText(object.reviewedAt)}</dd><dd className="mt-1 whitespace-pre-wrap">{object.reviewNote}</dd></div>}</dl>}
          {change && <LandAttachments key={change.id} record={change} actorId={catalogs.actor.id} adminOrManager={catalogs.actor.role !== 'technician'} editable={Boolean(editableChange)} onChanged={attachmentChanged} onConflict={() => setConflict(true)} />}
          <div className="mt-5 flex flex-wrap gap-2">
            {feature && catalogs.permissions.canPromote && <button className={primaryClass} onClick={() => open('promote')}>Tạo hồ sơ từ feature</button>}
            {feature && catalogs.permissions.canCreateObject && <button className={buttonClass} onClick={() => open('createObject')}>Lập hồ sơ nháp</button>}
            {object && !object.deletedAt && <><button className={primaryClass} onClick={() => open('createChange')}>Ghi nhận hiện trạng</button>{catalogs.permissions.canEditObject && <button className={buttonClass} onClick={() => open('editObject')}>Sửa hồ sơ</button>}</>}
            {object && !object.deletedAt && object.recordStatus !== 'archived' && catalogs.permissions.canPromote && <button className={buttonClass} onClick={() => open('review')}>Đối chiếu / duyệt hồ sơ</button>}
            {editableChange && <button className={buttonClass} onClick={() => open('editChange')}>Sửa nội dung</button>}
            {change && !change.deletedAt && catalogs.permissions.canAssign && <button className={buttonClass} onClick={() => open('assign')}>Phân công</button>}
            {canTransition && <button className={primaryClass} onClick={() => open('status')}>Chuyển trạng thái</button>}
            {selection.kind !== 'features' && !selection.value.deletedAt && catalogs.permissions.canDelete && <button className={`${buttonClass} !text-rose-700`} onClick={() => open('delete')}>Xóa hồ sơ</button>}
          </div>
          {selection.kind !== 'features' && <section className="mt-7 border-t pt-4" aria-label="Lịch sử hồ sơ"><h3 className="font-bold">Lịch sử cập nhật</h3><ol className="mt-3 space-y-3">{history.map((entry) => <li key={entry.id} className="border-l-2 border-blue-200 pl-3 text-xs"><div className="font-semibold">{labels[entry.eventType] ?? 'Cập nhật hồ sơ'}{entry.eventType === 'status_changed' && entry.fromStatus && entry.toStatus ? `: ${labels[entry.fromStatus]} → ${labels[entry.toStatus]}` : ''}</div><div className="mt-1 text-slate-500">{entry.actorName} · {dateText(entry.occurredAt)}</div>{entry.note && <p className="mt-1 whitespace-pre-wrap text-slate-700">{entry.note}</p>}</li>)}</ol></section>}
        </>}
      </aside>
    </section>
    </>}
    </div>
    {modal && <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-950/60 p-2.5 backdrop-blur-[2px] sm:p-5" onKeyDown={(e) => {
      if (e.key === 'Escape' && !busy) setModal(null)
      if (e.key === 'Tab') {
        const targets = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),a[href],[tabindex="0"]') ?? []).filter((el)=>el.getClientRects().length>0 && el.tabIndex>=0)
        const first = targets[0]; const last = targets[targets.length - 1]
        if (!targets.includes(document.activeElement as HTMLElement)) {e.preventDefault();(e.shiftKey ? last : first)?.focus()}
        else if (e.shiftKey && document.activeElement === first && last) { e.preventDefault(); last.focus() }
        else if (!e.shiftKey && document.activeElement === last && first) { e.preventDefault(); first.focus() }
      }
    }}>
      <section
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="land-dialog-title"
        className="flex max-h-[88dvh] w-full max-w-[1240px] flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xl"
      >
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/80 px-4 py-2.5 sm:px-6 sm:py-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <span className={`hidden size-8 shrink-0 items-center justify-center rounded-xl text-white shadow-sm sm:flex ${
              modal === 'createObject' ? 'bg-blue-700'
              : modal === 'promote' || modal === 'review' ? 'bg-emerald-600'
              : modal === 'delete' ? 'bg-rose-600'
              : modal === 'createChange' || modal === 'editChange' ? 'bg-amber-600'
              : 'bg-slate-800'
            }`}>
              {modal === 'createObject' && <Compass className="size-4" />}
              {(modal === 'promote' || modal === 'review') && <ShieldCheck className="size-4" />}
              {modal === 'editObject' && <Building2 className="size-4" />}
              {(modal === 'createChange' || modal === 'editChange') && <ClipboardList className="size-4" />}
              {(modal === 'assign' || modal === 'status') && <UserCheck className="size-4" />}
              {modal === 'delete' && <Trash2 className="size-4" />}
            </span>
            <h2 id="land-dialog-title" tabIndex={-1} className="truncate text-base font-bold text-slate-900 outline-none sm:text-lg">{modalTitles[modal]}</h2>
            {(modal === 'editObject' || modal === 'review' || modal === 'createChange' || modal === 'delete') && object && (
              <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-0.5 text-xs font-semibold text-slate-600">
                {object.landCode}
              </span>
            )}
            {(modal === 'editChange' || modal === 'assign' || (modal === 'delete' && !object)) && change && (
              <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-0.5 text-xs font-semibold text-slate-600">
                {change.changeCode}
              </span>
            )}
            {modal === 'status' && change && (
              <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-0.5 text-xs font-semibold text-slate-600">
                {change.changeCode} · {labels[change.status]}
              </span>
            )}
            {modal === 'promote' && feature && (
              <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
                {feature.sourceFilename} · {feature.cadLayer} · {feature.geometry.type}
              </span>
            )}
            {modal === 'delete' && (
              <span className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-xs font-medium text-rose-800">
                Chuyển sang mục Đã xóa · Giữ nguyên nguồn & lịch sử
              </span>
            )}
          </div>
          <button type="button" className={`${buttonClass} inline-flex shrink-0 items-center gap-1.5 !px-3 !py-1.5`} disabled={busy} onClick={() => setModal(null)} aria-label="Đóng biểu mẫu"><X className="size-4" /><span>Đóng</span></button>
        </header>

        <form className="flex min-h-0 flex-1 flex-col overflow-hidden" onSubmit={(e) => { void submit(e) }}>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3.5 sm:px-6 sm:py-4">
            {error && <div role="alert" className="mb-3.5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-sm text-rose-800"><span className="flex items-center gap-2 font-medium"><AlertTriangle className="size-4 shrink-0 text-rose-600" />{error}</span>{conflict && <button type="button" className={`${buttonClass} !border-rose-300 !text-rose-800`} onClick={() => { void reloadSelected() }}>Tải lại hồ sơ, giữ nội dung đang soạn</button>}</div>}

            {modal === 'createObject' && <>
              <ol className="mb-3.5 grid grid-cols-3 gap-2 rounded-xl border border-slate-200/80 bg-slate-50 p-1 text-xs">
                {(['Nguồn và vị trí', 'Thông tin hồ sơ', 'Kiểm tra và lưu'] as const).map((name, i) => {
                  const active = draftStep === i
                  const done = draftStep > i
                  return (
                    <li
                      key={name}
                      className={`flex items-center justify-center gap-2 rounded-lg px-2.5 py-1.5 transition ${
                        active
                          ? 'bg-blue-700 font-semibold text-white shadow-sm'
                          : done
                            ? 'bg-emerald-50 font-medium text-emerald-900'
                            : 'text-slate-500'
                      }`}
                    >
                      <span className={`flex size-4 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                        active ? 'bg-white/20 text-white' : done ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-600'
                      }`}>
                        {done ? <Check className="size-3" /> : i + 1}
                      </span>
                      <span className="truncate">{i + 1}. {name}</span>
                    </li>
                  )
                })}
              </ol>

              {draftStep === 0 && feature && (
                <section className="grid grid-cols-1 gap-3.5 lg:grid-cols-12 lg:items-stretch">
                  <div className="h-[310px] lg:col-span-7">
                    <LandCadMap
                      items={draftItems}
                      selectedId={feature.id}
                      onSelect={() => {}}
                      contextScope={{ spaceId: feature.cadSpaceId, simulated: feature.isSimulated }}
                      interaction={{ mode: 'point', purpose: 'position', bounds: null, point: draftPosition, radiusM: null, onBounds: () => {}, onPoint: chooseDraftPosition }}
                    />
                  </div>

                  <div className="flex flex-col justify-between gap-3 lg:col-span-5">
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                      <h3 className="text-sm font-bold text-slate-900">Kiểm tra nguồn và chọn vị trí dự kiến</h3>
                      <p className="mt-1 break-words text-sm font-semibold text-blue-700">{feature.name}</p>
                      <p className="mt-0.5 break-words text-xs text-slate-500">{feature.sourceFilename} · {feature.cadLayer} · {feature.geometry.type}</p>
                      <p className="mt-2 rounded-lg border border-amber-200/80 bg-amber-50/90 px-2.5 py-1.5 text-xs text-amber-900">
                        Nhãn chữ có thể lệch vị trí thực tế; bước này chỉ lưu nháp.
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
                      <label className="text-xs font-semibold text-slate-700">
                        X dự kiến
                        <input className={`${inputClass} mt-1 font-mono`} type="number" step="any" value={draftCoordinates[0]} onChange={(e) => editDraftCoordinate(0, e.target.value)} />
                      </label>
                      <label className="text-xs font-semibold text-slate-700">
                        Y dự kiến
                        <input className={`${inputClass} mt-1 font-mono`} type="number" step="any" value={draftCoordinates[1]} onChange={(e) => editDraftCoordinate(1, e.target.value)} />
                      </label>
                    </div>

                    <label className={`flex cursor-pointer items-center gap-2.5 rounded-xl border p-3 text-sm font-medium transition ${
                      positionConfirmed ? 'border-blue-500 bg-blue-50/80 text-blue-950 shadow-sm' : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-slate-50'
                    }`}>
                      <input type="checkbox" className="size-4 shrink-0 accent-blue-600" checked={positionConfirmed} onChange={(e) => setPositionConfirmed(e.target.checked)} />
                      <span>Tôi đã chọn vị trí dự kiến để lập hồ sơ nháp.</span>
                    </label>
                  </div>
                </section>
              )}

              {draftStep === 2 && (
                <section className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50/60 px-4 py-2.5">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="size-4 text-blue-700" />
                      <h3 className="text-sm font-bold text-slate-900">Kiểm tra trước khi lưu nháp</h3>
                    </div>
                    <span className="text-xs font-medium text-blue-800">Lưu ở trạng thái Nháp · chưa xác nhận ranh giới</span>
                  </div>

                  <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
                    <div className="rounded-xl border border-slate-200 bg-white p-3">
                      <dt className="text-xs text-slate-500">Tên hồ sơ</dt>
                      <dd className="mt-1 break-words font-semibold text-slate-900">{draftSummary.name}</dd>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-3">
                      <dt className="text-xs text-slate-500">Loại dự kiến</dt>
                      <dd className="mt-1 font-semibold text-slate-900">{catalogLabel(catalogs.objectTypes, draftSummary.objectType ?? '')}</dd>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-3">
                      <dt className="text-xs text-slate-500">Vị trí CAD dự kiến</dt>
                      <dd className="mt-1 font-mono font-semibold text-blue-700">{draftPosition?.join(', ')}</dd>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-3">
                      <dt className="text-xs text-slate-500">Nguồn tham chiếu</dt>
                      <dd className="mt-1 break-all font-medium text-slate-800">{feature?.sourceFilename} · {feature?.sourceKey}</dd>
                    </div>
                    {draftSummary.managingOrganization && (
                      <div className="rounded-xl border border-slate-200 bg-white p-3">
                        <dt className="text-xs text-slate-500">Đơn vị quản lý</dt>
                        <dd className="mt-1 break-words font-medium text-slate-800">{draftSummary.managingOrganization}</dd>
                      </div>
                    )}
                    {draftSummary.declaredAreaM2 && (
                      <div className="rounded-xl border border-slate-200 bg-white p-3">
                        <dt className="text-xs text-slate-500">Diện tích theo hồ sơ</dt>
                        <dd className="mt-1 break-words font-medium text-slate-800">{Number(draftSummary.declaredAreaM2).toLocaleString('vi-VN')} m² · {draftSummary.areaSource}</dd>
                      </div>
                    )}
                  </dl>
                </section>
              )}
            </>}

            {(['promote', 'createObject', 'editObject'] as Modal[]).includes(modal) && (
              <div className={modal === 'createObject' && draftStep !== 1 ? 'hidden' : 'grid grid-cols-1 gap-3.5 lg:grid-cols-12 lg:items-stretch'}>
                <div className="flex flex-col justify-between gap-2.5 rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 lg:col-span-4">
                  <Field label="Tên khu đất/công trình"><input name="name" className={inputClass} required maxLength={255} defaultValue={object?.name ?? feature?.name ?? ''} /></Field>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <Field label="Loại hồ sơ"><select name="objectType" className={inputClass} defaultValue={object?.objectType ?? (modal === 'createObject' ? 'unclassified_site' : 'facility_site')}>{optionList(catalogs.objectTypes.filter((t) => modal !== 'promote' || t.code !== 'unclassified_site'))}</select></Field>
                    <Field label="Hiện trạng sử dụng"><select name="currentUse" className={inputClass} defaultValue={object?.currentUse ?? 'unknown'}>{optionList(catalogs.currentUses)}</select></Field>
                  </div>
                  {modal === 'promote' ? (
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <Field label="Địa chỉ theo hồ sơ"><input name="addressNote" className={inputClass} maxLength={1000} defaultValue={object?.addressNote ?? ''} /></Field>
                      <Field label="Địa danh theo nguồn"><input name="localityLabel" className={inputClass} maxLength={1000} defaultValue={object?.localityLabel ?? ''} /></Field>
                    </div>
                  ) : (
                    <div className={`grid grid-cols-1 gap-2.5 ${modal === 'editObject' ? 'sm:grid-cols-2' : ''}`}>
                      <Field label="Đơn vị quản lý"><input name="managingOrganization" className={inputClass} maxLength={1000} defaultValue={object?.managingOrganization ?? ''} /></Field>
                      {modal === 'editObject' && (
                        <Field label="Trạng thái hồ sơ">
                          <select name="recordStatus" className={inputClass} defaultValue={object?.recordStatus ?? 'draft'}>
                            {object?.recordStatus === 'source_reviewed' && <option value="source_reviewed">Giữ trạng thái đã đối chiếu</option>}
                            {['draft', 'pending_review', 'archived'].map((s) => <option key={s} value={s}>{labels[s]}</option>)}
                          </select>
                        </Field>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex flex-col justify-between gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm lg:col-span-4">
                  {modal === 'promote' ? (
                    <>
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        <Field label="Diện tích theo hồ sơ (m²)"><input name="declaredAreaM2" className={inputClass} type="number" step="any" min="0.000001" defaultValue={object?.declaredAreaM2 ?? ''} /></Field>
                        <Field label="Ngày tài liệu diện tích"><input name="areaSourceDate" className={inputClass} type="date" defaultValue={object?.areaSourceDate ?? ''} /></Field>
                      </div>
                      <Field label="Nguồn diện tích (bắt buộc khi nhập diện tích)"><input name="areaSource" className={inputClass} maxLength={1000} defaultValue={object?.areaSource ?? ''} /></Field>
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        <Field label="Đơn vị quản lý"><input name="managingOrganization" className={inputClass} maxLength={1000} defaultValue={object?.managingOrganization ?? ''} /></Field>
                        <Field label="Mô tả"><textarea name="description" className={inputClass} maxLength={5000} rows={1} defaultValue={object?.description ?? ''} /></Field>
                      </div>
                    </>
                  ) : (
                    <>
                      <Field label="Địa chỉ theo hồ sơ"><input name="addressNote" className={inputClass} maxLength={1000} defaultValue={object?.addressNote ?? ''} /></Field>
                      <Field label="Địa danh theo nguồn"><input name="localityLabel" className={inputClass} maxLength={1000} defaultValue={object?.localityLabel ?? ''} /></Field>
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        <Field label="Diện tích theo hồ sơ (m²)"><input name="declaredAreaM2" className={inputClass} type="number" step="any" min="0.000001" defaultValue={object?.declaredAreaM2 ?? ''} /></Field>
                        <Field label="Ngày tài liệu diện tích"><input name="areaSourceDate" className={inputClass} type="date" defaultValue={object?.areaSourceDate ?? ''} /></Field>
                      </div>
                    </>
                  )}
                </div>

                {modal === 'promote' ? (
                  <div className="flex flex-col justify-between gap-2.5 rounded-xl border border-emerald-200/90 bg-emerald-50/40 p-3.5 lg:col-span-4">
                    <Field label="Cách xác định vị trí">
                      <select name="geometryRole" className={inputClass} defaultValue="representative_location">
                        <option value="representative_location">Vị trí đại diện trên feature đã chọn</option>
                        {feature && ['Polygon', 'MultiPolygon'].includes(feature.geometry.type) && <option value="site_extent">Phạm vi theo polygon đã đối chiếu</option>}
                      </select>
                    </Field>
                    <div className="grid grid-cols-2 gap-2.5">
                      <Field label="Tọa độ X trên bản vẽ"><input name="x" className={`${inputClass} font-mono`} required type="number" step="any" defaultValue={defaultX} /></Field>
                      <Field label="Tọa độ Y trên bản vẽ"><input name="y" className={`${inputClass} font-mono`} required type="number" step="any" defaultValue={defaultY} /></Field>
                    </div>
                    <Field label="Ghi chú đối chiếu nguồn"><textarea name="reviewNote" className={inputClass} required minLength={8} maxLength={2000} rows={2} /></Field>
                    <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-emerald-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 shadow-sm">
                      <input name="confirmedSource" type="checkbox" required className="size-4 shrink-0 accent-emerald-600" />
                      <span>Tôi đã đối chiếu đối tượng và vị trí trên nguồn CAD.</span>
                    </label>
                  </div>
                ) : (
                  <div className="flex flex-col justify-between gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm lg:col-span-4">
                    <Field label="Nguồn diện tích (bắt buộc khi nhập diện tích)"><input name="areaSource" className={inputClass} maxLength={1000} defaultValue={object?.areaSource ?? ''} /></Field>
                    <Field label="Mô tả"><textarea name="description" className={inputClass} maxLength={5000} rows={4} defaultValue={object?.description ?? ''} /></Field>
                  </div>
                )}
              </div>
            )}

            {modal === 'review' && object && (
              <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-12 lg:items-stretch">
                <div className="lg:col-span-4">
                  <LandSourcePicker spaceId={object.cadSpaceId} simulated={object.isSimulated} sources={object.sources ?? []} />
                </div>
                <div className="flex flex-col justify-between gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm lg:col-span-4">
                  <Field label="Cách xác định vị trí sau đối chiếu">
                    <select name="geometryRole" className={inputClass} defaultValue={object.geometryRole}>
                      <option value="representative_location">Vị trí đại diện đã đối chiếu</option>
                      <option value="site_extent">Ranh giới polygon từ nguồn</option>
                    </select>
                  </Field>
                  <div className="grid grid-cols-2 gap-2.5">
                    <Field label="Tọa độ X đã đối chiếu"><input name="x" type="number" step="any" className={`${inputClass} font-mono`} required defaultValue={defaultX} /></Field>
                    <Field label="Tọa độ Y đã đối chiếu"><input name="y" type="number" step="any" className={`${inputClass} font-mono`} required defaultValue={defaultY} /></Field>
                  </div>
                </div>
                <div className="flex flex-col justify-between gap-2.5 rounded-xl border border-emerald-200/90 bg-emerald-50/40 p-3.5 lg:col-span-4">
                  <Field label="Căn cứ đối chiếu"><textarea name="reviewNote" className={inputClass} required minLength={8} maxLength={2000} rows={1} /></Field>
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-emerald-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 shadow-sm">
                    <input type="checkbox" name="confirmedSource" required className="size-4 shrink-0 accent-emerald-600" />
                    <span>Tôi đã kiểm tra nguồn và vị trí/phạm vi của hồ sơ này.</span>
                  </label>
                </div>
              </div>
            )}

            {modal === 'createChange' && (
              <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-12 lg:items-stretch">
                <div className="flex flex-col justify-between gap-2.5 rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 lg:col-span-4">
                  <Field label="Tiêu đề ghi nhận"><input name="title" className={inputClass} required maxLength={255} defaultValue="" /></Field>
                  <div className={`grid grid-cols-1 gap-2.5 ${!object ? 'sm:grid-cols-2' : ''}`}>
                    <Field label="Loại ghi nhận"><select name="changeType" className={inputClass} defaultValue={change?.changeType ?? 'needs_verification'}>{optionList(catalogs.changeTypes)}</select></Field>
                    {!object && (
                      <Field label="Ưu tiên"><select name="priority" className={inputClass} defaultValue={change?.priority ?? 'medium'}>{['low', 'medium', 'high'].map((v) => <option key={v} value={v}>{labels[v]}</option>)}</select></Field>
                    )}
                  </div>
                </div>

                <div className="flex flex-col justify-between gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm lg:col-span-4">
                  {!object ? (
                    <>
                      <Field label="Thời điểm ghi nhận"><input name="observedAt" className={inputClass} required type="datetime-local" defaultValue={observedDefault} /></Field>
                      <div className="grid grid-cols-2 gap-2.5">
                        <Field label="Tọa độ X trên bản vẽ"><input name="x" className={`${inputClass} font-mono`} required type="number" step="any" defaultValue={defaultX} /></Field>
                        <Field label="Tọa độ Y trên bản vẽ"><input name="y" className={`${inputClass} font-mono`} required type="number" step="any" defaultValue={defaultY} /></Field>
                      </div>
                    </>
                  ) : (
                    <>
                      <Field label="Ưu tiên"><select name="priority" className={inputClass} defaultValue={change?.priority ?? 'medium'}>{['low', 'medium', 'high'].map((v) => <option key={v} value={v}>{labels[v]}</option>)}</select></Field>
                      <Field label="Thời điểm ghi nhận"><input name="observedAt" className={inputClass} required type="datetime-local" defaultValue={observedDefault} /></Field>
                    </>
                  )}
                </div>

                <div className="flex flex-col justify-between rounded-xl border border-amber-200/80 bg-amber-50/30 p-3.5 shadow-sm lg:col-span-4">
                  <Field label="Nội dung ghi nhận"><textarea name="description" className={`${inputClass} min-h-[108px]`} required maxLength={5000} rows={4} defaultValue="" /></Field>
                </div>
              </div>
            )}

            {modal === 'editChange' && (
              <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-12 lg:items-stretch">
                <div className="flex flex-col justify-between gap-2.5 rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 lg:col-span-6">
                  <Field label="Tiêu đề ghi nhận"><input name="title" className={inputClass} required maxLength={255} defaultValue={change?.title ?? ''} /></Field>
                  {catalogs.actor.role !== 'technician' && (
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <Field label="Loại ghi nhận"><select name="changeType" className={inputClass} defaultValue={change?.changeType ?? 'needs_verification'}>{optionList(catalogs.changeTypes)}</select></Field>
                      <Field label="Ưu tiên"><select name="priority" className={inputClass} defaultValue={change?.priority ?? 'medium'}>{['low', 'medium', 'high'].map((v) => <option key={v} value={v}>{labels[v]}</option>)}</select></Field>
                    </div>
                  )}
                </div>
                <div className="flex flex-col justify-between rounded-xl border border-amber-200/80 bg-amber-50/30 p-3.5 shadow-sm lg:col-span-6">
                  <Field label="Nội dung ghi nhận"><textarea name="description" className={`${inputClass} min-h-[108px]`} required maxLength={5000} rows={4} defaultValue={change?.description ?? ''} /></Field>
                </div>
              </div>
            )}

            {modal === 'assign' && (
              <div className="grid grid-cols-1 gap-3.5 md:grid-cols-12 md:items-stretch">
                <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 md:col-span-5">
                  <Field label="Người phụ trách">
                    <select name="assigneeId" className={inputClass} required defaultValue={change?.assignedTo ?? ''}>
                      <option value="" disabled>Chọn người phụ trách</option>
                      {catalogs.users.map((u) => <option value={u.id} key={u.id}>{u.displayName} · {labels[u.role]}</option>)}
                    </select>
                  </Field>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm md:col-span-7">
                  <Field label="Ghi chú phân công"><textarea className={`${inputClass} h-[38px] resize-none`} name="note" maxLength={2000} rows={1} /></Field>
                </div>
              </div>
            )}

            {modal === 'status' && change && (
              <div className="grid grid-cols-1 gap-3.5 md:grid-cols-12 md:items-stretch">
                <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 md:col-span-5">
                  <Field label="Trạng thái tiếp theo">
                    <select name="status" className={inputClass}>
                      {(change.status === 'new' ? ['in_progress'] : change.status === 'resolved' ? ['in_progress'] : catalogs.actor.role === 'technician' ? ['resolved'] : ['resolved', 'new']).map((v) => <option key={v} value={v}>{labels[v]}</option>)}
                    </select>
                  </Field>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm md:col-span-7">
                  <Field label={change.status === 'resolved' ? 'Lý do mở lại' : change.status === 'in_progress' ? 'Kết quả kiểm tra/xử lý' : 'Ghi chú bắt đầu'}>
                    <textarea name="note" className={`${inputClass} h-[38px] resize-none`} required maxLength={2000} rows={1} />
                  </Field>
                </div>
              </div>
            )}

            {modal === 'delete' && (
              <div className="rounded-xl border border-rose-200/80 bg-rose-50/30 p-3.5 shadow-sm">
                <Field label="Lý do xóa"><textarea name="note" className={`${inputClass} h-[38px] resize-none`} required minLength={3} maxLength={2000} rows={1} /></Field>
              </div>
            )}
          </div>

          <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-slate-50/90 px-4 py-2.5 sm:px-6 sm:py-3">
            <button type="button" className={buttonClass} disabled={busy} onClick={() => setModal(null)}>Hủy</button>
            {modal === 'createObject' && draftStep > 0 && (
              <button type="button" className={`${buttonClass} inline-flex items-center gap-1.5`} disabled={busy} onClick={() => { setDraftStep((v) => v - 1); setError(null) }}>
                <ArrowLeft className="size-4" />
                <span>Bước trước</span>
              </button>
            )}
            {modal === 'createObject' && draftStep < 2 ? (
              <button key="wizard-next" type="button" className={`${primaryClass} inline-flex items-center gap-1.5`} disabled={busy} onClick={(e) => { e.preventDefault(); const form = e.currentTarget.closest('form'); if (form) advanceDraft(form) }}>
                <span>Tiếp tục</span>
                <ArrowRight className="size-4" />
              </button>
            ) : (
              <button key="submit-record" type="submit" className={modal === 'delete' ? `${primaryClass} !bg-rose-700 hover:!bg-rose-800` : primaryClass} disabled={busy}>
                {busy ? 'Đang lưu…' : modal === 'delete' ? 'Xác nhận xóa' : modal === 'createObject' ? 'Lưu hồ sơ nháp' : 'Lưu hồ sơ'}
              </button>
            )}
          </footer>
        </form>
      </section>
    </div>}
  </main>
}
