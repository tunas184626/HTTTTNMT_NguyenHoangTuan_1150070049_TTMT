import { useEffect,useMemo,useRef,useState } from 'react'
import { divIcon,geoJSON,marker,type Layer,type Map as LeafletMap } from 'leaflet'
import { CircleMarker,GeoJSON,MapContainer,ScaleControl,useMap } from 'react-leaflet'
import { ArrowLeft,ArrowUpRight,Building2,Check,ChevronDown,ChevronRight,ClipboardList,Expand,FileText,Info,Layers,List,LoaderCircle,LocateFixed,Map as MapIcon,MapPin,Minimize2,Minus,PanelLeftClose,Plus,RotateCcw,Satellite,Search,SlidersHorizontal,Waves,X,type LucideIcon } from 'lucide-react'
import type { FeatureCollection } from 'geojson'
import { getLandGeographicMap } from '../../services/landService'
import type { LandCatalogs,LandGeographicItem,LandGeographicMap } from '../../types/land'
import { LandBasemap,type LandBasemapMode } from './LandBasemap'
import LandMapViewport from './LandMapViewport'
import './land-geographic.css'

type Group='objects'|'changes'|'facilities'|'water'|'canals'|'boundaries'|'pipelines'
type Pane='results'|'layers'
const groups: Array<{key:Group;label:string;accessibleLabel:string;color:string;Icon:LucideIcon;path:string}>=[
  {key:'objects',label:'Hồ sơ khu đất',accessibleLabel:'Hồ sơ khu đất',color:'#6366f1',Icon:FileText,path:'M7 3h7l4 4v14H7z M14 3v5h5 M10 12h5 M10 16h5'},
  {key:'changes',label:'Phiếu hiện trạng',accessibleLabel:'Phiếu hiện trạng',color:'#e05279',Icon:ClipboardList,path:'M8 5H5v16h14V5h-3 M8 3h8v4H8z M8 12h8 M8 16h5'},
  {key:'facilities',label:'Nhãn công trình / hồ',accessibleLabel:'Nhãn nhà máy / hồ',color:'#d98b29',Icon:Building2,path:'M3 21V5h6v16 M9 11l6-4v14 M15 13l6-4v12H3 M5 8h2 M5 12h2 M12 15h1 M18 16h1'},
  {key:'water',label:'Vùng thủy lợi',accessibleLabel:'Vùng thủy lợi tham chiếu',color:'#0f9da0',Icon:Waves,path:'M2 8q3-4 6 0t6 0t6 0 M2 13q3-4 6 0t6 0t6 0 M2 18q3-4 6 0t6 0t6 0'},
  {key:'canals',label:'Kênh',accessibleLabel:'Kênh tham chiếu',color:'#238fa9',Icon:Waves,path:'M3 7c10-8 6 18 18 10 M3 12c7-7 6 12 18 10'},
  {key:'boundaries',label:'Ranh / vùng CAD',accessibleLabel:'Ranh / vùng CAD tham chiếu',color:'#7d8b9c',Icon:MapIcon,path:'M3 5l6-2 6 3 6-2v16l-6 2-6-3-6 2z M9 3v16 M15 6v16'},
  {key:'pipelines',label:'Tuyến ống',accessibleLabel:'Tuyến ống tham chiếu',color:'#a27d4b',Icon:Layers,path:'M3 5h10v6h8 M3 9h6v6h12 M3 3v8 M21 9v8'},
]
const initialLayers:Record<Group,boolean>={objects:true,changes:true,facilities:true,water:true,canals:true,boundaries:false,pipelines:false}
const emptyItems:LandGeographicItem[]=[]
const statusNames:Record<string,string>={draft:'Nháp',pending_review:'Chờ đối chiếu',source_reviewed:'Đã đối chiếu',archived:'Ngừng theo dõi',new:'Mới ghi nhận',in_progress:'Đang xử lý',resolved:'Đã xử lý'}
function groupOf(item:LandGeographicItem):Group {
  if(item.kind!=='features') return item.kind
  if(['water_plant','raw_water_lake'].includes(item.category)) return 'facilities'
  if(item.category==='irrigation_area') return 'water'
  if(['canal','irrigation_canal'].includes(item.category)) return 'canals'
  return item.category==='pipeline' ? 'pipelines' : 'boundaries'
}
const groupFor=(item:LandGeographicItem)=>{
  const group=groups.find((g)=>g.key===groupOf(item))!
  return item.category==='raw_water_lake' ? {...group,Icon:Waves,path:groups.find((g)=>g.key==='water')!.path} : group
}
const isFeatured=(item:LandGeographicItem)=>item.kind!=='features' || item.category==='water_plant' || (item.category==='raw_water_lake' && /\d+\s*ha/i.test(item.name))
const searchable=(text:string)=>text.toLocaleLowerCase('vi').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d')
function MapCamera({items,home,homeItems,selected,panelOpen,mapRef}:{items:LandGeographicItem[];home:number;homeItems:LandGeographicItem[];selected:LandGeographicItem|null;panelOpen:boolean;mapRef:React.RefObject<LeafletMap|null>}) {
  const map=useMap();const latest=useRef(homeItems)
  useEffect(()=>{latest.current=homeItems},[homeItems])
  useEffect(()=>{mapRef.current=map;return()=>{mapRef.current=null}},[map,mapRef])
  useEffect(()=>{
    const collection:FeatureCollection={type:'FeatureCollection',features:(home ? latest.current : items).map((i)=>({type:'Feature',geometry:i.geometry,properties:{}}))}
    const bounds=geoJSON(collection).getBounds()
    if(bounds.isValid()) {
      const desktop=map.getSize().x>=768
      map.fitBounds(bounds,{paddingTopLeft:desktop ? [360,45] : [35,115],paddingBottomRight:desktop ? [75,55] : [65,95],maxZoom:15,animate:false})
    }
  },[items,home,map])
  useEffect(()=>{
    if(!selected) return
    const bounds=geoJSON(selected.geometry).getBounds();const desktop=map.getSize().x>=768
    if(bounds.isValid()) map.fitBounds(bounds,{paddingTopLeft:desktop ? [panelOpen ? 365 : 35,70] : [30,130],paddingBottomRight:desktop ? [80,70] : [65,Math.min(330,map.getSize().y*0.53)],maxZoom:selected.provenance==='gps' ? 17 : 15,animate:false})
  },[selected,map,panelOpen])
  return null
}
function ObjectActions({item,canCreate,onOpen,onDraft}:{item:LandGeographicItem;canCreate:boolean;onOpen:()=>void;onDraft:()=>void}) {
  const canDraft=item.kind==='features' && canCreate && ['water_plant','raw_water_lake'].includes(item.category)
  return <div className="geo-detail-actions">{canDraft && <button className="geo-primary" onClick={onDraft}>Lập hồ sơ nháp <Plus size={15}/></button>}<button className={canDraft ? 'geo-secondary' : 'geo-primary'} onClick={onOpen}>{item.kind==='features' ? 'Mở nguồn CAD' : item.kind==='objects' ? 'Mở hồ sơ' : 'Mở phiếu hiện trạng'}<ArrowUpRight size={15}/></button></div>
}
function ObjectDetails({item}:{item:LandGeographicItem}) {
  const group=groupFor(item);const Icon=group.Icon
  return <article className="geo-detail" aria-label="Thông tin đối tượng bản đồ">
    <div className="geo-detail-symbol" style={{color:group.color,backgroundColor:group.color+'12'}}><Icon size={24}/></div>
    <span className="geo-eyebrow">{item.category==='raw_water_lake' ? 'Nhãn hồ nước' : item.category==='water_plant' ? 'Nhãn công trình' : group.label}</span>
    <h3>{item.name}</h3>
    <div className="geo-badges"><span className={item.provenance==='gps' ? 'geo-badge gps' : 'geo-badge cad'}>{item.provenance==='gps' ? <Check size={12}/> : <MapPin size={12}/>} {item.provenance==='gps' ? 'GPS đã lưu' : 'CAD tham chiếu'}</span><span className="geo-badge">{statusNames[item.status] ?? item.status}</span></div>
    {(item.address || item.gpsAccuracyM!=null || item.declaredAreaM2!=null) && <dl className="geo-facts">
      {item.address && <div><dt>Địa chỉ</dt><dd>{item.address}</dd></div>}
      {item.gpsAccuracyM!=null && <div><dt>Độ chính xác GPS</dt><dd>±{item.gpsAccuracyM} m</dd></div>}
      {item.declaredAreaM2!=null && <div><dt>Diện tích theo hồ sơ</dt><dd>{item.declaredAreaM2.toLocaleString('vi-VN')} m²</dd></div>}
    </dl>}
    {item.description && <p className="geo-description">{item.description}</p>}
    <details className="geo-source-details"><summary>Thông tin nguồn <ChevronDown size={14}/></summary><dl className="geo-facts"><div><dt>Bản vẽ</dt><dd>{item.spaceName}</dd></div>{item.cadLayer && <div><dt>Lớp CAD</dt><dd>{item.cadLayer}</dd></div>}{item.sourceFilename && <div><dt>File CAD</dt><dd>{item.sourceFilename}</dd></div>}<div><dt>Mã nguồn / hồ sơ</dt><dd>{item.code}</dd></div></dl></details>
    <p className="geo-detail-note"><Info size={14}/><span>{item.provenance==='gps' ? 'Điểm GPS không thể hiện ranh khu đất.' : 'Vị trí từ CAD chưa xác nhận ranh giới thực địa.'}</span></p>
  </article>
}

