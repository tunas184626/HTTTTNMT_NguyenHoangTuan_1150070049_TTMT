import { useEffect, useRef, useState } from 'react'
import * as api from '../../services/landService'
import type { LandAttachment, LandChange,LandObject } from '../../types/land'

export default function LandAttachments<T extends LandChange|LandObject>({ record, actorId, adminOrManager, editable, onChanged, onConflict,kind='changes' }: {
  record: T; actorId: string; adminOrManager: boolean; editable: boolean; kind?: 'objects'|'changes'
  onChanged: (record: T) => Promise<void>; onConflict: () => void
}) {
  const [files,setFiles] = useState<LandAttachment[]>([])
  const [error,setError] = useState(''); const [busy,setBusy] = useState(false); const [loaded,setLoaded] = useState(false)
  const [note,setNote] = useState(''); const [retry,setRetry] = useState(0); const input = useRef<HTMLInputElement>(null)
  const active = useRef(true)
  useEffect(() => { active.current = true; return () => { active.current = false } }, [])
  useEffect(() => {
    const controller = new AbortController()
    api.listLandAttachments(record.id,controller.signal,kind).then((r) => { if (!controller.signal.aborted) { setFiles(r.items); setLoaded(true); setError('') } }).catch((e: unknown) => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Không tải được danh sách tệp') })
    return () => controller.abort()
  },[record.id,record.version,retry,kind])
  async function run(action: () => Promise<T>) {
    if (busy) return
    setBusy(true); setError('')
    try { const updated = await action(); if (active.current) { await onChanged(updated); setNote(''); if (input.current) input.current.value = '' } }
    catch (e) { if (active.current) { setError(e instanceof Error ? e.message : 'Không lưu được đính kèm'); if (e instanceof Error && 'status' in e && e.status === 409) onConflict() } }
    finally { if (active.current) setBusy(false) }
  }
  return <section className="mt-5 rounded-xl border p-3" aria-label="Ảnh và tài liệu">
    <h3 className="text-sm font-bold">Ảnh và tài liệu</h3><p className="mt-1 text-xs text-slate-500">JPG, PNG, WebP, PDF · tối đa 8 MB/tệp, 20 tệp/{kind === 'objects' ? 'hồ sơ' : 'phiếu'}.</p>
    {!loaded && !error && <p className="mt-2 text-xs">Đang tải tệp…</p>}
    <ul className="mt-2 space-y-3">{files.map((file) => <li className="break-words text-xs" key={file.id}><button disabled={busy} className="text-left text-blue-700 underline" onClick={() => { void api.downloadLandAttachment(record.id,file,kind).catch((e: unknown) => setError(e instanceof Error ? e.message : 'Không tải được tệp')) }}>{file.name}</button><p className="mt-1 text-slate-500">{(file.sizeBytes / 1024).toFixed(1)} KB · {new Date(file.createdAt).toLocaleString('vi-VN')}</p>{editable && (adminOrManager || file.createdBy === actorId) && <button className="mt-1 text-rose-700 disabled:opacity-40" disabled={busy || note.trim().length < 3} onClick={() => { void run(() => api.mutateLand<T>(`${kind}/${record.id}/attachments/${file.id}`,'DELETE',{ version: record.version,note: note.trim() })) }}>Gỡ tệp (cần lý do)</button>}</li>)}</ul>
    {loaded && !files.length && <p className="mt-2 text-xs text-slate-500">Chưa có đính kèm.</p>}
    {editable && <div className="mt-3 space-y-2"><label className="block text-xs">Chọn tệp<input aria-label="Chọn tệp đính kèm" ref={input} className="mt-1 block w-full text-xs" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" disabled={busy} /></label><button className="rounded bg-blue-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-40" disabled={busy || !loaded || files.length >= 20} onClick={() => {
      const file = input.current?.files?.[0]
      if (!file) { setError('Chọn tệp trước khi tải lên'); return }
      if (file.size > 8 * 1024 * 1024) { setError('Tệp không được vượt quá 8 MB'); return }
      void run(() => api.uploadLandAttachment<T>(record.id,record.version,file,kind))
    }}>{busy ? 'Đang lưu…' : 'Thêm đính kèm'}</button>{files.length > 0 && <label className="block text-xs">Lý do gỡ tệp<input className="mt-1 w-full rounded border px-2 py-1" value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} /></label>}</div>}
    {error && <div role="alert" className="mt-2 text-xs text-rose-700">{error}<button className="ml-2 underline" onClick={() => setRetry((n) => n+1)}>Tải lại danh sách tệp</button></div>}
  </section>
}
