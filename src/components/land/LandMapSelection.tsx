import { useEffect,useRef,useState } from 'react'
import { Circle,CircleMarker,Rectangle,useMap,useMapEvents } from 'react-leaflet'
import type { LatLng } from 'leaflet'
import { DomEvent } from 'leaflet'

export interface LandMapInteraction {
  purpose?: 'position'|'spatial'
  mode: 'none'|'rectangle'|'point'; bounds: [number,number,number,number]|null
  point: [number,number]|null; radiusM: number|null
  onBounds: (bounds: [number,number,number,number]) => void
  onPoint: (position: [number,number]) => void
}
export default function LandMapSelection({ interaction,ready }: { interaction: LandMapInteraction; ready: boolean }) {
  const [start,setStart]=useState<LatLng|null>(null); const [end,setEnd]=useState<LatLng|null>(null)
  const map=useMap()
  const control=useRef<HTMLDivElement>(null)
  useEffect(() => { if(control.current) { DomEvent.disableClickPropagation(control.current); DomEvent.disableScrollPropagation(control.current) } },[])
  useEffect(() => {
    if (interaction.point && !map.getBounds().contains([interaction.point[1],interaction.point[0]])) map.panTo([interaction.point[1],interaction.point[0]],{ animate: false })
  },[map,interaction.point])
  useEffect(() => {
    const element=map.getContainer(); const original=element.style.cursor
    element.style.cursor=interaction.mode === 'none' ? '' : 'crosshair'
    const doubleClick=map.doubleClickZoom.enabled()
    if (interaction.mode !== 'none') map.doubleClickZoom.disable()
    return () => { element.style.cursor=original; if (doubleClick) map.doubleClickZoom.enable() }
  },[map,interaction.mode])
  useMapEvents({
    click: (event) => {
      if (!ready) return
      if (interaction.mode === 'point') { interaction.onPoint([event.latlng.lng,event.latlng.lat]); return }
      if (interaction.mode !== 'rectangle') return
      if (!start) { setStart(event.latlng); setEnd(event.latlng); return }
      const b: [number,number,number,number]=[Math.min(start.lng,event.latlng.lng),Math.min(start.lat,event.latlng.lat),Math.max(start.lng,event.latlng.lng),Math.max(start.lat,event.latlng.lat)]
      if (b[0]===b[2] || b[1]===b[3]) return
      setStart(null); setEnd(null); interaction.onBounds(b)
    },
    mousemove: (event) => { if (interaction.mode === 'rectangle' && start) setEnd(event.latlng) },
  })
  const b=interaction.bounds
  return <>
    {b && <Rectangle bounds={[[b[1],b[0]],[b[3],b[2]]]} interactive={false} pathOptions={{ color: '#be123c',weight: 2,dashArray: '7 5',fillOpacity: 0.08 }} />}
    {interaction.mode === 'rectangle' && start && end && <Rectangle bounds={[[start.lat,start.lng],[end.lat,end.lng]]} interactive={false} pathOptions={{ color: '#be123c',weight: 2,dashArray: '5 5',fillOpacity: 0.05 }} />}
    {interaction.point && <CircleMarker center={[interaction.point[1],interaction.point[0]]} radius={7} interactive={false} pathOptions={{ color: '#be123c',fillOpacity: 0.8 }} />}
    {interaction.point && interaction.radiusM && interaction.radiusM>0 && <Circle center={[interaction.point[1],interaction.point[0]]} radius={interaction.radiusM} interactive={false} pathOptions={{ color: '#be123c',weight: 2,fillOpacity: 0.08 }} />}
    <div ref={control} className="absolute bottom-16 right-3 z-[500] rounded-lg bg-white/95 p-2 text-xs shadow" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
      {interaction.purpose!=='position' && <button type="button" disabled={!ready} className="font-semibold text-blue-700 disabled:opacity-40" onClick={() => { const bounds=map.getBounds(); interaction.onBounds([bounds.getWest(),bounds.getSouth(),bounds.getEast(),bounds.getNorth()]) }}>Lấy vùng đang xem</button>}
      {interaction.mode !== 'none' && <p className="mt-1 max-w-52 text-rose-700">{interaction.mode === 'point' ? interaction.purpose==='position' ? 'Bấm trên bản vẽ để chọn vị trí dự kiến của hồ sơ.' : 'Bấm trên bản đồ để chọn tâm bán kính.' : start ? 'Bấm góc đối diện để hoàn thành vùng.' : 'Bấm hai góc của vùng cần tìm.'}</p>}
    </div>
  </>
}
