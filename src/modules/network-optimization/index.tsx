import { useState, useMemo, useCallback, useEffect, useRef } from 'react'
import DeckGL from '@deck.gl/react'
import { WebMercatorViewport } from '@deck.gl/core'
import { ScatterplotLayer, ArcLayer, PolygonLayer } from '@deck.gl/layers'
import MapLibreMap from 'react-map-gl/maplibre'
import 'maplibre-gl/dist/maplibre-gl.css'
import { PLANTS as MOCK_PLANTS, CONSIGNEES as MOCK_CONSIGNEES, LANES as MOCK_LANES } from './mockData'
import type { Plant, Consignee } from './mockData'
import { generateRecommendations } from './scoringModel'
import type { Recommendation } from './types'
import AnalysisOverlay, { ResetOverlay } from './AnalysisOverlay'
import { getNetworkMaster, refreshNetworkMaster, hasCachedMaster, type LoadingProgress } from './networkDataService'
import NetworkOnboarding from './NetworkOnboarding'

// ── Design Tokens ──
const C = {
  bg: '#020408', surface: '#0A0F1A', surface2: '#0F1624', border: '#1A2535',
  accent: '#00D4FF', accentDim: 'rgba(0,212,255,0.12)',
  success: '#00FF88', successDim: 'rgba(0,255,136,0.08)',
  danger: '#FF3366', dangerDim: 'rgba(255,51,102,0.12)',
  warning: '#FFB800', text: '#F0F4FF', muted: '#4A5568',
}
const FONT_D = "'Syne', 'Inter', sans-serif"
const FONT_M = "'JetBrains Mono', 'Geist Mono', 'SF Mono', monospace"
const FONT_B = "'Inter', -apple-system, sans-serif"
const GLASS = { background: 'rgba(2,4,8,0.65)', backdropFilter: 'blur(20px)', WebkitBackdropFilter: 'blur(20px)', border: `1px solid rgba(255,255,255,0.08)` } as const

const INITIAL_VIEW = { longitude: 79.0, latitude: 21.0, zoom: 4.5, pitch: 0, bearing: 0 }
const MAP_STYLE = 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json'
const PLANT_COLOR_PALETTE: [number, number, number][] = [
  [99, 102, 241], [0, 212, 255], [251, 146, 60], [0, 255, 136], [255, 184, 0],
  [236, 72, 153], [139, 92, 246], [20, 184, 166], [244, 63, 94], [59, 130, 246],
  [168, 85, 247], [34, 197, 94], [249, 115, 22], [14, 165, 233], [217, 70, 239],
]
function getPlantColor(plantId: string, plantIds: string[]): [number, number, number] {
  const idx = plantIds.indexOf(plantId)
  return PLANT_COLOR_PALETTE[idx >= 0 ? idx % PLANT_COLOR_PALETTE.length : 0]
}
const GL_OPTS = { preserveDrawingBuffer: true, antialias: false, stencil: false, depth: true, powerPreference: 'high-performance' as const }

function utilizationColor(u: number): [number, number, number, number] {
  if (u > 90) return [255, 51, 102, 220]; if (u >= 70) return [255, 184, 0, 220]; return [0, 255, 136, 220]
}
function formatCurrency(a: number): string {
  if (a >= 10000000) return `${(a / 10000000).toFixed(1)}Cr`; if (a >= 100000) return `${(a / 100000).toFixed(1)}L`; if (a >= 1000) return `${(a / 1000).toFixed(1)}K`; return a.toLocaleString()
}
function convexHull(points: [number, number][]): [number, number][] {
  if (points.length < 3) return points
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const cross = (o: [number, number], a: [number, number], b: [number, number]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const lower: [number, number][] = []; for (const p of sorted) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop(); lower.push(p) }
  const upper: [number, number][] = []; for (const p of sorted.reverse()) { while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop(); upper.push(p) }
  upper.pop(); lower.pop(); return lower.concat(upper)
}
function exportCSV(recs: Recommendation[]) {
  const h = ['Consignee','City','Current Plant','Recommended Plant','Current Distance (km)','Recommended Distance (km)','Distance Saving (km)','Current Cost','Recommended Cost','Cost Saving/Shipment','Monthly Shipments','Monthly Saving','Annual Saving','Current OTIF (%)','Recommended OTIF (%)','OTIF Improvement (pp)','Confidence']
  const rows = recs.map(r => [r.consigneeName,r.consigneeCity,r.currentPlantName,r.recommendedPlantName,r.currentDistanceKm,r.recommendedDistanceKm,r.distanceDelta,r.currentCost,r.recommendedCost,r.costDelta,r.monthlyShipments,r.monthlySavings,r.annualSavings,r.currentOtif,r.recommendedOtif,r.otifDelta,r.confidence].join(','))
  const blob = new Blob([[h.join(','), ...rows].join('\n')], { type: 'text/csv' })
  const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = 'network-optimizer-recommendations.csv'; a.click(); URL.revokeObjectURL(url)
}

type ViewMode = 'current' | 'split' | 'optimized'

