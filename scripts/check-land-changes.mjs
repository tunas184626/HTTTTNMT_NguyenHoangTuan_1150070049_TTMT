import {chromium,expect} from '@playwright/test'
import fs from 'node:fs/promises'

// Read-only checks with existing demo records; pagination/roles/long text use browser fixtures.
const base=process.env.LAND_CHANGES_BASE_URL ?? 'http://127.0.0.1:5174'
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw new Error('Use a local development workspace')
const api=async path=>{const r=await fetch(`${base}/api/land/${path}`);if(!r.ok)throw new Error(`${path}: ${r.status}`);return r.json()}
const catalog=await api('catalogs');const space=catalog.spaces.find(s=>s.code==='cad_base')
const scope=`cadSpaceId=${space.id}&isSimulated=true`;const data=await api(`changes?${scope}&limit=50`)
if(data.items.length<3)throw new Error('Needs existing simulated observations; this check creates no records')
const before=(await api('changes?limit=1')).meta.total
let checks=0;const pass=s=>{checks++;console.log(`PASS ${s}`)}
const browser=await chromium.launch({headless:true});const context=await browser.newContext({viewport:{width:1440,height:1000},locale:'vi-VN'})
await context.route(/https:\/\/((tile\.openstreetmap\.org)|(server|services)\.arcgisonline\.com)\//,r=>r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"/>'}))
await context.addInitScript(()=>{window.__changeGpsCalls=0;navigator.geolocation.getCurrentPosition=(success)=>{window.__changeGpsCalls++;queueMicrotask(()=>success({coords:{longitude:106.42,latitude:10.88,accuracy:8},timestamp:Date.now()}))}})
const page=await context.newPage();const errors=[];const mutations=[];let fileReads=0
page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(r.url().includes('/api/land/') && !['GET','HEAD'].includes(r.method()))mutations.push(r.url());if(/\/changes\/[^/]+\/attachments(?:\?|$)/.test(r.url()))fileReads++})
const screen=page.getByRole('region',{name:'Danh sách và chi tiết phiếu hiện trạng',exact:true})
const detail=page.getByRole('complementary',{name:'Chi tiết phiếu hiện trạng',exact:true})
const statusGroup=screen.getByRole('group',{name:'Lọc trạng thái phiếu',exact:true})
const nav=async()=>page.getByRole('button',{name:'3. Phiếu hiện trạng',exact:true}).click()
const listReady=async()=>{await expect(screen.locator('.lch-list-placeholder .animate-spin')).toHaveCount(0);await expect(screen.locator('.lch-list-heading')).not.toContainText('Đang tải')}
const selectedReady=async()=>{await expect(detail.locator('.lch-detail-loading')).toHaveCount(0);await expect(detail.locator('.lch-description')).toBeVisible()}
const tab=async name=>detail.getByRole('tab',{name,exact:true}).click()
const pick=async record=>{await screen.locator(`[data-change-id="${record.id}"]`).click();await selectedReady()}
const search=async value=>{await screen.getByLabel('Tìm phiếu hiện trạng',{exact:true}).fill(value);await screen.getByRole('button',{name:'Tìm',exact:true}).click();await listReady()}
const more=async name=>{await detail.getByRole('button',{name:'Thao tác phiếu',exact:true}).click();await detail.getByRole('button',{name,exact:true}).click()}
try{
 await page.goto(base);await nav();await page.getByRole('combobox',{name:'Không gian CAD',exact:true}).selectOption(space.id);await page.getByLabel('Dữ liệu mô phỏng',{exact:true}).check();await listReady()
 await expect(screen.locator('.lch-list-row')).toHaveCount(data.items.length);await expect(screen.locator('.leaflet-container')).toHaveCount(0)
 await expect(screen.getByRole('heading',{name:'Chọn phiếu để xem chi tiết',exact:true})).toBeVisible()
 pass('entry shows the real list and a concise empty detail without loading a permanent map')
 for(const [code,name] of [['new','Mới'],['in_progress','Đang xử lý'],['resolved','Đã xử lý']]){await statusGroup.getByRole('button',{name,exact:true}).click();await listReady();const expected=await api(`changes?${scope}&status=${code}`);await expect(screen.locator('.lch-list-row')).toHaveCount(expected.items.length)}
 await statusGroup.getByRole('button',{name:'Tất cả',exact:true}).click();await listReady()
 pass('one-click status filters match the real API result sets')
 const sample=data.items.find(c=>c.status==='in_progress') ?? data.items[0]
 await search('  '+sample.changeCode+'  ');await expect(screen.locator('.lch-list-row')).toHaveCount(1);await expect(screen.getByLabel('Tìm phiếu hiện trạng',{exact:true})).toHaveValue(sample.changeCode)
 await screen.getByRole('button',{name:'Xóa tìm kiếm',exact:true}).click();await listReady();await expect(screen.locator('.lch-list-row')).toHaveCount(data.items.length)
 pass('search submits trimmed codes and clears back to the full current scope')
 await pick(sample);await expect(detail.getByRole('heading',{name:sample.title,exact:true})).toBeVisible();await expect(detail.locator('.lch-description')).toContainText(sample.description)
 await expect(screen.locator('.lch-list-row')).toHaveCount(data.items.length)
 if(fileReads || await page.evaluate(()=>window.__changeGpsCalls))throw new Error('Reading a detail eagerly requested attachments or GPS')
 await expect(detail).not.toContainText('Invalid Date')
 pass('selection keeps the browsed list, uses fetched detail and defers attachments and GPS capture')
 const tabs=detail.getByRole('tablist',{name:'Nội dung phiếu',exact:true});await tabs.getByRole('tab',{name:'Tổng quan',exact:true}).focus();await page.keyboard.press('ArrowRight');await expect(tabs.getByRole('tab',{name:'Vị trí',exact:true})).toHaveAttribute('aria-selected','true');await page.keyboard.press('End');await expect(tabs.getByRole('tab',{name:'Lịch sử',exact:true})).toHaveAttribute('aria-selected','true');await page.keyboard.press('Home');await expect(tabs.getByRole('tab',{name:'Tổng quan',exact:true})).toHaveAttribute('aria-selected','true')
 pass('detail tabs support roving keyboard focus, arrows and Home/End')
 await tab('Tài liệu');const files=detail.getByRole('region',{name:'Ảnh và tài liệu',exact:true});await expect(files.getByText('Đang tải tệp…',{exact:true})).toHaveCount(0)
 await files.getByLabel('Chọn tệp đính kèm',{exact:true}).setInputFiles({name:'browser-draft.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4 browser draft, never uploaded')})
 await tab('Vị trí');await expect(detail.getByText('3 đối tượng CAD trên bản đồ',{exact:true})).toBeVisible({timeout:30000})
 await detail.getByRole('button',{name:'GPS đã lưu',exact:true}).click();await expect(detail.getByText('Phiếu chưa có GPS',{exact:true})).toBeVisible()
 if(await page.evaluate(()=>window.__changeGpsCalls))throw new Error('GPS requested without a click')
 await detail.getByRole('button',{name:'Lấy GPS từ thiết bị',exact:true}).click();await expect(detail.getByText('Vị trí vừa lấy · chưa lưu',{exact:true})).toBeVisible();await detail.getByLabel('Ghi chú GPS',{exact:true}).fill('Bản nháp GPS trong trình duyệt')
 await tab('Tổng quan');await tab('Tài liệu');await expect(files.getByLabel('Chọn tệp đính kèm',{exact:true})).toHaveValue(/browser-draft.pdf$/)
 await screen.getByRole('button',{name:'Tải lại',exact:true}).click();await expect(detail.locator('.lch-refreshing')).toHaveCount(0);await expect(files.getByLabel('Chọn tệp đính kèm',{exact:true})).toHaveValue(/browser-draft.pdf$/)
 await tab('Vị trí');await expect(detail.getByLabel('Ghi chú GPS',{exact:true})).toHaveValue('Bản nháp GPS trong trình duyệt');await expect(detail.getByText('Vị trí vừa lấy · chưa lưu',{exact:true})).toBeVisible()
 pass('switching tabs and refreshing retain the selected file and unsaved GPS draft without writing either')
 await tab('Tổng quan');await more('Sửa nội dung');await expect(page.getByRole('dialog')).toBeVisible();await page.getByRole('dialog').getByRole('button',{name:'Hủy',exact:true}).click();await expect(detail.getByRole('button',{name:'Thao tác phiếu',exact:true})).toBeFocused()
 await detail.getByRole('button',{name:'Thao tác phiếu',exact:true}).click();await page.keyboard.press('Escape');await expect(detail.locator('.lch-more-menu')).not.toHaveAttribute('open','');await expect(detail).toBeVisible()
 pass('secondary actions open existing dialogs and cancel/Escape restore a usable focus target')
 if(sample.landId){await detail.getByRole('button',{name:`${sample.landCode} · ${sample.landName}`,exact:true}).click();await expect(page.getByRole('region',{name:'Hồ sơ khu đất đầy đủ',exact:true})).toBeVisible();await nav();await listReady()}
 pass('linked dossiers remain directly reachable from the overview')
 let failDetail=true
 await page.route(`**/api/land/changes/${sample.id}`,r=>failDetail ? r.fulfill({status:503,json:{error:{message:'QA lỗi chi tiết phiếu'}}}) : r.continue())
 await screen.locator(`[data-change-id="${sample.id}"]`).click();await expect(detail.getByRole('alert')).toContainText('QA lỗi chi tiết');await expect(detail.getByRole('button',{name:'Phân công',exact:true})).toBeDisabled()
 failDetail=false;await detail.getByRole('button',{name:'Thử lại phiếu',exact:true}).click();await selectedReady();await expect(detail.getByRole('button',{name:'Phân công',exact:true})).toBeEnabled()
 pass('failed detail fetches cannot enable mutations from an old list snapshot; retry loads the current record')
 let failHistory=true
 await page.route(`**/api/land/changes/${sample.id}/history`,r=>failHistory ? r.fulfill({status:503,json:{error:{message:'QA lỗi lịch sử riêng'}}}) : r.continue())
 await screen.getByRole('button',{name:'Tải lại',exact:true}).click();await selectedReady();await tab('Lịch sử');await expect(detail.getByRole('region',{name:'Lịch sử hồ sơ',exact:true}).getByRole('alert')).toContainText('QA lỗi lịch sử')
 await expect(detail.getByRole('button',{name:'Phân công',exact:true})).toBeEnabled();failHistory=false;await detail.getByRole('button',{name:'Thử lại lịch sử',exact:true}).click();await expect(detail.locator('.lch-history-error')).toHaveCount(0)
 await tab('Tổng quan')
 pass('history errors and retries are independent of the detail and its permitted actions')
 await screen.getByRole('button',{name:'Ghi nhận hiện trạng',exact:true}).click();await screen.getByRole('button',{name:'Theo vị trí CAD Phiếu chưa liên kết hồ sơ',exact:true}).click();await expect(page.getByRole('dialog')).toBeVisible();await page.getByRole('dialog').getByRole('button',{name:'Hủy',exact:true}).click()
 pass('the creation menu clearly distinguishes a linked dossier from a standalone CAD-position observation')
 await fs.mkdir('output/changes-redesign',{recursive:true});await page.screenshot({path:'output/changes-redesign/final-desktop-overview.png'});await tab('Lịch sử');await page.screenshot({path:'output/changes-redesign/final-desktop-history.png'});await tab('Vị trí');await page.screenshot({path:'output/changes-redesign/final-desktop-position.png'});await tab('Tài liệu');await page.screenshot({path:'output/changes-redesign/final-desktop-files.png'});await tab('Tổng quan')
 for(const width of [1366,1024,900,768,390,360]){await page.setViewportSize({width,height:844});if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw new Error(`${width}px horizontal overflow`);await expect(detail).toBeVisible();if(width<=900)await expect(detail.getByRole('button',{name:'Danh sách',exact:true})).toBeInViewport();if(width===390)await page.screenshot({path:'output/changes-redesign/final-mobile-detail.png'})}
 await detail.getByRole('button',{name:'Danh sách',exact:true}).click();await expect(screen.getByLabel('Tìm phiếu hiện trạng',{exact:true})).toBeVisible();await expect(screen.locator(`[data-change-id="${sample.id}"]`)).toBeFocused();await page.screenshot({path:'output/changes-redesign/final-mobile-list.png'})
 await screen.locator(`[data-change-id="${sample.id}"]`).click();await tab('Tài liệu');await expect(files.getByLabel('Chọn tệp đính kèm',{exact:true})).toHaveValue('');await tab('Tổng quan')
 pass('desktop/tablet/390/360px layouts fit and mobile returns to the selected row without losing the list context')
 await page.setViewportSize({width:844,height:390});await detail.getByRole('tab',{name:'Tài liệu',exact:true}).scrollIntoViewIfNeeded();await tab('Tài liệu');await expect(files.getByLabel('Chọn tệp đính kèm',{exact:true})).toBeVisible();await detail.getByRole('button',{name:'Danh sách',exact:true}).scrollIntoViewIfNeeded();await detail.getByRole('button',{name:'Danh sách',exact:true}).click();await expect(screen.locator('.lch-list')).toBeVisible();await screen.getByRole('button',{name:'Ghi nhận hiện trạng',exact:true}).scrollIntoViewIfNeeded();await screen.getByRole('button',{name:'Ghi nhận hiện trạng',exact:true}).click();const standalone=screen.getByRole('button',{name:'Theo vị trí CAD Phiếu chưa liên kết hồ sơ',exact:true});await standalone.scrollIntoViewIfNeeded();await expect(standalone).toBeInViewport();await standalone.focus();await page.keyboard.press('Escape');await page.setViewportSize({width:1440,height:1000})
 pass('short landscape screens scroll through detail controls and return to the list')
 await screen.getByLabel('Đã xóa',{exact:true}).check();await listReady();const deleted=await api(`changes?${scope}&deleted=deleted`);await expect(screen.locator('.lch-list-row')).toHaveCount(deleted.items.length);await screen.getByLabel('Đã xóa',{exact:true}).uncheck();await listReady()
 pass('the deletion scope uses actual server data and remains separate from active observations')
 let release;const gate=new Promise(resolve=>{release=resolve});let arrived;const arrivedPromise=new Promise(resolve=>{arrived=resolve})
 await page.route(`**/api/land/changes/${sample.id}`,async r=>{arrived();await gate;await r.fulfill({json:sample}).catch(()=>{})})
 await screen.locator(`[data-change-id="${sample.id}"]`).click();await arrivedPromise;await page.getByRole('button',{name:'Cách sử dụng',exact:true}).click();const response=page.waitForResponse(r=>r.url().endsWith(`/changes/${sample.id}`));release();await response;await expect(page.getByRole('region',{name:'Hướng dẫn sử dụng đất đai',exact:true})).toBeVisible();await expect(screen).toHaveCount(0)
 await page.unroute(`**/api/land/changes/${sample.id}`);await nav();await listReady()
 pass('a late detail response cannot replace a newer navigation choice')
 let total=101;const fixture=Array.from({length:101},(_,i)=>({...sample,id:`qa-change-${i}`,changeCode:`QA-${i+1}`,title:`Browser-only pagination fixture ${i+1}`}))
 await page.route('**/api/land/changes?**',r=>{const offset=Number(new URL(r.request().url()).searchParams.get('offset'));return r.fulfill({json:{items:fixture.slice(0,total).slice(offset,offset+50),meta:{offset,total,limit:50}}})})
 await screen.getByRole('button',{name:'Tải lại',exact:true}).click();await listReady();await expect(screen.locator('.lch-list-row')).toHaveCount(50)
 await screen.getByRole('button',{name:'Sau',exact:true}).click();await listReady();await expect(screen.locator('.lch-list-row').first()).toContainText('QA-51');await screen.getByRole('button',{name:'Sau',exact:true}).click();await listReady();await expect(screen.locator('.lch-list-row')).toHaveCount(1);await expect(screen.getByRole('button',{name:'Sau',exact:true})).toBeDisabled()
 total=1;await screen.getByRole('button',{name:'Tải lại',exact:true}).click();await listReady();await expect(screen.locator('.lch-list-row').first()).toContainText('QA-1');await expect(screen.getByRole('button',{name:'Trước',exact:true})).toBeDisabled()
 pass('50-row pagination and result shrinkage recover to the correct page (browser fixture)')
 for(const [name,role,self] of [['manager','manager',true],['technician assigned to this observation','technician',true],['technician assigned elsewhere','technician',false]]){
  const restricted=await context.newPage();restricted.on('pageerror',e=>errors.push(e.message));await restricted.route('**/api/land/catalogs',async r=>{const response=await r.fetch();const c=await response.json();c.actor.role=role;if(!self)c.actor.id='00000000-0000-4000-8000-000000000099';c.permissions={...c.permissions,canDelete:false,canAssign:role==='manager',canCreateObject:role==='manager'};await r.fulfill({response,json:c})})
  await restricted.goto(base);await restricted.getByRole('button',{name:'3. Phiếu hiện trạng',exact:true}).click();await restricted.getByLabel('Dữ liệu mô phỏng',{exact:true}).check();await restricted.locator(`[data-change-id="${sample.id}"]`).click();const card=restricted.getByRole('complementary',{name:'Chi tiết phiếu hiện trạng',exact:true});await expect(card.locator('.lch-description')).toBeVisible()
  if(role==='manager')await expect(card.getByRole('button',{name:'Phân công',exact:true})).toBeVisible();else await expect(card.getByRole('button',{name:'Phân công',exact:true})).toHaveCount(0)
  if(self){await expect(card.getByRole('button',{name:'Chuyển trạng thái',exact:true})).toBeVisible();await card.getByRole('button',{name:'Thao tác phiếu',exact:true}).click();await expect(card.getByRole('button',{name:'Sửa nội dung',exact:true})).toBeVisible();await expect(card.getByRole('button',{name:'Xóa phiếu',exact:true})).toHaveCount(0)}else{await expect(card.getByRole('button',{name:'Chuyển trạng thái',exact:true})).toHaveCount(0);await expect(card.getByRole('button',{name:'Thao tác phiếu',exact:true})).toHaveCount(0);await card.getByRole('tab',{name:'Vị trí',exact:true}).click();await expect(card.getByRole('button',{name:'Lấy GPS từ thiết bị',exact:true})).toHaveCount(0)}
  await restricted.close();pass(`${name}: detail controls follow the supplied role and assignment (UI role fixture)`)
 }
 if(errors.length)throw new Error(errors.join('\n'))
 if(mutations.length || (await api('changes?limit=1')).meta.total!==before)throw new Error('Read-only UI checks wrote business data')
 pass('no uncaught browser errors or business-data mutations')
 console.log(`Land changes check PASS: ${checks} checks`)
}catch(e){await fs.mkdir('output/changes-redesign',{recursive:true});await page.screenshot({path:'output/changes-redesign/failure.png',fullPage:true}).catch(()=>{});throw e}finally{await browser.close()}
