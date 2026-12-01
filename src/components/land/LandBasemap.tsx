import { useState } from 'react'
import { TileLayer } from 'react-leaflet'

export type LandBasemapMode = 'street'|'satellite'
const imagery = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
export function LandBasemap({ mode,showLabels=true }: { mode: LandBasemapMode;showLabels?:boolean }) {
  return <BasemapTiles key={mode} mode={mode} showLabels={showLabels}/>
}
function BasemapTiles({mode,showLabels}:{mode:LandBasemapMode;showLabels:boolean}) {
  const [failed,setFailed] = useState(false)
  return <>
    <TileLayer key={mode} url={mode==='satellite' ? imagery : 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'}
      maxNativeZoom={19} maxZoom={20}
      attribution={mode==='satellite' ? 'Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community' : '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}
      eventHandlers={{ tileerror: () => setFailed(true),tileload: () => setFailed(false) }} />
    {mode==='satellite' && showLabels && <TileLayer url="https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}"
      maxNativeZoom={19} maxZoom={20} zIndex={2} attribution="Labels &copy; Esri, HERE, Garmin, OpenStreetMap contributors" />}
    {failed && <TileNotice />}
  </>
}
function TileNotice() {
  // Render outside Leaflet panes through the map container's normal React tree.
  return <div role="status" className="land-tile-notice pointer-events-none absolute bottom-9 right-3 z-[500] max-w-60 rounded-lg bg-white/95 p-2 text-xs text-amber-800 shadow">Nền bản đồ tải chưa được. Kiểm tra mạng hoặc chuyển nền khác.</div>
}
export function LandBasemapPicker({ value,onChange }: { value: LandBasemapMode; onChange: (value: LandBasemapMode) => void }) {
  return <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1 shadow-sm" role="group" aria-label="Nền bản đồ">
    {([['street','Đường phố'],['satellite','Vệ tinh']] as const).map(([key,label]) => <button key={key} type="button" aria-pressed={value===key}
      className={`rounded-md px-3 py-2 text-xs font-semibold ${value===key ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`} onClick={() => onChange(key)}>{label}</button>)}
  </div>
}
