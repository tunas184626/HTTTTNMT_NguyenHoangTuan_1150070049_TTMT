import {useEffect,useMemo,useRef,useState,type FormEvent} from 'react'
import {ArrowUpRight,Check,ChevronLeft,ChevronRight,Copy,FileCode2,FileSearch,FolderPlus,Info,Layers,List,LocateFixed,MapPin,MousePointer2,PanelLeftClose,PanelLeftOpen,RefreshCw,Search,Shapes,TextCursorInput,Waypoints,X} from 'lucide-react'
import type {CadLandFeature,LandCatalogs,LandPage} from '../../types/land'
import type {Geometry} from 'geojson'
import {LandCadMap} from './LandCadMap'
import './land-sources.css'

type Panel='list'|'detail'|null
type Props={
  catalogs:LandCatalogs;spaceId:string;simulated:boolean;page:LandPage<CadLandFeature>|null
  pending:boolean;pageError:string|null;notice:string|null;error:string|null
  selected:CadLandFeature|null;search:string;searchDraft:string;offset:number;opening:boolean
  onSearchDraft:(value:string)=>void;onSearch:(value:string)=>void;onPage:(offset:number)=>void
  onSelect:(id:string)=>void;onMapSelect:(id:string)=>void;onClear:()=>void;onRefresh:()=>void
  onCandidates:()=>void;onDraft:()=>void;onPromote:()=>void;onCreateChange:()=>void;onObject:(id:string)=>void
}
function geometryLabel(feature:CadLandFeature){
  if(/text/i.test(feature.cadEntityType)) return 'Nhãn chữ'
  const type=feature.geometry?.type ?? ''
  return /Point/.test(type) ? 'Điểm' : /LineString/.test(type) ? 'Đường' : /Polygon/.test(type) ? 'Vùng' : 'Hình học'
}
function displayName(feature:CadLandFeature){return feature.name===`${feature.cadLayer} ${feature.sourceKey}` ? feature.sourceKey : feature.name}
function ShapeIcon({feature,size=16}:{feature:CadLandFeature;size?:number}){
  const type=geometryLabel(feature)
  return type==='Nhãn chữ' ? <TextCursorInput size={size}/> : type==='Điểm' ? <MapPin size={size}/> : type==='Đường' ? <Waypoints size={size}/> : <Shapes size={size}/>
}
function firstPoint(geometry:Geometry):number[]|null {
  if(geometry.type==='GeometryCollection') {for(const g of geometry.geometries){const point=firstPoint(g);if(point) return point}return null}
  const walk=(value:unknown):number[]|null=>{if(!Array.isArray(value)) return null;if(typeof value[0]==='number' && typeof value[1]==='number') return [value[0],value[1]];for(const child of value){const point=walk(child);if(point) return point}return null}
  return walk(geometry.coordinates)
}

