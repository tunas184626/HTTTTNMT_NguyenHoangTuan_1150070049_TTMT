import { chromium,expect } from '@playwright/test'
import fs from 'node:fs/promises'

// Read-only regression on imported CAD. Never creates business records.
const base = process.env.LAND_MAP_BASE_URL ?? 'http://127.0.0.1:5174'
if (!['127.0.0.1','localhost'].includes(new URL(base).hostname)) throw new Error('Use a local test server')
const api = async (path) => {
  const response = await fetch(`${base}/api/land/${path}`)
  const data = await response.json()
  if (!response.ok) throw new Error(JSON.stringify(data))
  return data
}
let checks = 0
const pass = (s) => { checks++; console.log(`PASS ${s}`) }
const catalogs = await api('catalogs')
const drawings = new Map()
for (const space of catalogs.spaces) {
  const query = new URLSearchParams({ cadSpaceId: space.id,isSimulated: 'false' })
  const drawing = await api(`features/overview?${query}`)
  if (drawing.items.length !== drawing.meta.total || new Set(drawing.items.map((f) => f.id)).size !== drawing.meta.total || !drawing.meta.bounds || drawing.meta.srid !== 0) throw new Error(`Incomplete drawing: ${space.code}`)
  if (drawing.items.length < 1000) throw new Error('This check needs the imported CAD dataset')
  drawings.set(space.id,drawing)
  pass(`${space.code}: complete ${drawing.items.length}-feature overview has bounds, unique IDs and CAD SRID 0`)
}
const browser = await chromium.launch({ headless: true })
const errors = []
await fs.mkdir('output/land-map',{ recursive: true })
try {
  const page = await browser.newPage({ viewport: { width: 1600,height: 1000 } })
  page.on('pageerror',(e) => errors.push(e.message))
  await page.goto(base)
  await page.getByRole('button',{ name: '1. Nguồn CAD',exact: true }).click()
  await page.getByRole('button',{name:'Lớp và chú giải',exact:true}).click()
  await expect(page.getByLabel('Hiện bản vẽ CAD đầy đủ')).toBeChecked()
  const select = page.getByRole('combobox',{ name: 'Không gian CAD',exact: true })
  const cad = catalogs.spaces.find((s) => s.code === 'cad_base')
  for (const space of catalogs.spaces) {
    await select.selectOption(space.id)
    await expect(page.getByText(`${drawings.get(space.id).meta.total.toLocaleString('vi-VN')} đối tượng CAD trên bản đồ`,{ exact: true })).toBeVisible({ timeout: 30000 })
    await expect.poll(() => page.locator('.leaflet-overlay-pane canvas').evaluateAll((canvases) => canvases.reduce((total,c) => {
      const pixels = c.getContext('2d').getImageData(0,0,c.width,c.height).data
      for (let i=3;i<pixels.length;i+=16) if (pixels[i]) total++
      return total
    },0))).toBeGreaterThan(1000)
    await page.screenshot({ path: `output/land-map/${space.code}.png`,fullPage: true })
    pass(`${space.code}: imported drawing is actually painted in the browser`)
  }
  await select.selectOption(cad.id)
  const drawing = drawings.get(cad.id)
  const fullCount = page.getByText(`${drawing.meta.total.toLocaleString('vi-VN')} đối tượng CAD trên bản đồ`,{ exact: true })
  await expect(fullCount).toBeVisible({ timeout: 30000 })
  const pageOne = await api(`features?cadSpaceId=${cad.id}&limit=50`)
  const pageIds = new Set(pageOne.items.map((f) => f.id))
  const beyondPage = drawing.items.find((f) => !pageIds.has(f.id))
  const exact = await api(`features/${beyondPage.id}`)
  if (exact.id !== beyondPage.id || exact.cadSpaceId !== cad.id || !exact.sourceKey) throw new Error('Cannot resolve CAD beyond the first list page')
  pass('CAD features beyond the 50-row list retain exact geometry and provenance')
  await page.getByRole('button',{ name: 'Sau',exact: true }).click()
  await expect(page.getByText('Trang 2',{ exact: true })).toBeVisible()
  await expect(fullCount).toBeVisible()
  pass('list pagination does not remove features from the map')
  await page.getByRole('button',{ name: '2. Hồ sơ khu đất',exact: true }).click()
  await page.getByRole('button',{ name: 'Xem bản đồ hồ sơ',exact: true }).click()
  await expect(fullCount).toBeVisible()
  await expect(page.getByText('Chưa có đối tượng trong trang này',{ exact: true })).toHaveCount(0)
  pass('business records do not hide the source drawing when the record list is empty')
  await page.getByRole('button',{ name: '1. Nguồn CAD',exact: true }).click()
  await expect(fullCount).toBeVisible({timeout:30000})
  await page.getByRole('button',{ name: 'Toàn bộ bản vẽ',exact: true }).click()
  const box = await page.locator('.leaflet-container').boundingBox()
  const [minX,minY,maxX,maxY] = drawing.meta.bounds
  const zoom = Math.min(2,Math.floor(Math.log2(Math.min((box.width-70)/(maxX-minX),(box.height-70)/(maxY-minY)))))
  const scale = 2**zoom
  const points = drawing.items.filter((f) => f.geometry.type === 'Point' && !pageIds.has(f.id)).map((f) => ({
    x: box.x+box.width/2+(f.geometry.coordinates[0]-(minX+maxX)/2)*scale,
    y: box.y+box.height/2-(f.geometry.coordinates[1]-(minY+maxY)/2)*scale,
  })).filter((p) => p.x>box.x+45 && p.x<box.x+box.width-40 && p.y>box.y+200 && p.y<box.y+box.height-60)
  let picked = false
  for (const p of points.slice(0,8)) {
    const request = page.waitForResponse((r) => /\/api\/land\/features\/[a-f0-9-]{36}(?:\?|$)/.test(r.url()) && r.ok(),{ timeout: 1200 }).catch(() => null)
    await page.mouse.click(p.x,p.y)
    const response = await request
    if (response) {
      const feature = await response.json()
      await expect(page.getByRole('heading',{ name: feature.name,exact: true })).toBeVisible()
      picked = true; break
    }
  }
  if (!picked) throw new Error('Clicking CAD on canvas did not open its exact source record')
  await expect(page.getByLabel('Tìm kiếm hồ sơ hoặc feature',{exact:true})).toHaveValue('')
  await expect(page.locator('.lc-source-row')).toHaveCount(50)
  pass('clicking a source feature opens its exact detail without replacing the browsed list')
  await page.getByRole('button',{ name: '1. Nguồn CAD',exact: true }).click()
  await page.getByLabel('Dữ liệu mô phỏng',{ exact: true }).check()
  await expect(page.getByText('3 đối tượng CAD trên bản đồ',{ exact: true })).toBeVisible()
  await page.getByLabel('Dữ liệu mô phỏng',{ exact: true }).uncheck()
  await expect(fullCount).toBeVisible({ timeout: 30000 })
  pass('simulation toggle restores actual CAD with its own extent')
  await page.setViewportSize({ width: 390,height: 844 })
  await page.getByRole('button',{ name: 'Toàn bộ bản vẽ',exact: true }).click()
  if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth+1)) throw new Error('Mobile horizontal overflow')
  const mobileMap = await page.locator('.leaflet-container').boundingBox()
  if (mobileMap.y >= 844 || mobileMap.height < 320) throw new Error('Map is not visible on mobile entry')
  await page.screenshot({ path: 'output/land-map/mobile.png',fullPage: true })
  pass('mobile shows the drawing before the paginated source list without horizontal overflow')
  if (errors.length) throw new Error(errors.join('; '))
  pass('no uncaught browser errors')
  console.log(`Land map check PASS: ${checks} checks`)
} finally { await browser.close() }
