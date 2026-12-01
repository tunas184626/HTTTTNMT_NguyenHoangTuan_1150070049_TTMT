import {useEffect,useId,useMemo,useState,type FormEvent} from 'react'
import {Area,AreaChart,CartesianGrid,ResponsiveContainer,Tooltip,XAxis,YAxis} from 'recharts'
import {Activity,ArrowUpRight,BarChart3,CalendarDays,CheckCircle2,ChevronDown,ChevronLeft,ChevronRight,ClipboardList,Clock3,Database,Download,FolderOpen,Inbox,Info,Layers,MapPin,Printer,RefreshCw,Search,ShieldCheck,SlidersHorizontal,Users,X} from 'lucide-react'
import {downloadLandCsv,getLandReport,getLandSummary} from '../../services/landService'
import type {LandCatalogs,LandPage,LandReportRow,LandSummary} from '../../types/land'
import './land-analytics.css'

type Filters={from:string;to:string;search:string;status:string;changeType:string;priority:string}
type Preset='month'|'week'|'thirty'|'all'
const statusNames:Record<string,string>={new:'Mới ghi nhận',in_progress:'Đang xử lý',resolved:'Đã xử lý'}
const priorityNames:Record<string,string>={low:'Thấp',medium:'Trung bình',high:'Cao'}
const statuses=[{code:'new',label:'Mới ghi nhận',color:'#94a3b8'},{code:'in_progress',label:'Đang xử lý',color:'#6479e8'},{code:'resolved',label:'Đã xử lý',color:'#38ad96'}]
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Ho_Chi_Minh'}).format(new Date())
const number=(value:number)=>value.toLocaleString('vi-VN')
const dateOnly=(value:string)=>value ? value.split('-').reverse().join('/') : ''
const dateTime=(value:string)=>new Date(value).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'})
function rangeFor(preset:Preset) {
  const to=today()
  if(preset==='all') return {from:'',to:''}
  if(preset==='month') return {from:to.slice(0,7)+'-01',to}
  const from=new Date(to+'T12:00:00Z');from.setUTCDate(from.getUTCDate()-(preset==='week' ? 6 : 29))
  return {from:from.toISOString().slice(0,10),to}
}
const initialFilters=():Filters=>({...rangeFor('month'),search:'',status:'',changeType:'',priority:''})
function duration(hours:number|null) {
  if(hours===null) return '—'
  if(hours>0 && hours<1/60) return '<1 phút'
  return hours<1 ? `${hours*60===0 ? 0 : (hours*60).toLocaleString('vi-VN',{maximumFractionDigits:1})} phút` : `${hours.toLocaleString('vi-VN',{maximumFractionDigits:1})} giờ`
}
function periodLabel(filters:Filters) {
  return filters.from && filters.to ? `${dateOnly(filters.from)} – ${dateOnly(filters.to)}` : filters.from ? `Từ ${dateOnly(filters.from)}` : filters.to ? `Đến ${dateOnly(filters.to)}` : 'Toàn bộ thời gian'
}
function dailySeries(daily:LandSummary['daily'],from:string,to:string) {
  if(!daily.length) return []
  const first=from || daily[0]!.day;const last=to || daily[daily.length-1]!.day
  const start=Date.parse(first+'T12:00:00Z');const end=Date.parse(last+'T12:00:00Z');const days=Math.round((end-start)/86400000)
  // Short periods include genuine zero-count days, rather than connecting two
  // non-zero days as if no days existed between them. Bound allocation for long ranges.
  if(!Number.isFinite(days) || days<0 || days>92) return daily
  const counts=new Map(daily.map((d)=>[d.day,d.count]))
  return Array.from({length:days+1},(_,i)=>{const day=new Date(start+i*86400000).toISOString().slice(0,10);return {day,count:counts.get(day) ?? 0}})
}
function StatusBadge({status}:{status:string}) {return <span className={`la-status ${status}`}><i/>{statusNames[status] ?? status}</span>}

