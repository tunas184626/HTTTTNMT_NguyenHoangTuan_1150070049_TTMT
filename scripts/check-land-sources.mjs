import {chromium,expect} from '@playwright/test'
import fs from 'node:fs/promises'

// Uses imported CAD and existing demo records. No mutations are sent to the API.
const base=process.env.LAND_SOURCES_BASE_URL ?? 'http://127.0.0.1:5174'
if(!['127.0.0.1','localhost'].includes(new URL(base).hostname)) throw new Error('Use a local workspace')
const api=async(path)=>{const r=await fetch(`${base}/api/land/${path}`);if(!r.ok) throw new Error(`${path}: ${r.status}`);return r.json()}
const catalog=await api('catalogs');const space=catalog.spaces.find(s=>s.code==='cad_base')
const scope=`cadSpaceId=${space.id}&isSimulated=false`
const first=await api(`features?${scope}&limit=50`);const layers=(await api(`features/layers?${scope}`)).items
const demo=await api(`features?cadSpaceId=${space.id}&isSimulated=true&limit=50`)
const before=(await api('objects?limit=1')).meta.total
let checks=0;const pass=s=>{checks++;console.log(`PASS ${s}`)}
const browser=await chromium.launch({headless:true});const errors=[];const mutations=[]
const context=await browser.newContext({viewport:{width:1440,height:1000},locale:'vi-VN',permissions:['clipboard-read','clipboard-write']})
const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message))
page.on('request',r=>{if(r.url().includes('/api/land/') && !['GET','HEAD'].includes(r.method())) mutations.push(r.method()+' '+r.url())})
await context.route(/https:\/\/((tile\.openstreetmap\.org)|(server|services)\.arcgisonline\.com)\//,r=>r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"/>'}))
const sources=page.getByRole('region',{name:'Danh sách, bản vẽ và chi tiết',exact:true})
const detail=page.getByRole('complementary',{name:'Chi tiết nguồn CAD',exact:true})
const input=page.getByLabel('Tìm kiếm hồ sơ hoặc feature',{exact:true})
const search=async(value)=>{await input.fill(value);const req=page.waitForResponse(r=>r.url().includes('/api/land/features?') && new URL(r.url()).searchParams.get('search')===(value || ''));await sources.getByRole('button',{name:'Tìm',exact:true}).click();await req;await expect(sources.locator('.lc-list-loading')).toHaveCount(0)}
const ready=async()=>expect(sources.getByText(`${first.meta.total.toLocaleString('vi-VN')} đối tượng CAD trên bản đồ`,{exact:true})).toBeVisible({timeout:30000})
try{
 await page.goto(base);await page.getByRole('button',{name:'1. Nguồn CAD',exact:true}).click();await page.getByRole('combobox',{name:'Không gian CAD',exact:true}).selectOption(space.id);await ready()
 await expect(sources.locator('.lc-source-row')).toHaveCount(50);await expect(detail).toHaveCount(0)
 await expect(sources.getByRole('button',{name:'Lớp và chú giải',exact:true})).toHaveAttribute('aria-expanded','false')
 pass('entry prioritizes the complete drawing, a 50-row list and collapsed map settings')
 const firstFeature=first.items[0]
 await sources.locator('.lc-source-row').first().click();await expect(detail.getByRole('heading',{name:firstFeature.name,exact:true})).toBeVisible()
 await expect(detail.locator('.lc-source-facts')).toContainText(firstFeature.sourceFilename);await expect(detail.locator('.lc-source-facts')).toContainText(firstFeature.cadLayer)
 await expect(detail.locator('.lc-provenance')).not.toHaveAttribute('open','')
 await expect(detail.getByRole('button',{name:'Lập hồ sơ nháp',exact:true})).toBeVisible()
 pass('selection reveals one source detail with provenance folded and the draft action available')
 const beforeWidth=(await sources.locator('.lc-map-panel').boundingBox()).width
 await sources.getByRole('button',{name:'Thu gọn danh sách nguồn',exact:true}).click()
 await expect(sources.locator('.lc-list-panel')).toBeHidden()
 if((await sources.locator('.lc-map-panel').boundingBox()).width<=beforeWidth) throw new Error('Collapsing the list did not enlarge the drawing')
 await sources.getByRole('button',{name:'Mở danh sách nguồn',exact:true}).click()
 pass('collapsing the list enlarges the map while retaining selected source detail')
 await detail.locator('.lc-provenance summary').click();await detail.getByRole('button',{name:'Sao chép mã nguồn',exact:true}).click()
 await expect(detail.getByRole('status')).toContainText('Đã sao chép')
 if(await page.evaluate(()=>navigator.clipboard.readText())!==firstFeature.sourceKey) throw new Error('Clipboard contains a different source identity')
 pass('provenance exposes the original identifiers and copies the exact source key')
 await search(firstFeature.sourceKey);await expect(sources.locator('.lc-source-row')).toHaveCount(1);await expect(detail).toHaveCount(0);await ready()
 pass('exact-key search filters only the list and clears the previous detail')
 await search('QA-source-that-does-not-exist-uuid');await expect(sources.locator('.lc-list-empty')).toContainText('Không tìm thấy nguồn');await ready()
 await sources.locator('.lc-list-empty').getByRole('button',{name:'Xóa tìm kiếm',exact:true}).click();await expect(sources.locator('.lc-source-row')).toHaveCount(50)
 pass('empty search results explain recovery without hiding the complete drawing')
 await sources.getByRole('button',{name:'Lớp và chú giải',exact:true}).click();const layer=layers.find(l=>l.count>0 && l.count<first.meta.total)
 await sources.getByLabel('Lớp CAD tham chiếu',{exact:true}).selectOption(layer.name)
 await expect(sources.getByText(`${layer.count.toLocaleString('vi-VN')} đối tượng CAD trên bản đồ`,{exact:true})).toBeVisible({timeout:30000})
 await expect(sources.locator('.lc-source-row')).toHaveCount(50)
 await sources.getByLabel('Hiện bản vẽ CAD đầy đủ',{exact:true}).uncheck();await expect(sources.getByRole('status')).toContainText('Đã ẩn bản vẽ CAD')
 await sources.getByLabel('Hiện bản vẽ CAD đầy đủ',{exact:true}).check();await sources.getByLabel('Lớp CAD tham chiếu',{exact:true}).selectOption('');await ready()
 pass('map layer selection and visibility work independently of list pagination and search')
 let failList=true
 await page.route('**/api/land/features?**',r=>failList ? r.fulfill({status:503,json:{error:{message:'QA lỗi danh sách nguồn'}}}) : r.continue())
 await sources.getByRole('button',{name:'Tải lại',exact:true}).click();await expect(sources.getByRole('alert')).toContainText('QA lỗi danh sách');await ready()
 failList=false;await sources.getByRole('button',{name:'Thử lại danh sách',exact:true}).click();await expect(sources.locator('.lc-source-row')).toHaveCount(50);await expect(sources.getByRole('alert')).toHaveCount(0)
 pass('list failures stop loading and recover while the map remains usable')
 let failDrawing=true
 await page.route('**/api/land/features/overview?**',r=>failDrawing ? r.fulfill({status:503,json:{error:{message:'QA lỗi bản vẽ'}}}) : r.continue())
 await sources.getByLabel('Lớp CAD tham chiếu',{exact:true}).selectOption(layer.name);await expect(sources.getByRole('alert')).toContainText('QA lỗi bản vẽ')
 await expect(sources.getByRole('status')).toContainText('Chưa tải được bản vẽ')
 failDrawing=false;await sources.getByRole('button',{name:'Thử lại bản vẽ',exact:true}).click();await expect(sources.getByText(`${layer.count.toLocaleString('vi-VN')} đối tượng CAD trên bản đồ`,{exact:true})).toBeVisible({timeout:30000})
 await expect(sources.getByRole('alert')).toHaveCount(0)
 pass('drawing failures have their own retry and never remain in an endless loading state')
 await sources.getByLabel('Lớp CAD tham chiếu',{exact:true}).selectOption('');await ready();await sources.getByRole('button',{name:'Lớp và chú giải',exact:true}).click()
 await search(firstFeature.sourceKey);await page.getByLabel('Dữ liệu mô phỏng',{exact:true}).check();await expect(input).toHaveValue('');await expect(sources.locator('.lc-source-row')).toHaveCount(demo.items.length)
 pass('changing data scope clears source-specific search and selection instead of leaving an empty list')
 const linked=demo.items.find(f=>f.linkedObjects?.length)
 if(!linked) throw new Error('Existing source-linked demo dossier missing')
 await sources.locator('.lc-source-row').filter({hasText:linked.name}).click()
 await detail.getByRole('region',{name:'Hồ sơ liên kết nguồn',exact:true}).getByRole('button',{name:new RegExp(linked.linkedObjects[0].landCode)}).click()
 await expect(page.getByRole('region',{name:'Hồ sơ khu đất đầy đủ',exact:true})).toBeVisible()
 await page.getByRole('button',{name:'1. Nguồn CAD',exact:true}).click();await expect(sources.locator('.lc-source-row')).toHaveCount(demo.items.length)
 pass('an existing linked dossier opens directly from its source card')
 await fs.mkdir('output/source-redesign',{recursive:true});await page.screenshot({path:'output/source-redesign/final-desktop.png'})
 await sources.locator('.lc-source-row').first().click();await page.screenshot({path:'output/source-redesign/final-desktop-selected.png'})
 for(const name of ['Lập hồ sơ nháp','Tạo hồ sơ từ feature']){await detail.getByRole('button',{name,exact:true}).click();await expect(page.getByRole('dialog')).toBeVisible();await page.getByRole('dialog').getByRole('button',{name:'Hủy',exact:true}).click()}
 await detail.locator('.lc-source-extra summary').click();await detail.getByRole('button',{name:'Ghi nhận hiện trạng',exact:true}).click();await expect(page.getByRole('dialog')).toBeVisible();await page.getByRole('dialog').getByRole('button',{name:'Hủy',exact:true}).click()
 pass('draft, immediate creation and unlinked observation actions retain their dialogs and cancel without writes')
 for(const width of [1366,1024,900,768,390,360]){
  await page.setViewportSize({width,height:844})
  if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)) throw new Error(`${width}px horizontal overflow`)
  if(width<=900){await expect(detail).toBeVisible();const box=await detail.locator('.lc-detail-actions').boundingBox();if(box.y+box.height>844) throw new Error('Mobile actions fall outside the viewport')}
 }
 await page.screenshot({path:'output/source-redesign/final-mobile-selected.png'});await detail.getByRole('button',{name:'Xem bản vẽ',exact:true}).click();await expect(detail).toBeHidden()
 await page.screenshot({path:'output/source-redesign/final-mobile-map.png'})
 await sources.locator('.lc-mobile-dock').getByRole('button',{name:/Danh sách/}).click();await expect(input).toBeVisible()
 await search(demo.items[0].sourceKey);await expect(input).toBeVisible();await expect(sources.locator('.lc-source-row')).toHaveCount(1)
 await sources.locator('.lc-source-row').last().click();await expect(detail).toBeVisible()
 await detail.getByRole('button',{name:'Lập hồ sơ nháp',exact:true}).click();await expect(page.getByRole('dialog')).toBeVisible();await page.getByRole('dialog').getByRole('button',{name:'Hủy',exact:true}).click()
 await detail.getByRole('button',{name:'Đóng chi tiết',exact:true}).click();await expect(detail).toHaveCount(0)
 await expect(sources.locator('.lc-mobile-dock').getByRole('button',{name:/Danh sách/})).toBeFocused()
 pass('1366/1024/900/768/390/360px layouts fit; mobile switches list/detail/map with reachable actions')
 await page.setViewportSize({width:844,height:390});await sources.locator('.lc-mobile-dock').scrollIntoViewIfNeeded();await sources.locator('.lc-mobile-dock').getByRole('button',{name:/Danh sách/}).click();await expect(input).toBeInViewport()
 pass('short landscape screens can scroll to the dock and operate the source list')
 for(const role of ['manager','technician']){
  const restricted=await context.newPage();restricted.on('pageerror',e=>errors.push(e.message))
  await restricted.route('**/api/land/catalogs',async route=>{const response=await route.fetch();const c=await response.json();c.actor.role=role;c.permissions={...c.permissions,canPromote:false,canCreateObject:role==='manager'};await route.fulfill({response,json:c})})
  await restricted.goto(base);await restricted.getByRole('button',{name:'1. Nguồn CAD',exact:true}).click();await restricted.locator('.lc-source-row').first().click()
  const card=restricted.getByRole('complementary',{name:'Chi tiết nguồn CAD',exact:true})
  await expect(card.getByRole('button',{name:'Tạo hồ sơ từ feature',exact:true})).toHaveCount(0)
  if(role==='manager') await expect(card.getByRole('button',{name:'Lập hồ sơ nháp',exact:true})).toBeVisible()
  else{await expect(card.getByRole('button',{name:'Lập hồ sơ nháp',exact:true})).toHaveCount(0);await expect(card.getByRole('button',{name:'Ghi nhận hiện trạng',exact:true})).toBeVisible()}
  await restricted.close();pass(`${role}: source actions follow the supplied permissions (UI role fixture)`)
 }
 if(errors.length) throw new Error(errors.join('\n'))
 if(mutations.length || (await api('objects?limit=1')).meta.total!==before) throw new Error('Read-only checks unexpectedly wrote business data')
 pass('no uncaught browser errors or business-data mutations')
 console.log(`Land sources check PASS: ${checks} checks`)
}finally{await browser.close()}
