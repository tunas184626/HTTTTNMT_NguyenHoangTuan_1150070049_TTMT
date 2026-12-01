import { useEffect,useState } from 'react'
import * as api from '../../services/landService'
import type { CadLandFeature,LandCatalogs,LandPage } from '../../types/land'

export default function LandCandidates({ catalogs,simulated,onSource,onObject }: { catalogs: LandCatalogs; simulated: boolean; onSource: (id: string,createDraft?: boolean) => void; onObject: (id: string) => void }) {
  const [space,setSpace]=useState(''); const [group,setGroup]=useState('all'); const [search,setSearch]=useState(''); const [draft,setDraft]=useState(''); const [offset,setOffset]=useState(0)
  const [state,setState]=useState<{ key: string; page: LandPage<CadLandFeature> }|null>(null); const [error,setError]=useState(''); const [retry,setRetry]=useState(0)
  const [failedKey,setFailedKey]=useState('')
  const query=new URLSearchParams({ isSimulated: String(simulated),candidateGroup: group,search,limit: '20',offset: String(offset),...(space ? { cadSpaceId: space } : {}) }).toString()
  const key=query+':'+retry; const page=state?.key===key ? state.page : null
  useEffect(() => {
    const controller=new AbortController()
    api.listLandCandidates(query,controller.signal).then((r) => { if (!controller.signal.aborted) { setState({ key,page: r }); setError('');setFailedKey('') } }).catch((e: unknown) => { if (!controller.signal.aborted) {setError(e instanceof Error ? e.message : 'Không tải được ứng viên');setFailedKey(key)} })
    return () => controller.abort()
  },[query,key])
  return <section className="min-h-0 flex-1 overflow-auto p-5" aria-label="Ứng viên khu đất từ CAD">
    <div className="rounded-xl border bg-white p-5"><h2 className="text-xl font-bold">Ứng viên cần đối chiếu</h2><p className="mt-2 max-w-4xl text-sm leading-6 text-slate-600">Bắt đầu từ nhãn công trình và polygon trong bản vẽ nguồn. Đây là gợi ý để kiểm tra, chưa phải hồ sơ khu đất hoặc ranh giới đã xác nhận. Nhiều nhãn có thể cùng nói về một công trình.</p>
      <form className="mt-4 flex flex-wrap gap-3" onSubmit={(e) => { e.preventDefault(); setSearch(draft); setOffset(0) }}>
        <input aria-label="Tìm ứng viên" className="min-w-0 flex-1 rounded-lg border px-3 py-2 text-sm" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Tên công trình, mã nguồn hoặc lớp…" />
        <select aria-label="Nguồn ứng viên" className="max-w-full rounded-lg border px-3 py-2 text-sm" value={space} onChange={(e) => { setSpace(e.target.value); setOffset(0) }}><option value="">Tất cả bản vẽ</option>{catalogs.spaces.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
        <select aria-label="Nhóm ứng viên" className="rounded-lg border px-3 py-2 text-sm" value={group} onChange={(e) => { setGroup(e.target.value); setOffset(0) }}><option value="all">Nhãn và polygon</option><option value="labels">Nhãn công trình / địa danh</option><option value="polygons">Polygon cần kiểm tra</option></select><button className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white">Tìm ứng viên</button>
      </form>
    </div>
    {error && failedKey===key && <p role="alert" className="mt-3 rounded bg-rose-50 p-3 text-sm text-rose-700">{error}<button className="ml-2 underline" onClick={() => setRetry((v) => v+1)}>Thử lại</button></p>}
    <p role="status" className="my-4 text-sm text-slate-600">{page ? `${page.meta.total} feature cần đối chiếu · ${simulated ? 'Mô phỏng' : 'Theo nguồn'}` : failedKey===key ? 'Chưa tải được danh sách ứng viên.' : 'Đang tải ứng viên…'}</p>
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{page?.items.map((feature) => <article key={feature.id} className="min-w-0 rounded-xl border bg-white p-4"><p className="text-xs font-semibold text-amber-800">{feature.candidateReason}</p><h3 className="mt-2 break-words font-bold">{feature.name}</h3><dl className="mt-3 space-y-2 text-xs text-slate-600"><div><dt className="text-slate-400">Bản vẽ / lớp</dt><dd className="break-words">{feature.sourceFilename} · {feature.cadLayer}</dd></div><div><dt className="text-slate-400">Loại đối tượng nguồn</dt><dd>{feature.cadEntityType} · {feature.geometry.type}</dd></div><div><dt className="text-slate-400">Mã truy nguồn</dt><dd className="break-all">{feature.sourceKey}</dd></div></dl>
      {feature.linkedObjects && feature.linkedObjects.length>0 && <div className="mt-3 rounded bg-blue-50 p-2 text-xs"><p className="font-semibold">Đã liên kết hồ sơ</p>{feature.linkedObjects.map((o) => <button key={o.id} className="mt-1 block text-left text-blue-700 underline" onClick={() => onObject(o.id)}>{o.landCode} · {o.name}</button>)}</div>}
      <div className="mt-4 flex flex-wrap gap-2"><button className="rounded-lg border px-3 py-2 text-xs font-semibold text-blue-700" onClick={() => onSource(feature.id)}>Xem trên bản đồ</button>{catalogs.permissions.canCreateObject && <button className="rounded-lg bg-blue-700 px-3 py-2 text-xs font-semibold text-white" onClick={() => onSource(feature.id,true)}>Lập hồ sơ nháp</button>}</div>
    </article>)}</div>
    {page?.items.length===0 && <div className="rounded-xl border bg-white p-8 text-center text-sm text-slate-500">Không có ứng viên trong bộ lọc này. Thử chọn tất cả bản vẽ hoặc đổi nhóm ứng viên.</div>}
    {page && <div className="mt-5 flex items-center justify-end gap-4 text-sm"><button className="rounded border px-3 py-2 disabled:opacity-40" disabled={offset===0} onClick={() => setOffset(Math.max(0,offset-20))}>Ứng viên trước</button><span>Trang {Math.floor(offset/20)+1}</span><button className="rounded border px-3 py-2 disabled:opacity-40" disabled={offset+20>=page.meta.total} onClick={() => setOffset(offset+20)}>Ứng viên sau</button></div>}
  </section>
}
