import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'

// Inventory only: no source edits, coordinate transforms or automatic promotion.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const vectorDir = path.join(root, 'public/data/cad-vector')
const readJson = (file) => {
  const text = fs.readFileSync(file, 'utf8')
  if (text.startsWith('version https://git-lfs.github.com/spec/')) {
    throw new Error(`Git LFS content is missing: ${path.relative(root, file)}. Run git lfs pull.`)
  }
  return JSON.parse(text)
}
const increment = (target, key) => { target[key ?? 'missing'] = (target[key ?? 'missing'] ?? 0) + 1 }
const digest = (value) => crypto.createHash('sha256').update(value).digest('hex')
const entityFile = path.join(vectorDir, 'entities.geojson')
const entities = readJson(entityFile)
const metadata = readJson(path.join(vectorDir, 'cad-vector-metadata.json'))
const layers = readJson(path.join(vectorDir, 'layer-index.json'))
const counts = { geometry: {}, inferredType: {}, sourceGroup: {}, cadSpace: {}, cadEntity: {}, disposition: {} }
const polygonLayers = new Map()
const namedWorkLabels = []
const geometryFingerprints = new Map()
const sourceFeatureIds = new Set()
let duplicateFeatureIds = 0
let missingSourceReference = 0
let exactGeometryRepeatedFeatures = 0
let crossSourceExactGeometryRepeatedFeatures = 0

function disposition(feature) {
  const p = feature.properties ?? {}
  if (p.cadSpace !== 'model' || p.layoutArtifact || p.isLayoutArtifact || p.type === 'layout_artifact') return 'exclude_layout'
  if (/AcDb(?:Text|MText|Attribute|AttributeDefinition)$/i.test(p.cadEntityType ?? '')) return 'annotation_reference'
  if (/AcDb(?:Wipeout|Leader|MLeader)$/i.test(p.cadEntityType ?? '')) return 'drawing_graphic_reference'
  if (['Polygon', 'MultiPolygon'].includes(feature.geometry?.type)) return 'polygon_needs_semantic_review'
  return 'cad_context_reference'
}

for (const f of entities.features) {
  const p = f.properties ?? {}
  increment(counts.geometry, f.geometry?.type)
  increment(counts.inferredType, p.type)
  increment(counts.sourceGroup, p.sourceGroup)
  increment(counts.cadSpace, p.cadSpace)
  increment(counts.cadEntity, p.cadEntityType)
  increment(counts.disposition, disposition(f))
  if (!p.originalFile || !p.sourceGroup || !p.sourceEntityHandle) missingSourceReference++
  if (sourceFeatureIds.has(p.id)) duplicateFeatureIds++
  sourceFeatureIds.add(p.id)
  const fingerprint = digest(JSON.stringify(f.geometry))
  const seenGroups = geometryFingerprints.get(fingerprint)
  if (seenGroups) {
    exactGeometryRepeatedFeatures++
    if (!seenGroups.has(p.sourceGroup)) crossSourceExactGeometryRepeatedFeatures++
    seenGroups.add(p.sourceGroup)
  } else geometryFingerprints.set(fingerprint, new Set([p.sourceGroup]))
  if (['Polygon', 'MultiPolygon'].includes(f.geometry?.type)) {
    const key = JSON.stringify([p.sourceGroup, p.cadLayer, p.cadSpace, p.cadEntityType])
    const row = polygonLayers.get(key) ?? { sourceGroup: p.sourceGroup, cadLayer: p.cadLayer, cadSpace: p.cadSpace, cadEntityType: p.cadEntityType, count: 0, disposition: disposition(f), sampleFeatureId: p.id }
    row.count++
    polygonLayers.set(key, row)
  }
  if (['water_plant', 'raw_water_lake'].includes(p.type)) {
    namedWorkLabels.push({ featureId: p.id, inferredType: p.type, name: p.name, geometryType: f.geometry?.type, cadEntityType: p.cadEntityType, layerKey: p.layerKey, originalFile: p.originalFile, sourceEntityHandle: p.sourceEntityHandle, disposition: disposition(f), approvedForLandObject: false })
  }
}

