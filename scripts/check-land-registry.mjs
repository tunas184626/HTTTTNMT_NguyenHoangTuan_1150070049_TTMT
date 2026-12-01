import {chromium,expect} from '@playwright/test'
import fs from 'node:fs/promises'

// Read-only real API checks. Pagination and UI role fixtures are browser-only.
const base=process.env.LAND_REGISTRY_BASE_URL ?? 'http://127.0.0.1:5174'
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname)) throw new Error('Use a local workspace')
const api=async path=>{const r=await fetch(`${base}/api/land/${path}`);if(!r.ok) throw new Error(`${path}: ${r.status}`);return r.json()}
const catalog=await api('catalogs');const space=catalog.spaces.find(s=>s.code==='cad_base')
const scope=`cadSpaceId=${space.id}&isSimulated=true`
const demo=await api(`objects?${scope}&limit=20`)
if(!demo.items.length) throw new Error('Needs the existing simulated dossiers; this check creates no data')
const before=(await api('objects?limit=1')).meta.total
let checks=0;const pass=s=>{checks++;console.log(`PASS ${s}`)}
const browser=await chromium.launch({headless:true});const context=await browser.newContext({locale:'vi-VN',viewport:{width:1440,height:1000}})
await context.route(/https:\/\/((tile\.openstreetmap\.org)|(server|services)\.arcgisonline\.com)\//,r=>r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"/>'}))
const page=await context.newPage();const errors=[];const mutations=[];let objectRequests=0
page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(r.url().includes('/api/land/objects?')) objectRequests++;if(r.url().includes('/api/land/') && !['GET','HEAD'].includes(r.method())) mutations.push(r.url())})
const registry=page.getByRole('region',{name:'Danh mục hồ sơ khu đất',exact:true})
const input=registry.getByLabel('Tên hoặc mã hồ sơ',{exact:true});const filters=registry.locator('#land-registry-filters')
const ready=async()=>expect(registry.locator('.lr-results-bar p')).toHaveText(/\d.*hồ sơ phù hợp/)
const openFilters=async()=>registry.getByRole('button',{name:'Mở bộ lọc hồ sơ',exact:true}).click()
const search=async value=>{await input.fill(value);await registry.getByRole('button',{name:'Tìm hồ sơ',exact:true}).click();await ready()}
const reset=async()=>{const b=registry.locator('.lr-applied-filters .lr-clear-all');if(await b.count()){await b.click();await ready()}}
try{
 await page.goto(base);await page.getByRole('button',{name:'2. Hồ sơ khu đất',exact:true}).click();await page.getByRole('combobox',{name:'Không gian CAD',exact:true}).selectOption(space.id);await page.getByLabel('Dữ liệu mô phỏng',{exact:true}).check();await ready()
 await expect(filters).toHaveCount(0);await expect(input).toBeVisible();await expect(registry.locator('.lr-results-bar p')).toHaveText(`${demo.meta.total} hồ sơ phù hợp`)
 await expect(registry.locator('.lr-table-wrap tbody tr')).toHaveCount(demo.items.length)
 pass('entry has a visible search, collapsed advanced filters and real server totals')
 const statusTabs=registry.getByRole('group',{name:'Lọc nhanh trạng thái hồ sơ',exact:true})
 await statusTabs.getByRole('button',{name:'Đã đối chiếu',exact:true}).click();await ready()
 const reviewed=await api(`objects?${scope}&recordStatus=source_reviewed`);await expect(registry.locator('.lr-results-bar p')).toHaveText(`${reviewed.meta.total} hồ sơ phù hợp`)
 await statusTabs.getByRole('button',{name:'Chờ đối chiếu',exact:true}).click();await ready();await expect(registry.locator('.lr-empty')).toContainText('Chưa có hồ sơ phù hợp')
 await registry.locator('.lr-empty').getByRole('button',{name:'Xem tất cả hồ sơ',exact:true}).click();await ready()
 pass('quick status tabs filter immediately and empty results offer a direct return to all dossiers')
 await openFilters();await registry.getByLabel('Đơn vị quản lý',{exact:true}).fill('QA-not-applied')
 await expect(registry.locator('.lr-results-bar p')).toHaveText(`${demo.meta.total} hồ sơ phù hợp`)
 await registry.getByLabel('Đơn vị quản lý',{exact:true}).press('Escape');await expect(filters).toHaveCount(0)
 await expect(registry.getByRole('button',{name:'Mở bộ lọc hồ sơ',exact:true})).toBeFocused()
 await openFilters();await expect(registry.getByLabel('Đơn vị quản lý',{exact:true})).toHaveValue('');await registry.getByRole('button',{name:'Đóng',exact:true}).click()
 pass('filter edits remain staged; Escape discards them and restores focus')
 const sample=demo.items.find(o=>o.objectType==='facility_site') ?? demo.items[0]
 await input.fill(sample.landCode);await openFilters();await registry.getByLabel('Loại hồ sơ',{exact:true}).selectOption(sample.objectType);await registry.getByLabel('GPS thực địa',{exact:true}).selectOption(sample.gpsPoint ? 'with' : 'without');await registry.getByRole('button',{name:'Lọc hồ sơ',exact:true}).click();await ready()
 await expect(registry.locator('.lr-results-bar p')).toHaveText('1 hồ sơ phù hợp');await expect(input).toHaveValue(sample.landCode)
 const download=page.waitForEvent('download');const csvRequest=page.waitForRequest(r=>r.url().includes('/objects/export.csv?'));await registry.getByRole('button',{name:'Xuất CSV theo bộ lọc',exact:true}).click()
 const csv=await fs.readFile(await (await download).path(),'utf8');const q=new URL((await csvRequest).url()).searchParams
 if(!csv.includes(sample.landCode) || demo.items.some(o=>o.id!==sample.id && csv.includes(o.landCode)) || q.get('search')!==sample.landCode || q.get('objectType')!==sample.objectType || q.has('offset')) throw new Error('CSV differs from committed filters')
 pass('advanced filters include the search draft, and CSV exports exactly those conditions without page offsets')
 await registry.getByRole('button',{name:`Bỏ điều kiện: ${sample.gpsPoint ? 'Có GPS' : 'Chưa có GPS'}`,exact:true}).click();await ready()
 await expect(registry.getByRole('button',{name:'Mở bộ lọc hồ sơ',exact:true}).locator('b')).toHaveText('1')
 pass('a chip removes only its condition and updates the active advanced-filter count')
 await registry.getByLabel('Sắp xếp',{exact:true}).selectOption('name_desc');await ready()
 await registry.getByRole('button',{name:'Mở hồ sơ',exact:true}).click();await expect(page.getByRole('region',{name:'Hồ sơ khu đất đầy đủ',exact:true})).toBeVisible();await page.getByRole('button',{name:'← Danh mục hồ sơ',exact:true}).click();await ready()
 await expect(input).toHaveValue(sample.landCode);await expect(registry.getByLabel('Sắp xếp',{exact:true})).toHaveValue('name_desc');await expect(registry.locator('.lr-results-bar p')).toHaveText('1 hồ sơ phù hợp')
 pass('opening a real dossier and returning preserves committed search, filters and sorting')
 const countBeforeMap=objectRequests
 await registry.getByRole('button',{name:'Xem bản đồ hồ sơ',exact:true}).click();await expect(registry.getByText('3 đối tượng CAD trên bản đồ',{exact:true})).toBeVisible({timeout:30000});await expect(registry.locator('.lr-map-row')).toHaveCount(1)
 if(objectRequests!==countBeforeMap) throw new Error('Changing presentation refetched the object list')
 await registry.locator('.lr-map-row').click();await expect(page.getByRole('region',{name:'Hồ sơ khu đất đầy đủ',exact:true})).toBeVisible();await page.getByRole('button',{name:'← Danh mục hồ sơ',exact:true}).click();await ready()
 await expect(registry.getByRole('button',{name:'Xem bản đồ hồ sơ',exact:true})).toHaveAttribute('aria-pressed','true')
 await registry.getByRole('button',{name:'Xem bảng hồ sơ',exact:true}).click();await reset()
 pass('map and list share one result set; a map-side record opens directly and the chosen view is restored')
 const queryEvent=page.waitForRequest(r=>r.url().includes('/objects?') && new URL(r.url()).searchParams.get('search')==='all');await search('all');await queryEvent
 const literal=await api(`objects?${scope}&search=all`);await expect(registry.locator('.lr-results-bar p')).toHaveText(`${literal.meta.total} hồ sơ phù hợp`);await reset()
 pass('literal search words such as all are retained rather than mistaken for select defaults')
 let csvFailure=true
 await page.route('**/api/land/objects/export.csv?**',r=>csvFailure ? r.fulfill({status:503,json:{error:{message:'QA lỗi xuất hồ sơ'}}}) : r.continue())
 await registry.getByRole('button',{name:'Xuất CSV theo bộ lọc',exact:true}).click();await expect(registry.getByRole('alert')).toContainText('QA lỗi xuất')
 await registry.getByRole('button',{name:'Làm mới danh mục',exact:true}).click();await ready();await expect(registry.getByRole('alert')).toContainText('QA lỗi xuất')
 csvFailure=false;const successfulDownload=page.waitForEvent('download');await registry.getByRole('button',{name:'Xuất CSV theo bộ lọc',exact:true}).click();await successfulDownload;await expect(registry.getByRole('alert')).toHaveCount(0)
 pass('CSV errors remain independent of successful list refreshes and can be retried')
 let listFailure=true
 await page.route('**/api/land/objects?**',r=>listFailure ? r.fulfill({status:503,json:{error:{message:'QA lỗi danh mục'}}}) : r.continue())
 await registry.getByRole('button',{name:'Làm mới danh mục',exact:true}).click();await expect(registry.getByRole('alert')).toContainText('QA lỗi danh mục');await expect(registry.locator('.lr-results-bar p')).toHaveText('Chưa tải được danh mục hồ sơ.')
 await expect(registry.getByRole('button',{name:'Xuất CSV theo bộ lọc',exact:true})).toBeDisabled()
 listFailure=false;await registry.getByRole('button',{name:'Thử lại',exact:true}).click();await ready();await expect(registry.getByRole('alert')).toHaveCount(0)
 pass('list errors stop loading, disable stale exports and recover through retry')
 await openFilters();await registry.getByLabel('Phạm vi hồ sơ',{exact:true}).selectOption('deleted');await registry.getByRole('button',{name:'Lọc hồ sơ',exact:true}).click();await ready()
 await expect(registry.locator('.lr-deleted-note')).toContainText('Hồ sơ đã xóa mềm');await registry.getByRole('button',{name:'Về hồ sơ hiện có',exact:true}).click();await ready()
 pass('admin deletion scope is explicit and can return directly to existing records')
 await fs.mkdir('output/registry-redesign',{recursive:true});await registry.evaluate(e=>{e.scrollTop=0});await page.screenshot({path:'output/registry-redesign/final-desktop.png'})
 await openFilters();await page.screenshot({path:'output/registry-redesign/final-desktop-filters.png'});await registry.getByRole('button',{name:'Đóng',exact:true}).click()
 for(const width of [1366,1100,1024,768,390,360]){
  await page.setViewportSize({width,height:844});await registry.evaluate(e=>{e.scrollTop=0})
  if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)) throw new Error(`${width}px page overflows`)
  if(width<=1100){await expect(registry.locator('.lr-table-wrap')).toBeHidden();await expect(registry.locator('.lr-record-cards')).toBeVisible()}
  if(width===390){await page.screenshot({path:'output/registry-redesign/final-mobile.png'});await openFilters();await expect(registry.getByRole('button',{name:'Lọc hồ sơ',exact:true})).toBeVisible();await page.screenshot({path:'output/registry-redesign/final-mobile-filters.png',fullPage:true});await registry.getByRole('button',{name:'Đóng',exact:true}).click()}
 }
 pass('desktop/tablet/390/360px layouts fit and narrow screens use cards with reachable filter actions')
 await registry.getByRole('button',{name:'Xem bản đồ hồ sơ',exact:true}).click();await expect(registry.getByText('3 đối tượng CAD trên bản đồ',{exact:true})).toBeVisible();await registry.locator('.lr-map-list').scrollIntoViewIfNeeded();await expect(registry.locator('.lr-map-row').first()).toBeInViewport();await page.screenshot({path:'output/registry-redesign/final-mobile-map.png',fullPage:true})
 await registry.getByRole('button',{name:'Xem bảng hồ sơ',exact:true}).click();await page.setViewportSize({width:1440,height:1000})
 pass('mobile map keeps its complete drawing and a usable dossier list below it')
 let total=41
 const fixture=Array.from({length:41},(_,i)=>({...sample,id:`qa-registry-${i}`,landCode:`QA-${i+1}`,name:`Pagination fixture ${i+1}`,declaredAreaM2:1234.5,areaSource:'Browser-only test fixture'}))
 await page.route('**/api/land/objects?**',r=>{const offset=Number(new URL(r.request().url()).searchParams.get('offset'));return r.fulfill({json:{items:fixture.slice(0,total).slice(offset,offset+20),meta:{total,offset,limit:20}}})})
 await registry.getByRole('button',{name:'Làm mới danh mục',exact:true}).click();await ready();await expect(registry.locator('.lr-table-wrap tbody tr')).toHaveCount(20)
 await expect(registry.locator('.lr-area').first()).toHaveText('1.234,5 m²')
 await registry.getByRole('button',{name:'Hồ sơ sau',exact:true}).click();await ready();await expect(registry.locator('.lr-record-identity').first()).toHaveAttribute('aria-label','QA-21')
 await registry.getByRole('button',{name:'Hồ sơ sau',exact:true}).click();await ready();await expect(registry.locator('.lr-table-wrap tbody tr')).toHaveCount(1);await expect(registry.getByRole('button',{name:'Hồ sơ sau',exact:true})).toBeDisabled()
 pass('20-row pagination and documented-area formatting use real response metadata (browser fixture)')
 total=1;await registry.getByRole('button',{name:'Làm mới danh mục',exact:true}).click();await ready();await expect(registry.locator('.lr-record-identity').first()).toHaveAttribute('aria-label','QA-1');await expect(registry.getByRole('button',{name:'Hồ sơ trước',exact:true})).toBeDisabled()
 pass('a shrinking result set returns to a valid page instead of trapping the user on an empty page (browser fixture)')
 for(const role of ['manager','technician']){
  const restricted=await context.newPage();restricted.on('pageerror',e=>errors.push(e.message));await restricted.route('**/api/land/catalogs',async r=>{const response=await r.fetch();const c=await response.json();c.actor.role=role;c.permissions={...c.permissions,canDelete:false,canCreateObject:role==='manager'};await r.fulfill({response,json:c})})
  await restricted.goto(base);await restricted.getByRole('button',{name:'2. Hồ sơ khu đất',exact:true}).click();const screen=restricted.getByRole('region',{name:'Danh mục hồ sơ khu đất',exact:true});await screen.getByRole('button',{name:'Mở bộ lọc hồ sơ',exact:true}).click();await expect(screen.getByLabel('Phạm vi hồ sơ',{exact:true})).toHaveCount(0)
  if(role==='technician')await expect(screen.getByRole('button',{name:'Lập hồ sơ từ nguồn',exact:true})).toHaveCount(0)
  else await expect(screen.getByRole('button',{name:'Lập hồ sơ từ nguồn',exact:true}).first()).toBeVisible()
  await restricted.close();pass(`${role}: creation and deletion controls follow the supplied permissions (UI role fixture)`)
 }
 if(errors.length)throw new Error(errors.join('\n'))
 if(mutations.length || (await api('objects?limit=1')).meta.total!==before)throw new Error('Read-only test changed business data')
 pass('no uncaught browser errors or business-data mutations')
 console.log(`Land registry check PASS: ${checks} checks`)
}catch(e){await fs.mkdir('output/registry-redesign',{recursive:true});await page.screenshot({path:'output/registry-redesign/failure.png',fullPage:true}).catch(()=>{});throw e}finally{await browser.close()}
