import { useEffect, useRef, useState } from 'react'
import type { LandChange, LandObject } from '../../types/land'

export default function LandGpsPanel({ record, canEdit, onSave }: {
  record: LandObject | LandChange; canEdit: boolean; onSave: (body: Record<string, unknown>) => Promise<void>
}) {
  const [sample, setSample] = useState<{ longitude: number; latitude: number; accuracyM: number; capturedAt: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [locating, setLocating] = useState(false)
  const [saving, setSaving] = useState(false)
  const [note, setNote] = useState('')
  const requestId = useRef(0)
  useEffect(() => () => { requestId.current++ }, [])
  const button = 'rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold disabled:opacity-40'
  function capture() {
    setError(null)
    if (!window.isSecureContext || !navigator.geolocation) { setError('Thiết bị cần trình duyệt hỗ trợ định vị trên HTTPS hoặc localhost.'); return }
    const id = ++requestId.current
    setLocating(true); setSample(null)
    navigator.geolocation.getCurrentPosition((position) => {
      if (id !== requestId.current) return
      const { longitude, latitude, accuracy } = position.coords
      if (![longitude, latitude, accuracy, position.timestamp].every(Number.isFinite) || accuracy < 0) { setError('Thiết bị trả về vị trí chưa hợp lệ.'); setLocating(false); return }
      setSample({ longitude, latitude, accuracyM: accuracy, capturedAt: new Date(position.timestamp).toISOString() }); setLocating(false)
    }, (e) => {
      if (id !== requestId.current) return
      setError(e.code === 1 ? 'Bạn chưa cho phép lấy vị trí. Hồ sơ chưa được thay đổi.' : e.code === 3 ? 'Lấy vị trí quá thời gian chờ. Hãy thử lại ở nơi có tín hiệu tốt hơn.' : 'Thiết bị chưa xác định được vị trí. Hồ sơ chưa được thay đổi.')
      setLocating(false)
    }, { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 })
  }
  async function save(clear: boolean) {
    if (!clear && !sample) return
    if (note.trim() && note.trim().length < 3) { setError('Ghi chú GPS cần ít nhất 3 ký tự.'); return }
    setSaving(true); setError(null)
    try {
      await onSave({ version: record.version, clear, note: note.trim() || (clear ? 'Bỏ vị trí GPS đã lưu' : 'Ghi nhận GPS thực địa từ thiết bị'), ...(clear ? {} : sample) })
      setSample(null); setNote('')
    } catch (e) { setError(e instanceof Error ? e.message : 'Không lưu được GPS') }
    finally { setSaving(false) }
  }
  const coords = record.gpsPoint?.coordinates
  return <section className="mt-5 rounded-xl border border-blue-100 bg-blue-50/40 p-3" aria-label="GPS thực địa">
    <h3 className="text-sm font-bold">GPS thực địa</h3>
    {coords ? <div className="mt-2 text-xs leading-5 text-slate-700"><p>Kinh độ {coords[0]?.toFixed(6)} · Vĩ độ {coords[1]?.toFixed(6)}</p><p>Độ chính xác thiết bị: ±{record.gpsAccuracyM} m</p><p>{record.gpsCapturedAt ? new Date(record.gpsCapturedAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) : ''}</p></div> : <p className="mt-2 text-xs text-slate-500">Chưa lưu vị trí GPS.</p>}
    <p className="mt-2 text-xs leading-5 text-slate-500">GPS được lưu riêng, không thay thế vị trí hay ranh giới trên bản vẽ CAD.</p>
    {canEdit && <><div className="mt-3 flex flex-wrap gap-2"><button className={button} disabled={locating || saving} onClick={capture}>{locating ? 'Đang lấy vị trí…' : 'Lấy GPS từ thiết bị'}</button>{locating && <button className={button} onClick={() => { requestId.current++; setLocating(false) }}>Hủy lấy vị trí</button>}</div>
      {sample && <div className="mt-3 rounded-lg border bg-white p-3 text-xs leading-5"><p className="font-semibold">Vị trí vừa lấy · chưa lưu</p><p>{sample.longitude.toFixed(6)}, {sample.latitude.toFixed(6)} · ±{sample.accuracyM} m</p><p>{new Date(sample.capturedAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}</p><button className="mt-2 rounded-lg bg-blue-700 px-3 py-2 font-semibold text-white disabled:opacity-40" disabled={saving} onClick={() => { void save(false) }}>Lưu GPS vào hồ sơ</button></div>}
      {(sample || coords) && <label className="mt-3 block text-xs">Ghi chú GPS<input className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Lý do bổ sung hoặc bỏ vị trí" maxLength={2000} /></label>}
      {coords && <button className={`${button} mt-3 !text-rose-700`} disabled={saving || locating || note.trim().length < 3} onClick={() => { void save(true) }}>Bỏ GPS đã lưu (cần ghi lý do)</button>}
    </>}
    {error && <p role="alert" className="mt-3 text-xs leading-5 text-rose-800">{error}</p>}
  </section>
}
