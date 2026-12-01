import { chromium, expect } from '@playwright/test'
import fs from 'node:fs/promises'

// Read-only against the main local workspace. Role/error/pagination fixtures
// are browser responses; signed JWT/PostGIS role checks live in land-workflow-check.
const base = process.env.LAND_WORK_HOME_BASE_URL ?? 'http://127.0.0.1:5174'
if (!['localhost','127.0.0.1'].includes(new URL(base).hostname)) throw new Error('Use a local workspace')
const api = async path => { const response = await fetch(`${base}/api/land/${path}`); if (!response.ok) throw new Error(`${path}: ${response.status}`); return response.json() }
const catalogs = await api('catalogs')
if (catalogs.actor.role !== 'admin') throw new Error('Read-only UI checks expect the local admin profile')
const pending = await api('work-queue')
const incomplete = await api('work-queue?queue=incomplete')
const unassigned = await api('work-queue?queue=unassigned')
let checks = 0
const pass = message => { checks++; console.log(`PASS ${message}`) }
const browser = await chromium.launch({ headless:true })
const context = await browser.newContext({ viewport:{width:1440,height:1000},locale:'vi-VN' })
await context.route(/https:\/\/((tile\.openstreetmap\.org)|(server|services)\.arcgisonline\.com)\//, route => route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"/>'}))
const page = await context.newPage()
const errors = [], writes = []
page.on('pageerror',error => errors.push(error.message))
page.on('request',request => { if (request.url().includes('/api/land/') && !['GET','HEAD'].includes(request.method())) writes.push(request.url()) })
const home = page.getByRole('region',{name:'Việc cần làm theo vai trò',exact:true})
const cards = home.getByRole('group',{name:'Nhóm công việc',exact:true})
const nav = () => page.getByRole('navigation',{name:'Không gian làm việc'}).getByRole('button',{name:'Việc cần làm',exact:true}).click()
const ready = async () => { await expect(home.locator('.lwh-list')).toHaveAttribute('aria-busy','false'); await expect(home.getByRole('alert')).toHaveCount(0) }
try {
  await page.goto(base); await ready()
  await expect(cards.locator('button[aria-pressed="true"]')).toContainText('Hồ sơ chờ đối chiếu')
  for (const queue of pending.queues) await expect(cards.locator('button').filter({has:page.locator(`.lwh-card-content strong`,{hasText:String(queue.total)})})).not.toHaveCount(0)
  await expect(home.locator('.lwh-work-row')).toHaveCount(pending.items.length)
  pass('admin lands on review work with counts and rows from the live API')
  await cards.getByRole('button',{name:/Hồ sơ cần bổ sung/}).click(); await ready()
  await expect(home.locator('.lwh-work-row')).toHaveCount(incomplete.items.length)
  const object = incomplete.items[0]
  if (object) {
    await home.locator(`[data-work-id="${object.id}"]`).click()
    await expect(page.getByRole('region',{name:'Hồ sơ khu đất đầy đủ',exact:true})).toBeVisible()
    await expect(page.getByRole('heading',{name:object.title,exact:true})).toBeVisible()
    await page.getByRole('button',{name:'Quay lại việc cần làm',exact:true}).click(); await ready()
    await expect(cards.locator('button[aria-pressed="true"]')).toContainText('Hồ sơ cần bổ sung')
  }
  pass('incomplete dossiers open their existing detail and return to the same queue')
  await cards.getByRole('button',{name:/Phiếu chưa phân công/}).click(); await ready()
  await expect(home.locator('.lwh-work-row')).toHaveCount(unassigned.items.length)
  const change = unassigned.items[0]
  if (change) {
    await home.locator(`[data-work-id="${change.id}"]`).click()
    await expect(page.getByRole('complementary',{name:'Chi tiết phiếu hiện trạng',exact:true}).getByRole('heading',{name:change.title,exact:true})).toBeVisible()
    await expect(page.getByRole('button',{name:'Phân công',exact:true})).toBeEnabled()
    await page.getByRole('button',{name:'Quay lại việc cần làm',exact:true}).click(); await ready()
  }
  pass('unassigned work opens the actual observation with its assignment action')
  const source = catalogs.spaces[0]
  await home.getByLabel('Nguồn CAD của công việc',{exact:true}).selectOption(source.id); await ready()
  const scoped = await api(`work-queue?queue=unassigned&cadSpaceId=${source.id}`)
  await expect(home.locator('.lwh-work-row')).toHaveCount(scoped.items.length)
  await page.getByLabel('Dữ liệu mô phỏng',{exact:true}).check(); await ready()
  await expect(home.locator('.lwh-demo')).toBeVisible()
  const demo = await api(`work-queue?queue=unassigned&cadSpaceId=${source.id}&isSimulated=true`)
  await expect(home.locator('.lwh-work-row')).toHaveCount(demo.items.length)
  await page.getByLabel('Dữ liệu mô phỏng',{exact:true}).uncheck(); await ready()
  await home.getByLabel('Nguồn CAD của công việc',{exact:true}).selectOption(''); await ready()
  pass('source and simulation scopes match the server and stay explicit')
  let fail = true
  await page.route('**/api/land/work-queue?**',route => fail ? route.fulfill({status:503,json:{error:{message:'QA mất kết nối'}}}) : route.continue())
  await home.getByRole('button',{name:'Làm mới công việc',exact:true}).click()
  await expect(home.getByRole('alert')).toContainText('QA mất kết nối')
  await expect(home.locator('.lwh-work-row')).toHaveCount(0)
  fail = false; await home.getByRole('button',{name:'Thử lại',exact:true}).click(); await ready()
  await page.unroute('**/api/land/work-queue?**')
  pass('failed loads hide stale actionable rows and provide a working retry')
  await fs.mkdir('output/work-home',{recursive:true})
  await cards.getByRole('button',{name:/Hồ sơ cần bổ sung/}).click(); await ready()
  await page.screenshot({path:'output/work-home/admin-desktop.png'})
  for (const width of [1024,768,390,360]) {
    await page.setViewportSize({width,height:844})
    if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) throw new Error(`Overflow at ${width}px`)
    await expect(home.getByLabel('Nguồn CAD của công việc',{exact:true})).toBeVisible()
    if (width===390) await page.screenshot({path:'output/work-home/admin-mobile.png'})
  }
  await page.setViewportSize({width:1440,height:1000})
  pass('desktop, tablet and 390/360px mobile fit without horizontal overflow')
  // Controlled UI profiles do not change local users or app configuration.
  let role='manager', actorId=catalogs.actor.id
  const sample = object ?? change ?? {id:'qa-row',kind:'objects',code:'QA-1',title:'Hồ sơ thử giao diện',status:'draft',priority:null,updatedAt:new Date().toISOString(),cadSpaceId:source.id,spaceName:source.name,reasons:['Hồ sơ nháp']}
  const items = Array.from({length:23},(_,i) => ({...sample,id:`qa-${i}`,code:`QA-${i+1}`,title:`Hồ sơ giao diện ${i+1}`}))
  await page.route('**/api/land/catalogs',route => route.fulfill({json:{...catalogs,actor:{...catalogs.actor,id:actorId,role},permissions:{...catalogs.permissions,canPromote:false,canDelete:false,canCreateObject:role==='manager',canEditObject:role==='manager',canAssign:role==='manager'}}}))
  await page.route('**/api/land/work-queue?**',route => {
    const params=new URL(route.request().url()).searchParams
    const queue=params.get('queue'),offset=Number(params.get('offset')),limit=Number(params.get('limit'))
    const keys=role==='manager' ? ['incomplete','unassigned'] : ['assigned_to_me']
    return route.fulfill({json:{actor:{...catalogs.actor,role},queue,queues:keys.map(key=>({key,total:items.length})),items:items.slice(offset,offset+limit),meta:{offset,limit,total:items.length},generatedAt:new Date().toISOString(),scope:{isSimulated:false,cadSpaceId:null}}})
  })
  await page.reload(); await ready()
  await expect(cards.getByRole('button')).toHaveCount(2)
  await expect(cards.locator('button[aria-pressed="true"]')).toContainText('Hồ sơ cần bổ sung')
  await expect(cards).not.toContainText('Hồ sơ chờ đối chiếu')
  pass('manager UI starts with incomplete dossiers and unassigned observations only')
  await home.getByRole('button',{name:'Trang công việc sau',exact:true}).click(); await ready()
  await expect(home.locator('.lwh-work-row')).toHaveCount(10)
  await expect(home.locator('.lwh-footer')).toContainText('11–20 / 23')
  await home.getByRole('button',{name:'Trang công việc sau',exact:true}).click(); await ready()
  await expect(home.locator('.lwh-work-row')).toHaveCount(3)
  await expect(home.getByRole('button',{name:'Trang công việc sau',exact:true})).toBeDisabled()
  items.splice(0,22)
  await home.getByRole('button',{name:'Làm mới công việc',exact:true}).click(); await ready()
  await expect(home.locator('.lwh-footer')).toContainText('1–1 / 1')
  pass('pagination covers the full queue and corrects the page after tasks disappear')
  role='technician'; items.length=0
  const assignedDemo=(await api('changes?isSimulated=true&limit=200')).items.find(item=>item.assignedTo && item.status!=='resolved')
  if (!assignedDemo) throw new Error('Needs an existing assigned demo observation; this check creates no records')
  actorId=assignedDemo.assignedTo
  items.push({id:assignedDemo.id,kind:'changes',code:assignedDemo.changeCode,title:assignedDemo.title,status:assignedDemo.status,priority:assignedDemo.priority,updatedAt:new Date().toISOString(),cadSpaceId:assignedDemo.cadSpaceId,spaceName:catalogs.spaces.find(space=>space.id===assignedDemo.cadSpaceId)?.name,reasons:['Tiếp tục và ghi kết quả xử lý']})
  await page.reload(); await ready()
  await expect(cards.getByRole('button')).toHaveCount(1)
  await expect(cards).toContainText('Phiếu được giao cho tôi')
  await home.locator(`[data-work-id="${assignedDemo.id}"]`).click()
  await expect(page.getByRole('complementary',{name:'Chi tiết phiếu hiện trạng',exact:true}).getByRole('heading',{name:assignedDemo.title,exact:true})).toBeVisible()
  await expect(page.getByRole('button',{name:'Chuyển trạng thái',exact:true})).toBeEnabled()
  await expect(page.getByRole('button',{name:'Chuyển trạng thái',exact:true})).toContainText(assignedDemo.status==='new' ? 'Bắt đầu xử lý' : 'Hoàn tất xử lý')
  await expect(page.getByRole('button',{name:'Phân công',exact:true})).toHaveCount(0)
  await page.getByRole('button',{name:'Quay lại việc cần làm',exact:true}).click();await ready()
  await page.screenshot({path:'output/work-home/technician-assigned.png'})
  pass('personal work opens an existing assigned observation with the permitted next action')
  items.length=0
  await page.reload(); await ready()
  await expect(cards.getByRole('button')).toHaveCount(1)
  await expect(cards).toContainText('Phiếu được giao cho tôi')
  await expect(home.getByRole('heading',{name:'Bạn chưa có phiếu cần xử lý',exact:true})).toBeVisible()
  await expect(home).not.toContainText('Phiếu chưa phân công')
  pass('technician sees a personal work entry with a clear empty state')
  await page.screenshot({path:'output/work-home/technician-empty.png'})
  await page.setViewportSize({width:390,height:844}); await page.screenshot({path:'output/work-home/technician-mobile.png'})
  await nav(); await ready()
  if (errors.length) throw new Error(errors.join('\n'))
  if (writes.length) throw new Error(`Unexpected mutations: ${writes.join(',')}`)
  pass('navigation has no browser errors and performs no business writes')
  console.log(`Work home UI PASS: ${checks} checks`)
} finally { await browser.close() }