export default function LandAnalytics({catalogs,spaceId,simulated,onOpen}:{catalogs:LandCatalogs;spaceId:string;simulated:boolean;onOpen:(id:string)=>void}) {
  const [filters,setFilters]=useState<Filters>(initialFilters)
  const [draft,setDraft]=useState<Filters>(initialFilters)
  const [searchText,setSearchText]=useState('');const [filtersOpen,setFiltersOpen]=useState(false)
  const [offset,setOffset]=useState(0);const [revision,setRevision]=useState(0);const [chart,setChart]=useState<'daily'|'types'>('daily')
  const [summaryState,setSummary]=useState<{key:string;value:LandSummary}|null>(null)
  const [detailState,setDetail]=useState<{key:string;value:LandPage<LandReportRow>}|null>(null)
  const [summaryFailure,setSummaryFailure]=useState<{key:string;message:string}|null>(null)
  const [detailFailure,setDetailFailure]=useState<{key:string;message:string}|null>(null)
  const [validation,setValidation]=useState('');const [exportError,setExportError]=useState('');const [downloading,setDownloading]=useState(false)
  const gradient='land-report-'+useId().replace(/:/g,'')
  const params=new URLSearchParams({cadSpaceId:spaceId,isSimulated:String(simulated)})
  for(const [key,value] of Object.entries(filters)) if(value) params.set(key,value)
  const query=params.toString();const key=query+'|'+revision;const detailKey=key+'|'+offset
  useEffect(()=>{
    const controller=new AbortController()
    getLandSummary(query,controller.signal).then((value)=>{if(!controller.signal.aborted){setSummary({key,value});setSummaryFailure(null)}})
      .catch((e:unknown)=>{if(!controller.signal.aborted) setSummaryFailure({key,message:e instanceof Error ? e.message : 'Không tải được thống kê'})})
    return()=>controller.abort()
  },[query,key])
  useEffect(()=>{
    const controller=new AbortController()
    getLandReport(`${query}&limit=20&offset=${offset}`,controller.signal).then((value)=>{
      if(controller.signal.aborted) return
      if(offset>0 && offset>=value.meta.total){setOffset(Math.max(0,Math.floor((value.meta.total-1)/20)*20));return}
      setDetail({key:detailKey,value});setDetailFailure(null)
    }).catch((e:unknown)=>{if(!controller.signal.aborted) setDetailFailure({key:detailKey,message:e instanceof Error ? e.message : 'Không tải được sổ chi tiết'})})
    return()=>controller.abort()
  },[query,offset,detailKey])
  const summary=summaryState?.key===key ? summaryState.value : null
  const detail=detailState?.key===detailKey ? detailState.value : null
  const summaryError=summaryFailure?.key===key ? summaryFailure.message : ''
  const detailError=detailFailure?.key===detailKey ? detailFailure.message : ''
  const summaryLoading=!summary && !summaryError;const detailLoading=!detail && !detailError
  const series=useMemo(()=>dailySeries(summary?.daily ?? [],filters.from,filters.to),[summary?.daily,filters.from,filters.to])
  const types=useMemo(()=>[...(summary?.byType ?? [])].sort((a,b)=>b.count-a.count),[summary?.byType])
  const maxType=Math.max(1,...types.map((t)=>t.count))
  const completed=summary && summary.changes.total>0 ? summary.changes.resolved/summary.changes.total*100 : null
  const spaceName=catalogs.spaces.find((s)=>s.id===spaceId)?.name ?? 'Bản vẽ đang chọn'
  const advancedCount=[filters.status,filters.changeType,filters.priority,filters.search].filter(Boolean).length
  const errors=[...new Set([validation,exportError,summaryError,detailError].filter(Boolean))]
  const typeLabel=(code:string)=>catalogs.changeTypes.find((t)=>t.code===code)?.label ?? code
  function commit(next:Filters) {
    if(next.from && next.to && next.from>next.to){setValidation('Từ ngày phải trước hoặc bằng Đến ngày.');return false}
    setFilters(next);setDraft(next);setSearchText(next.search);setOffset(0);setValidation('');setExportError('');setFiltersOpen(false);return true
  }
  function apply(event:FormEvent<HTMLFormElement>){event.preventDefault();commit({...draft,search:searchText.trim()})}
  function applyPreset(preset:Preset){commit({...filters,...rangeFor(preset)})}
  function openFilters(){setDraft(filters);setValidation('');setFiltersOpen((value)=>!value)}
  function removeFilter(field:'status'|'changeType'|'priority'|'search'){commit({...filters,[field]:''})}
  function refresh(){setExportError('');setRevision((value)=>value+1)}
  async function download(){setDownloading(true);setExportError('');try{await downloadLandCsv(query)}catch(e){setExportError(e instanceof Error ? e.message : 'Không tải được CSV')}finally{setDownloading(false)}}
  const metrics=[
    {id:'objects',label:'Hồ sơ khu đất',value:summary ? number(summary.objects.total) : '—',note:summary ? `${number(summary.objects.reviewed)} đã đối chiếu nguồn` : 'Toàn bộ bản vẽ',Icon:FolderOpen,tone:'indigo',scope:'Toàn bản vẽ'},
    {id:'changes',label:'Phiếu trong kỳ',value:summary ? number(summary.changes.total) : '—',note:summary ? `${number(summary.changes.new)} mới ghi nhận` : 'Theo kỳ đã chọn',Icon:ClipboardList,tone:'teal',scope:''},
    {id:'unassigned',label:'Chưa phân công',value:summary ? number(summary.changes.unassigned) : '—',note:'Phiếu cần người phụ trách',Icon:Users,tone:'amber',scope:''},
    {id:'completed',label:'Tỷ lệ hoàn tất',value:completed===null ? '—' : completed.toLocaleString('vi-VN',{maximumFractionDigits:1})+'%',note:summary?.changes.total ? `${number(summary.changes.resolved)} / ${number(summary.changes.total)} phiếu` : 'Theo phiếu trong kỳ',Icon:CheckCircle2,tone:'violet',scope:''},
  ]
  const pageCount=detail ? Math.max(1,Math.ceil(detail.meta.total/20)) : 1
  return <section className="land-analytics analytics-page" aria-label="Tổng quan và báo cáo đất đai"><div className="la-shell">
    <header className="la-header"><div><span className="la-eyebrow"><Activity size={13}/> THEO DÕI & THỐNG KÊ</span><h2>Tổng quan & báo cáo</h2><p>{summary ? `Cập nhật ${dateTime(summary.generatedAt)}` : 'Theo dõi hồ sơ và tiến độ xử lý'}</p></div><div className="la-actions land-report-controls"><button className="la-icon-button" aria-label="Làm mới số liệu" title="Làm mới số liệu" disabled={summaryLoading || detailLoading} onClick={refresh}><RefreshCw size={17} className={summaryLoading ? 'animate-spin' : ''}/></button><button className="la-button secondary" aria-label="In / lưu PDF" title="In báo cáo và trang chi tiết đang xem" disabled={!summary || !detail} onClick={()=>window.print()}><Printer size={16}/><span>In báo cáo</span></button><button className="la-button primary" aria-label="Tải CSV đầy đủ" title="Tải toàn bộ kết quả theo bộ lọc" disabled={downloading || !summary} onClick={()=>{void download()}}>{downloading ? <RefreshCw size={15} className="animate-spin"/> : <Download size={16}/>}<span>{downloading ? 'Đang xuất…' : 'Xuất CSV'}</span></button></div></header>

    <div className="la-filterbar land-report-controls"><div className="la-presets" role="group" aria-label="Khoảng thời gian báo cáo">{([['month','Tháng này'],['week','7 ngày'],['thirty','30 ngày'],['all','Tất cả']] as const).map(([preset,label])=>{const range=rangeFor(preset);return <button key={preset} aria-pressed={filters.from===range.from && filters.to===range.to} onClick={()=>applyPreset(preset)}>{label}</button>})}</div><div className="la-filter-tools"><button className="la-date-button" aria-label="Chọn kỳ báo cáo" aria-expanded={filtersOpen} onClick={openFilters}><CalendarDays size={15}/><span>{periodLabel(filters)}</span><ChevronDown size={13}/></button><button className={`la-filter-button ${advancedCount ? 'has-filters' : ''}`} aria-label="Bộ lọc báo cáo" aria-controls="land-report-filter-panel" aria-expanded={filtersOpen} onClick={openFilters}><SlidersHorizontal size={15}/> Bộ lọc {advancedCount>0 && <b>{advancedCount}</b>}</button></div></div>

    {filtersOpen && <form id="land-report-filter-panel" className="la-filter-panel land-report-controls" onSubmit={apply}><div className="la-filter-fields"><label>Từ ngày<input type="date" name="from" aria-label="Từ ngày báo cáo" value={draft.from} aria-invalid={Boolean(validation)} onChange={(e)=>setDraft((old)=>({...old,from:e.target.value}))}/></label><label>Đến ngày<input type="date" name="to" aria-label="Đến ngày báo cáo" value={draft.to} aria-invalid={Boolean(validation)} onChange={(e)=>setDraft((old)=>({...old,to:e.target.value}))}/></label><label>Trạng thái<select name="status" aria-label="Trạng thái báo cáo" value={draft.status} onChange={(e)=>setDraft((old)=>({...old,status:e.target.value}))}><option value="">Tất cả trạng thái</option>{statuses.map((s)=><option key={s.code} value={s.code}>{s.label}</option>)}</select></label><label>Loại ghi nhận<select name="changeType" aria-label="Loại ghi nhận báo cáo" value={draft.changeType} onChange={(e)=>setDraft((old)=>({...old,changeType:e.target.value}))}><option value="">Tất cả loại</option>{catalogs.changeTypes.map((t)=><option key={t.code} value={t.code}>{t.label}</option>)}</select></label><label>Ưu tiên<select name="priority" aria-label="Ưu tiên báo cáo" value={draft.priority} onChange={(e)=>setDraft((old)=>({...old,priority:e.target.value}))}><option value="">Tất cả ưu tiên</option>{Object.entries(priorityNames).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label></div><div className="la-filter-footer"><span>Áp dụng để cập nhật số liệu và danh sách.</span><div><button className="la-text-button" type="button" onClick={()=>commit(initialFilters())}>Đặt lại</button><button className="la-button secondary" type="button" onClick={()=>{setDraft(filters);setValidation('');setFiltersOpen(false)}}>Đóng</button><button className="la-button primary" type="submit">Áp dụng bộ lọc</button></div></div></form>}

    {advancedCount>0 && <div className="la-filter-chips land-report-controls">{filters.status && <button onClick={()=>removeFilter('status')}>{statusNames[filters.status]}<X size={12}/></button>}{filters.changeType && <button onClick={()=>removeFilter('changeType')}>{typeLabel(filters.changeType)}<X size={12}/></button>}{filters.priority && <button onClick={()=>removeFilter('priority')}>Ưu tiên {priorityNames[filters.priority]}<X size={12}/></button>}{filters.search && <button onClick={()=>removeFilter('search')}>“{filters.search}”<X size={12}/></button>}<button className="clear" onClick={()=>commit({...filters,search:'',status:'',priority:'',changeType:''})}>Bỏ bộ lọc</button></div>}
    {errors.length>0 && <div className="la-error land-report-controls" role="alert"><Info size={16}/><span>{errors.join(' · ')}</span>{(summaryError || detailError) && <button onClick={refresh}>Thử lại báo cáo</button>}</div>}
    {!summary && <p role="status" className="la-loading-note">{summaryError ? 'Chưa có số liệu tổng hợp. Bạn có thể thử tải lại.' : 'Đang tổng hợp dữ liệu từ máy chủ…'}</p>}

    <div className="land-print-report">
      <div className="la-print-scope"><strong>{spaceName} · {simulated ? 'Dữ liệu mô phỏng' : 'Dữ liệu theo nguồn'}</strong><span>Kỳ ghi nhận: {periodLabel(filters)} · Giờ Việt Nam</span><span>{[filters.status && statusNames[filters.status],filters.changeType && typeLabel(filters.changeType),filters.priority && 'Ưu tiên '+priorityNames[filters.priority],filters.search && 'Từ khóa: '+filters.search].filter(Boolean).join(' · ') || 'Tất cả phiếu theo kỳ ghi nhận'}</span></div>
      <div className={`la-metrics ${summaryLoading ? 'is-loading' : ''}`}>{metrics.map(({id,label,value,note,Icon,tone,scope})=><article className="la-metric" key={id} aria-label={label}><div className="la-metric-top"><span className={`la-metric-icon ${tone}`}><Icon size={19}/></span>{scope && <span className="la-scope-tag">{scope}</span>}</div><span className="la-metric-label">{label}</span><strong className="la-metric-value">{value}</strong><span className="la-metric-note">{note}</span></article>)}</div>

      <div className="la-charts"><section className="la-card la-main-chart" aria-label="Biểu đồ phiếu"><div className="la-card-heading"><div><h3>{chart==='daily' ? 'Ghi nhận theo ngày' : 'Loại ghi nhận'}</h3><p>{summary ? number(summary.changes.total)+' phiếu trong kỳ' : 'Số phiếu theo bộ lọc'}</p></div><div className="la-chart-tabs land-report-controls" role="group" aria-label="Cách xem biểu đồ"><button aria-pressed={chart==='daily'} title="Theo ngày" aria-label="Biểu đồ theo ngày" onClick={()=>setChart('daily')}><Activity size={16}/></button><button aria-pressed={chart==='types'} title="Theo loại ghi nhận" aria-label="Biểu đồ theo loại" onClick={()=>setChart('types')}><BarChart3 size={16}/></button></div></div><div className="la-chart-body">{!summary ? <div className="la-chart-placeholder">{summaryError ? <Info size={26}/> : <div className="la-chart-skeleton"/>}</div> : !summary.changes.total ? <div className="la-chart-empty"><BarChart3 size={27}/><strong>Chưa có phiếu trong kỳ</strong><span>Thử mở rộng khoảng ngày hoặc bỏ bộ lọc.</span></div> : chart==='daily' ? <ResponsiveContainer width="100%" height={225} minWidth={0} initialDimension={{width:640,height:225}}><AreaChart data={series} margin={{top:16,right:13,left:0,bottom:0}}><defs><linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#6e83ee" stopOpacity={0.25}/><stop offset="100%" stopColor="#6e83ee" stopOpacity={0.015}/></linearGradient></defs><CartesianGrid vertical={false} stroke="#eef1f7" strokeDasharray="4 4"/><XAxis dataKey="day" axisLine={false} tickLine={false} minTickGap={30} tickMargin={12} tick={{fill:'#8391a7',fontSize:10}} tickFormatter={(value:string)=>dateOnly(value).slice(0,5)}/><YAxis allowDecimals={false} axisLine={false} tickLine={false} width={28} tick={{fill:'#8391a7',fontSize:10}}/><Tooltip labelFormatter={(value)=>dateOnly(String(value))} formatter={(value)=>[value,'Số phiếu']} contentStyle={{border:'1px solid #edf0f6',borderRadius:10,fontSize:12,boxShadow:'0 5px 20px #18274212'}}/><Area type="monotone" dataKey="count" name="Số phiếu" stroke="#687de7" strokeWidth={2.5} fill={`url(#${gradient})`} dot={series.length===1 ? {r:4,fill:'#687de7'} : false} activeDot={{r:4}} isAnimationActive={false}/></AreaChart></ResponsiveContainer> : <div className="la-type-bars">{types.map((t)=><div key={t.code}><div><span title={t.label}>{t.label}</span><b>{number(t.count)}</b></div><div className="la-type-track"><i style={{width:(t.count/maxType*100)+'%'}}/></div></div>)}</div>}</div></section>

      <section className="la-card la-progress" aria-label="Tiến độ xử lý"><div className="la-card-heading"><div><h3>Tiến độ xử lý</h3><p>Phiếu trong kỳ ghi nhận</p></div><span className="la-small-icon"><Layers size={17}/></span></div><div className="la-progress-body"><div className="la-stacked-bar">{summary?.changes.total ? statuses.map((s)=><span key={s.code} title={`${s.label}: ${summary.byStatus.find((v)=>v.code===s.code)?.count ?? 0}`} style={{width:((summary.byStatus.find((v)=>v.code===s.code)?.count ?? 0)/summary.changes.total*100)+'%',background:s.color}}/>) : <span className="empty"/>}</div><ul className="la-status-list">{statuses.map((s)=><li key={s.code}><span><i style={{background:s.color}}/>{s.label}</span><b>{summary ? number(summary.byStatus.find((value)=>value.code===s.code)?.count ?? 0) : '—'}</b></li>)}</ul><div className="la-duration"><span><Clock3 size={16}/> Thời gian xử lý TB</span><strong>{duration(summary?.changes.meanResolutionHours ?? null)}</strong><small>{summary?.changes.resolutionSamples ? `${number(summary.changes.resolutionSamples)} mẫu hoàn tất hợp lệ` : 'Chưa có mẫu hoàn tất'}</small></div><div className="la-priority-summary"><span>Ưu tiên trong kỳ</span><div>{(['high','medium','low'] as const).map((code)=><span className={`la-priority ${code}`} key={code}>{priorityNames[code]} <b>{summary ? number(summary.byPriority.find((v)=>v.code===code)?.count ?? 0) : '—'}</b></span>)}</div></div>{Boolean(summary?.changes.resolvedMissingTiming) && <p className="la-sample-note">{summary!.changes.resolvedMissingTiming} phiếu thiếu/sai mốc thời gian được loại khỏi trung bình.</p>}</div></section></div>

      <section className="la-card la-quality" aria-label="Chất lượng dữ liệu"><div className="la-quality-heading"><div><ShieldCheck size={17}/><h3>Chất lượng hồ sơ</h3></div><span>Toàn bộ bản vẽ</span></div><div className="la-quality-grid">{[
        {label:'Chờ đối chiếu',value:summary ? number(summary.objects.pending) : '—',Icon:ClipboardList,tone:'amber'},
        {label:'Hồ sơ có GPS',value:summary ? `${number(summary.objects.withGps)} / ${number(summary.objects.total)}` : '—',Icon:MapPin,tone:'teal'},
        {label:'Chưa có ranh giới',value:summary ? number(summary.objects.withoutBoundary) : '—',Icon:Layers,tone:'indigo'},
        {label:'Nguồn cách ly',value:summary ? number(summary.sources.quarantined) : '—',Icon:Database,tone:'slate'},
      ].map(({label,value,Icon,tone})=><div key={label}><span className={`la-quality-icon ${tone}`}><Icon size={17}/></span><span><small>{label}</small><strong>{value}</strong></span></div>)}</div><details className="la-source-quality"><summary><Info size={13}/><span>Chi tiết nguồn & phạm vi thống kê</span><ChevronDown size={13}/></summary><div><p>Hồ sơ và CAD tính toàn bộ bản vẽ; kỳ ngày và bộ lọc chỉ áp dụng cho phiếu.</p><dl><div><dt>Nguồn CAD</dt><dd>{summary ? number(summary.sources.total) : '—'}</dd></div><div><dt>Geometry được chấp nhận</dt><dd>{summary ? number(summary.sources.accepted) : '—'}</dd></div><div><dt>Nguồn loại khỏi nghiệp vụ</dt><dd>{summary ? number(summary.sources.excluded) : '—'}</dd></div><div><dt>Hồ sơ thiếu liên kết nguồn</dt><dd>{summary ? number(summary.objects.withoutSource) : '—'}</dd></div><div><dt>Phiếu có GPS trong kỳ</dt><dd>{summary ? `${number(summary.changes.withGps)} / ${number(summary.changes.total)}` : '—'}</dd></div></dl></div></details></section>

      <section className="la-card la-ledger" aria-label="Sổ chi tiết hiện trạng"><div className="la-ledger-header"><div><h3>Danh sách phiếu</h3><span>{detail ? number(detail.meta.total)+' kết quả' : detailError ? 'Chưa tải được danh sách' : 'Đang tải danh sách…'}</span></div><form className="la-search land-report-controls" onSubmit={(event)=>{event.preventDefault();commit({...(filtersOpen ? draft : filters),search:searchText.trim()})}}><Search size={16}/><input name="search" aria-label="Tìm trong phiếu báo cáo" placeholder="Tìm mã hoặc tiêu đề phiếu…" value={searchText} onChange={(e)=>setSearchText(e.target.value)}/>{searchText && <button type="button" aria-label="Xóa từ khóa báo cáo" onClick={()=>commit({...filters,search:''})}><X size={14}/></button>}<button type="submit" aria-label="Tìm trong báo cáo" title="Tìm phiếu"><ChevronRight size={16}/></button></form></div>
        {detailLoading ? <div className="la-ledger-loading"><RefreshCw size={17} className="animate-spin"/> Đang tải phiếu…</div> : detailError ? <div className="la-ledger-loading"><Info size={18}/> Chưa có danh sách để hiển thị.</div> : !detail?.items.length ? <div className="la-ledger-empty"><span><Inbox size={26}/></span><strong>Chưa có phiếu phù hợp</strong><p>Đổi kỳ ghi nhận hoặc bỏ bớt điều kiện lọc.</p><button className="la-text-button land-report-controls" onClick={()=>commit({from:'',to:'',search:'',status:'',changeType:'',priority:''})}>Xóa bộ lọc và xem tất cả</button></div> : <>
        <div className="la-table-wrap"><table><thead><tr>{['Phiếu ghi nhận','Loại ghi nhận','Trạng thái / ưu tiên','Hồ sơ / phụ trách','Ghi nhận','GPS'].map((name)=><th key={name}>{name}</th>)}</tr></thead><tbody>{detail.items.map((r)=><tr key={r.id}><td><button className="la-record-link land-report-controls" onClick={()=>onOpen(r.id)}><strong>{r.changeCode}</strong><span>{r.title}</span><ArrowUpRight size={14}/></button><span className="la-print-record"><b>{r.changeCode}</b><br/>{r.title}</span></td><td className="la-type-cell">{typeLabel(r.changeType)}</td><td><StatusBadge status={r.status}/><span className={`la-row-priority ${r.priority}`}>{priorityNames[r.priority]}</span></td><td><strong className="la-land-code">{r.landCode ?? 'Chưa liên kết'}</strong><span className="la-assignee">{r.assigneeName ?? 'Chưa phân công'}</span></td><td className="la-date-cell">{dateTime(r.observedAt)}</td><td>{r.longitude===null ? <span className="la-no-gps">Chưa có</span> : <span className="la-gps"><MapPin size={12}/> ±{r.gpsAccuracyM} m</span>}</td></tr>)}</tbody></table></div>
        <div className="la-mobile-records">{detail.items.map((r)=><article key={r.id}><button className="la-mobile-record-title" onClick={()=>onOpen(r.id)}><span><small>{r.changeCode}</small><strong>{r.title}</strong></span><ArrowUpRight size={17}/></button><div className="la-mobile-badges"><StatusBadge status={r.status}/><span className={`la-priority ${r.priority}`}>{priorityNames[r.priority]}</span></div><div className="la-mobile-meta"><span>{r.landCode ?? 'Chưa liên kết'} · {r.assigneeName ?? 'Chưa phân công'}</span><span>{dateTime(r.observedAt)}</span></div></article>)}</div></>}
        <footer className="la-ledger-footer"><p>CSV: toàn bộ kết quả · Bản in: trang chi tiết đang xem</p><div className="la-pagination"><span>{detail?.meta.total ? `${number(offset+1)}–${number(Math.min(offset+20,detail.meta.total))} / ${number(detail.meta.total)}` : '0 kết quả'}</span><div className="land-report-controls"><button aria-label="Trang trước" title="Trang trước" disabled={detailLoading || offset===0} onClick={()=>setOffset(Math.max(0,offset-20))}><ChevronLeft size={16}/></button><span>{Math.floor(offset/20)+1} / {pageCount}</span><button aria-label="Trang sau" title="Trang sau" disabled={detailLoading || !detail || offset+20>=detail.meta.total} onClick={()=>setOffset(offset+20)}><ChevronRight size={16}/></button></div></div></footer>
      </section>
    </div>
  </div></section>
}
