import './land-cad-controls.css'
import { useCallback,useEffect, useMemo,useRef,useState } from 'react'
import { Canvas, CRS, circleMarker, geoJSON } from 'leaflet'
import { GeoJSON, MapContainer, useMap } from 'react-leaflet'
import type { FeatureCollection, Geometry } from 'geojson'
import LandCadContext from './LandCadContext'
import LandMapSelection,{ type LandMapInteraction } from './LandMapSelection'
import { LandBasemap,LandBasemapPicker,type LandBasemapMode } from './LandBasemap'
import LandMapViewport from './LandMapViewport'

const canvasProto = Canvas.prototype as unknown as Record<string, unknown>
if (!canvasProto.__safeCtx) {
  for (const fn of ['_clear', '_draw', '_redraw'] as const) {
    const orig = canvasProto[fn]
    if (typeof orig === 'function') {
      canvasProto[fn] = function (this: { _ctx?: CanvasRenderingContext2D }, ...args: unknown[]) {
        if (this._ctx) (orig as (...a: unknown[]) => void).apply(this, args)
      }
    }
  }
  canvasProto.__safeCtx = true
}

export interface LandMapItem { id: string; label: string; geometry: Geometry; kind: 'features' | 'objects' | 'changes' }
function Camera({ data, selected, gps, drawing,focusRevision }: { data: FeatureCollection; selected: string | null; gps: boolean; drawing: boolean;focusRevision:number }) {
  const map = useMap()
  useEffect(() => {
    if (drawing && !selected) return
    // Detail/list panels change the map width in the same render as selection.
    // Fit against the current container rather than Leaflet's cached old size.
    map.invalidateSize({animate:false})
    const focus = data.features.find((f) => f.properties?.id === selected)
    const bounds = geoJSON(focus ?? data).getBounds()
    if (bounds.isValid()) map.fitBounds(bounds, { padding: [45, 45], maxZoom: gps ? 17 : 2, animate: false })
    const timer = window.setTimeout(() => { if (map.getContainer()?.isConnected) map.invalidateSize({ animate: false }) }, 100)
    return () => window.clearTimeout(timer)
  }, [data, map, selected, gps,drawing,focusRevision])
  return null
}
export function LandCadMap({ items, selectedId, onSelect, coordinateMode = 'cad',contextScope,onCadSelect,interaction,workspaceControls=false,focusRevision=0 }: { items: LandMapItem[]; selectedId: string | null; onSelect: (id: string) => void; coordinateMode?: 'cad' | 'gps'; contextScope?: { spaceId: string; simulated: boolean } | undefined; onCadSelect?: ((id: string) => void) | undefined; interaction?: LandMapInteraction|undefined;workspaceControls?:boolean;focusRevision?:number }) {
  const gps = coordinateMode === 'gps'
  const [basemap,setBasemap]=useState<LandBasemapMode>('street')
  const scopeKey=`${contextScope?.spaceId}:${contextScope?.simulated}`
  const [readyState,setReadyState]=useState({ key: '',ready: false })
  const ready=gps || !contextScope || (readyState.key===scopeKey && readyState.ready)
  const drawingReady=useCallback((value: boolean) => setReadyState((old) => old.key===scopeKey && old.ready===value ? old : { key: scopeKey,ready: value }),[scopeKey])
  const click=useRef(onSelect)
  const pickMode=useRef(interaction?.mode ?? 'none')
  useEffect(() => { click.current=onSelect },[onSelect])
  useEffect(() => { pickMode.current=interaction?.mode ?? 'none' },[interaction?.mode])
  const data = useMemo<FeatureCollection>(() => ({ type: 'FeatureCollection', features: items.filter((i) => i.geometry).map((i) => ({ type: 'Feature', geometry: i.geometry, properties: { id: i.id, label: i.label, kind: i.kind } })) }), [items])
  return <div className="relative min-h-[320px] h-full overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
    <MapContainer key={`${coordinateMode}:${contextScope?.spaceId}:${contextScope?.simulated}`} crs={gps ? CRS.EPSG3857 : CRS.Simple} center={gps ? [10.88, 106.42] : [0, 0]} zoom={gps ? 12 : 0} minZoom={gps ? 1 : -14} maxZoom={gps ? 20 : 8} preferCanvas className={`h-full min-h-[320px] ${gps ? '' : 'land-cad-surface'}`} attributionControl={gps}>
      <LandMapViewport />
      {gps && <LandBasemap mode={basemap} />}
      {!gps && contextScope && <LandCadContext key={`${contextScope.spaceId}:${contextScope.simulated}`} {...contextScope} selectedId={selectedId} onSelect={onCadSelect} onReady={drawingReady} compact={workspaceControls || interaction?.purpose === 'position'} workspaceControls={workspaceControls} />}
      <GeoJSON key={`${JSON.stringify(data)}:${selectedId}`} data={data}
        style={(f) => ({ color: f?.properties?.id === selectedId ? '#e11d48' : '#2563eb', weight: f?.properties?.id === selectedId ? 4 : 1.5, fillOpacity: 0.15 })}
        pointToLayer={(f, p) => circleMarker(p, { radius: f.properties?.id === selectedId ? 8 : 4, color: f.properties?.id === selectedId ? '#e11d48' : '#2563eb', fillOpacity: 0.8 })}
        onEachFeature={(f, layer) => {
          const label = document.createElement('span'); label.textContent = String(f.properties?.label ?? '')
          if(!workspaceControls || !window.matchMedia('(pointer:coarse)').matches) layer.bindTooltip(label)
          layer.on('click', () => { layer.closeTooltip();if (pickMode.current==='none') click.current(String(f.properties?.id)) })
        }} />
      <Camera data={data} selected={selectedId} gps={gps} drawing={Boolean(!gps && contextScope)} focusRevision={focusRevision} />
      {interaction && <LandMapSelection key={interaction.mode} interaction={interaction} ready={ready} />}
    </MapContainer>
    {gps && <div className="absolute right-3 top-3 z-[500]"><LandBasemapPicker value={basemap} onChange={setBasemap} /></div>}
    {!workspaceControls && interaction?.purpose !== 'position' && <div className="pointer-events-none absolute bottom-3 left-3 z-[400] max-w-[80%] rounded-lg bg-white/95 px-3 py-2 text-xs text-slate-600 shadow">{gps ? 'GPS thực địa · WGS84' : 'Bản vẽ CAD · vị trí theo nguồn'} · {items.length} mục của danh sách</div>}
    {!items.length && !contextScope && <div className="pointer-events-none absolute inset-0 z-[400] flex items-center justify-center text-sm text-slate-500">Chưa có đối tượng trong trang này</div>}
  </div>
}
