import { useEffect,useRef,useState,useMemo,type FormEvent } from 'react'
import * as api from '../../services/landService'
import type { CadLandFeature,LandChange,LandObject,LandPage,SpatialMode } from '../../types/land'
import { LandCadMap } from './LandCadMap'

type Target='features'|'objects'|'changes'
type Row=CadLandFeature|((LandObject|LandChange)&{ distanceM?: number })
const input='mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm'
const button='rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold disabled:opacity-40'
export default function LandSpatial({ spaceId,simulated,onOpen }: { spaceId: string; simulated: boolean; onOpen: (kind: Target,id: string) => void }) {
  const [kind,setKind]=useState<Target>('features'); const [mode,setMode]=useState<SpatialMode>('cad_bbox')
  const [draw,setDraw]=useState<'none'|'rectangle'|'point'>('none')
  const [box,setBox]=useState<[string,string,string,string]>(['','','',''])
  const [point,setPoint]=useState<[number,number]|null>(null); const [longitude,setLongitude]=useState(''); const [latitude,setLatitude]=useState(''); const [radius,setRadius]=useState('500')
  const [bounds,setBounds]=useState<[number,number,number,number]|null>(null)
  const [result,setResult]=useState<{ page: LandPage<Row>; kind: Target; mode: SpatialMode; query: string }|null>(null)
  const [selected,setSelected]=useState<string|null>(null); const [busy,setBusy]=useState(false); const [error,setError]=useState(''); const [locating,setLocating]=useState(false)
  const pending=useRef<AbortController|null>(null); const seq=useRef(0)
  const locationSeq=useRef(0)
  useEffect(() => () => { pending.current?.abort(); seq.current++; locationSeq.current++ },[])
  function reset() { pending.current?.abort(); seq.current++; locationSeq.current++; setLocating(false); setBusy(false); setResult(null); setSelected(null); setError(''); setDraw('none'); setBounds(null) }
  function clearCoordinates() {setBox(['','','','']);setPoint(null);setLongitude('');setLatitude('')}
  function changeMode(next: SpatialMode) {reset();clearCoordinates();setMode(next);if(next!=='cad_bbox' && kind==='features') setKind('objects')}
  async function run(target: Target,searchMode: SpatialMode,query: string,offset=0) {
    pending.current?.abort(); const c=new AbortController(); pending.current=c; const request=++seq.current
    setBusy(true); setError('')
    try {
      const full=query+'&limit=50&offset='+offset
      const page: LandPage<Row>=target==='features' ? await api.queryCadSpatial(full,c.signal) : await api.queryLandSpatial(target,full,c.signal)
      if (request===seq.current) { setResult({ page,kind: target,mode: searchMode,query }); setSelected(null) }
    } catch(e) { if (!c.signal.aborted && request===seq.current) setError(e instanceof Error ? e.message : 'Không truy vấn được dữ liệu') }
    finally { if (request===seq.current) setBusy(false) }
  }
  function search(searchMode=mode,selection: [number,number,number,number]|null=bounds,centre: [number,number]|null=point) {
    const target=searchMode==='cad_bbox' ? kind : kind==='features' ? 'objects' : kind
    const query=new URLSearchParams({ mode: searchMode,cadSpaceId: spaceId,isSimulated: String(simulated) })
    if (searchMode==='gps_radius') {
      if (!centre || !Number.isFinite(Number(radius)) || Number(radius)<=0 || Number(radius)>100000) { setError('Chọn tâm và bán kính từ trên 0 đến 100.000 m.'); return }
      if (!centre.every(Number.isFinite) || centre[0]<-180 || centre[0]>180 || centre[1]<-90 || centre[1]>90) { setError('Tâm GPS nằm ngoài giới hạn kinh độ/vĩ độ.'); return }
      query.set('longitude',String(centre[0])); query.set('latitude',String(centre[1])); query.set('radiusM',radius)
    } else {
      if (!selection || !selection.every(Number.isFinite) || selection[0]>=selection[2] || selection[1]>=selection[3]) { setError('Chọn một vùng hợp lệ trên bản đồ hoặc nhập đủ tọa độ.'); return }
      if (searchMode==='gps_bbox' && (selection[0]<-180 || selection[2]>180 || selection[1]<-90 || selection[3]>90)) { setError('Vùng GPS vượt giới hạn kinh độ/vĩ độ.'); return }
      query.set('bbox',selection.join(','))
    }
    setBounds(searchMode==='gps_radius' ? null : selection); setDraw('none'); void run(target,searchMode,query.toString())
  }
  function chooseBounds(b: [number,number,number,number]) {
    setBox(b.map(String) as [string,string,string,string]); setBounds(b); setDraw('none')
    if (mode==='gps_radius') { setMode('gps_bbox'); search('gps_bbox',b) } else search(mode,b)
  }
  function choosePoint(p: [number,number]) {
    locationSeq.current++; setLocating(false)
    setPoint(p); setLongitude(String(p[0])); setLatitude(String(p[1])); setDraw('none'); search('gps_radius',null,p)
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (mode==='gps_radius') {
      if (!longitude.trim() || !latitude.trim()) { setError('Bấm chọn tâm trên bản đồ hoặc nhập kinh độ/vĩ độ.'); return }
      const p: [number,number]=[Number(longitude),Number(latitude)]
      if (!p.every(Number.isFinite) || p[0]<-180 || p[0]>180 || p[1]<-90 || p[1]>90) { setError('Tọa độ tâm GPS chưa hợp lệ.'); return }
      setPoint(p); search(mode,null,p)
    } else {
      if (box.some((v) => !v.trim())) { setError('Khoanh vùng trên bản đồ hoặc nhập đủ bốn tọa độ.'); return }
      const b=box.map(Number) as [number,number,number,number]
      if(b.every(Number.isFinite) && b[0]<b[2] && b[1]<b[3] && (mode==='cad_bbox' || (b[0]>=-180 && b[2]<=180 && b[1]>=-90 && b[3]<=90))) setBounds(b)
      search(mode,b)
    }
  }
  function locate() {
    if (!window.isSecureContext || !navigator.geolocation) { setError('Cần HTTPS hoặc localhost để lấy vị trí.'); return }
    setLocating(true); setError('')
    const request=++locationSeq.current
    navigator.geolocation.getCurrentPosition((p) => { if(request!==locationSeq.current) return; setLocating(false); choosePoint([p.coords.longitude,p.coords.latitude]) },(e) => { if(request!==locationSeq.current) return; setLocating(false); setError(e.code===1 ? 'Bạn chưa cho phép lấy vị trí.' : 'Chưa lấy được vị trí. Bạn có thể chọn tâm trực tiếp trên bản đồ.') },{ enableHighAccuracy: true,maximumAge: 0,timeout: 15000 })
  }
  const items=useMemo(()=>(result?.page.items ?? []).flatMap((r) => {
    const geometry=result?.mode==='cad_bbox' ? r.geometry : 'gpsPoint' in r ? r.gpsPoint : null
    return geometry ? [{ id: r.id,kind: result!.kind,geometry,label: 'title' in r ? r.title : r.name }] : []
  }),[result])
  return <section className="min-h-0 flex-1 overflow-auto p-5" aria-label="Truy vấn không gian">
    <header><h2 className="text-xl font-bold">Tra cứu trên bản đồ</h2><p className="mt-1 text-sm text-slate-500">Khoanh vùng hoặc lấy vùng đang xem để tìm nguồn CAD, hồ sơ và phiếu liên quan.</p></header>
    <form className="mt-4 rounded-xl border bg-white p-4" onSubmit={submit}>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <label className="text-xs">Nhóm dữ liệu<select aria-label="Nhóm hồ sơ không gian" className={input} value={kind} onChange={(e) => { reset(); const next=e.target.value as Target; setKind(next); if (next==='features' && mode!=='cad_bbox') {clearCoordinates();setMode('cad_bbox')} }}><option value="features">Feature CAD nguồn</option><option value="objects">Hồ sơ khu đất/công trình</option><option value="changes">Phiếu hiện trạng</option></select></label>
        <label className="text-xs">Cách tra cứu<select aria-label="Cách truy vấn không gian" className={input} value={mode} onChange={(e) => changeMode(e.target.value as SpatialMode)}><option value="cad_bbox">Khoanh vùng CAD</option><option value="gps_radius">Bán kính quanh điểm GPS</option><option value="gps_bbox">Khoanh vùng GPS</option></select></label>
        {mode==='gps_radius' ? <><label className="text-xs">Bán kính (m)<input className={input} name="radiusM" type="number" min={1} max={100000} value={radius} onChange={(e) => setRadius(e.target.value)} required /></label><div className="flex items-end"><button type="button" className={button} disabled={locating} onClick={locate}>{locating ? 'Đang lấy vị trí…' : 'Lấy vị trí làm tâm'}</button></div></> : <div className="flex flex-wrap items-end gap-2 sm:col-span-2"><button type="button" className={draw==='rectangle' ? button+' !border-rose-600 !text-rose-700' : button} onClick={() => { setDraw(draw==='rectangle' ? 'none' : 'rectangle'); setError('') }}>{draw==='rectangle' ? 'Hủy khoanh vùng' : 'Khoanh vùng trên bản đồ'}</button><span className="text-xs text-slate-500">Bấm hai góc vùng muốn tìm.</span></div>}
      </div>
      {mode==='gps_radius' && <div className="mt-3 flex flex-wrap gap-3"><button type="button" className={button} onClick={() => setDraw(draw==='point' ? 'none' : 'point')}>{draw==='point' ? 'Hủy chọn tâm' : 'Chọn tâm trên bản đồ'}</button><label className="text-xs">Kinh độ tâm<input name="longitude" className={input} type="number" min={-180} max={180} step="any" value={longitude} onChange={(e) => setLongitude(e.target.value)} /></label><label className="text-xs">Vĩ độ tâm<input name="latitude" className={input} type="number" min={-90} max={90} step="any" value={latitude} onChange={(e) => setLatitude(e.target.value)} /></label></div>}
      {mode!=='gps_radius' && <details key={mode} className="mt-3 text-xs"><summary className="cursor-pointer font-semibold text-blue-700">Nhập tọa độ thủ công</summary><div className="mt-2 grid grid-cols-2 gap-3 lg:grid-cols-4">{['minX','minY','maxX','maxY'].map((name,i) => <label key={name}>{mode==='cad_bbox' ? ['X nhỏ nhất','Y nhỏ nhất','X lớn nhất','Y lớn nhất'][i] : ['Kinh độ nhỏ nhất','Vĩ độ nhỏ nhất','Kinh độ lớn nhất','Vĩ độ lớn nhất'][i]}<input className={input} name={name} type="number" step="any" value={box[i]} onChange={(e) => setBox((b) => b.map((v,j) => j===i ? e.target.value : v) as typeof b)} /></label>)}</div></details>}
      <div className="mt-3 flex flex-wrap items-center gap-3"><button className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40" disabled={busy}>{busy ? 'Đang tra cứu…' : 'Tra cứu không gian'}</button><button type="button" className={button} onClick={() => { reset(); setBox(['','','','']); setPoint(null); setLongitude(''); setLatitude('') }}>Xóa vùng chọn</button><span className="text-xs text-slate-500">{mode==='cad_bbox' ? 'Tọa độ theo bản vẽ đang chọn; không diễn giải thành mét.' : 'Chỉ tìm các hồ sơ/phiếu đã có GPS thực địa.'}</span></div>
    </form>
    {error && <p role="alert" className="mt-3 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
    <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]"><div className="h-[580px]"><LandCadMap coordinateMode={mode==='cad_bbox' ? 'cad' : 'gps'} items={items} selectedId={selected} onSelect={setSelected} contextScope={mode==='cad_bbox' ? { spaceId,simulated } : undefined}
      onCadSelect={draw==='none' && kind==='features' ? (id) => onOpen('features',id) : undefined}
      interaction={{ mode: draw,bounds,point: mode==='gps_radius' ? point : null,radiusM: mode==='gps_radius' ? Number(radius)||null : null,onBounds: chooseBounds,onPoint: choosePoint }} /></div>
      <section className="rounded-xl border bg-white p-4" aria-label="Kết quả tra cứu"><h3 className="font-bold">{result ? 'Kết quả: '+result.page.meta.total+(result.kind==='features' ? ' feature CAD' : ' hồ sơ') : 'Chọn vùng để bắt đầu'}</h3><p className="mt-2 text-xs leading-5 text-slate-500">{!result ? 'Dùng “Khoanh vùng trên bản đồ” hoặc “Lấy vùng đang xem”. Kết quả sẽ liệt kê tại đây, kể cả nguồn CAD chưa có hồ sơ.' : result.mode==='cad_bbox' ? 'Các đối tượng giao với vùng trong cùng bản vẽ CAD.' : 'Các điểm GPS nằm trong vùng hoặc bán kính đã chọn.'}</p><ul className="mt-3 max-h-[420px] overflow-auto">{result?.page.items.map((r) => <li className="border-b py-3 text-sm" key={r.id}><button className="text-left font-semibold text-blue-700" onClick={() => setSelected(r.id)}>{'title' in r ? r.title : r.name}</button><p className="mt-1 break-words text-xs text-slate-500">{'sourceKey' in r ? r.cadLayer+' · '+r.sourceKey : 'changeCode' in r ? r.changeCode : r.landCode}{'distanceM' in r && r.distanceM!==undefined ? ' · '+r.distanceM.toLocaleString('vi-VN',{ maximumFractionDigits: 1 })+' m từ tâm' : ''}</p><button className="mt-2 text-xs font-semibold text-blue-700 underline" onClick={() => onOpen(result.kind,r.id)}>{result.kind==='features' ? 'Mở nguồn CAD' : 'Mở hồ sơ'}</button></li>)}</ul>{result?.page.items.length===0 && <p className="py-6 text-sm text-slate-500">{result.kind==='features' ? 'Không có feature trong vùng này. Thử mở rộng vùng hoặc đổi bản vẽ.' : 'Không có hồ sơ trong vùng này. Có thể chọn Feature CAD nguồn để tra cứu bản vẽ trước khi lập hồ sơ.'}</p>}
      {result && <div className="mt-4 flex justify-between text-xs"><button disabled={busy || result.page.meta.offset===0} onClick={() => { void run(result.kind,result.mode,result.query,Math.max(0,result.page.meta.offset-50)) }}>Kết quả trước</button><span>Trang {Math.floor(result.page.meta.offset/50)+1}</span><button disabled={busy || result.page.meta.offset+50>=result.page.meta.total} onClick={() => { void run(result.kind,result.mode,result.query,result.page.meta.offset+50) }}>Kết quả sau</button></div>}</section>
    </div>
  </section>
}
