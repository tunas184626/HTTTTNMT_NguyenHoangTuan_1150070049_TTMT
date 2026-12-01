import { useEffect,useMemo,useState } from 'react'
import { listLandFeatures } from '../../services/landService'
import type { CadLandFeature } from '../../types/land'
export default function LandSourcePicker({ spaceId,simulated,sources }: { spaceId: string; simulated: boolean; sources: CadLandFeature[] }) {
  const [search,setSearch]=useState(''); const [found,setFound]=useState<{key:string;items:CadLandFeature[]}>({key:'',items:[]})
  const [selected,setSelected]=useState<CadLandFeature|null>(sources[0] ?? null); const [failure,setFailure]=useState<{key:string;message:string}|null>(null)
  useEffect(() => {
    if (!search.trim()) return
    const c=new AbortController(); const timer=window.setTimeout(() => {
      const q=new URLSearchParams({ cadSpaceId: spaceId,isSimulated: String(simulated),search,limit: '20' })
      listLandFeatures(q.toString(),c.signal).then((r) => { if (!c.signal.aborted) { setFound({key:search,items:r.items});setFailure(null) } }).catch((e: unknown) => { if (!c.signal.aborted) setFailure({key:search,message:e instanceof Error ? e.message : 'Không tìm được nguồn'}) })
    },300)
    return () => { c.abort(); window.clearTimeout(timer) }
  },[spaceId,simulated,search])
  const matches=found.key===search ? found.items : []
  const options=useMemo(() => [...new Map([...sources,...(found.key===search ? found.items : []),...(selected ? [selected] : [])].map((s) => [s.id,s])).values()],[sources,found,search,selected])
  const error=failure?.key===search ? failure.message : ''
  const pending=search.trim() && found.key!==search && !error
  return (
    <section className="flex h-full flex-col justify-between gap-2.5 rounded-xl border border-slate-200 bg-slate-50/50 p-3.5">
      <label className="block text-sm font-medium text-slate-700">
        <span className="mb-1 block">Nguồn dùng đối chiếu</span>
        <select
          name="featureId"
          required
          value={selected?.id ?? ''}
          onChange={(e) => setSelected(options.find((s) => s.id === e.target.value) ?? null)}
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
        >
          <option value="" disabled>Chọn nguồn đã kiểm tra</option>
          {options.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} · {s.cadLayer} ({s.sourceFilename})
            </option>
          ))}
        </select>
      </label>

      <div>
        <label className="block text-sm font-medium text-slate-700">
          <span className="mb-1 block">Tìm nguồn khác trong bản vẽ</span>
          <input
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tên công trình, lớp hoặc mã nguồn…"
          />
        </label>
        {search.trim() && (
          <p role="status" className="mt-1.5 rounded-md bg-white px-2.5 py-1 text-xs text-slate-600">
            {pending ? 'Đang tìm…' : error ? 'Chưa tìm được nguồn.' : matches.length ? `${matches.length} nguồn khớp.` : 'Không có nguồn khớp.'}
          </p>
        )}
        {error && <p role="alert" className="mt-1.5 text-xs text-rose-700">{error}</p>}
      </div>
    </section>
  )
}