const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Syne:wght@600;700;800&family=JetBrains+Mono:wght@400;500;600;700&family=Inter:wght@400;500;600;700&display=swap');
.maplibregl-ctrl-attrib,.maplibregl-ctrl-logo,.maplibregl-ctrl-bottom-left,.maplibregl-ctrl-bottom-right{display:none!important}
@keyframes pulse-red{0%,100%{opacity:1}50%{opacity:0.65}}
@keyframes fade-in{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}
@keyframes slide-right{from{transform:translateX(100%)}to{transform:translateX(0)}}
@keyframes count-glow{0%,100%{text-shadow:0 0 20px rgba(0,255,136,0.3)}50%{text-shadow:0 0 40px rgba(0,255,136,0.6)}}
@keyframes particle-pulse{0%,100%{opacity:0.6}50%{opacity:1}}
.opt-scrollbar::-webkit-scrollbar{width:3px}.opt-scrollbar::-webkit-scrollbar-track{background:transparent}.opt-scrollbar::-webkit-scrollbar-thumb{background:${C.border};border-radius:2px}
`

interface ClickInfo { x: number; y: number; type: 'plant' | 'consignee'; data: any }

export default function NetworkOptimizer() {
  const containerRef = useRef<HTMLDivElement>(null)
  const [containerSize, setContainerSize] = useState({ width: 1, height: 1 })
  const [viewState, setViewState] = useState(INITIAL_VIEW)
  const [mode, setMode] = useState<ViewMode>('current')
  const [showDetails, setShowDetails] = useState(false)
  const [clickInfo, setClickInfo] = useState<ClickInfo | null>(null)
  const [overlayActive, setOverlayActive] = useState(false)
  const [resetOverlayActive, setResetOverlayActive] = useState(false)

  // Split mode state
  const [splitPos, setSplitPos] = useState(50) // % from left where divider is
  const [splitAutoSweep, setSplitAutoSweep] = useState(false)
  const [isDragging, setIsDragging] = useState(false)

  // Optimized view state
  const [showWhatChanged, setShowWhatChanged] = useState(false)
  const [particlePhase, setParticlePhase] = useState(0)

  // ── Container size tracking ──
  useEffect(() => {
    const el = containerRef.current; if (!el) return
    const update = () => setContainerSize({ width: el.clientWidth, height: el.clientHeight })
    update()
    const ro = new ResizeObserver(update); ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // ── Real data loading ──
  const [PLANTS, setPLANTS] = useState<Plant[]>(MOCK_PLANTS)
  const [CONSIGNEES, setCONSIGNEES] = useState<Consignee[]>(MOCK_CONSIGNEES)
  const [LANES, setLANES] = useState(MOCK_LANES)
  const [isRealData, setIsRealData] = useState(false)
  const [dataLoading, setDataLoading] = useState(true)
  const [showOnboarding, setShowOnboarding] = useState(() => !hasCachedMaster())
  const [loadingProgress, setLoadingProgress] = useState<LoadingProgress | null>(null)

  useEffect(() => {
    let cancelled = false
    getNetworkMaster((progress) => {
      if (!cancelled) setLoadingProgress(progress)
    }).then(master => {
      if (cancelled) return
      setPLANTS(master.plants)
      setCONSIGNEES(master.consignees)
      setLANES(master.lanes)
      setIsRealData(master.isReal)
      setDataLoading(false)
      console.log(`[NetworkOptimizer] Loaded ${master.isReal ? 'real' : 'mock'} data: ${master.plants.length}P / ${master.consignees.length}C / ${master.lanes.length}L`)
    }).catch(() => { if (!cancelled) setDataLoading(false) })
    return () => { cancelled = true }
  }, [])

  const plantIds = useMemo(() => PLANTS.map(p => p.id), [PLANTS])
  const PLANT_COLORS = useMemo(() => {
    const m: Record<string, [number, number, number]> = {}
    for (const p of PLANTS) m[p.id] = getPlantColor(p.id, plantIds)
    return m
  }, [PLANTS, plantIds])

  // ── Data ──
  const recommendations = useMemo(() => generateRecommendations(PLANTS, CONSIGNEES, LANES), [PLANTS, CONSIGNEES, LANES])
  const recMap = useMemo(() => { const m = new Map<string, Recommendation>(); for (const r of recommendations) m.set(r.consigneeId, r); return m }, [recommendations])

  const stats = useMemo(() => {
    let curCost = 0, optCost = 0, curDist = 0, optDist = 0, curOtif = 0, optOtif = 0, totalShip = 0
    for (const c of CONSIGNEES) {
      const cl = LANES.find(l => l.plantId === c.currentPlant && l.consigneeId === c.id); if (!cl) continue
      const rec = recMap.get(c.id); const ol = rec ? LANES.find(l => l.plantId === rec.recommendedPlantId && l.consigneeId === c.id) ?? cl : cl
      curCost += cl.costPerShipment * c.monthlyShipments; optCost += ol.costPerShipment * c.monthlyShipments
      curDist += cl.distanceKm * c.monthlyShipments; optDist += ol.distanceKm * c.monthlyShipments
      curOtif += cl.otif * c.monthlyShipments; optOtif += ol.otif * c.monthlyShipments; totalShip += c.monthlyShipments
    }
    const annualSaving = (curCost - optCost) * 12
    const avgDistReduction = totalShip > 0 ? Math.round((curDist - optDist) / totalShip) : 0
    const otifGain = totalShip > 0 ? Number(((optOtif - curOtif) / totalShip).toFixed(1)) : 0
    return { curCost, optCost, annualSaving, avgCurDist: totalShip > 0 ? Math.round(curDist / totalShip) : 0, avgOptDist: totalShip > 0 ? Math.round(optDist / totalShip) : 0, avgDistReduction, curOtif: totalShip > 0 ? (curOtif / totalShip).toFixed(1) : '0', optOtif: totalShip > 0 ? (optOtif / totalShip).toFixed(1) : '0', otifGain }
  }, [CONSIGNEES, LANES, recMap])

  // ── Arc data ──
  const currentArcs = useMemo(() => CONSIGNEES.map(c => {
    const plant = PLANTS.find(p => p.id === c.currentPlant)!
    if (!plant) return null
    const lane = LANES.find(l => l.plantId === c.currentPlant && l.consigneeId === c.id)
    const hasRec = recMap.has(c.id)
    return { sourcePosition: [plant.lon, plant.lat] as [number, number], targetPosition: [c.lon, c.lat] as [number, number], plantName: plant.name, consigneeName: c.name, monthlyShipments: c.monthlyShipments, distanceKm: lane?.distanceKm ?? 0, otif: lane?.otif ?? 0, costPerShipment: lane?.costPerShipment ?? 0, hasRec, consigneeId: c.id }
  }).filter(Boolean), [PLANTS, CONSIGNEES, LANES, recMap])

  const optimizedArcs = useMemo(() => recommendations.map(r => {
    const plant = PLANTS.find(p => p.id === r.recommendedPlantId)!
    const c = CONSIGNEES.find(cc => cc.id === r.consigneeId)!
    if (!plant || !c) return null
    return { sourcePosition: [plant.lon, plant.lat] as [number, number], targetPosition: [c.lon, c.lat] as [number, number], plantName: plant.name, consigneeName: c.name, monthlyShipments: c.monthlyShipments, distanceKm: r.recommendedDistanceKm, otif: r.recommendedOtif, costPerShipment: r.recommendedCost, consigneeId: r.consigneeId }
  }).filter(Boolean), [PLANTS, CONSIGNEES, recommendations])

  const unchangedArcs = useMemo(() => CONSIGNEES.filter(c => !recMap.has(c.id)).map(c => {
    const plant = PLANTS.find(p => p.id === c.currentPlant)!
    if (!plant) return null
    const lane = LANES.find(l => l.plantId === c.currentPlant && l.consigneeId === c.id)
    return { sourcePosition: [plant.lon, plant.lat] as [number, number], targetPosition: [c.lon, c.lat] as [number, number], plantName: plant.name, consigneeName: c.name, monthlyShipments: c.monthlyShipments, distanceKm: lane?.distanceKm ?? 0, otif: lane?.otif ?? 0, costPerShipment: lane?.costPerShipment ?? 0 }
  }).filter(Boolean), [PLANTS, CONSIGNEES, LANES, recMap])

  const catchmentData = useMemo(() => {
    const groups: Record<string, [number, number][]> = {}
    for (const p of PLANTS) groups[p.id] = [[p.lon, p.lat]]
    for (const c of CONSIGNEES) {
      const rec = recMap.get(c.id); const pid = rec ? rec.recommendedPlantId : c.currentPlant
      if (!groups[pid]) groups[pid] = []; groups[pid].push([c.lon, c.lat])
    }
    return Object.entries(groups).filter(([, pts]) => pts.length >= 3).map(([pid, pts]) => {
      const hull = convexHull(pts); const color = PLANT_COLORS[pid] ?? [100, 100, 100]
      return { polygon: hull, fillColor: [...color, 20] as [number, number, number, number], lineColor: [...color, 100] as [number, number, number, number] }
    })
  }, [PLANTS, CONSIGNEES, PLANT_COLORS, recMap])

  // Current catchment zones (for split left side)
  const currentCatchmentData = useMemo(() => {
    const groups: Record<string, [number, number][]> = {}
    for (const p of PLANTS) groups[p.id] = [[p.lon, p.lat]]
    for (const c of CONSIGNEES) {
      if (!groups[c.currentPlant]) groups[c.currentPlant] = []; groups[c.currentPlant].push([c.lon, c.lat])
    }
    return Object.entries(groups).filter(([, pts]) => pts.length >= 3).map(([pid, pts]) => {
      const hull = convexHull(pts); const color = PLANT_COLORS[pid] ?? [100, 100, 100]
      return { polygon: hull, fillColor: [...color, 12] as [number, number, number, number], lineColor: [...color, 60] as [number, number, number, number] }
    })
  }, [PLANTS, CONSIGNEES, PLANT_COLORS])

  const plantData = useMemo(() => PLANTS.map(p => ({ ...p, position: [p.lon, p.lat] as [number, number] })), [PLANTS])
  const consigneeData = useMemo(() => CONSIGNEES.map(c => ({ ...c, position: [c.lon, c.lat] as [number, number] })), [CONSIGNEES])

  // ── Split auto-sweep animation ──
  useEffect(() => {
    if (mode !== 'split' || !splitAutoSweep) return
    const start = performance.now()
    let frame: number
    const animate = (now: number) => {
      const elapsed = now - start
      const progress = Math.min(elapsed / 3000, 1)
      const eased = 1 - Math.pow(1 - progress, 3)
      setSplitPos(50 - 50 * eased) // 50 → 0
      if (progress >= 1) {
        setSplitAutoSweep(false)
        setTimeout(() => setMode('optimized'), 300)
        return
      }
      frame = requestAnimationFrame(animate)
    }
    frame = requestAnimationFrame(animate)
    return () => cancelAnimationFrame(frame)
  }, [mode, splitAutoSweep])

  // ── Flow particles ──
  useEffect(() => {
    if (mode !== 'optimized') return
    const iv = setInterval(() => setParticlePhase(p => (p + 0.012) % 1), 50)
    return () => clearInterval(iv)
  }, [mode])

  const particleData = useMemo(() => {
    if (mode !== 'optimized') return []
    const allArcs = [...unchangedArcs.map(a => ({ ...a, isRec: false })), ...optimizedArcs.map(a => ({ ...a, isRec: true }))]
    const pts: { position: [number, number]; color: [number, number, number, number] }[] = []
    for (const arc of allArcs) {
      const count = Math.max(1, Math.ceil(arc.monthlyShipments / 55))
      for (let k = 0; k < count; k++) {
        const phase = (particlePhase + k / count) % 1
        pts.push({
          position: [
            arc.sourcePosition[0] + (arc.targetPosition[0] - arc.sourcePosition[0]) * phase,
            arc.sourcePosition[1] + (arc.targetPosition[1] - arc.sourcePosition[1]) * phase,
          ] as [number, number],
          color: arc.isRec ? [0, 255, 136, 200] : [0, 212, 255, 140],
        })
      }
    }
    return pts
  }, [mode, particlePhase, unchangedArcs, optimizedArcs])

  // ── Layers ──
  // Main map layers (current in 'current' mode, optimized in 'split'/'optimized')
  const mainLayers = useMemo(() => {
    const result: any[] = []
    // Plant glow
    result.push(new ScatterplotLayer({ id: 'plant-glow', data: plantData, getPosition: (d: any) => d.position, getRadius: (d: any) => 1400 + (d.monthlyVolume / 3100) * 2000, getFillColor: (d: any) => { const c = PLANT_COLORS[d.id] ?? [0, 212, 255]; return [...c, 15] as any }, radiusMinPixels: 16, radiusMaxPixels: 32, pickable: false }))

    if (mode === 'current') {
      result.push(new ArcLayer({
        id: 'current-arcs', data: currentArcs,
        getSourcePosition: (d: any) => d.sourcePosition, getTargetPosition: (d: any) => d.targetPosition,
        getSourceColor: (d: any) => d.hasRec ? [255, 51, 102, 180] as any : [60, 80, 110, 140] as any,
        getTargetColor: (d: any) => d.hasRec ? [255, 51, 102, 180] as any : [60, 80, 110, 140] as any,
        getWidth: (d: any) => Math.max(1, d.monthlyShipments / 25), widthMinPixels: 1, widthMaxPixels: 7, getHeight: 0.4, pickable: true,
        onClick: (info: any) => { if (info.object) setClickInfo({ x: info.x, y: info.y, type: 'consignee', data: { name: info.object.consigneeName, plant: info.object.plantName, shipments: info.object.monthlyShipments, distance: info.object.distanceKm, cost: info.object.costPerShipment, otif: info.object.otif, rec: recMap.get(info.object.consigneeId) } }) },
      }))
    } else {
      // Optimized arcs (for both split right-side and optimized view)
      const allArcs = [...unchangedArcs.map(a => ({ ...a, isRec: false })), ...optimizedArcs.map(a => ({ ...a, isRec: true }))]
      result.push(new ArcLayer({
        id: 'opt-all-arcs', data: allArcs,
        getSourcePosition: (d: any) => d.sourcePosition, getTargetPosition: (d: any) => d.targetPosition,
        getSourceColor: (d: any) => {
          if (showWhatChanged && mode === 'optimized') return d.isRec ? [0, 255, 136, 240] as any : [0, 255, 136, 15] as any
          return d.isRec ? [0, 255, 136, 220] as any : [0, 255, 136, 140] as any
        },
        getTargetColor: (d: any) => {
          if (showWhatChanged && mode === 'optimized') return d.isRec ? [0, 255, 136, 240] as any : [0, 255, 136, 15] as any
          return d.isRec ? [0, 255, 136, 220] as any : [0, 255, 136, 140] as any
        },
        getWidth: (d: any) => {
          if (showWhatChanged && mode === 'optimized') return d.isRec ? Math.max(3, d.monthlyShipments / 15) : 0.5
          return Math.max(1, d.monthlyShipments / 25)
        },
        widthMinPixels: 0.5, widthMaxPixels: 9, getHeight: 0.4, pickable: mode === 'optimized',
        updateTriggers: { getSourceColor: [showWhatChanged, mode], getTargetColor: [showWhatChanged, mode], getWidth: [showWhatChanged, mode] },
        onClick: (info: any) => { if (info.object && mode === 'optimized') setClickInfo({ x: info.x, y: info.y, type: 'consignee', data: { name: info.object.consigneeName, plant: info.object.plantName, shipments: info.object.monthlyShipments, distance: info.object.distanceKm, cost: info.object.costPerShipment, otif: info.object.otif } }) },
      }))
      // Catchment zones
      result.push(new PolygonLayer({ id: 'catchment', data: catchmentData, getPolygon: (d: any) => d.polygon, getFillColor: (d: any) => d.fillColor, getLineColor: (d: any) => d.lineColor, getLineWidth: 2, lineWidthMinPixels: 1, filled: true, stroked: true, pickable: false }))
      // Flow particles (optimized mode only)
      if (mode === 'optimized' && particleData.length > 0) {
        result.push(new ScatterplotLayer({
          id: 'flow-particles', data: particleData,
          getPosition: (d: any) => d.position, getRadius: 280,
          getFillColor: (d: any) => d.color,
          radiusMinPixels: 2, radiusMaxPixels: 4, pickable: false,
        }))
      }
    }

    // Plants
    result.push(new ScatterplotLayer({
      id: 'plants', data: plantData, getPosition: (d: any) => d.position,
      getRadius: (d: any) => 900 + (d.monthlyVolume / 3100) * 1300, getFillColor: (d: any) => utilizationColor(d.utilization),
      getLineColor: [240, 244, 255, 120], lineWidthMinPixels: 2, stroked: true, radiusMinPixels: 9, radiusMaxPixels: 20, pickable: mode !== 'split',
      onClick: (info: any) => { if (info.object && mode !== 'split') { const p = info.object as Plant; const served = CONSIGNEES.filter(c => c.currentPlant === p.id).length; setClickInfo({ x: info.x, y: info.y, type: 'plant', data: { name: p.name, state: p.state, volume: p.monthlyVolume, utilization: p.utilization, served } }) } },
    }))
    // Consignees
    result.push(new ScatterplotLayer({
      id: 'consignees', data: consigneeData, getPosition: (d: any) => d.position, getRadius: 450,
      getFillColor: [240, 244, 255, 140] as any, getLineColor: [240, 244, 255, 60], lineWidthMinPixels: 1, stroked: true, radiusMinPixels: 3, radiusMaxPixels: 8, pickable: mode !== 'split',
      onClick: (info: any) => { if (info.object && mode !== 'split') { const cc = info.object as Consignee; const cl = LANES.find(l => l.plantId === cc.currentPlant && l.consigneeId === cc.id); const rec = recMap.get(cc.id); const cp = PLANTS.find(p => p.id === cc.currentPlant); setClickInfo({ x: info.x, y: info.y, type: 'consignee', data: { name: cc.name, city: cc.city, plant: cp?.name, shipments: cc.monthlyShipments, distance: cl?.distanceKm, cost: cl?.costPerShipment, otif: cl?.otif, rec: rec ? { plantName: rec.recommendedPlantName, distance: rec.recommendedDistanceKm, cost: rec.recommendedCost, otif: rec.recommendedOtif, saving: rec.monthlySavings } : null } }) } },
    }))
    return result
  }, [mode, showWhatChanged, plantData, consigneeData, currentArcs, optimizedArcs, unchangedArcs, catchmentData, recMap, particleData])

  // Split overlay layers (current network — rendered on top, clipped to left of divider)
  const splitOverlayLayers = useMemo(() => {
    if (mode !== 'split') return []
    const result: any[] = []
    result.push(new ScatterplotLayer({ id: 'split-plant-glow', data: plantData, getPosition: (d: any) => d.position, getRadius: (d: any) => 1400 + (d.monthlyVolume / 3100) * 2000, getFillColor: (d: any) => { const c = PLANT_COLORS[d.id] ?? [0, 212, 255]; return [...c, 15] as any }, radiusMinPixels: 16, radiusMaxPixels: 32, pickable: false }))
    result.push(new ArcLayer({
      id: 'split-current-arcs', data: currentArcs,
      getSourcePosition: (d: any) => d.sourcePosition, getTargetPosition: (d: any) => d.targetPosition,
      getSourceColor: (d: any) => d.hasRec ? [255, 51, 102, 180] as any : [60, 80, 110, 140] as any,
      getTargetColor: (d: any) => d.hasRec ? [255, 51, 102, 180] as any : [60, 80, 110, 140] as any,
      getWidth: (d: any) => Math.max(1, d.monthlyShipments / 25), widthMinPixels: 1, widthMaxPixels: 7, getHeight: 0.4, pickable: false,
    }))
    result.push(new PolygonLayer({ id: 'split-catchment', data: currentCatchmentData, getPolygon: (d: any) => d.polygon, getFillColor: (d: any) => d.fillColor, getLineColor: (d: any) => d.lineColor, getLineWidth: 2, lineWidthMinPixels: 1, filled: true, stroked: true, pickable: false }))
    result.push(new ScatterplotLayer({
      id: 'split-plants', data: plantData, getPosition: (d: any) => d.position,
      getRadius: (d: any) => 900 + (d.monthlyVolume / 3100) * 1300, getFillColor: (d: any) => utilizationColor(d.utilization),
      getLineColor: [240, 244, 255, 120], lineWidthMinPixels: 2, stroked: true, radiusMinPixels: 9, radiusMaxPixels: 20, pickable: false,
    }))
    result.push(new ScatterplotLayer({
      id: 'split-consignees', data: consigneeData, getPosition: (d: any) => d.position, getRadius: 450,
      getFillColor: [240, 244, 255, 140] as any, getLineColor: [240, 244, 255, 60], lineWidthMinPixels: 1, stroked: true, radiusMinPixels: 3, radiusMaxPixels: 8, pickable: false,
    }))
    return result
  }, [mode, plantData, consigneeData, currentArcs, currentCatchmentData])

  // ── Lane callouts during split sweep ──
  const callouts = useMemo(() => {
    if (mode !== 'split' || containerSize.width < 100) return []
    try {
      const vp = new WebMercatorViewport({ ...viewState, width: containerSize.width, height: containerSize.height })
      return recommendations
        .map(r => {
          const c = CONSIGNEES.find(cc => cc.id === r.consigneeId)!
          const [sx, sy] = vp.project([c.lon, c.lat])
          const screenPct = (sx / containerSize.width) * 100
          return { ...r, sx, sy, screenPct }
        })
        .filter(c => c.screenPct > splitPos && c.screenPct < splitPos + 22)
        .sort((a, b) => a.screenPct - b.screenPct)
        .slice(0, 3)
    } catch { return [] }
  }, [mode, splitPos, viewState, containerSize, recommendations])

  // ── What Changed midpoint labels ──
  const whatChangedLabels = useMemo(() => {
    if (!showWhatChanged || mode !== 'optimized' || containerSize.width < 100) return []
    try {
      const vp = new WebMercatorViewport({ ...viewState, width: containerSize.width, height: containerSize.height })
      return recommendations.map(r => {
        const plant = PLANTS.find(p => p.id === r.recommendedPlantId)!
        const c = CONSIGNEES.find(cc => cc.id === r.consigneeId)!
        const [x, y] = vp.project([(plant.lon + c.lon) / 2, (plant.lat + c.lat) / 2])
        return { x, y, saving: r.costDelta, name: r.consigneeName }
      }).filter(l => l.x > 0 && l.x < containerSize.width && l.y > 0 && l.y < containerSize.height)
    } catch { return [] }
  }, [showWhatChanged, mode, viewState, containerSize, recommendations])

  // ── Callbacks ──
  const handleViewStateChange = useCallback(({ viewState: vs }: any) => setViewState(vs), [])

  const startTransition = useCallback(() => {
    setClickInfo(null)
    setOverlayActive(true)
  }, [])

  const handleOverlayComplete = useCallback(() => {
    setOverlayActive(false)
    setMode('split')
    setSplitPos(50)
    setSplitAutoSweep(true)
  }, [])

  const enterCompareMode = useCallback(() => {
    setMode('split')
    setSplitPos(50)
    setSplitAutoSweep(false)
    setShowDetails(false)
    setShowWhatChanged(false)
    setClickInfo(null)
  }, [])

  const exitCompareMode = useCallback(() => setMode('optimized'), [])

  const resetToCurrentView = useCallback(() => {
    setClickInfo(null); setShowDetails(false); setShowWhatChanged(false)
    setResetOverlayActive(true)
  }, [])

  const handleResetComplete = useCallback(() => {
    setResetOverlayActive(false)
    setMode('current'); setSplitPos(50)
  }, [])

  // ── Divider drag ──
  const handleDividerDown = useCallback((e: React.PointerEvent) => {
    e.preventDefault(); e.stopPropagation()
    ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
    setIsDragging(true)
    setSplitAutoSweep(false)
  }, [])

  const handleDividerMove = useCallback((e: React.PointerEvent) => {
    if (!isDragging || !containerRef.current) return
    const rect = containerRef.current.getBoundingClientRect()
    const pct = ((e.clientX - rect.left) / rect.width) * 100
    setSplitPos(Math.max(5, Math.min(95, pct)))
  }, [isDragging])

  const handleDividerUp = useCallback(() => setIsDragging(false), [])

  const flyToConsignee = useCallback((cid: string) => {
    const c = CONSIGNEES.find(cc => cc.id === cid); if (!c) return
    setViewState(v => ({ ...v, longitude: c.lon, latitude: c.lat, zoom: 7, transitionDuration: 800 }))
  }, [])

  return (
    <div ref={containerRef} style={{ position: 'relative', width: '100%', height: 'calc(100vh - 140px)', minHeight: '500px', background: C.bg, fontFamily: FONT_B, color: C.text, overflow: 'hidden' }}>
      <style>{CSS}</style>

      {/* ═══ ONBOARDING SCREEN (first-time data collection) ═══ */}
      {showOnboarding && dataLoading && (
        <NetworkOnboarding progress={loadingProgress} onComplete={() => setShowOnboarding(false)} />
      )}

      {/* ═══ MAIN MAP (bottom layer — shows optimized in split mode, appropriate layers in other modes) ═══ */}
      <DeckGL viewState={viewState} onViewStateChange={handleViewStateChange} controller={true} layers={mainLayers} style={{ position: 'absolute', inset: 0 }} glOptions={GL_OPTS}
        onClick={(info: any) => { if (!info.object && mode !== 'split') setClickInfo(null) }}>
        <MapLibreMap mapStyle={MAP_STYLE} attributionControl={false} />
      </DeckGL>

      {/* ═══ SPLIT OVERLAY (current network, clipped to left of divider) ═══ */}
      {mode === 'split' && (
        <div style={{ position: 'absolute', inset: 0, clipPath: `polygon(0 0, ${splitPos}% 0, ${splitPos}% 100%, 0 100%)`, pointerEvents: 'none', zIndex: 3 }}>
          <DeckGL viewState={viewState} controller={false} layers={splitOverlayLayers} style={{ position: 'absolute', inset: 0 }} glOptions={GL_OPTS}>
            <MapLibreMap mapStyle={MAP_STYLE} attributionControl={false} />
          </DeckGL>
        </div>
      )}

      {/* ═══ SPLIT DIVIDER ═══ */}
      {mode === 'split' && (
        <>
          {/* Divider line + handle */}
          <div
            style={{ position: 'absolute', left: `${splitPos}%`, top: 0, bottom: 0, width: 2, background: C.accent, boxShadow: `0 0 12px ${C.accent}60, 0 0 30px ${C.accent}25`, zIndex: 15, transform: 'translateX(-1px)', cursor: 'ew-resize', pointerEvents: 'auto' }}
            onPointerDown={handleDividerDown}
            onPointerMove={handleDividerMove}
            onPointerUp={handleDividerUp}
          >
            {/* Center handle */}
            <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', width: 36, height: 36, borderRadius: '50%', background: 'rgba(2,4,8,0.85)', backdropFilter: 'blur(12px)', border: `2px solid ${C.accent}`, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: `0 0 20px ${C.accent}40`, cursor: 'ew-resize' }}>
              <span style={{ fontSize: 14, color: C.accent, fontWeight: 700, letterSpacing: 2 }}>⟷</span>
            </div>
          </div>

          {/* Left label: CURRENT NETWORK */}
          {splitPos > 12 && (
            <div style={{ position: 'absolute', top: 20, left: `${splitPos / 2}%`, transform: 'translateX(-50%)', zIndex: 16, ...GLASS, borderColor: `${C.danger}25`, borderRadius: 20, padding: '6px 16px', animation: 'fade-in 0.4s ease-out' }}>
              <span style={{ fontFamily: FONT_M, fontSize: 9, fontWeight: 600, color: C.danger, letterSpacing: '0.16em' }}>CURRENT NETWORK</span>
            </div>
          )}
          {/* Right label: OPTIMIZED NETWORK */}
          {splitPos < 88 && (
            <div style={{ position: 'absolute', top: 20, left: `${splitPos + (100 - splitPos) / 2}%`, transform: 'translateX(-50%)', zIndex: 16, ...GLASS, borderColor: `${C.success}25`, borderRadius: 20, padding: '6px 16px', animation: 'fade-in 0.4s ease-out' }}>
              <span style={{ fontFamily: FONT_M, fontSize: 9, fontWeight: 600, color: C.success, letterSpacing: '0.16em' }}>OPTIMIZED NETWORK</span>
            </div>
          )}

          {/* Lane callout labels */}
          {callouts.map((c, i) => (
            <div key={c.consigneeId} style={{ position: 'absolute', left: c.sx, top: c.sy - 60, transform: 'translateX(-50%)', zIndex: 17, ...GLASS, borderColor: `${C.success}30`, borderRadius: 8, padding: '8px 12px', minWidth: 120, textAlign: 'center', animation: `fade-in 0.25s ease-out ${i * 60}ms both`, pointerEvents: 'none' }}>
              <div style={{ fontFamily: FONT_B, fontSize: 11, fontWeight: 600, color: C.text, marginBottom: 2 }}>{c.consigneeName.replace(' Dealer', '')}</div>
              <div style={{ fontFamily: FONT_M, fontSize: 9, color: C.muted, marginBottom: 3 }}>
                <span style={{ color: C.text, opacity: 0.5 }}>{c.currentPlantName.replace(' Plant', '').toUpperCase()}</span>
                <span style={{ color: C.accent, margin: '0 4px' }}>→</span>
                <span style={{ color: C.accent }}>{c.recommendedPlantName.replace(' Plant', '').toUpperCase()}</span>
              </div>
              <div style={{ fontFamily: FONT_M, fontSize: 10, fontWeight: 600, color: C.success }}>
                ↓₹{formatCurrency(c.costDelta)} · ↓{c.distanceDelta}km
              </div>
            </div>
          ))}

          {/* Exit compare button (only when manual, not auto-sweeping) */}
          {!splitAutoSweep && (
            <div style={{ position: 'absolute', bottom: 28, left: '50%', transform: 'translateX(-50%)', zIndex: 16, ...GLASS, borderColor: `${C.accent}25`, borderRadius: 12, padding: '10px 24px', display: 'flex', alignItems: 'center', gap: 12, animation: 'fade-in 0.3s ease-out' }}>
              <span style={{ fontFamily: FONT_M, fontSize: 10, color: C.muted, letterSpacing: '0.1em' }}>DRAG TO COMPARE</span>
              <div style={{ width: 1, height: 16, background: C.border }} />
              <button type="button" onClick={exitCompareMode} style={{ fontSize: 11, fontWeight: 600, fontFamily: FONT_M, color: C.accent, background: C.accentDim, border: `1px solid ${C.accent}30`, borderRadius: 8, padding: '6px 14px', cursor: 'pointer', letterSpacing: '0.06em' }}>DONE</button>
            </div>
          )}
        </>
      )}

      {/* Vignette */}
      <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 2, background: `radial-gradient(ellipse at center, transparent 35%, ${C.bg}80 100%)` }} />

      {/* ═══ Analysis Overlay ═══ */}
      <AnalysisOverlay active={overlayActive} recCount={recommendations.length} annualSaving={`₹${formatCurrency(stats.annualSaving)}`} consigneeCount={CONSIGNEES.length} laneCount={LANES.length} onComplete={handleOverlayComplete} />

      {/* ═══ Reset Overlay ═══ */}
      <ResetOverlay active={resetOverlayActive} onComplete={handleResetComplete} />

      {/* ═══ STATE 1: CURRENT NETWORK ═══ */}
      {mode === 'current' && (
        <>
          {/* Top-left: current stats card */}
          <div style={{ position: 'absolute', top: 20, left: 20, zIndex: 10, ...GLASS, borderRadius: 12, padding: '18px 22px', minWidth: 220, animation: 'fade-in 0.6s ease-out' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <div style={{ fontFamily: FONT_D, fontSize: 11, fontWeight: 700, color: C.muted, letterSpacing: '0.18em', textTransform: 'uppercase' }}>CURRENT NETWORK</div>
              <button type="button" onClick={() => { setDataLoading(true); setShowOnboarding(true); setLoadingProgress(null); refreshNetworkMaster((p) => setLoadingProgress(p)).then(m => { setPLANTS(m.plants); setCONSIGNEES(m.consignees); setLANES(m.lanes); setIsRealData(m.isReal); setDataLoading(false) }).catch(() => setDataLoading(false)) }} title="Refresh network data from API" style={{ background: 'transparent', border: 'none', color: C.muted, cursor: 'pointer', fontSize: 13, padding: '2px 4px', opacity: dataLoading ? 0.3 : 0.7 }} disabled={dataLoading}>↻</button>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 12 }}>
              <span style={{ width: 6, height: 6, borderRadius: '50%', background: isRealData ? C.success : C.warning, boxShadow: `0 0 6px ${isRealData ? C.success : C.warning}60` }} />
              <span style={{ fontSize: 9, fontFamily: FONT_M, color: C.muted }}>{dataLoading ? 'Loading...' : isRealData ? `Live data · ${PLANTS.length}P · ${CONSIGNEES.length}C` : 'Demo data'}</span>
            </div>
            <div style={{ width: '100%', height: 1, background: C.border, marginBottom: 14 }} />
            <StatRow label="Monthly Cost" value={`₹${formatCurrency(stats.curCost)}`} />
            <StatRow label="Avg Distance" value={`${stats.avgCurDist} km`} />
            <StatRow label="Network OTIF" value={`${stats.curOtif}%`} />
          </div>

          {/* Top-right: plant legend */}
          <PlantLegend plants={PLANTS} colors={PLANT_COLORS} />

          {/* Bottom banner */}
          <div style={{ position: 'absolute', bottom: 28, left: '50%', transform: 'translateX(-50%)', zIndex: 10, ...GLASS, borderColor: `${C.danger}30`, borderRadius: 16, padding: '14px 28px', display: 'flex', alignItems: 'center', gap: 16, animation: 'fade-in 0.8s ease-out 0.4s both', whiteSpace: 'nowrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 14 }}>⚠</span>
              <span style={{ fontSize: 13, color: C.text, fontWeight: 500 }}>
                <span style={{ fontFamily: FONT_M, color: C.danger, fontWeight: 700 }}>{recommendations.length}</span> inefficient lanes detected
              </span>
            </div>
            <div style={{ width: 1, height: 20, background: C.border }} />
            <span style={{ fontFamily: FONT_M, fontSize: 15, fontWeight: 700, color: C.accent }}>₹{formatCurrency(stats.annualSaving)}</span>
            <span style={{ fontSize: 11, color: C.muted }}>potential annual saving</span>
            <div style={{ width: 1, height: 20, background: C.border }} />
            <button type="button" onClick={startTransition} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, fontWeight: 700, fontFamily: FONT_D, color: C.bg, background: C.accent, border: 'none', borderRadius: 10, padding: '10px 22px', cursor: 'pointer', letterSpacing: '0.04em', boxShadow: `0 0 20px ${C.accent}40`, transition: 'all 0.2s' }}
              onMouseEnter={e => { e.currentTarget.style.boxShadow = `0 0 30px ${C.accent}60` }}
              onMouseLeave={e => { e.currentTarget.style.boxShadow = `0 0 20px ${C.accent}40` }}>
              Show Optimized Network <span style={{ fontSize: 16 }}>→</span>
            </button>
          </div>
        </>
      )}

      {/* ═══ STATE 3: OPTIMIZED ═══ */}
      {mode === 'optimized' && (
        <>
          {/* Delta card — bottom-left */}
          <div style={{ position: 'absolute', bottom: 90, left: 20, zIndex: 10, ...GLASS, borderRadius: 12, padding: '16px 20px', minWidth: 340, animation: 'fade-in 0.6s ease-out' }}>
            <div style={{ fontFamily: FONT_M, fontSize: 9, fontWeight: 600, color: C.accent, letterSpacing: '0.14em', textTransform: 'uppercase', marginBottom: 12 }}>NETWORK COMPARISON</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 70px 70px 80px', gap: '0', fontSize: 10, fontFamily: FONT_M }}>
              {/* Header */}
              <span style={{ color: C.muted, padding: '4px 0' }}></span>
              <span style={{ color: C.muted, padding: '4px 0', textAlign: 'right' }}>BEFORE</span>
              <span style={{ color: C.muted, padding: '4px 0', textAlign: 'right' }}>AFTER</span>
              <span style={{ color: C.muted, padding: '4px 0', textAlign: 'right' }}>DELTA</span>
              {/* Monthly Cost */}
              <span style={{ color: C.text, opacity: 0.7, padding: '5px 0' }}>Monthly Cost</span>
              <span style={{ color: C.text, opacity: 0.5, padding: '5px 0', textAlign: 'right' }}>₹{formatCurrency(stats.curCost)}</span>
              <span style={{ color: C.text, padding: '5px 0', textAlign: 'right' }}>₹{formatCurrency(stats.optCost)}</span>
              <span style={{ color: C.success, fontWeight: 600, padding: '5px 0', textAlign: 'right' }}>↓₹{formatCurrency(stats.curCost - stats.optCost)}</span>
              {/* Distance */}
              <span style={{ color: C.text, opacity: 0.7, padding: '5px 0' }}>Avg Distance</span>
              <span style={{ color: C.text, opacity: 0.5, padding: '5px 0', textAlign: 'right' }}>{stats.avgCurDist} km</span>
              <span style={{ color: C.text, padding: '5px 0', textAlign: 'right' }}>{stats.avgOptDist} km</span>
              <span style={{ color: C.success, fontWeight: 600, padding: '5px 0', textAlign: 'right' }}>↓ {stats.avgDistReduction} km</span>
              {/* OTIF */}
              <span style={{ color: C.text, opacity: 0.7, padding: '5px 0' }}>Network OTIF</span>
              <span style={{ color: C.text, opacity: 0.5, padding: '5px 0', textAlign: 'right' }}>{stats.curOtif}%</span>
              <span style={{ color: C.text, padding: '5px 0', textAlign: 'right' }}>{stats.optOtif}%</span>
              <span style={{ color: C.success, fontWeight: 600, padding: '5px 0', textAlign: 'right' }}>↑ {stats.otifGain}pp</span>
              {/* Lanes Changed */}
              <span style={{ color: C.text, opacity: 0.7, padding: '5px 0' }}>Lanes Changed</span>
              <span style={{ color: C.text, opacity: 0.5, padding: '5px 0', textAlign: 'right' }}>—</span>
              <span style={{ color: C.text, padding: '5px 0', textAlign: 'right' }}>{recommendations.length} of {CONSIGNEES.length}</span>
              <span style={{ color: C.accent, fontWeight: 600, padding: '5px 0', textAlign: 'right' }}>{Math.round(recommendations.length / CONSIGNEES.length * 100)}%</span>
            </div>
          </div>

          {/* Top-right: plant legend */}
          <PlantLegend plants={PLANTS} colors={PLANT_COLORS} />

          {/* Bottom banner */}
          <div style={{ position: 'absolute', bottom: 28, left: '50%', transform: 'translateX(-50%)', zIndex: 10, ...GLASS, borderColor: `${C.success}25`, borderRadius: 16, padding: '12px 28px', display: 'flex', alignItems: 'center', gap: 14, animation: 'fade-in 0.5s ease-out', whiteSpace: 'nowrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ color: C.success, fontSize: 14, filter: `drop-shadow(0 0 6px ${C.success})` }}>✓</span>
              <span style={{ fontSize: 12, fontWeight: 600, color: C.text }}>Network optimized</span>
            </div>
            <div style={{ width: 1, height: 18, background: C.border }} />
            <span style={{ fontFamily: FONT_M, fontSize: 14, fontWeight: 700, color: C.success }}>₹{formatCurrency(stats.annualSaving)}</span>
            <span style={{ fontSize: 10, color: C.muted }}>annual saving</span>
            <div style={{ width: 1, height: 18, background: C.border }} />
            <button type="button" onClick={() => setShowDetails(true)} style={{ fontSize: 11, fontWeight: 600, fontFamily: FONT_M, color: C.accent, background: C.accentDim, border: `1px solid ${C.accent}30`, borderRadius: 8, padding: '7px 16px', cursor: 'pointer', letterSpacing: '0.06em' }}>VIEW DETAILS</button>
            <button type="button" onClick={() => exportCSV(recommendations)} style={{ fontSize: 11, fontWeight: 600, fontFamily: FONT_M, color: C.text, background: 'transparent', border: `1px solid ${C.border}`, borderRadius: 8, padding: '7px 16px', cursor: 'pointer', letterSpacing: '0.06em' }}>EXPORT</button>
            <button type="button" onClick={enterCompareMode} style={{ fontSize: 11, fontWeight: 600, fontFamily: FONT_M, color: C.accent, background: 'transparent', border: `1px solid ${C.accent}30`, borderRadius: 8, padding: '7px 14px', cursor: 'pointer', letterSpacing: '0.06em' }}>← COMPARE</button>
            <button type="button" onClick={() => setShowWhatChanged(w => !w)} style={{ fontSize: 11, fontWeight: 600, fontFamily: FONT_M, color: showWhatChanged ? C.bg : C.warning, background: showWhatChanged ? C.warning : 'transparent', border: `1px solid ${showWhatChanged ? C.warning : C.border}`, borderRadius: 8, padding: '7px 14px', cursor: 'pointer', letterSpacing: '0.06em', transition: 'all 0.2s' }}>
              {showWhatChanged ? 'SHOW ALL' : `WHAT CHANGED (${recommendations.length})`}
            </button>
            <button type="button" onClick={resetToCurrentView} style={{ fontSize: 11, fontWeight: 600, fontFamily: FONT_M, color: C.muted, background: 'transparent', border: `1px solid ${C.border}`, borderRadius: 8, padding: '7px 14px', cursor: 'pointer' }}>← RESET</button>
          </div>

          {/* What Changed midpoint labels */}
          {showWhatChanged && whatChangedLabels.map((l, i) => (
            <div key={i} style={{ position: 'absolute', left: l.x, top: l.y, transform: 'translate(-50%, -50%)', zIndex: 12, background: 'rgba(0,255,136,0.12)', border: `1px solid ${C.success}40`, borderRadius: 6, padding: '3px 8px', pointerEvents: 'none', animation: `fade-in 0.3s ease-out ${i * 50}ms both` }}>
              <span style={{ fontFamily: FONT_M, fontSize: 10, fontWeight: 600, color: C.success }}>↓₹{formatCurrency(l.saving)}/ship</span>
            </div>
          ))}

          {/* Details slide-in panel */}
          {showDetails && (
            <div className="opt-scrollbar" style={{ position: 'absolute', top: 0, right: 0, bottom: 0, width: 440, zIndex: 20, background: 'rgba(2,4,8,0.94)', backdropFilter: 'blur(30px)', WebkitBackdropFilter: 'blur(30px)', borderLeft: `1px solid ${C.border}`, overflowY: 'auto', animation: 'slide-right 0.3s ease-out' }}>
              <div style={{ padding: '24px 22px 32px' }}>
                {/* Header */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
                  <div>
                    <div style={{ fontFamily: FONT_D, fontSize: 15, fontWeight: 700, letterSpacing: '0.08em', color: C.text }}>Optimization Report</div>
                    <div style={{ fontSize: 11, color: C.muted, marginTop: 3, fontFamily: FONT_B }}>{recommendations.length} recommended changes across {PLANTS.length} plants</div>
                  </div>
                  <button type="button" onClick={() => setShowDetails(false)} style={{ background: C.surface2, border: `1px solid ${C.border}`, borderRadius: 6, width: 28, height: 28, color: C.muted, cursor: 'pointer', fontSize: 14, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>×</button>
                </div>

                {/* Impact summary cards */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10, marginBottom: 24 }}>
                  {[
                    { value: `₹${formatCurrency(stats.annualSaving)}`, label: 'Annual Saving', color: C.success, sub: `₹${formatCurrency(Math.round(stats.annualSaving / 12))}/mo` },
                    { value: `${stats.avgDistReduction} km`, label: 'Avg Distance Cut', color: C.accent, sub: `${stats.avgCurDist}→${stats.avgOptDist} km avg` },
                    { value: `+${stats.otifGain}pp`, label: 'OTIF Improvement', color: C.accent, sub: `${stats.curOtif}%→${stats.optOtif}%` },
                  ].map((s, i) => (
                    <div key={i} style={{ background: C.surface2, border: `1px solid ${C.border}`, borderRadius: 10, padding: '14px 12px', textAlign: 'center' }}>
                      <div style={{ fontFamily: FONT_M, fontSize: 18, fontWeight: 700, color: s.color, marginBottom: 2 }}>{s.value}</div>
                      <div style={{ fontSize: 9, fontFamily: FONT_M, color: C.muted, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 4 }}>{s.label}</div>
                      <div style={{ fontSize: 10, fontFamily: FONT_M, color: `${C.text}60` }}>{s.sub}</div>
                    </div>
                  ))}
                </div>

                <div style={{ width: '100%', height: 1, background: C.border, marginBottom: 20 }} />

                {/* Section header */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                  <div style={{ fontFamily: FONT_M, fontSize: 10, color: C.muted, textTransform: 'uppercase', letterSpacing: '0.12em' }}>Recommendations ({recommendations.length})</div>
                  <div style={{ fontSize: 10, color: C.muted, fontFamily: FONT_B }}>Sorted by impact</div>
                </div>

                {/* Recommendation cards */}
                {recommendations.map((r, i) => {
                  const impactLevel = r.annualSavings > 2000000 ? 'High' : r.annualSavings > 500000 ? 'Medium' : 'Low'
                  const impactColor = impactLevel === 'High' ? C.success : impactLevel === 'Medium' ? C.warning : C.muted
                  const costPctSave = r.currentCost > 0 ? Math.round((r.costDelta / r.currentCost) * 100) : 0
                  const distPctSave = r.currentDistanceKm > 0 ? Math.round((r.distanceDelta / r.currentDistanceKm) * 100) : 0

                  return (
                    <div key={r.consigneeId} style={{ background: C.surface2, border: `1px solid ${C.border}`, borderRadius: 10, padding: '16px', marginBottom: 10, cursor: 'pointer', transition: 'all 0.2s', animation: `fade-in 0.3s ease-out ${i * 30}ms both` }}
                      onClick={() => flyToConsignee(r.consigneeId)}
                      onMouseEnter={e => { e.currentTarget.style.borderColor = `${C.accent}40`; e.currentTarget.style.background = `${C.surface2}dd` }}
                      onMouseLeave={e => { e.currentTarget.style.borderColor = C.border; e.currentTarget.style.background = C.surface2 }}>

                      {/* Card header: name + badges */}
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 }}>
                        <div>
                          <div style={{ fontSize: 13, fontWeight: 600, color: C.text, fontFamily: FONT_B, marginBottom: 2 }}>{r.consigneeName}</div>
                          <div style={{ fontSize: 10, color: C.muted, fontFamily: FONT_M }}>{r.consigneeCity} · {r.monthlyShipments} shipments/mo</div>
                        </div>
                        <div style={{ display: 'flex', gap: 5, flexShrink: 0 }}>
                          <span style={{ fontSize: 9, fontWeight: 600, fontFamily: FONT_M, color: impactColor, background: `${impactColor}18`, border: `1px solid ${impactColor}30`, borderRadius: 4, padding: '2px 7px', letterSpacing: '0.04em' }}>{impactLevel.toUpperCase()}</span>
                          <span style={{ fontSize: 9, fontWeight: 500, fontFamily: FONT_M, color: C.accent, background: C.accentDim, border: `1px solid ${C.accent}20`, borderRadius: 4, padding: '2px 7px' }}>{r.confidence}</span>
                        </div>
                      </div>

                      {/* Action sentence */}
                      <div style={{ background: `${C.accent}08`, border: `1px solid ${C.accent}15`, borderRadius: 8, padding: '10px 12px', marginBottom: 12 }}>
                        <div style={{ fontSize: 11, color: C.text, fontFamily: FONT_B, lineHeight: 1.5 }}>
                          Move from <span style={{ fontWeight: 600, color: `${C.text}cc` }}>{r.currentPlantName}</span> to <span style={{ fontWeight: 700, color: C.accent }}>{r.recommendedPlantName}</span>
                        </div>
                      </div>

                      {/* Before / After comparison */}
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr auto auto auto', gap: '0', fontSize: 10, fontFamily: FONT_M, marginBottom: 12 }}>
                        {/* Header row */}
                        <span style={{ color: C.muted, padding: '4px 0', fontSize: 9, letterSpacing: '0.06em' }}></span>
                        <span style={{ color: C.muted, padding: '4px 8px', fontSize: 9, letterSpacing: '0.06em', textAlign: 'right' }}>BEFORE</span>
                        <span style={{ color: C.muted, padding: '4px 8px', fontSize: 9, letterSpacing: '0.06em', textAlign: 'right' }}>AFTER</span>
                        <span style={{ color: C.muted, padding: '4px 0 4px 8px', fontSize: 9, letterSpacing: '0.06em', textAlign: 'right' }}>CHANGE</span>

                        {/* Cost row */}
                        <span style={{ color: `${C.text}99`, padding: '5px 0', borderTop: `1px solid ${C.border}50` }}>Cost / shipment</span>
                        <span style={{ color: `${C.text}70`, padding: '5px 8px', textAlign: 'right', borderTop: `1px solid ${C.border}50` }}>₹{r.currentCost.toLocaleString()}</span>
                        <span style={{ color: C.text, padding: '5px 8px', textAlign: 'right', borderTop: `1px solid ${C.border}50`, fontWeight: 600 }}>₹{r.recommendedCost.toLocaleString()}</span>
                        <span style={{ color: C.success, padding: '5px 0 5px 8px', textAlign: 'right', fontWeight: 600, borderTop: `1px solid ${C.border}50` }}>−{costPctSave}%</span>

                        {/* Distance row */}
                        <span style={{ color: `${C.text}99`, padding: '5px 0', borderTop: `1px solid ${C.border}30` }}>Distance</span>
                        <span style={{ color: `${C.text}70`, padding: '5px 8px', textAlign: 'right', borderTop: `1px solid ${C.border}30` }}>{r.currentDistanceKm} km</span>
                        <span style={{ color: C.text, padding: '5px 8px', textAlign: 'right', borderTop: `1px solid ${C.border}30`, fontWeight: 600 }}>{r.recommendedDistanceKm} km</span>
                        <span style={{ color: C.success, padding: '5px 0 5px 8px', textAlign: 'right', fontWeight: 600, borderTop: `1px solid ${C.border}30` }}>−{distPctSave}%</span>

                        {/* Transit row */}
                        <span style={{ color: `${C.text}99`, padding: '5px 0', borderTop: `1px solid ${C.border}30` }}>Transit time</span>
                        <span style={{ color: `${C.text}70`, padding: '5px 8px', textAlign: 'right', borderTop: `1px solid ${C.border}30` }}>{r.currentTransitHrs} hrs</span>
                        <span style={{ color: C.text, padding: '5px 8px', textAlign: 'right', borderTop: `1px solid ${C.border}30`, fontWeight: 600 }}>{r.recommendedTransitHrs} hrs</span>
                        <span style={{ color: C.success, padding: '5px 0 5px 8px', textAlign: 'right', fontWeight: 600, borderTop: `1px solid ${C.border}30` }}>−{r.currentTransitHrs - r.recommendedTransitHrs}h</span>

                        {/* OTIF row */}
                        <span style={{ color: `${C.text}99`, padding: '5px 0', borderTop: `1px solid ${C.border}30` }}>OTIF</span>
                        <span style={{ color: `${C.text}70`, padding: '5px 8px', textAlign: 'right', borderTop: `1px solid ${C.border}30` }}>{r.currentOtif}%</span>
                        <span style={{ color: C.text, padding: '5px 8px', textAlign: 'right', borderTop: `1px solid ${C.border}30`, fontWeight: 600 }}>{r.recommendedOtif}%</span>
                        <span style={{ color: C.success, padding: '5px 0 5px 8px', textAlign: 'right', fontWeight: 600, borderTop: `1px solid ${C.border}30` }}>+{r.otifDelta}pp</span>
                      </div>

                      {/* Savings callout */}
                      <div style={{ background: `${C.success}0c`, border: `1px solid ${C.success}20`, borderRadius: 8, padding: '10px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div>
                          <div style={{ fontSize: 9, fontFamily: FONT_M, color: C.muted, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 2 }}>Projected Savings</div>
                          <div style={{ fontSize: 13, fontWeight: 700, fontFamily: FONT_M, color: C.success }}>₹{formatCurrency(r.monthlySavings)}<span style={{ fontSize: 10, fontWeight: 400, color: `${C.success}99` }}>/month</span></div>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <div style={{ fontSize: 9, fontFamily: FONT_M, color: C.muted, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 2 }}>Annual</div>
                          <div style={{ fontSize: 13, fontWeight: 700, fontFamily: FONT_M, color: C.success }}>₹{formatCurrency(r.annualSavings)}</div>
                        </div>
                      </div>
                    </div>
                  )
                })}

                {/* Footer */}
                <div style={{ marginTop: 16, padding: '14px 16px', background: C.surface, border: `1px solid ${C.border}`, borderRadius: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontSize: 10, fontFamily: FONT_M, color: C.muted, marginBottom: 2 }}>Total impact if all accepted</div>
                    <div style={{ fontSize: 16, fontWeight: 700, fontFamily: FONT_M, color: C.success }}>₹{formatCurrency(stats.annualSaving)}<span style={{ fontSize: 11, fontWeight: 400, color: C.muted }}> /year</span></div>
                  </div>
                  <button type="button" onClick={() => exportCSV(recommendations)} style={{ fontSize: 10, fontWeight: 600, fontFamily: FONT_M, color: C.accent, background: C.accentDim, border: `1px solid ${C.accent}30`, borderRadius: 8, padding: '8px 16px', cursor: 'pointer', letterSpacing: '0.04em' }}>EXPORT CSV</button>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* ═══ CLICK TOOLTIP ═══ */}
      {clickInfo && mode !== 'split' && (
        <div style={{ position: 'absolute', left: Math.min(clickInfo.x + 16, (typeof window !== 'undefined' ? window.innerWidth - 300 : clickInfo.x)), top: Math.max(clickInfo.y - 10, 10), zIndex: 30, ...GLASS, borderRadius: 10, padding: '14px 18px', minWidth: 200, maxWidth: 280, animation: 'fade-in 0.2s ease-out' }} onClick={e => e.stopPropagation()}>
          {clickInfo.type === 'plant' ? (
            <>
              <div style={{ fontFamily: FONT_D, fontSize: 14, fontWeight: 700, color: C.text, marginBottom: 3 }}>{clickInfo.data.name}</div>
              <div style={{ fontSize: 10, fontFamily: FONT_M, color: C.muted, marginBottom: 10 }}>{clickInfo.data.state}</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <TipRow label="Consignees served" value={clickInfo.data.served} />
                <TipRow label="Monthly volume" value={`${clickInfo.data.volume?.toLocaleString()}`} />
                <TipRow label="Utilization" value={`${clickInfo.data.utilization}%`} />
              </div>
            </>
          ) : (
            <>
              <div style={{ fontFamily: FONT_D, fontSize: 14, fontWeight: 700, color: C.text, marginBottom: 3 }}>{clickInfo.data.name}</div>
              {clickInfo.data.city && <div style={{ fontSize: 10, fontFamily: FONT_M, color: C.muted, marginBottom: 10 }}>{clickInfo.data.city}</div>}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {clickInfo.data.plant && <TipRow label="Current plant" value={clickInfo.data.plant} />}
                {clickInfo.data.shipments && <TipRow label="Shipments/mo" value={clickInfo.data.shipments} />}
                {clickInfo.data.distance && <TipRow label="Distance" value={`${clickInfo.data.distance} km`} />}
                {clickInfo.data.cost && <TipRow label="Cost/shipment" value={`₹${clickInfo.data.cost.toLocaleString()}`} />}
                {clickInfo.data.otif && <TipRow label="OTIF" value={`${clickInfo.data.otif}%`} />}
              </div>
              {clickInfo.data.rec && (
                <>
                  <div style={{ width: '100%', height: 1, background: C.border, margin: '10px 0' }} />
                  <div style={{ fontSize: 9, fontFamily: FONT_M, color: C.accent, textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 6 }}>RECOMMENDATION</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <TipRow label="Switch to" value={clickInfo.data.rec.plantName ?? clickInfo.data.rec.recommendedPlantName} accent />
                    {clickInfo.data.rec.distance != null && <TipRow label="New distance" value={`${clickInfo.data.rec.distance} km`} accent />}
                    {clickInfo.data.rec.saving && <TipRow label="Saves" value={`₹${formatCurrency(clickInfo.data.rec.saving)}/mo`} success />}
                  </div>
                </>
              )}
            </>
          )}
          <button type="button" onClick={() => setClickInfo(null)} style={{ position: 'absolute', top: 6, right: 8, background: 'none', border: 'none', color: C.muted, cursor: 'pointer', fontSize: 12, padding: '2px 4px' }}>×</button>
        </div>
      )}
    </div>
  )
}

// ── Sub-components ──

function PlantLegend({ plants, colors }: { plants: Plant[]; colors: Record<string, [number, number, number]> }) {
  return (
    <div style={{ position: 'absolute', top: 20, right: 20, zIndex: 10, display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end', maxWidth: 400, animation: 'fade-in 0.6s ease-out' }}>
      {plants.map(p => {
        const col = colors[p.id] ?? [150, 150, 150]
        return (
          <div key={p.id} style={{ ...GLASS, borderRadius: 20, padding: '6px 14px 6px 10px', display: 'flex', alignItems: 'center', gap: 7 }}>
            <div style={{ width: 8, height: 8, borderRadius: '50%', background: `rgb(${col.join(',')})`, boxShadow: `0 0 8px rgba(${col.join(',')},0.4)` }} />
            <span style={{ fontSize: 10, fontFamily: FONT_M, color: C.text, opacity: 0.8 }}>{p.name.replace(' Plant', '')}</span>
          </div>
        )
      })}
    </div>
  )
}

function StatRow({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
      <span style={{ fontSize: 10, fontFamily: FONT_M, color: C.muted, textTransform: 'uppercase', letterSpacing: '0.08em' }}>{label}</span>
      <span style={{ fontSize: 13, fontFamily: FONT_M, fontWeight: 600, color: accent ? C.accent : C.text }}>{value}</span>
    </div>
  )
}

function TipRow({ label, value, accent, success }: { label: string; value: string | number; accent?: boolean; success?: boolean }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
      <span style={{ fontSize: 10, fontFamily: FONT_M, color: C.muted }}>{label}</span>
      <span style={{ fontSize: 11, fontFamily: FONT_M, fontWeight: 500, color: success ? C.success : accent ? C.accent : C.text }}>{value}</span>
    </div>
  )
}
