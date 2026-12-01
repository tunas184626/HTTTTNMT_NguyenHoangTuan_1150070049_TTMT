import {chromium,expect} from '@playwright/test'
import fs from 'node:fs/promises'

// Read-only live checks; the pagination fixture is intercepted in the browser.
const base=process.env.LAND_ANALYTICS_BASE_URL ?? 'http://127.0.0.1:5174'
if(!['127.0.0.1','localhost'].includes(new URL(base).hostname)) throw new Error('Use a local development server')
const api=async(path)=>{const r=await fetch(`${base}/api/land/${path}`);if(!r.ok) throw new Error(`${path}: ${r.status}`);return r.json()}
const catalogs=await api('catalogs');const space=catalogs.spaces.find(s=>s.code==='cad_base').id
const scope=`cadSpaceId=${space}&isSimulated=true`
const all=await api(`reports/summary?${scope}`);const rows=await api(`reports/changes?${scope}&limit=20&offset=0`)
if(!rows.items.length) throw new Error('Needs the existing simulated observations; this check does not create records')
const before=(await api('objects?limit=1')).meta.total
let checks=0;const pass=(s)=>{checks++;console.log(`PASS ${s}`)}
const browser=await chromium.launch({headless:true});const errors=[]
const page=await browser.newPage({locale:'vi-VN',viewport:{width:1440,height:1000}})
page.on('pageerror',e=>errors.push(e.message))
page.on('console',m=>{if(m.type()==='warning' && /width\(-1\)|height\(-1\)/.test(m.text())) errors.push(m.text())})
await page.route(/https:\/\/((tile\.openstreetmap\.org)|(server|services)\.arcgisonline\.com)\//,r=>r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#edf1f7"/></svg>'}))
const report=page.getByRole('region',{name:'Tổng quan và báo cáo đất đai',exact:true})
const ready=async()=>{await expect(report.locator('.la-ledger-loading')).toHaveCount(0);await expect(report.locator('.la-loading-note')).toHaveCount(0)}
const preset=async(name)=>{await report.getByRole('button',{name,exact:true}).click();await ready()}
const open=async()=>report.getByRole('button',{name:'Bộ lọc báo cáo',exact:true}).click()
try {
 await page.goto(base);await page.getByRole('button',{name:'Tổng quan & báo cáo',exact:true}).click()
 await page.getByRole('combobox',{name:'Không gian CAD',exact:true}).selectOption(space)
 await page.getByLabel('Dữ liệu mô phỏng',{exact:true}).check();await ready()
 await expect(report.locator('#land-report-filter-panel')).toHaveCount(0)
 pass('advanced filters start collapsed, with one compact period control')
 await preset('Tất cả')
 await expect(report.getByRole('article',{name:'Hồ sơ khu đất',exact:true}).locator('.la-metric-value')).toHaveText(all.objects.total.toLocaleString('vi-VN'))
 await expect(report.getByRole('article',{name:'Phiếu trong kỳ',exact:true}).locator('.la-metric-value')).toHaveText(all.changes.total.toLocaleString('vi-VN'))
 await expect(report.getByRole('article',{name:'Chưa phân công',exact:true}).locator('.la-metric-value')).toHaveText(all.changes.unassigned.toLocaleString('vi-VN'))
 const ratio=all.changes.total ? (all.changes.resolved/all.changes.total*100).toLocaleString('vi-VN',{maximumFractionDigits:1})+'%' : '—'
 await expect(report.getByRole('article',{name:'Tỷ lệ hoàn tất',exact:true}).locator('.la-metric-value')).toHaveText(ratio)
 pass('all four headline values match the real summary API, including the completion denominator')
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Ho_Chi_Minh'}).format(new Date())
 for(const [label,days] of [['7 ngày',7],['30 ngày',30],['Tháng này',null]]) {
  const req=page.waitForRequest(r=>r.url().includes('/reports/summary?'));await preset(label);const q=new URL((await req).url()).searchParams
  const d=new Date(today+'T12:00:00Z');d.setUTCDate(d.getUTCDate()-(days-1))
  const from=days ? d.toISOString().slice(0,10) : today.slice(0,7)+'-01'
  if(q.get('from')!==from || q.get('to')!==today) throw new Error(`Wrong inclusive VN range: ${label}`)
  await expect(report.getByRole('button',{name:label,exact:true})).toHaveAttribute('aria-pressed','true')
 }
 pass('7/30-day and month presets send inclusive Vietnam calendar dates')
 await open();await report.getByLabel('Từ ngày báo cáo',{exact:true}).fill('2030-12-31');await report.getByLabel('Đến ngày báo cáo',{exact:true}).fill('2030-01-01')
 await report.getByRole('button',{name:'Áp dụng bộ lọc',exact:true}).click()
 await expect(report.getByRole('alert')).toContainText('Từ ngày phải trước')
 await expect(report.getByRole('button',{name:'Tháng này',exact:true})).toHaveAttribute('aria-pressed','true')
 pass('reversed dates keep the applied period and explain how to correct it')
 await report.getByRole('button',{name:'Đóng',exact:true}).click();await expect(report.getByRole('alert')).toHaveCount(0)
 await preset('Tất cả');await open();await report.getByLabel('Trạng thái báo cáo',{exact:true}).selectOption('resolved')
 await expect(report.locator('.la-metric-value').nth(1)).toHaveText(String(all.changes.total))
 await report.getByRole('button',{name:'Đóng',exact:true}).click();await open()
 await expect(report.getByLabel('Trạng thái báo cáo',{exact:true})).toHaveValue('')
 pass('editing and closing a filter discards its draft without changing results')
 await report.getByLabel('Trạng thái báo cáo',{exact:true}).selectOption('resolved');await report.getByRole('button',{name:'Áp dụng bộ lọc',exact:true}).click();await ready()
 await expect(report.locator('.la-metric-value').nth(1)).toHaveText(String(all.changes.resolved))
 await expect(report.locator('.la-metric-value').first()).toHaveText(String(all.objects.total))
 await expect(report.locator('.la-filter-chips')).toContainText('Đã xử lý')
 pass('applying a status narrows observations while retaining whole-drawing dossier counts')
 await report.locator('.la-filter-chips').getByRole('button',{name:'Đã xử lý',exact:true}).click();await ready()
 await expect(report.locator('.la-metric-value').nth(1)).toHaveText(String(all.changes.total))
 pass('removable chips clear a single applied condition')
 const sample=rows.items[0]
 await report.getByLabel('Tìm trong phiếu báo cáo',{exact:true}).fill(sample.changeCode);await report.getByRole('button',{name:'Tìm trong báo cáo',exact:true}).click();await ready()
 await expect(report.locator('.la-record-link')).toHaveCount(1)
 const csvRequest=page.waitForRequest(r=>r.url().includes('/reports/changes.csv?'));const download=page.waitForEvent('download')
 await report.getByRole('button',{name:'Tải CSV đầy đủ',exact:true}).click();const csv=await fs.readFile(await (await download).path(),'utf8')
 if(!csv.includes(sample.changeCode) || new URL((await csvRequest).url()).searchParams.get('search')!==sample.changeCode) throw new Error('CSV differs from committed filters')
 pass('search submits to the server and CSV exports the same committed conditions')
 await report.getByRole('button',{name:'Xóa từ khóa báo cáo',exact:true}).click();await ready()
 await report.getByRole('button',{name:'Biểu đồ theo loại',exact:true}).click()
 for(const t of all.byType) await expect(report.locator('.la-type-bars>div').filter({hasText:t.label})).toContainText(String(t.count))
 await report.getByRole('button',{name:'Biểu đồ theo ngày',exact:true}).click();await expect(report.locator('.recharts-surface').first()).toBeVisible()
 pass('both chart views display the actual grouped counts')
 await open();await report.getByLabel('Từ ngày báo cáo',{exact:true}).fill('2000-01-01');await report.getByLabel('Đến ngày báo cáo',{exact:true}).fill('2000-01-02');await report.getByRole('button',{name:'Áp dụng bộ lọc',exact:true}).click();await ready()
 await expect(report.locator('.la-chart-empty')).toContainText('Chưa có phiếu')
 await expect(report.locator('.la-metric-value').nth(3)).toHaveText('—')
 await report.getByRole('button',{name:'Xóa bộ lọc và xem tất cả',exact:true}).click();await ready()
 await expect(report.locator('.la-record-link')).toHaveCount(rows.items.length)
 pass('an empty period uses explicit empty states and can return directly to all records')
 await fs.mkdir('output/analytics-redesign',{recursive:true});await report.evaluate(el=>{el.scrollTop=0});await page.screenshot({path:'output/analytics-redesign/final-desktop.png'})
 for(const width of [1366,1024,768,390]) {
  await page.setViewportSize({width,height:900});await report.evaluate(el=>{el.scrollTop=0})
  if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)) throw new Error(`Page overflows ${width}`)
  if(width===390){await expect(report.locator('.la-table-wrap')).toBeHidden();await expect(report.locator('.la-mobile-records')).toBeVisible();await page.screenshot({path:'output/analytics-redesign/final-mobile.png'});await open();await expect(report.getByRole('button',{name:'Áp dụng bộ lọc',exact:true})).toBeVisible();await page.screenshot({path:'output/analytics-redesign/final-mobile-filters.png'});await report.getByRole('button',{name:'Đóng',exact:true}).click()}
 }
 pass('1366/1024/768/390px layouts keep controls reachable and mobile uses readable cards')
 await page.emulateMedia({media:'print'})
 await expect(page.getByRole('navigation',{name:'Không gian làm việc',exact:true})).toBeHidden()
 await expect(page.getByLabel('Dữ liệu mô phỏng',{exact:true})).toBeHidden()
 await expect(report.locator('.la-table-wrap')).toBeVisible();await expect(report.locator('.la-mobile-records')).toBeHidden()
 await expect(report.locator('.la-print-record').first()).toContainText(sample.changeCode)
 await expect(report.locator('.la-print-scope')).toContainText('Dữ liệu mô phỏng')
 await page.setViewportSize({width:1440,height:1100});await page.screenshot({path:'output/analytics-redesign/final-print.png',fullPage:true})
 await page.pdf({path:'output/analytics-redesign/final-report.pdf',format:'A4',landscape:true,printBackground:true})
 await page.emulateMedia({media:'screen'})
 pass('printing from a mobile viewport restores the detail table, scope and record names while hiding navigation')
 await report.locator('.la-record-link').first().click();await expect(page.getByRole('heading',{name:sample.title,exact:true})).toBeVisible()
 await page.getByRole('button',{name:'Tổng quan & báo cáo',exact:true}).click();await preset('Tất cả')
 pass('a report record opens its actual observation with the existing workflow')
 let total=41
 const fixture=Array.from({length:41},(_,i)=>({...sample,id:`ui-fixture-${i}`,changeCode:`QA-${i+1}`,title:`Pagination fixture ${i+1}`}))
 await page.route('**/api/land/reports/changes?**',r=>{const q=new URL(r.request().url()).searchParams;const offset=Number(q.get('offset'));return r.fulfill({json:{...rows,items:fixture.slice(0,total).slice(offset,offset+20),meta:{...rows.meta,total,offset,limit:20}}})})
 await report.getByRole('button',{name:'Làm mới số liệu',exact:true}).click();await ready();await expect(report.locator('.la-record-link')).toHaveCount(20)
 await report.getByRole('button',{name:'Trang sau',exact:true}).click();await ready();await expect(report.locator('.la-record-link').first()).toContainText('QA-21')
 await report.getByRole('button',{name:'Trang sau',exact:true}).click();await ready();await expect(report.locator('.la-record-link')).toHaveCount(1)
 await expect(report.getByRole('button',{name:'Trang sau',exact:true})).toBeDisabled()
 pass('pagination requests the correct offsets and stops at the last page (browser fixture)')
 total=1;await report.getByRole('button',{name:'Làm mới số liệu',exact:true}).click();await ready()
 await expect(report.locator('.la-record-link').first()).toContainText('QA-1');await expect(report.getByRole('button',{name:'Trang trước',exact:true})).toBeDisabled()
 pass('refresh recovers to a valid page when the result set shrinks (browser fixture)')
 if(errors.length) throw new Error(errors.join('\n'))
 if((await api('objects?limit=1')).meta.total!==before) throw new Error('Read-only check changed dossier data')
 pass('no browser/chart errors and no business records created or removed')
 console.log(`Completed ${checks} analytics checks.`)
} finally {await browser.close()}
