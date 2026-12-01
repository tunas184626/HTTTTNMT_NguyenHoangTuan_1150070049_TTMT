import { useEffect, useState } from 'react'
import { ArrowRight, CheckCircle2, ChevronLeft, ChevronRight, ClipboardList, FolderPen, RefreshCw, ShieldCheck, UserRoundCheck } from 'lucide-react'
import * as api from '../../services/landService'
import type { LandCatalogs, LandWorkQueue, LandWorkQueueKey } from '../../types/land'
import './land-work-home.css'

export interface WorkHomeState { queue?: LandWorkQueueKey; spaceId: string; offset: number }
const queueInfo = {
  pending_review: { title: 'Hồ sơ chờ đối chiếu', hint: 'Kiểm tra nguồn CAD và căn cứ trước khi duyệt.', action: 'Đối chiếu hồ sơ', icon: ShieldCheck, empty: 'Không có hồ sơ chờ đối chiếu' },
  incomplete: { title: 'Hồ sơ cần bổ sung', hint: 'Hoàn thiện hồ sơ nháp, loại đối tượng và hiện trạng sử dụng.', action: 'Bổ sung hồ sơ', icon: FolderPen, empty: 'Không có hồ sơ cần bổ sung' },
  unassigned: { title: 'Phiếu chưa phân công', hint: 'Chọn người phụ trách để phiếu được đưa vào xử lý.', action: 'Phân công', icon: ClipboardList, empty: 'Không có phiếu chưa phân công' },
  assigned_to_me: { title: 'Phiếu được giao cho tôi', hint: 'Bắt đầu hoặc tiếp tục xử lý, bổ sung bằng chứng và kết quả.', action: 'Mở phiếu xử lý', icon: UserRoundCheck, empty: 'Bạn chưa có phiếu cần xử lý' },
}
const roleQueues: Record<LandCatalogs['actor']['role'], LandWorkQueueKey[]> = {
  admin: ['pending_review', 'incomplete', 'unassigned'], manager: ['incomplete', 'unassigned'], technician: ['assigned_to_me'],
}
const statusNames: Record<string, string> = { draft: 'Nháp', pending_review: 'Chờ đối chiếu', source_reviewed: 'Đã đối chiếu', new: 'Mới', in_progress: 'Đang xử lý' }
const priorityNames = { high: 'Ưu tiên cao', medium: 'Ưu tiên vừa', low: 'Ưu tiên thấp' }
const formatDate = (value: string) => new Date(value).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })

export default function LandWorkHome({ catalogs, simulated, state, onState, opening, onOpen, onMap }: {
  catalogs: LandCatalogs; simulated: boolean; state: WorkHomeState; onState: (state: WorkHomeState) => void
  opening: boolean; onOpen: (kind: 'objects' | 'changes', id: string) => void; onMap: () => void
}) {
  const [result, setResult] = useState<{ key: string; data: LandWorkQueue } | null>(null)
  const [failure, setFailure] = useState<{ key: string; message: string } | null>(null)
  const [retry, setRetry] = useState(0)
  const allowed = roleQueues[catalogs.actor.role]
  const queue = state.queue && allowed.includes(state.queue) ? state.queue : allowed[0]!
  const query = new URLSearchParams({ queue, isSimulated: String(simulated), limit: '10', offset: String(state.offset), ...(state.spaceId ? { cadSpaceId: state.spaceId } : {}) }).toString()
  const key = `${catalogs.actor.id}:${catalogs.actor.role}:${query}:${retry}`
  const data = result?.key === key ? result.data : null
  const error = failure?.key === key ? failure.message : ''
  const loading = !data && !error
  useEffect(() => {
    const controller = new AbortController()
    api.getLandWorkQueue(query, controller.signal).then(value => {
      if (!controller.signal.aborted) setResult({ key, data: value })
    }).catch((e: unknown) => {
      if (!controller.signal.aborted) setFailure({ key, message: e instanceof Error ? e.message : 'Chưa tải được công việc' })
    })
    return () => controller.abort()
  }, [query, key])
  // Assignment/review may remove the final row while the user is in its detail.
  useEffect(() => {
    if (data && state.offset > 0 && state.offset >= data.meta.total) onState({ ...state, offset: Math.max(0, Math.floor((data.meta.total - 1) / 10) * 10) })
  }, [data, state, onState])
  const info = queueInfo[queue]
  const total = data?.meta.total ?? 0
  return <section className="land-work-home" aria-label="Việc cần làm theo vai trò">
    <div className="lwh-shell">
      <header className="lwh-header"><div><span className="lwh-eyebrow">KHÔNG GIAN LÀM VIỆC</span><h2>Việc cần làm</h2><p>{catalogs.actor.role === 'admin' ? 'Ưu tiên đối chiếu nguồn và xác nhận hồ sơ.' : catalogs.actor.role === 'manager' ? 'Hoàn thiện hồ sơ và điều phối xử lý hiện trạng.' : 'Các phiếu đang chờ bạn xử lý.'}</p></div><div className="lwh-shortcuts"><button onClick={onMap}>Mở bản đồ <ArrowRight size={15}/></button></div></header>
      <div className="lwh-queue-cards" role="group" aria-label="Nhóm công việc">{allowed.map(name => {
        const entry = queueInfo[name]; const Icon = entry.icon
        return <button key={name} aria-pressed={queue === name} className={`lwh-queue-card ${queue === name ? 'is-active' : ''}`} onClick={() => onState({ ...state, queue: name, offset: 0 })}><span className="lwh-card-icon"><Icon size={20}/></span><span className="lwh-card-content"><span>{entry.title}</span><strong>{data ? data.queues.find(item => item.key === name)?.total.toLocaleString('vi-VN') ?? '0' : '—'}</strong></span><ArrowRight size={17}/></button>
      })}</div>
      <section className="lwh-queue-panel" aria-label={info.title}>
        <header className="lwh-list-header"><div><h3>{info.title}</h3><p>{info.hint}</p></div><div className="lwh-tools"><label><span>Nguồn CAD</span><select aria-label="Nguồn CAD của công việc" value={state.spaceId} onChange={event => onState({ ...state, spaceId: event.target.value, offset: 0 })}><option value="">Tất cả nguồn CAD</option>{catalogs.spaces.map(space => <option key={space.id} value={space.id}>{space.name}</option>)}</select></label><button aria-label="Làm mới công việc" title="Làm mới công việc" disabled={loading} onClick={() => setRetry(value => value + 1)}><RefreshCw size={17} className={loading ? 'animate-spin' : ''}/></button></div></header>
        {simulated && <p className="lwh-demo">Dữ liệu mô phỏng · Công việc minh họa</p>}
        <div className="lwh-list" aria-busy={loading}>
          {loading ? <div className="lwh-placeholder" role="status"><RefreshCw size={24} className="animate-spin"/><p>Đang tải công việc…</p></div> : error ? <div className="lwh-placeholder" role="alert"><strong>Chưa tải được công việc</strong><p>{error}</p><button onClick={() => setRetry(value => value + 1)}>Thử lại</button></div> : !data?.items.length ? <div className="lwh-placeholder"><CheckCircle2 size={31}/><h4>{info.empty}</h4><p>{queue === 'assigned_to_me' ? 'Chỉ hiển thị phiếu được giao cho bạn và chưa hoàn tất.' : 'Danh sách cập nhật theo nguồn CAD và phạm vi dữ liệu đang chọn.'}</p>{state.spaceId && <button onClick={() => onState({ ...state, spaceId: '', offset: 0 })}>Xem tất cả nguồn CAD</button>}</div> : data.items.map(item => <button key={item.id} className="lwh-work-row" data-work-id={item.id} disabled={opening} aria-label={`${info.action}: ${item.code} · ${item.title}`} onClick={() => onOpen(item.kind, item.id)}><span className="lwh-row-main"><span className="lwh-row-code">{item.code}<span className={`lwh-status ${item.status}`}>{statusNames[item.status] ?? item.status}</span>{item.priority && <span className={`lwh-priority ${item.priority}`}>{priorityNames[item.priority]}</span>}</span><strong>{item.title}</strong><span className="lwh-reasons">{item.reasons.join(' · ')}</span><span className="lwh-row-source">{item.spaceName} · Cập nhật {formatDate(item.updatedAt)}</span></span><span className="lwh-row-action">{info.action}<ArrowRight size={16}/></span></button>)}
        </div>
        {data && <footer className="lwh-footer"><span>{total ? `${state.offset + 1}–${Math.min(state.offset + 10, total)} / ${total.toLocaleString('vi-VN')}` : '0 công việc'}<small>Ưu tiên cao trước, sau đó cập nhật cũ nhất</small></span><div><button aria-label="Trang công việc trước" disabled={!state.offset || loading} onClick={() => onState({ ...state, offset: Math.max(0, state.offset - 10) })}><ChevronLeft size={16}/></button><span>{Math.floor(state.offset / 10) + 1} / {Math.max(1, Math.ceil(total / 10))}</span><button aria-label="Trang công việc sau" disabled={state.offset + 10 >= total || loading} onClick={() => onState({ ...state, offset: state.offset + 10 })}><ChevronRight size={16}/></button></div></footer>}
      </section>
    </div>
  </section>
}