export default function LandGeographic({catalogs,simulated,onOpen,onDraft,onRegistry}:{catalogs:LandCatalogs;simulated:boolean;onOpen:(kind:LandGeographicItem['kind'],id:string)=>void;onDraft:(id:string)=>void;onRegistry:()=>void}) {
  const [scope,setScope]=useState('');const [revision,setRevision]=useState(0);const [loadedVersion,setLoadedVersion]=useState(0)
  const [data,setData]=useState<LandGeographicMap|null>(null);const [error,setError]=useState('');const [loading,setLoading]=useState(true)
  const [base,setBase]=useState<LandBasemapMode>('satellite');const [layers,setLayers]=useState(initialLayers)
  const [showLabels,setShowLabels]=useState(true)
  const [search,setSearch]=useState('');const [selectedKey,setSelectedKey]=useState<string|null>(null)
  const [opacity,setOpacity]=useState(65);const [home,setHome]=useState(0);const [shown,setShown]=useState(30);const [showAll,setShowAll]=useState(false)
  const [pane,setPane]=useState<Pane>('results');const [panelOpen,setPanelOpen]=useState(()=>window.matchMedia('(min-width:768px)').matches)
  const [isFullscreen,setIsFullscreen]=useState(false)
  const root=useRef<HTMLElement>(null);const mapRef=useRef<LeafletMap|null>(null)
  useEffect(()=>{
    const c=new AbortController()
    getLandGeographicMap(new URLSearchParams({isSimulated:String(simulated),...(scope ? {cadSpaceId:scope} : {})}).toString(),c.signal)
      .then((value)=>{if(!c.signal.aborted){setData(value);setLoadedVersion((v)=>v+1);setLoading(false);setError('')}})
      .catch((e:unknown)=>{if(!c.signal.aborted){setLoading(false);setError(e instanceof Error ? e.message : 'Không tải được bản đồ')}})
    return()=>c.abort()
  },[scope,simulated,revision])
  useEffect(()=>{const changed=()=>setIsFullscreen(document.fullscreenElement===root.current);document.addEventListener('fullscreenchange',changed);return()=>document.removeEventListener('fullscreenchange',changed)},[])
  const all=data?.items ?? emptyItems
  const counts=useMemo(()=>groups.reduce((v,g)=>({...v,[g.key]:all.filter((i)=>groupOf(i)===g.key).length}),{} as Record<Group,number>),[all])
  const visible=useMemo(()=>{
    const query=searchable(search.trim())
    return all.filter((i)=>layers[groupOf(i)] && (!query || searchable([i.name,i.code,i.cadLayer,i.address].filter(Boolean).join(' ')).includes(query)))
  },[all,layers,search])
  const featured=useMemo(()=>visible.filter(isFeatured),[visible])
  const listing=useMemo(()=>[...(search.trim() || showAll ? visible : featured)].sort((a,b)=>(a.kind==='features' ? 1 : 0)-(b.kind==='features' ? 1 : 0)),[visible,featured,search,showAll])
  const selected=visible.find((i)=>`${i.kind}:${i.id}`===selectedKey) ?? null
  const collection=useMemo<FeatureCollection>(()=>({type:'FeatureCollection',features:visible.map((i)=>({type:'Feature',geometry:i.geometry,properties:{...i,geometry:undefined}}))}),[visible])
  const enabledCount=Object.values(layers).filter(Boolean).length
  function select(item:LandGeographicItem){setSelectedKey(`${item.kind}:${item.id}`);setPane('results');setPanelOpen(true)}
  function openPane(next:Pane){setSelectedKey(null);setPane(next);setPanelOpen(true)}
  function resetScope(value:string){setScope(value);setData(null);setLoading(true);setError('');setSelectedKey(null);setShown(30);setHome(0)}
  function changeSearch(value:string){setSearch(value);setShown(30);setSelectedKey(null);setPane('results');setPanelOpen(true)}
  function resetFilters(){setSearch('');setLayers(initialLayers);setShowLabels(true);setOpacity(65);setShowAll(false);setShown(30);setSelectedKey(null)}
  async function fullscreen(){try{if(document.fullscreenElement) await document.exitFullscreen();else await root.current?.requestFullscreen()}catch{setError('Chưa mở được toàn màn hình. Bạn có thể dùng phím F11.')}}
  const reload=()=>{setLoading(true);setError('');setRevision((v)=>v+1)}
  return <section ref={root} className={`land-geographic geo-map ${panelOpen ? 'geo-panel-open' : ''}`} aria-label="Bản đồ địa lý khu đất" onKeyDown={(e)=>{if(e.key==='Escape'){setSelectedKey(null);if(window.matchMedia('(max-width:767px)').matches) setPanelOpen(false)}}}>
    <h2 className="sr-only">Bản đồ khu đất & công trình</h2>
    <div className="geo-canvas" aria-label="Khung bản đồ thực tế">
      <MapContainer center={[10.89,106.42]} zoom={12} minZoom={3} maxZoom={20} zoomControl={false} preferCanvas className="geo-surface">
        <LandBasemap mode={base} showLabels={showLabels}/><LandMapViewport/><ScaleControl position="bottomleft" imperial={false}/>
        {data && <GeoJSON key={`${loadedVersion}:${scope}:${simulated}:${search}:${Object.values(layers).join('')}`} data={collection}
          style={(f)=>{const i=f!.properties as LandGeographicItem;const g=groupFor(i);return {color:i.id===selected?.id ? '#4f46e5' : g.color,weight:i.id===selected?.id ? 4 : i.kind==='features' ? 1.5 : 3,opacity:i.kind==='features' ? opacity/100 : 1,fillOpacity:0.12,dashArray:g.key==='boundaries' ? '6 4' : undefined}}}
          pointToLayer={(f,p)=>{const i=f.properties as LandGeographicItem;const g=groupFor(i);return marker(p,{title:i.name,autoPanOnFocus:false,icon:divIcon({className:'land-geographic-marker',html:`<span class="geo-pin" style="--pin-color:${g.color}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${g.path}"/></svg></span>`,iconSize:[34,40],iconAnchor:[17,38]})})}}
          onEachFeature={(f,layer:Layer)=>{const i=f.properties as LandGeographicItem;const label=document.createElement('span');label.textContent=i.name;layer.bindTooltip(label,{direction:'top',offset:[0,-24],className:'geo-tooltip'});layer.on('click',()=>select(i))}}/>}
        {selected?.geometry.type==='Point' && <CircleMarker center={[selected.geometry.coordinates[1]!,selected.geometry.coordinates[0]!]} radius={24} interactive={false} pathOptions={{color:'#6366f1',weight:2,fillColor:'#6366f1',fillOpacity:0.13}}/>}
        <MapCamera items={all} homeItems={visible} home={home} selected={selected} panelOpen={panelOpen} mapRef={mapRef}/>
      </MapContainer>
    </div>

    <aside className="geo-panel" aria-label="Lớp và thông tin bản đồ">
      <div className="geo-search-card">
        <div className="geo-search-row"><span className="geo-brand-mark"><MapPin size={20}/></span><label className="geo-search-input"><Search size={17}/><input aria-label="Tìm trên bản đồ địa lý" placeholder="Tìm khu đất, công trình…" enterKeyHint="search" value={search} onFocus={()=>{setPane('results');setPanelOpen(true)}} onChange={(e)=>changeSearch(e.target.value)} onKeyDown={(e)=>{if(e.key==='Enter'){e.currentTarget.blur();if(listing.length===1) select(listing[0]!)}}}/></label>{search && <button className="geo-icon-button" aria-label="Xóa tìm bản đồ" onClick={()=>changeSearch('')}><X size={16}/></button>}<button className="geo-icon-button" aria-label="Mở lớp dữ liệu" title="Lớp dữ liệu" onClick={()=>openPane('layers')}><SlidersHorizontal size={18}/></button><button className="geo-icon-button geo-desktop-only" aria-label={panelOpen ? 'Thu gọn bảng bản đồ' : 'Mở danh sách bản đồ'} title={panelOpen ? 'Thu gọn bảng' : 'Mở danh sách'} onClick={()=>setPanelOpen((v)=>!v)}>{panelOpen ? <PanelLeftClose size={17}/> : <List size={17}/>}</button></div>
        <div className="geo-search-footer"><span><i className={simulated ? 'simulated' : ''}/>{simulated ? 'Mô phỏng' : 'Đức Hòa & vùng lân cận'}</span><span>{loading ? 'Đang tải…' : visible.length.toLocaleString('vi-VN')+' đối tượng'}</span></div>
      </div>

      <div className="geo-panel-body" hidden={!panelOpen}>
        <div className="geo-pane-tabs">{(['results','layers'] as const).map((key)=><button key={key} className={pane===key ? 'active' : ''} aria-pressed={pane===key} onClick={()=>openPane(key)}>{key==='results' ? <List size={16}/> : <Layers size={16}/>} {key==='results' ? 'Khám phá' : 'Lớp dữ liệu'}</button>)}<button className="geo-icon-button geo-mobile-only" aria-label="Đóng bảng bản đồ" onClick={()=>setPanelOpen(false)}><ChevronDown size={19}/></button></div>
        <div className="geo-pane-scroll">
          {pane==='layers' ? <div className="geo-layers-pane">
            <label className="geo-field-label">Bản vẽ nguồn<select aria-label="Nguồn bản đồ địa lý" value={scope} onChange={(e)=>resetScope(e.target.value)}><option value="">Tất cả bản vẽ</option>{catalogs.spaces.map((s)=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
            {groups.map((g,index)=><div key={g.key}>{(index===0 || index===2) && <p className="geo-section-label">{index===0 ? 'Hồ sơ & theo dõi' : 'Nguồn CAD tham chiếu'}</p>}<label className={`geo-layer-row ${layers[g.key] ? 'enabled' : ''}`}><span className="geo-layer-symbol" style={{color:g.color,backgroundColor:g.color+'12'}}><g.Icon size={17}/></span><span className="geo-layer-name">{g.label}<small>{counts[g.key].toLocaleString('vi-VN')} đối tượng</small></span><input className="geo-switch" type="checkbox" aria-label={g.accessibleLabel} checked={layers[g.key]} onChange={(e)=>{setLayers((v)=>({...v,[g.key]:e.target.checked}));setSelectedKey(null)}}/></label></div>)}
            {base==='satellite' && <label className="geo-layer-row geo-label-toggle"><span className="geo-layer-symbol"><MapPin size={17}/></span><span className="geo-layer-name">Tên địa danh trên nền</span><input type="checkbox" className="geo-switch" aria-label="Hiện tên địa danh" checked={showLabels} onChange={(e)=>setShowLabels(e.target.checked)}/></label>}<div className="geo-opacity"><label htmlFor="geo-opacity">Độ đậm nét CAD <span>{opacity}%</span></label><input id="geo-opacity" aria-label="Độ đậm nét tham chiếu" type="range" min="15" max="100" value={opacity} onChange={(e)=>setOpacity(Number(e.target.value))}/></div>
            <details className="geo-info"><summary><Info size={14}/> Về dữ liệu tham chiếu <ChevronDown size={13}/></summary><p>CAD chuyển đổi dùng để đối chiếu bối cảnh, chưa xác nhận vị trí hoặc ranh giới thực địa.</p></details>
            <button className="geo-text-button" onClick={resetFilters}><RotateCcw size={14}/> Khôi phục mặc định</button>
          </div> : selected ? <><div className="geo-selection-nav"><button onClick={()=>setSelectedKey(null)}><ArrowLeft size={15}/> Quay lại kết quả</button><button className="geo-icon-button" aria-label="Đóng thông tin đối tượng" onClick={()=>{setSelectedKey(null);if(window.matchMedia('(max-width:767px)').matches) setPanelOpen(false)}}><X size={16}/></button></div><ObjectDetails item={selected}/></> : <div className="geo-results-pane">
            <div className="geo-results-heading"><h3>{search.trim() ? 'Kết quả tìm kiếm' : showAll ? 'Tất cả đối tượng' : 'Hồ sơ & nguồn nổi bật'}</h3><span>{listing.length.toLocaleString('vi-VN')}</span></div>
            {loading ? <div className="geo-skeleton" aria-label="Đang tải danh sách">{[1,2,3,4].map((i)=><div key={i}><span/><p/><i/></div>)}</div> : !listing.length ? <div className="geo-list-empty"><Search size={25}/><p>{search ? 'Không tìm thấy kết quả.' : visible.length ? 'Các lớp tuyến / vùng đang hiện trên bản đồ.' : 'Chưa có đối tượng trong lựa chọn này.'}</p><button className="geo-text-button" onClick={()=>visible.length ? setShowAll(true) : openPane('layers')}>{visible.length ? 'Xem tất cả đối tượng' : 'Điều chỉnh lớp dữ liệu'}</button></div> : <ul className="geo-result-list">{listing.slice(0,shown).map((item)=>{const g=groupFor(item);const Icon=g.Icon;return <li key={`${item.kind}:${item.id}`}><button className="geo-result-row" onClick={()=>select(item)}><span className="geo-result-symbol" style={{color:g.color,backgroundColor:g.color+'10'}}><Icon size={18}/></span><span className="geo-result-copy"><strong>{item.name}</strong><small>{item.kind==='features' ? item.category==='water_plant' ? 'Nhãn công trình' : groupOf(item)==='facilities' ? 'Nhãn hồ nước' : g.label : statusNames[item.status] ?? item.status}</small></span><ChevronRight size={15}/></button></li>})}</ul>}
            {listing.length>shown && <button className="geo-list-more" onClick={()=>setShown((v)=>v+30)}>Xem thêm đối tượng <ChevronDown size={14}/></button>}
            {!search.trim() && !showAll && visible.length>featured.length && <button className="geo-show-all" onClick={()=>setShowAll(true)}>Xem tất cả {visible.length.toLocaleString('vi-VN')} đối tượng <ArrowUpRight size={14}/></button>}
            {data?.meta.unplacedRecords ? <button className="geo-unplaced" onClick={onRegistry}><Info size={15}/><span>{data.meta.unplacedRecords} hồ sơ / phiếu chưa có vị trí địa lý</span><ChevronRight size={14}/></button> : null}
            {data?.meta.truncated && <p className="geo-truncated">Chọn một bản vẽ ở Lớp dữ liệu để xem đầy đủ hơn.</p>}
          </div>}
        </div>
        {selected && pane==='results' ? <ObjectActions item={selected} canCreate={catalogs.permissions.canCreateObject} onOpen={()=>onOpen(selected.kind,selected.id)} onDraft={()=>onDraft(selected.id)}/> : <div className="geo-panel-footer"><span><span className="geo-dot"/> {simulated ? 'Dữ liệu mô phỏng' : 'CAD tham chiếu · GPS lưu riêng'}</span><button className="geo-icon-button" aria-label="Tải lại bản đồ" title="Tải lại dữ liệu" onClick={reload} disabled={loading}><RotateCcw size={14}/></button></div>}
      </div>
    </aside>

    <div className="geo-tools" role="group" aria-label="Điều khiển bản đồ"><div className="geo-zoom"><button aria-label="Phóng to bản đồ" title="Phóng to" onClick={()=>mapRef.current?.zoomIn()}><Plus size={20}/></button><button aria-label="Thu nhỏ bản đồ" title="Thu nhỏ" onClick={()=>mapRef.current?.zoomOut()}><Minus size={20}/></button></div><button className="geo-tool" aria-label="Xem toàn vùng" title="Xem toàn vùng" onClick={()=>{setSelectedKey(null);setHome((v)=>v+1)}}><LocateFixed size={19}/></button><button className="geo-tool" aria-label="Toàn màn hình bản đồ" title={isFullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình'} onClick={()=>{void fullscreen()}}>{isFullscreen ? <Minimize2 size={18}/> : <Expand size={18}/>}</button></div>
    <div className="geo-basemap" role="group" aria-label="Nền bản đồ">{([['street','Đường phố',MapIcon],['satellite','Vệ tinh',Satellite]] as const).map(([key,label,Icon])=><button key={key} className={base===key ? 'active' : ''} aria-pressed={base===key} onClick={()=>setBase(key)}><Icon size={16}/>{label}</button>)}</div>
    {!panelOpen && <div className="geo-mobile-dock"><button onClick={()=>openPane('results')}><List size={17}/> Khám phá <span>{listing.length.toLocaleString('vi-VN')}</span></button><button onClick={()=>openPane('layers')}><Layers size={17}/> Lớp dữ liệu <span>{enabledCount}</span></button></div>}
    {loading && <div className="geo-loading" role="status"><LoaderCircle size={15} className="animate-spin"/> Đang tải bản đồ…</div>}
    {!loading && !visible.length && <div className="geo-state-wrap"><div className="geo-state-card" aria-label="Trạng thái bản đồ"><span className="geo-empty-symbol"><MapPin size={25}/></span><h3>{!data ? 'Chưa tải được bản đồ' : data.items.length ? 'Không có kết quả phù hợp' : 'Chưa có vị trí địa lý'}</h3><p>{!data ? error || 'Kiểm tra kết nối và thử lại.' : data.items.length ? 'Thử xóa từ khóa hoặc bật lại lớp dữ liệu.' : data.meta.unplacedRecords ? 'Hồ sơ chưa có GPS vẫn có trong danh mục. Bổ sung GPS để xem trên nền địa lý.' : 'Chọn bản vẽ khác hoặc mở danh mục hồ sơ.'}</p>{!data ? <button className="geo-primary" onClick={reload}>Thử lại</button> : data.items.length ? <button className="geo-primary" onClick={()=>{setSearch('');setLayers(Object.fromEntries(groups.map((g)=>[g.key,true])) as Record<Group,boolean>)}}>Hiện tất cả lớp và xóa tìm kiếm</button> : <button className="geo-primary" onClick={onRegistry}>{simulated ? 'Xem hồ sơ mô phỏng' : 'Mở danh mục hồ sơ'}</button>}</div></div>}
    {error && data && <div className="geo-error" role="alert"><Info size={16}/><span>{error}</span><button aria-label="Đóng thông báo bản đồ" onClick={()=>setError('')}><X size={14}/></button></div>}
  </section>
}