const rawSourceFiles = metadata.sourceFiles.map((name) => {
  if (path.basename(name) !== name) throw new Error(`Invalid source filename: ${name}`)
  const file = path.join(root, 'source-data/converted/geojson', name)
  const raw = readJson(file)
  return { path: path.relative(root, file).replaceAll('\\', '/'), bytes: fs.statSync(file).size, sha256: digest(fs.readFileSync(file)), featureCount: raw.features.length, declaredCrs: raw.crs ?? null }
})
const polygonCount = [...polygonLayers.values()].reduce((n, row) => n + row.count, 0)
const sum = (object) => Object.values(object).reduce((a, b) => a + b, 0)
const checks = {
  metadataFeatureCountMatches: entities.features.length === metadata.totalFeatures,
  layerCountSumMatches: layers.reduce((n, row) => n + row.featureCount, 0) === entities.features.length,
  rawFeatureCountMatches: rawSourceFiles.reduce((n, row) => n + row.featureCount, 0) === entities.features.length,
  geometryCountSumMatches: sum(counts.geometry) === entities.features.length,
  dispositionCountSumMatches: sum(counts.disposition) === entities.features.length,
  polygonLayerCountMatches: polygonCount === (counts.geometry.Polygon ?? 0) + (counts.geometry.MultiPolygon ?? 0),
  featureIdsUnique: duplicateFeatureIds === 0,
}
const report = {
  reportVersion: 1,
  scope: 'Khu đất và công trình trên bộ CAD hiện có',
  sourceSnapshot: { path: 'public/data/cad-vector/entities.geojson', sha256: digest(fs.readFileSync(entityFile)), metadataGeneratedAt: metadata.generatedAt },
  totalFeatures: entities.features.length,
  sourceScopedLayerCount: layers.length,
  counts,
  quality: { duplicateFeatureIds, missingSourceReference, exactGeometryRepeatedFeatures, crossSourceExactGeometryRepeatedFeatures, exactGeometryComparison: 'Exact serialized geometry including vertex order and Z; repetition is a review hint, not proof of duplicate business objects. Not a topological validity check.' },
  polygonLayers: [...polygonLayers.values()],
  namedWorkLabels,
  parcelHintLayers: layers.filter((row) => row.sourceGroup === 'irrigation' && /^(SoThua|HOVATEN|ranhlang|Ranh BD|Ranh to BD)$/i.test(row.layerName)).map((row) => ({ layerKey: row.layerKey, featureCount: row.featureCount, geometryTypes: row.geometryTypes, note: 'Reference only; no verified parcel boundary or owner linkage established by this inventory.' })),
  sourceCoordinatePolicy: { currentMetadata: metadata.spatialReference.status, originalBounds: metadata.originalBounds, displayTransform: metadata.transform, decisionForNewProject: 'CRS_UNCONFIRMED: preserve raw CAD coordinates as SRID 0; GPS separately as SRID 4326. Read original QGIS exports or restore normalized coordinates using originalBounds; do not import normalized display coordinates as raw CAD.' },
  rawSourceFiles,
  checks,
  automaticPromotionCount: 0,
  limits: ['Inventory does not establish real site boundaries, legal land categories, ownership, actual change events or survey accuracy.', 'Inferred source types and names are not accepted business classifications.', 'Polygon geometry alone does not establish a land area.', 'CAD and demo fallback sources must not be counted as verified land records.'],
}
if (Object.values(checks).some((passed) => !passed)) throw new Error(`Inventory consistency check failed: ${JSON.stringify(checks)}`)
const output = path.join(root, 'docs/LAND_DATA_AUDIT.json')
fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n')
console.log(JSON.stringify({ report: path.relative(root, output), totalFeatures: report.totalFeatures, layers: report.sourceScopedLayerCount, counts: report.counts, quality: report.quality, checks: report.checks }, null, 2))
