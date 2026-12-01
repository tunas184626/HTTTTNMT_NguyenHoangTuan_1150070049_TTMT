import { useEffect, useMemo, useRef,useState } from 'react'
import { circleMarker,DomEvent } from 'leaflet'
import { GeoJSON, useMap } from 'react-leaflet'
import type { FeatureCollection, Geometry } from 'geojson'
import { apiGet } from '../../services/apiClient'
import {ChevronDown,Home,Layers} from 'lucide-react'

type Drawing = {
  items: Array<{ id: string; geometry: Geometry; cadLayer: string }>
  meta: { total: number; bounds: [number,number,number,number] | null }
}
function colour(layer: string) {
  if (/pipe|(?:^|[ _:$-])ong(?:$|[ _:$-])|thietke/i.test(layer)) return '#d97706'
  if (/song|(?:^|[ _:$-])ho(?:$|[ _:$-])|kenh|nuoc/i.test(layer)) return '#0284c7'
  return /ranh|thua|vung/i.test(layer) ? '#15803d' : '#64748b'
}

export default function LandCadContext({ spaceId, simulated, selectedId, onSelect,onReady,compact = false,workspaceControls=false }: {
  spaceId: string; simulated: boolean; selectedId: string | null; onSelect?: ((id: string) => void) | undefined; onReady?: ((ready: boolean) => void)|undefined; compact?: boolean;workspaceControls?:boolean
}) {
  const [enabled,setEnabled] = useState(true)
  const [expanded,setExpanded]=useState(()=>!compact && window.matchMedia('(min-width:640px)').matches)
  const [layer,setLayer] = useState('')
  const [layers,setLayers] = useState<Array<{ name: string; count: number }>>([])
  const [state,setState] = useState<{ key: string; drawing: Drawing } | null>(null)
  const [layerError,setLayerError] = useState(''); const [drawingFailure,setDrawingFailure]=useState<{key:string;message:string}|null>(null); const [retry,setRetry] = useState(0)
  const map = useMap()
  const control=useRef<HTMLDivElement>(null)
  useEffect(() => { if(control.current) { DomEvent.disableClickPropagation(control.current); DomEvent.disableScrollPropagation(control.current) } },[])
  const click=useRef(onSelect)
  useEffect(() => { click.current=onSelect },[onSelect])
  const query = new URLSearchParams({ cadSpaceId: spaceId,isSimulated: String(simulated),...(layer ? { layer } : {}) }).toString()
  const key = query + ':' + retry
  const drawingError=drawingFailure?.key===key ? drawingFailure.message : ''
  const error=[layerError,drawingError].filter(Boolean).join(' · ')
  const drawing = state?.key === key ? state.drawing : null
  useEffect(() => {
    const controller = new AbortController()
    apiGet<{ items: typeof layers }>('/land/features/layers?' + new URLSearchParams({ cadSpaceId: spaceId,isSimulated: String(simulated) }),15000,controller.signal)
      .then((r) => { if (!controller.signal.aborted) {setLayers(r.items);setLayerError('')} })
      .catch((e: unknown) => { if (!controller.signal.aborted) setLayerError(e instanceof Error ? e.message : 'Không tải được danh mục lớp CAD') })
    return () => controller.abort()
  },[spaceId,simulated,retry])
  useEffect(() => {
    const controller = new AbortController()
    apiGet<Drawing>('/land/features/overview?' + query,30000,controller.signal)
      .then((r) => { if (!controller.signal.aborted) { setState({ key,drawing: r }); setDrawingFailure(null) } })
      .catch((e: unknown) => { if (!controller.signal.aborted) setDrawingFailure({key,message:e instanceof Error ? e.message : 'Không tải được bản vẽ CAD'}) })
    return () => controller.abort()
  },[query,key])
  function fitDrawing() {
    const b = drawing?.meta.bounds
    if (!b) return
    map.invalidateSize()
    map.fitBounds([[b[1],b[0]],[b[3],b[2]]],{ padding: [35,35],maxZoom: 2,animate: false })
  }
  useEffect(() => {
    if (!enabled || selectedId || !drawing?.meta.bounds) return
    const b = drawing.meta.bounds
    map.invalidateSize()
    map.fitBounds([[b[1],b[0]],[b[3],b[2]]],{ padding: [35,35],maxZoom: 2,animate: false })
  },[drawing,map,enabled,selectedId])
  useEffect(() => { onReady?.(Boolean(drawing)) },[drawing,onReady])
  const data = useMemo<FeatureCollection>(() => ({ type: 'FeatureCollection',features: (drawing?.items ?? []).map((r) => ({ type: 'Feature',geometry: r.geometry,properties: { id: r.id,cadLayer: r.cadLayer } })) }),[drawing])
  return <>
    {enabled && drawing && <GeoJSON key={key} data={data}
      style={(f) => ({ color: colour(String(f?.properties?.cadLayer ?? '')),weight: 1.4,opacity: 0.85,fillOpacity: 0.08 })}
      pointToLayer={(f,p) => circleMarker(p,{ radius: 1.8,color: colour(String(f.properties?.cadLayer ?? '')),weight: 1,fillOpacity: 0.65 })}
      onEachFeature={(f,item) => {
        const label = document.createElement('span'); label.textContent = String(f.properties?.cadLayer ?? 'Đối tượng CAD')
        if(!workspaceControls || !window.matchMedia('(pointer:coarse)').matches) item.bindTooltip(label)
        item.on('click',() => {item.closeTooltip();click.current?.(String(f.properties?.id))})
      }} />}
    <div ref={control} className={workspaceControls ? 'lc-drawing-tools' : 'absolute right-3 top-3 z-[500] max-w-[70%] rounded-lg bg-white/95 p-2 text-xs shadow'} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()}>
      {workspaceControls ? <><div className="lc-drawing-toolbar"><button className="lc-layer-trigger" aria-label="Lớp và chú giải" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}><Layers size={15}/> Lớp bản vẽ<ChevronDown size={13}/></button><button className="lc-home-button" aria-label="Toàn bộ bản vẽ" title="Toàn bộ bản vẽ" disabled={!drawing?.meta.bounds} onClick={fitDrawing}><Home size={16}/></button></div>{expanded && <div className="lc-layer-options"><label><input type="checkbox" checked={enabled} onChange={e=>setEnabled(e.target.checked)}/> Hiện bản vẽ CAD đầy đủ</label><label className="lc-layer-label">Lọc lớp trên bản vẽ<select aria-label="Lớp CAD tham chiếu" disabled={!enabled} value={layer} onChange={e=>setLayer(e.target.value)}><option value="">Tất cả lớp ({layers.length})</option>{layers.map(l=><option key={l.name} value={l.name}>{l.name} ({l.count.toLocaleString('vi-VN')})</option>)}</select></label><div className="lc-legend"><span><i style={{background:'#64748b'}}/>Nền CAD</span><span><i style={{background:'#0284c7'}}/>Sông / hồ</span><span><i style={{background:'#d97706'}}/>Hạ tầng</span><span><i style={{background:'#15803d'}}/>Ranh / vùng</span></div><small>Màu gợi ý theo tên lớp nguồn.</small></div>}</> : <>
      <label className="flex items-center gap-2"><input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />Hiện bản vẽ CAD đầy đủ</label>
      {enabled && <>
        <div className="mt-2 flex flex-wrap gap-2"><button type="button" aria-expanded={expanded} className="rounded border px-2 py-1 font-semibold text-blue-700" onClick={()=>setExpanded((v)=>!v)}>{expanded ? 'Thu gọn lớp' : 'Lớp và chú giải'}</button><button type="button" className="rounded border px-2 py-1 font-semibold text-blue-700 disabled:opacity-40" disabled={!drawing?.meta.bounds} onClick={fitDrawing}>Toàn bộ bản vẽ</button></div>
        {expanded && <><select className="mt-2 w-full max-w-64 rounded border p-1" aria-label="Lớp CAD tham chiếu" value={layer} onChange={(e) => setLayer(e.target.value)}><option value="">Tất cả lớp ({layers.length})</option>{layers.map((l) => <option key={l.name} value={l.name}>{l.name} ({l.count})</option>)}</select><div className="mt-2 flex max-w-64 flex-wrap gap-x-3 gap-y-1 text-[10px]"><span className="text-slate-600">━ Đường / nền CAD</span><span className="text-sky-600">━ Sông / hồ</span><span className="text-amber-700">━ Hạ tầng</span><span className="text-green-700">━ Ranh / vùng</span></div></>}
        <p role="status" className="mt-1 text-slate-600">{drawing ? drawing.meta.total.toLocaleString('vi-VN') + ' đối tượng CAD trên bản đồ' : error ? 'Chưa tải được bản vẽ' : 'Đang tải bản vẽ CAD…'}</p>
        {error && <p role="alert" className="mt-1 max-w-64 text-rose-700">{error}<button className="ml-2 underline" onClick={() => setRetry((n) => n+1)}>Thử lại</button></p>}
      </>}
      </>}
      {workspaceControls && error && <p role="alert" className="lc-map-error">{error}<button onClick={()=>setRetry(n=>n+1)}>Thử lại bản vẽ</button></p>}
    </div>
    {workspaceControls && <p role="status" className="lc-drawing-count"><span className={enabled ? 'is-enabled' : ''}/>{!enabled ? 'Đã ẩn bản vẽ CAD' : drawing ? drawing.meta.total.toLocaleString('vi-VN')+' đối tượng CAD trên bản đồ' : drawingError ? 'Chưa tải được bản vẽ' : 'Đang tải bản vẽ CAD…'}</p>}
    {enabled && !drawing && !drawingError && <div className="pointer-events-none absolute inset-0 z-[400] flex items-center justify-center p-5"><span className="rounded-lg bg-white/95 px-4 py-3 text-sm text-slate-600 shadow">Đang chuẩn bị bản vẽ CAD…</span></div>}
    {enabled && drawing?.meta.total === 0 && <div className="pointer-events-none absolute inset-0 z-[400] flex items-center justify-center p-6 text-center text-sm text-slate-500">Không có đối tượng CAD trong lớp đang chọn.</div>}
  </>
}