export default function LandSources(props:Props){
  const {catalogs,spaceId,simulated,page,pending,pageError,notice,error,selected,search,searchDraft,offset,opening,onSearchDraft,onSearch,onPage,onSelect,onMapSelect,onClear,onRefresh,onCandidates,onDraft,onPromote,onCreateChange,onObject}=props
  const [listOpen,setListOpen]=useState(true)
  const [panelChoice,setPanelChoice]=useState<{id:string|null;panel:Panel}|null>(null)
  const [focusRevision,setFocusRevision]=useState(0)
  const [copyState,setCopyState]=useState<{id:string;message:string;error:boolean}|null>(null)
  const detailHeading=useRef<HTMLHeadingElement>(null)
  const sourceRoot=useRef<HTMLElement>(null)
  const selectedId=selected?.id ?? null
  const panel=panelChoice?.id===selectedId ? panelChoice.panel : selected ? 'detail' : null
  function choosePanel(value:Panel){
    setPanelChoice({id:selectedId,panel:value})
    if(value===null && window.matchMedia('(max-width:900px)').matches) requestAnimationFrame(()=>sourceRoot.current?.querySelectorAll<HTMLButtonElement>('.lc-mobile-dock button')[panel==='detail' ? 1 : 0]?.focus({preventScroll:true}))
  }
  function closeDetail(){
    setPanelChoice({id:null,panel:null})
    onClear()
    requestAnimationFrame(()=>{
      const row=Array.from(sourceRoot.current?.querySelectorAll<HTMLButtonElement>('.lc-source-row') ?? []).find(button=>button.dataset.sourceId===selectedId && button.getClientRects().length>0)
      const fallback=sourceRoot.current?.querySelector<HTMLButtonElement>(window.matchMedia('(max-width:900px)').matches ? '.lc-mobile-dock button' : '.lc-desktop-list-toggle')
      ;(row ?? fallback)?.focus({preventScroll:true})
    })
  }
  const mapItems=useMemo(()=>selected ? [{id:selected.id,kind:'features' as const,label:selected.name,geometry:selected.geometry}] : [],[selected])
  const point=selected ? firstPoint(selected.geometry) : null
  useEffect(()=>{if(selectedId && window.matchMedia('(max-width:900px)').matches) detailHeading.current?.focus({preventScroll:true})},[selectedId])
  const total=page?.meta.total ?? 0
  const pages=Math.max(1,Math.ceil(total/50))
  const copy=async()=>{
    if(!selected) return
    try{await navigator.clipboard.writeText(selected.sourceKey);setCopyState({id:selected.id,message:'Đã sao chép mã nguồn',error:false})}
    catch{setCopyState({id:selected.id,message:'Chưa sao chép được. Bạn có thể chọn mã và sao chép thủ công.',error:true})}
  }
  function applySearch(value:string){onSearch(value);setPanelChoice({id:null,panel:'list'})}
  function paginate(value:number){onPage(value);setPanelChoice({id:null,panel:'list'})}
  function submit(event:FormEvent){event.preventDefault();applySearch(searchDraft.trim())}
  function focusSource(){setFocusRevision(v=>v+1);choosePanel(null)}
  const alert=[...new Set([error,pageError].filter(Boolean))].join(' · ')
  return <section ref={sourceRoot} className={`land-sources ${listOpen ? '' : 'is-list-collapsed'} ${selected ? 'has-selection' : ''}`} aria-label="Danh sách, bản vẽ và chi tiết" onKeyDown={event=>{if(event.key==='Escape' && !event.defaultPrevented && !(event.target instanceof Element && event.target.closest('select'))){if(window.matchMedia('(min-width:901px)').matches) closeDetail();else choosePanel(null)}}}>
    <header className="lc-header"><div className="lc-title"><span className="lc-title-icon"><FileCode2 size={21}/></span><div><h2>Nguồn CAD</h2><p>Tra cứu và đối chiếu bản vẽ</p></div></div><div className="lc-header-actions"><button className="lc-icon-button lc-desktop-list-toggle" aria-label={listOpen ? 'Thu gọn danh sách nguồn' : 'Mở danh sách nguồn'} title={listOpen ? 'Thu gọn danh sách' : 'Mở danh sách'} aria-expanded={listOpen} onClick={()=>setListOpen(v=>!v)}>{listOpen ? <PanelLeftClose size={18}/> : <PanelLeftOpen size={18}/>}</button><button className="lc-icon-button" aria-label="Tải lại" title="Tải lại danh sách" disabled={pending || opening} onClick={onRefresh}><RefreshCw size={17} className={pending ? 'animate-spin' : ''}/></button><button className="lc-button primary" onClick={onCandidates}><FileSearch size={16}/><span>Xem ứng viên từ CAD</span></button></div></header>
    {(alert || notice) && <div className={`lc-notice ${alert ? 'is-error' : ''}`} role={alert ? 'alert' : 'status'}><Info size={16}/><span>{alert || notice}</span>{pageError && <button onClick={onRefresh}>Thử lại danh sách</button>}</div>}
    <div className="lc-workspace">
      <aside className={`lc-list-panel ${panel==='list' ? 'is-mobile-open' : ''}`} aria-label="Danh sách nguồn CAD"><div className="lc-panel-heading"><div><List size={16}/><h3>Danh sách nguồn</h3></div><button className="lc-icon-button lc-mobile-close" aria-label="Đóng danh sách nguồn" onClick={()=>choosePanel(null)}><X size={17}/></button></div>
        <form className="lc-search" onSubmit={submit}><Search size={16}/><input aria-label="Tìm kiếm hồ sơ hoặc feature" placeholder="Tìm tên, mã hoặc lớp CAD…" value={searchDraft} onChange={e=>onSearchDraft(e.target.value)}/>{searchDraft && <button type="button" aria-label="Xóa tìm kiếm" title="Xóa tìm kiếm" onClick={()=>{applySearch('')}}><X size={14}/></button>}<button type="submit" aria-label="Tìm" title="Tìm nguồn"><ChevronRight size={17}/></button></form>
        <div className="lc-list-summary"><span>{pending ? 'Đang tải danh sách…' : pageError ? 'Chưa tải được danh sách' : `${total.toLocaleString('vi-VN')} đối tượng nguồn`}</span><span title="Tìm kiếm chỉ lọc danh sách; bản vẽ giữ các lớp đã chọn"><Info size={13}/></span></div>
        <div className="lc-source-list" aria-busy={pending}>{pending ? <div className="lc-list-loading"><RefreshCw size={20} className="animate-spin"/><span>Đang tìm nguồn…</span></div> : pageError ? <div className="lc-list-empty"><Info size={26}/><strong>Danh sách chưa sẵn sàng</strong><span>Thử tải lại để tiếp tục tra cứu.</span></div> : !page?.items.length ? <div className="lc-list-empty"><FileSearch size={29}/><strong>Không tìm thấy nguồn</strong><span>{search ? 'Thử từ khóa ngắn hơn hoặc xóa tìm kiếm.' : 'Kiểm tra bản vẽ và chế độ dữ liệu đang chọn.'}</span>{search && <button onClick={()=>{applySearch('')}}>Xóa tìm kiếm</button>}</div> : page.items.map(feature=><button key={feature.id} data-source-id={feature.id} aria-pressed={selectedId===feature.id} className={`lc-source-row ${selectedId===feature.id ? 'is-selected' : ''}`} onClick={()=>{if(selectedId===feature.id) choosePanel('detail');else onSelect(feature.id)}}><span className={`lc-geometry-icon ${geometryLabel(feature)==='Vùng' ? 'is-area' : ''}`}><ShapeIcon feature={feature}/></span><span className="lc-row-text"><strong title={feature.name}>{displayName(feature)}</strong><span title={feature.cadLayer}>{feature.cadLayer}</span></span><ChevronRight className="lc-row-arrow" size={14}/></button>)}</div>
        <footer className="lc-list-footer"><div><span>{total ? `${(offset+1).toLocaleString('vi-VN')}–${Math.min(offset+50,total).toLocaleString('vi-VN')} / ${total.toLocaleString('vi-VN')}` : '0 kết quả'}</span><span>Trang {Math.floor(offset/50)+1}</span></div><div className="lc-pagination"><button aria-label="Trước" title="Trang trước" disabled={pending || offset===0} onClick={()=>paginate(Math.max(0,offset-50))}><ChevronLeft size={15}/> Trước</button><span>{Math.floor(offset/50)+1} / {pages}</span><button aria-label="Sau" title="Trang sau" disabled={pending || !page || offset+50>=total} onClick={()=>paginate(offset+50)}>Sau <ChevronRight size={15}/></button></div></footer>
      </aside>
      <div className="lc-map-panel"><LandCadMap items={mapItems} selectedId={selectedId} onSelect={()=>choosePanel('detail')} contextScope={{spaceId,simulated}} onCadSelect={onMapSelect} workspaceControls focusRevision={focusRevision}/>{!selected && <div className="lc-map-hint"><MousePointer2 size={13}/><span>Chọn nét vẽ hoặc nguồn để xem chi tiết</span></div>}</div>
      {selected && <aside className={`lc-detail-panel ${panel==='detail' ? 'is-mobile-open' : ''}`} aria-label="Chi tiết nguồn CAD"><div className="lc-panel-heading"><div><FileCode2 size={16}/><h3>Chi tiết nguồn</h3></div><button className="lc-icon-button" aria-label="Đóng chi tiết" title="Đóng chi tiết" onClick={closeDetail}><X size={17}/></button></div><div className="lc-detail-body">
        <div className="lc-source-tags"><span className="lc-source-type"><ShapeIcon feature={selected} size={13}/>{geometryLabel(selected)}</span><span>Nguồn tham chiếu</span></div><h2 ref={detailHeading} tabIndex={-1} className="lc-source-name" aria-label={selected.name}>{displayName(selected)}</h2>
        <button className="lc-focus-button" onClick={focusSource}><LocateFixed size={14}/> Hiện trên bản vẽ<ArrowUpRight size={13}/></button>
        <dl className="lc-source-facts"><div><dt>Nguồn bản vẽ</dt><dd><FileCode2 size={15}/><span>{selected.sourceFilename}</span></dd></div><div><dt>Lớp CAD</dt><dd><Layers size={15}/><span>{selected.cadLayer}</span></dd></div>{selected.sourceText && selected.sourceText!==selected.name && <div><dt>Nội dung nhãn</dt><dd>{selected.sourceText}</dd></div>}</dl>
        <p className="lc-reference-note"><Info size={15}/><span>{/Polygon/.test(selected.geometry.type) ? 'Vùng CAD chưa được xác nhận là ranh giới khu đất.' : /text/i.test(selected.cadEntityType) ? 'Nhãn chữ chỉ là vị trí tham chiếu; cần đối chiếu để xác nhận hồ sơ.' : 'Nguồn CAD cần đối chiếu để xác nhận hồ sơ khu đất.'}</span></p>
        {Boolean(selected.linkedObjects?.length) && <section className="lc-linked-records" aria-label="Hồ sơ liên kết nguồn"><h3>Hồ sơ liên kết <span>{selected.linkedObjects!.length}</span></h3>{selected.linkedObjects!.map(object=><button key={object.id} onClick={()=>onObject(object.id)}><span><small>{object.landCode}</small><strong>{object.name}</strong></span><ArrowUpRight size={15}/></button>)}</section>}
        <details className="lc-provenance" key={selected.id}><summary><FileSearch size={15}/><span>Truy nguồn</span><ChevronRight size={14}/></summary><dl><div><dt>Mã nguồn<button aria-label="Sao chép mã nguồn" title="Sao chép mã nguồn" onClick={()=>{void copy()}}>{copyState?.id===selected.id && !copyState.error ? <Check size={13}/> : <Copy size={13}/>}</button></dt><dd className="lc-code">{selected.sourceKey}</dd></div><div><dt>Định danh</dt><dd className="lc-code">{selected.id}</dd></div><div><dt>File nhập</dt><dd>{selected.inputFilename}</dd></div><div><dt>Kiểu thực thể</dt><dd>{selected.cadEntityType || 'Chưa xác định'} · {selected.cadSpace || '—'}</dd></div><div><dt>{selected.geometry.type==='Point' ? 'Tọa độ gốc' : 'Điểm đầu hình học'} (CAD · SRID 0)</dt><dd className="lc-code">{point ? point.map(n=>n.toLocaleString('vi-VN',{maximumFractionDigits:3})).join(' / ') : 'Chưa có tọa độ'}</dd></div></dl>{copyState?.id===selected.id && <p role={copyState.error ? 'alert' : 'status'} className="lc-copy-result">{copyState.message}</p>}</details>
        {catalogs.permissions.canCreateObject && <details className="lc-source-extra"><summary>Thao tác khác<ChevronRight size={13}/></summary><button aria-label="Ghi nhận hiện trạng" onClick={onCreateChange}><MapPin size={14}/> Ghi nhận theo vị trí CAD</button><p>Phiếu theo vị trí, chưa liên kết hồ sơ khu đất.</p></details>}
      </div><footer className="lc-detail-actions">{catalogs.permissions.canCreateObject && <button className="lc-button primary" aria-label="Lập hồ sơ nháp" disabled={opening} onClick={onDraft}><FolderPlus size={16}/> Lập hồ sơ nháp</button>}{!catalogs.permissions.canCreateObject && <button className="lc-button primary" aria-label="Ghi nhận hiện trạng" disabled={opening} onClick={onCreateChange}><MapPin size={16}/> Ghi nhận hiện trạng</button>}{catalogs.permissions.canPromote && <button className="lc-button secondary" aria-label="Tạo hồ sơ từ feature" title="Tạo hồ sơ và đối chiếu ngay — quản trị viên" disabled={opening} onClick={onPromote}><Check size={15}/> Tạo & đối chiếu</button>}<button className="lc-back-to-map" onClick={()=>choosePanel(null)}>Xem bản vẽ<ChevronRight size={14}/></button></footer></aside>}
      <div className="lc-mobile-dock"><button aria-pressed={panel==='list'} onClick={()=>choosePanel(panel==='list' ? null : 'list')}><List size={17}/> Danh sách{total>0 && <span>{total.toLocaleString('vi-VN')}</span>}</button><button aria-pressed={panel==='detail'} disabled={!selected} onClick={()=>choosePanel(panel==='detail' ? null : 'detail')}><FileCode2 size={17}/> Chi tiết{selected && <i/>}</button></div>
    </div>
  </section>
}
