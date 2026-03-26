import { useState, useMemo, useCallback, useEffect, useRef } from 'react'
import DeckGL from '@deck.gl/react'
import { WebMercatorViewport } from '@deck.gl/core'
import { ScatterplotLayer, ArcLayer, PolygonLayer, TextLayer } from '@deck.gl/layers'
import { createIndiaBoundaryLayer } from '../../map/layers/indiaBoundaryLayer'
import MapLibreMap from 'react-map-gl/maplibre'
import 'maplibre-gl/dist/maplibre-gl.css'
import { PathLayer } from '@deck.gl/layers'
import { PLANTS as MOCK_PLANTS, CONSIGNEES as MOCK_CONSIGNEES, LANES as MOCK_LANES, WEIGHT_PROFILES, MULTI_STOP_ROUTES, SEASONAL_DEMAND } from './mockData'
import type { Plant, Consignee } from './mockData'
import { emptyConstraints, runComprehensiveOptimizer } from './scoringModel'
import type { Constraints, OptimizationResult } from './scoringModel'
import type { Recommendation } from './types'
import AnalysisOverlay, { ResetOverlay } from './AnalysisOverlay'
import { getNetworkMaster, refreshNetworkMaster, hasCachedMaster, type LoadingProgress } from './networkDataService'
import NetworkOnboarding from './NetworkOnboarding'
import ConstraintsModal from './ConstraintsModal'

// ── Design Tokens ──
const C = {
  bg: '#020408', surface: '#0A0F1A', surface2: '#0F1624', border: '#1A2535',
  accent: '#FE8E11', accentDim: 'rgba(254,142,17,0.12)',
  success: '#00FF88', successDim: 'rgba(0,255,136,0.08)',
  danger: '#FF3366', dangerDim: 'rgba(255,51,102,0.12)',
  warning: '#FFB800', text: '#F0F4FF', muted: '#4A5568',
}
const FONT_D = "'Syne', 'Inter', sans-serif"
const FONT_M = "'JetBrains Mono', 'Geist Mono', 'SF Mono', monospace"
const FONT_B = "'Inter', -apple-system, sans-serif"
const GLASS = {
  background: 'rgba(2,4,8,0.65)',
  backdropFilter: 'blur(20px)',
  WebkitBackdropFilter: 'blur(20px)',
  border: `1px solid rgba(255,255,255,0.08)`,
} as const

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
function formatINR(n: number): string {
  return n.toLocaleString('en-IN')
}
function formatCurrency(a: number): string {
  if (!isFinite(a)) return '0'
  if (a >= 10000000) return `${(a / 10000000).toFixed(2)}Cr`; if (a >= 100000) return `${(a / 100000).toFixed(2)}L`; return formatINR(Math.round(a))
}
function convexHull(points: [number, number][]): [number, number][] {
  if (points.length < 3) return points
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const cross = (o: [number, number], a: [number, number], b: [number, number]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const lower: [number, number][] = []; for (const p of sorted) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop(); lower.push(p) }
  const upper: [number, number][] = []; for (const p of sorted.reverse()) { while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop(); upper.push(p) }
  upper.pop(); lower.pop(); return lower.concat(upper)
}
function csvEscape(v: unknown): string {
  const s = String(v ?? '')
  return s.includes(',') || s.includes('"') || s.includes('\n') ? `"${s.replace(/"/g, '""')}"` : s
}
function exportCSV(recs: Recommendation[]) {
  const h = ['Consignee','City','Current Plant','Recommended Plant','Current Distance (km)','Recommended Distance (km)','Distance Saving (km)','Current Cost (₹)','Recommended Cost (₹)','Cost Saving/Shipment (₹)','Monthly Shipments','Monthly Saving (₹)','Annual Saving (₹)','Current OTIF (%)','Recommended OTIF (%)','OTIF Improvement (pp)','Current Transit (hrs)','Recommended Transit (hrs)','Confidence']
  const rows = recs.map(r => [r.consigneeName,r.consigneeCity,r.currentPlantName,r.recommendedPlantName,r.currentDistanceKm,r.recommendedDistanceKm,r.distanceDelta,r.currentCost,r.recommendedCost,r.costDelta,r.monthlyShipments,r.monthlySavings,r.annualSavings,r.currentOtif,r.recommendedOtif,r.otifDelta,r.currentTransitHrs,r.recommendedTransitHrs,r.confidence].map(csvEscape).join(','))
  const blob = new Blob([[h.join(','), ...rows].join('\n')], { type: 'text/csv' })
  const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = 'optima-recommendations.csv'; a.click(); URL.revokeObjectURL(url)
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
@keyframes pulse-dot-subtle{0%,100%{opacity:1;box-shadow:0 0 6px currentColor}50%{opacity:0.5;box-shadow:0 0 12px currentColor}}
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

  // ── Constraints ──
  const [constraints, setConstraints] = useState<Constraints>(emptyConstraints)
  const [showConstraintsModal, setShowConstraintsModal] = useState(false)

  const handleConstraintsApply = useCallback((c: Constraints) => {
    setConstraints(c)
    setShowConstraintsModal(false)
    setClickInfo(null)
    setOverlayActive(true)
  }, [])

  // ── Filters ──
  const [filterPlantId, setFilterPlantId] = useState<string | null>(null)
  const [filterConsigneeId, setFilterConsigneeId] = useState<string | null>(null)

  // ── Weight profiles & modes ──
  const [selectedProfileId, setSelectedProfileId] = useState('balanced')
  const [clusterMode, setClusterMode] = useState(false)
  const [forecastMode, setForecastMode] = useState(false)
  const [showScenarioComparison, setShowScenarioComparison] = useState(false)
  const currentMonth = new Date().getMonth()

  const selectedProfile = useMemo(() => WEIGHT_PROFILES.find(p => p.id === selectedProfileId) ?? WEIGHT_PROFILES[1], [selectedProfileId])

  const plantIds = useMemo(() => PLANTS.map(p => p.id), [PLANTS])
  const PLANT_COLORS = useMemo(() => {
    const m: Record<string, [number, number, number]> = {}
    for (const p of PLANTS) m[p.id] = getPlantColor(p.id, plantIds)
    return m
  }, [PLANTS, plantIds])

  // ── Data ──
  const optResult = useMemo<OptimizationResult>(() => runComprehensiveOptimizer(
    PLANTS, CONSIGNEES, LANES, MULTI_STOP_ROUTES, constraints, selectedProfile.weights,
    { clusterMode, forecastMode, currentMonth },
  ), [PLANTS, CONSIGNEES, LANES, constraints, selectedProfile, clusterMode, forecastMode, currentMonth])

  const recommendations = optResult.singleLaneRecommendations
  const multiStopRecs = optResult.multiStopRecommendations
  const clusters = optResult.clusters

  const recMap = useMemo(() => { const m = new Map<string, Recommendation>(); for (const r of recommendations) m.set(r.consigneeId, r); return m }, [recommendations])

  // Scenario comparison data
  const scenarioData = useMemo(() => {
    if (!showScenarioComparison) return null
    return WEIGHT_PROFILES.map(profile => {
      const result = runComprehensiveOptimizer(
        PLANTS, CONSIGNEES, LANES, MULTI_STOP_ROUTES, constraints, profile.weights,
        { clusterMode, forecastMode, currentMonth },
      )
      // Compute stats for this scenario
      let totalShip = 0, curOtif = 0, optOtif = 0, totalDistSaved = 0
      let totalAnnualSaving = 0
      const rm = new Map<string, Recommendation>()
      const scLaneIdx = new Map<string, Lane>()
      for (const l of LANES) scLaneIdx.set(`${l.plantId}|${l.consigneeId}`, l)
      for (const r of result.singleLaneRecommendations) {
        rm.set(r.consigneeId, r)
        totalAnnualSaving += (r.annualSavings || 0)
        totalDistSaved += ((r.currentDistanceKm || 0) - (r.recommendedDistanceKm || 0)) * (r.monthlyShipments || 0) * 12
      }
      for (const c of CONSIGNEES) {
        const cl = scLaneIdx.get(`${c.currentPlant}|${c.id}`); if (!cl) continue
        const rec = rm.get(c.id)
        const shipments = c.monthlyShipments || 0
        curOtif += (rec ? (rec.currentOtif || 0) : (cl.otif || 0)) * shipments
        optOtif += (rec ? (rec.recommendedOtif || 0) : (cl.otif || 0)) * shipments
        totalShip += shipments
      }
      return {
        profile,
        recs: result.singleLaneRecommendations,
        annualSaving: totalAnnualSaving,
        totalKmSaved: Math.round(totalDistSaved),
        avgDistReduction: totalShip > 0 ? Math.round(totalDistSaved / 12 / totalShip) : 0,
        otifGain: totalShip > 0 ? Number(((optOtif - curOtif) / totalShip).toFixed(1)) : 0,
        lanesChanged: result.singleLaneRecommendations.length,
      }
    })
  }, [showScenarioComparison, PLANTS, CONSIGNEES, LANES, constraints, clusterMode, forecastMode, currentMonth])

  const stats = useMemo(() => {
    // Index lanes for O(1) lookup instead of O(n) find per consignee
    const laneIdx = new Map<string, Lane>()
    for (const l of LANES) laneIdx.set(`${l.plantId}|${l.consigneeId}`, l)

    // Use recommendation data for BOTH current and optimized to keep costs consistent.
    // Recommendations compute currentCost and recommendedCost on the same basis (haversine × costPerKm).
    let totalAnnualSaving = 0, totalDistSaved = 0
    let curCost = 0, optCost = 0, curDist = 0, optDist = 0, curOtif = 0, optOtif = 0, totalShip = 0
    for (const r of recommendations) {
      totalAnnualSaving += (r.annualSavings || 0)
      totalDistSaved += ((r.currentDistanceKm || 0) - (r.recommendedDistanceKm || 0)) * (r.monthlyShipments || 0) * 12
    }
    for (const c of CONSIGNEES) {
      const cl = laneIdx.get(`${c.currentPlant}|${c.id}`); if (!cl) continue
      const rec = recMap.get(c.id)
      const shipments = c.monthlyShipments || 0
      if (rec) {
        // Use the scoring model's consistent values for both current and recommended
        curCost += (rec.currentCost || 0) * shipments
        optCost += (rec.recommendedCost || 0) * shipments
        curDist += (rec.currentDistanceKm || 0) * shipments
        optDist += (rec.recommendedDistanceKm || 0) * shipments
        curOtif += (rec.currentOtif || 0) * shipments
        optOtif += (rec.recommendedOtif || 0) * shipments
      } else {
        // Unchanged lanes — same value for both current and optimized
        curCost += (cl.costPerShipment || 0) * shipments
        optCost += (cl.costPerShipment || 0) * shipments
        curDist += (cl.distanceKm || 0) * shipments
        optDist += (cl.distanceKm || 0) * shipments
        curOtif += (cl.otif || 0) * shipments
        optOtif += (cl.otif || 0) * shipments
      }
      totalShip += shipments
    }
    const avgDistReduction = totalShip > 0 ? Math.round((curDist - optDist) / totalShip) : 0
    const otifGain = totalShip > 0 ? Number(((optOtif - curOtif) / totalShip).toFixed(1)) : 0
    return { curCost, optCost, annualSaving: totalAnnualSaving, totalKmSaved: Math.round(totalDistSaved), avgCurDist: totalShip > 0 ? Math.round(curDist / totalShip) : 0, avgOptDist: totalShip > 0 ? Math.round(optDist / totalShip) : 0, avgDistReduction, curOtif: totalShip > 0 ? (curOtif / totalShip).toFixed(1) : '0', optOtif: totalShip > 0 ? (optOtif / totalShip).toFixed(1) : '0', otifGain }
  }, [CONSIGNEES, LANES, recMap, recommendations])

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

  // ── Filtered consignees (applied to all views) ──
  const filteredConsignees = useMemo(() => {
    let result = CONSIGNEES
    if (filterPlantId) result = result.filter(c => {
      const rec = recMap.get(c.id)
      return c.currentPlant === filterPlantId || (rec && rec.recommendedPlantId === filterPlantId)
    })
    if (filterConsigneeId) result = result.filter(c => c.id === filterConsigneeId)
    return result
  }, [CONSIGNEES, filterPlantId, filterConsigneeId, recMap])

  const filteredCurrentArcs = useMemo(() => {
    if (!filterPlantId && !filterConsigneeId) return currentArcs
    const cids = new Set(filteredConsignees.map(c => c.id))
    return currentArcs.filter(a => {
      if (!a) return false
      if (filterConsigneeId && a.consigneeId !== filterConsigneeId) return false
      if (filterPlantId) {
        const c = CONSIGNEES.find(cc => cc.id === a.consigneeId)
        if (!c || c.currentPlant !== filterPlantId) return false
      }
      return cids.has(a.consigneeId)
    })
  }, [currentArcs, filteredConsignees, filterPlantId, filterConsigneeId, CONSIGNEES])

  const filteredOptimizedArcs = useMemo(() => {
    if (!filterPlantId && !filterConsigneeId) return optimizedArcs
    const cids = new Set(filteredConsignees.map(c => c.id))
    return optimizedArcs.filter(a => {
      if (!a) return false
      if (filterConsigneeId && a.consigneeId !== filterConsigneeId) return false
      if (filterPlantId) {
        const rec = recMap.get(a.consigneeId)
        if (!rec || rec.recommendedPlantId !== filterPlantId) return false
      }
      return cids.has(a.consigneeId)
    })
  }, [optimizedArcs, filteredConsignees, filterPlantId, filterConsigneeId, recMap])

  const filteredUnchangedArcs = useMemo(() => {
    if (!filterPlantId && !filterConsigneeId) return unchangedArcs
    const recCids = new Set(recommendations.map(r => r.consigneeId))
    return filteredConsignees
      .filter(c => !recCids.has(c.id))
      .map(c => unchangedArcs.find(a => a && a.consigneeName === c.name))
      .filter(Boolean)
  }, [unchangedArcs, filteredConsignees, filterPlantId, filterConsigneeId, recommendations])

  const catchmentData = useMemo(() => {
    const groups: Record<string, [number, number][]> = {}
    for (const p of PLANTS) groups[p.id] = [[p.lon, p.lat]]
    for (const c of filteredConsignees) {
      const rec = recMap.get(c.id); const pid = rec ? rec.recommendedPlantId : c.currentPlant
      if (!groups[pid]) groups[pid] = []; groups[pid].push([c.lon, c.lat])
    }
    return Object.entries(groups).filter(([, pts]) => pts.length >= 3).map(([pid, pts]) => {
      const hull = convexHull(pts); const color = PLANT_COLORS[pid] ?? [100, 100, 100]
      return { polygon: hull, fillColor: [...color, 20] as [number, number, number, number], lineColor: [...color, 100] as [number, number, number, number] }
    })
  }, [PLANTS, filteredConsignees, PLANT_COLORS, recMap])

  // Current catchment zones (for split left side)
  const currentCatchmentData = useMemo(() => {
    const groups: Record<string, [number, number][]> = {}
    for (const p of PLANTS) groups[p.id] = [[p.lon, p.lat]]
    for (const c of filteredConsignees) {
      if (!groups[c.currentPlant]) groups[c.currentPlant] = []; groups[c.currentPlant].push([c.lon, c.lat])
    }
    return Object.entries(groups).filter(([, pts]) => pts.length >= 3).map(([pid, pts]) => {
      const hull = convexHull(pts); const color = PLANT_COLORS[pid] ?? [100, 100, 100]
      return { polygon: hull, fillColor: [...color, 12] as [number, number, number, number], lineColor: [...color, 60] as [number, number, number, number] }
    })
  }, [PLANTS, filteredConsignees, PLANT_COLORS])

  const plantData = useMemo(() => PLANTS.map(p => ({ ...p, position: [p.lon, p.lat] as [number, number] })), [PLANTS])
  const consigneeData = useMemo(() => CONSIGNEES.map(c => ({ ...c, position: [c.lon, c.lat] as [number, number] })), [CONSIGNEES])

  // Forecast badge data for consignees showing demand spikes
  const forecastBadgeData = useMemo(() => {
    if (!forecastMode) return []
    return CONSIGNEES.map(c => {
      const multipliers = SEASONAL_DEMAND[c.id]
      if (!multipliers) return null
      const m = multipliers[currentMonth]
      if (m <= 1.05) return null // Only show for meaningful spikes
      const pct = Math.round((m - 1) * 100)
      return { position: [c.lon, c.lat] as [number, number], text: `▲ +${pct}%`, id: c.id }
    }).filter(Boolean) as { position: [number, number]; text: string; id: string }[]
  }, [CONSIGNEES, forecastMode, currentMonth])

  // Multi-stop route path data
  const multiStopPathData = useMemo(() => {
    return MULTI_STOP_ROUTES.map(route => {
      const plant = PLANTS.find(p => p.id === route.plantId)
      if (!plant) return null
      const stops = route.stops.map(sid => CONSIGNEES.find(c => c.id === sid)).filter(Boolean) as Consignee[]
      const path: [number, number][] = [[plant.lon, plant.lat], ...stops.map(s => [s.lon, s.lat] as [number, number])]
      const rec = multiStopRecs.find(r => r.routeId === route.id)
      return { ...route, path, stops, hasRec: !!rec, rec }
    }).filter(Boolean)
  }, [PLANTS, CONSIGNEES, multiStopRecs])

  // Optimized multi-stop paths
  const optimizedMultiStopPathData = useMemo(() => {
    return multiStopRecs.map(rec => {
      const plant = PLANTS.find(p => p.id === rec.recommendedPlantId)
      if (!plant) return null
      const stops = rec.stops.map(sid => CONSIGNEES.find(c => c.id === sid)).filter(Boolean) as Consignee[]
      const path: [number, number][] = [[plant.lon, plant.lat], ...stops.map(s => [s.lon, s.lat] as [number, number])]
      return { ...rec, path }
    }).filter(Boolean)
  }, [PLANTS, CONSIGNEES, multiStopRecs])

  // Cluster boundary data
  const clusterBoundaryData = useMemo(() => {
    if (!clusters || clusters.length === 0) return []
    return clusters.map(cluster => {
      const pts: [number, number][] = cluster.consigneeIds.map(cid => {
        const c = CONSIGNEES.find(cn => cn.id === cid)
        return c ? [c.lon, c.lat] as [number, number] : null
      }).filter(Boolean) as [number, number][]
      if (pts.length < 3) return null
      const hull = convexHull(pts)
      const recPlantId = cluster.recommendedPlantId
      const color = recPlantId ? (PLANT_COLORS[recPlantId] ?? [0, 212, 255]) : [0, 212, 255]
      return { polygon: hull, fillColor: [...color, 15] as [number, number, number, number], lineColor: [...color, 80] as [number, number, number, number], cluster }
    }).filter(Boolean)
  }, [clusters, CONSIGNEES, PLANT_COLORS])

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
    const allArcs = [...filteredUnchangedArcs.map(a => ({ ...a, isRec: false })), ...filteredOptimizedArcs.map(a => ({ ...a, isRec: true }))]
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
  }, [mode, particlePhase, filteredUnchangedArcs, filteredOptimizedArcs])

  // ── Layers ──
  // Main map layers (current in 'current' mode, optimized in 'split'/'optimized')
  const mainLayers = useMemo(() => {
    const result: any[] = [createIndiaBoundaryLayer()]
    // Plant glow
    result.push(new ScatterplotLayer({ id: 'plant-glow', data: plantData, getPosition: (d: any) => d.position, getRadius: (d: any) => 1400 + (d.monthlyVolume / 3100) * 2000, getFillColor: (d: any) => { const c = PLANT_COLORS[d.id] ?? [0, 212, 255]; return [...c, 15] as any }, radiusMinPixels: 16, radiusMaxPixels: 32, pickable: false }))

    if (mode === 'current') {
      result.push(new ArcLayer({
        id: 'current-arcs', data: filteredCurrentArcs,
        getSourcePosition: (d: any) => d.sourcePosition, getTargetPosition: (d: any) => d.targetPosition,
        getSourceColor: (d: any) => d.hasRec ? [255, 51, 102, 180] as any : [60, 80, 110, 140] as any,
        getTargetColor: (d: any) => d.hasRec ? [255, 51, 102, 180] as any : [60, 80, 110, 140] as any,
        getWidth: (d: any) => Math.max(1, d.monthlyShipments / 25), widthMinPixels: 1, widthMaxPixels: 7, getHeight: 0.4, pickable: true,
        onClick: (info: any) => { if (info.object) setClickInfo({ x: info.x, y: info.y, type: 'consignee', data: { name: info.object.consigneeName, plant: info.object.plantName, shipments: info.object.monthlyShipments, distance: info.object.distanceKm, cost: info.object.costPerShipment, otif: info.object.otif } }) },
      }))
    } else {
      // Optimized arcs (for both split right-side and optimized view)
      const allArcs = [...filteredUnchangedArcs.map(a => ({ ...a, isRec: false })), ...filteredOptimizedArcs.map(a => ({ ...a, isRec: true }))]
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
      onClick: (info: any) => { if (info.object && mode !== 'split') { const cc = info.object as Consignee; const cl = LANES.find(l => l.plantId === cc.currentPlant && l.consigneeId === cc.id); const cp = PLANTS.find(p => p.id === cc.currentPlant); const rec = mode === 'optimized' ? recMap.get(cc.id) : null; setClickInfo({ x: info.x, y: info.y, type: 'consignee', data: { name: cc.name, city: cc.city, plant: cp?.name, shipments: cc.monthlyShipments, distance: cl?.distanceKm, cost: cl?.costPerShipment, otif: cl?.otif, rec: rec ? { plantName: rec.recommendedPlantName, distance: rec.recommendedDistanceKm, cost: rec.recommendedCost, otif: rec.recommendedOtif, saving: rec.monthlySavings } : null } }) } },
    }))

    // Forecast badges
    if (forecastBadgeData.length > 0) {
      result.push(new TextLayer({
        id: 'forecast-badges', data: forecastBadgeData,
        getPosition: (d: any) => d.position, getText: (d: any) => d.text,
        getColor: [255, 184, 0, 230] as any, getSize: 11,
        getPixelOffset: [0, -14] as any,
        fontFamily: 'JetBrains Mono, monospace', fontWeight: 700,
        background: true, getBackgroundColor: [20, 12, 0, 200] as any,
        backgroundPadding: [3, 1, 3, 1] as any, getBorderColor: [255, 184, 0, 100] as any,
        getBorderWidth: 1, getTextAnchor: 'middle' as any, getAlignmentBaseline: 'center' as any,
        pickable: false,
      }))
    }

    // Multi-stop route paths (only for mock data — mock route IDs don't map to real consignees)
    if (!isRealData && multiStopPathData.length > 0) {
      const pathsToShow = mode === 'current' ? multiStopPathData : (optimizedMultiStopPathData.length > 0 ? [] : multiStopPathData)
      if (pathsToShow.length > 0) {
        result.push(new PathLayer({
          id: 'multi-stop-current', data: pathsToShow,
          getPath: (d: any) => d.path, getColor: (d: any) => d.hasRec ? [251, 146, 60, 200] : [251, 146, 60, 120],
          getWidth: 3, widthMinPixels: 2, widthMaxPixels: 5, jointRounded: true, capRounded: true, pickable: true,
        }))
      }
      // Optimized multi-stop paths (in optimized/split mode)
      if (mode !== 'current' && optimizedMultiStopPathData.length > 0) {
        result.push(new PathLayer({
          id: 'multi-stop-optimized', data: optimizedMultiStopPathData,
          getPath: (d: any) => d.path, getColor: [0, 255, 136, 200] as any,
          getWidth: 3, widthMinPixels: 2, widthMaxPixels: 5, jointRounded: true, capRounded: true, pickable: true,
        }))
      }
    }

    // Cluster boundaries (when cluster mode is on)
    if (clusterMode && clusterBoundaryData.length > 0) {
      result.push(new PolygonLayer({
        id: 'cluster-zones', data: clusterBoundaryData,
        getPolygon: (d: any) => d.polygon, getFillColor: (d: any) => d.fillColor, getLineColor: (d: any) => d.lineColor,
        getLineWidth: 2, lineWidthMinPixels: 1, filled: true, stroked: true, lineJointRounded: true, pickable: false,
      }))
    }

    return result
  }, [mode, showWhatChanged, plantData, consigneeData, filteredCurrentArcs, filteredOptimizedArcs, filteredUnchangedArcs, catchmentData, recMap, particleData, multiStopPathData, optimizedMultiStopPathData, clusterMode, clusterBoundaryData, isRealData])

  // Split overlay layers (current network — rendered on top, clipped to left of divider)
  const splitOverlayLayers = useMemo(() => {
    if (mode !== 'split') return []
    const result: any[] = [createIndiaBoundaryLayer('india-boundary-split')]
    result.push(new ScatterplotLayer({ id: 'split-plant-glow', data: plantData, getPosition: (d: any) => d.position, getRadius: (d: any) => 1400 + (d.monthlyVolume / 3100) * 2000, getFillColor: (d: any) => { const c = PLANT_COLORS[d.id] ?? [0, 212, 255]; return [...c, 15] as any }, radiusMinPixels: 16, radiusMaxPixels: 32, pickable: false }))
    result.push(new ArcLayer({
      id: 'split-current-arcs', data: filteredCurrentArcs,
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
  }, [mode, plantData, consigneeData, filteredCurrentArcs, currentCatchmentData])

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

      {/* ═══ ORIGIN / DESTINATION FILTERS (visible in all modes) ═══ */}
      {mode !== 'split' && (
        <div style={{ position: 'absolute', top: 20, right: 20, zIndex: 10, display: 'flex', gap: 8, animation: 'fade-in 0.4s ease-out' }}>
          {/* Origin Plant filter */}
          <div style={{ position: 'relative' }}>
            <select
              value={filterPlantId ?? ''}
              onChange={e => setFilterPlantId(e.target.value || null)}
              style={{
                appearance: 'none', WebkitAppearance: 'none',
                ...GLASS, borderRadius: 10, padding: '8px 32px 8px 12px',
                fontFamily: FONT_M, fontSize: 10, fontWeight: 600,
                color: filterPlantId ? C.accent : C.muted,
                cursor: 'pointer', minWidth: 140,
                borderColor: filterPlantId ? `${C.accent}40` : 'rgba(255,255,255,0.08)',
                outline: 'none',
              }}
            >
              <option value="" style={{ background: C.surface, color: C.muted }}>All Origins</option>
              {PLANTS.map(p => (
                <option key={p.id} value={p.id} style={{ background: C.surface, color: C.text }}>{p.name}</option>
              ))}
            </select>
            <span style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', fontSize: 8, color: filterPlantId ? C.accent : C.muted, pointerEvents: 'none' }}>▼</span>
          </div>

          {/* Destination Consignee filter */}
          <div style={{ position: 'relative' }}>
            <select
              value={filterConsigneeId ?? ''}
              onChange={e => setFilterConsigneeId(e.target.value || null)}
              style={{
                appearance: 'none', WebkitAppearance: 'none',
                ...GLASS, borderRadius: 10, padding: '8px 32px 8px 12px',
                fontFamily: FONT_M, fontSize: 10, fontWeight: 600,
                color: filterConsigneeId ? C.accent : C.muted,
                cursor: 'pointer', minWidth: 160, maxWidth: 220,
                borderColor: filterConsigneeId ? `${C.accent}40` : 'rgba(255,255,255,0.08)',
                outline: 'none',
              }}
            >
              <option value="" style={{ background: C.surface, color: C.muted }}>All Destinations</option>
              {CONSIGNEES.map(c => (
                <option key={c.id} value={c.id} style={{ background: C.surface, color: C.text }}>{c.name}</option>
              ))}
            </select>
            <span style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', fontSize: 8, color: filterConsigneeId ? C.accent : C.muted, pointerEvents: 'none' }}>▼</span>
          </div>

          {/* Clear filters button */}
          {(filterPlantId || filterConsigneeId) && (
            <button
              type="button"
              onClick={() => { setFilterPlantId(null); setFilterConsigneeId(null) }}
              style={{
                ...GLASS, borderRadius: 10, padding: '8px 12px',
                fontFamily: FONT_M, fontSize: 10, fontWeight: 600,
                color: C.danger, cursor: 'pointer',
                borderColor: `${C.danger}30`,
                display: 'flex', alignItems: 'center', gap: 4,
              }}
            >
              <span style={{ fontSize: 12 }}>×</span> Clear
            </button>
          )}
        </div>
      )}

      {/* ═══ Analysis Overlay ═══ */}
      <AnalysisOverlay active={overlayActive} recCount={recommendations.length} annualSaving={`₹${formatCurrency(stats.annualSaving)}`} consigneeCount={CONSIGNEES.length} laneCount={LANES.length} onComplete={handleOverlayComplete} clusterMode={clusterMode} forecastMode={forecastMode} multiStopCount={MULTI_STOP_ROUTES.length} profileName={selectedProfile.name} />

      {/* ═══ Reset Overlay ═══ */}
      <ResetOverlay active={resetOverlayActive} onComplete={handleResetComplete} />

      {/* ═══ STATE 1: CURRENT NETWORK ═══ */}
      {mode === 'current' && (
        <>
          {/* Top-left: Optima status card */}
          <div style={{ position: 'absolute', top: 20, left: 20, zIndex: 10, ...GLASS, borderRadius: 14, padding: '20px 24px', minWidth: 260, animation: 'fade-in 0.6s ease-out', borderColor: `${C.accent}10` }}>
            {/* Optima branding header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{ width: 28, height: 28, borderRadius: 8, background: `linear-gradient(135deg, ${C.accent}18, ${C.accent}06)`, border: `1px solid ${C.accent}30`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <span style={{ fontSize: 13, fontWeight: 800, fontFamily: FONT_D, color: C.accent }}>O</span>
                </div>
                <div>
                  <div style={{ fontFamily: FONT_D, fontSize: 13, fontWeight: 700, color: C.text, letterSpacing: '0.1em' }}>OPTIMA</div>
                  <div style={{ fontFamily: FONT_M, fontSize: 7, color: C.muted, letterSpacing: '0.16em' }}>NETWORK INTELLIGENCE</div>
                </div>
              </div>
              <button type="button" onClick={() => { setDataLoading(true); setShowOnboarding(true); setLoadingProgress(null); refreshNetworkMaster((p) => setLoadingProgress(p)).then(m => { setPLANTS(m.plants); setCONSIGNEES(m.consignees); setLANES(m.lanes); setIsRealData(m.isReal); setDataLoading(false) }).catch(() => setDataLoading(false)) }} title="Refresh network data" style={{ background: 'rgba(255,255,255,0.04)', border: `1px solid ${C.border}`, borderRadius: 6, color: C.muted, cursor: 'pointer', fontSize: 12, padding: '4px 8px', opacity: dataLoading ? 0.3 : 0.7, transition: 'all 0.2s' }} disabled={dataLoading}>↻</button>
            </div>
            {/* Data source badge */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 14, padding: '6px 10px', background: isRealData ? `${C.success}08` : `${C.warning}08`, border: `1px solid ${isRealData ? C.success : C.warning}15`, borderRadius: 8 }}>
              <span style={{ width: 6, height: 6, borderRadius: '50%', background: isRealData ? C.success : C.warning, boxShadow: `0 0 8px ${isRealData ? C.success : C.warning}60`, animation: 'pulse-dot-subtle 2s ease-in-out infinite' }} />
              <span style={{ fontSize: 9, fontFamily: FONT_M, color: isRealData ? C.success : C.warning, fontWeight: 600 }}>{dataLoading ? 'Syncing...' : isRealData ? 'LIVE DATA' : 'DEMO MODE'}</span>
              {!dataLoading && <span style={{ fontSize: 9, fontFamily: FONT_M, color: C.muted, marginLeft: 4 }}>{PLANTS.length} plants · {CONSIGNEES.length} consignees · {LANES.length} lanes</span>}
            </div>
            {/* Stats */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <StatRowEnhanced label="Monthly Cost" value={`₹${formatCurrency(stats.curCost)}`} icon="₹" />
              <StatRowEnhanced label="Avg Distance" value={`${stats.avgCurDist} km`} icon="↔" />
              <StatRowEnhanced label="Network OTIF" value={`${stats.curOtif}%`} icon="◎" valueColor={Number(stats.curOtif) >= 85 ? C.success : Number(stats.curOtif) >= 70 ? C.warning : C.danger} />
            </div>
          </div>

          {/* Bottom banner — Optima suggestion */}
          <div style={{ position: 'absolute', bottom: 28, left: '50%', transform: 'translateX(-50%)', zIndex: 10, ...GLASS, borderColor: `${C.accent}20`, borderRadius: 16, padding: '14px 24px', display: 'flex', flexDirection: 'column', gap: 12, animation: 'fade-in 0.8s ease-out 0.4s both', maxWidth: 'calc(100vw - 40px)' }}>
            {/* Primary row: Optima insight + CTA */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, justifyContent: 'center', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, whiteSpace: 'nowrap' }}>
                <div style={{ width: 22, height: 22, borderRadius: 6, background: `${C.accent}15`, border: `1px solid ${C.accent}30`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <span style={{ fontSize: 11, fontWeight: 700, fontFamily: FONT_D, color: C.accent }}>O</span>
                </div>
                <span style={{ fontSize: 12, color: C.text, fontFamily: FONT_B }}>
                  Optima found <span style={{ fontFamily: FONT_M, color: C.danger, fontWeight: 700 }}>{recommendations.length}</span> inefficient lanes — saving <span style={{ fontFamily: FONT_M, color: C.accent, fontWeight: 700 }}>₹{formatCurrency(stats.annualSaving)}</span>/yr
                </span>
              </div>
              <button type="button" onClick={startTransition} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, fontWeight: 700, fontFamily: FONT_D, color: C.bg, background: C.accent, border: 'none', borderRadius: 8, padding: '9px 22px', cursor: 'pointer', letterSpacing: '0.04em', boxShadow: `0 0 20px ${C.accent}40`, transition: 'all 0.2s', whiteSpace: 'nowrap' }}
                onMouseEnter={e => { e.currentTarget.style.boxShadow = `0 0 30px ${C.accent}60` }}
                onMouseLeave={e => { e.currentTarget.style.boxShadow = `0 0 20px ${C.accent}40` }}>
                View Recommendations <span style={{ fontSize: 16 }}>→</span>
              </button>
            </div>
            {/* Secondary row: fine-tuning controls */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, justifyContent: 'center', flexWrap: 'wrap', borderTop: `1px solid ${C.border}`, paddingTop: 10 }}>
              <span style={{ fontSize: 9, color: C.muted, fontFamily: FONT_M, textTransform: 'uppercase', letterSpacing: '0.1em', whiteSpace: 'nowrap' }}>Fine-tune:</span>
              {/* Weight profile pills */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 3, background: 'rgba(255,255,255,0.04)', borderRadius: 7, padding: 2 }}>
                {WEIGHT_PROFILES.map(p => (
                  <button key={p.id} type="button" onClick={() => setSelectedProfileId(p.id)} style={{ display: 'flex', alignItems: 'center', gap: 3, fontSize: 9, fontWeight: selectedProfileId === p.id ? 700 : 500, fontFamily: FONT_D, color: selectedProfileId === p.id ? C.bg : C.muted, background: selectedProfileId === p.id ? C.accent : 'transparent', border: 'none', borderRadius: 5, padding: '4px 8px', cursor: 'pointer', transition: 'all 0.2s', whiteSpace: 'nowrap' }}>
                    <span style={{ fontSize: 10 }}>{p.icon}</span> {p.name}
                  </button>
                ))}
              </div>
              <div style={{ width: 1, height: 14, background: C.border }} />
              <button type="button" onClick={() => setClusterMode(v => !v)} style={{ fontSize: 9, fontWeight: 600, fontFamily: FONT_M, color: clusterMode ? C.bg : C.muted, background: clusterMode ? C.accent : 'rgba(255,255,255,0.06)', border: `1px solid ${clusterMode ? C.accent : C.border}`, borderRadius: 5, padding: '4px 8px', cursor: 'pointer', transition: 'all 0.2s', whiteSpace: 'nowrap' }}>
                Clusters {clusterMode ? 'ON' : 'OFF'}
              </button>
              <button type="button" onClick={() => setForecastMode(v => !v)} style={{ fontSize: 9, fontWeight: 600, fontFamily: FONT_M, color: forecastMode ? C.bg : C.muted, background: forecastMode ? C.warning : 'rgba(255,255,255,0.06)', border: `1px solid ${forecastMode ? C.warning : C.border}`, borderRadius: 5, padding: '4px 8px', cursor: 'pointer', transition: 'all 0.2s', whiteSpace: 'nowrap' }}>
                Forecast {forecastMode ? 'ON' : 'OFF'}
              </button>
              <div style={{ width: 1, height: 14, background: C.border }} />
              <button type="button" onClick={() => setShowScenarioComparison(v => !v)} style={{ fontSize: 9, fontWeight: 600, fontFamily: FONT_D, color: showScenarioComparison ? C.bg : C.muted, background: showScenarioComparison ? 'rgba(139,92,246,0.8)' : 'rgba(255,255,255,0.06)', border: `1px solid ${showScenarioComparison ? 'rgba(139,92,246,0.8)' : C.border}`, borderRadius: 5, padding: '4px 8px', cursor: 'pointer', transition: 'all 0.2s', whiteSpace: 'nowrap' }}>
                Compare
              </button>
              <button type="button" onClick={() => setShowConstraintsModal(true)} style={{ fontSize: 9, fontWeight: 600, fontFamily: FONT_D, color: C.muted, background: 'rgba(255,255,255,0.04)', border: `1px solid ${C.border}`, borderRadius: 5, padding: '4px 8px', cursor: 'pointer', transition: 'all 0.2s', whiteSpace: 'nowrap' }}
                onMouseEnter={e => { e.currentTarget.style.color = C.text; e.currentTarget.style.borderColor = `${C.accent}30` }}
                onMouseLeave={e => { e.currentTarget.style.color = C.muted; e.currentTarget.style.borderColor = C.border }}>
                Constraints
              </button>
            </div>
          </div>

          {/* Scenario comparison panel */}
          {showScenarioComparison && scenarioData && (
            <div style={{ position: 'absolute', bottom: 90, left: '50%', transform: 'translateX(-50%)', zIndex: 12, ...GLASS, border: `1px solid ${C.border}`, borderRadius: 16, padding: 0, width: 'min(920px, 92vw)', animation: 'fade-in 0.4s ease-out', overflow: 'hidden' }}>
              {/* Header */}
              <div style={{ padding: '14px 22px 12px', background: `linear-gradient(135deg, rgba(139,92,246,0.08), ${C.accent}06)`, borderBottom: `1px solid ${C.border}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <div style={{ width: 26, height: 26, borderRadius: 7, background: 'rgba(139,92,246,0.15)', border: '1px solid rgba(139,92,246,0.25)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="rgb(139,92,246)" strokeWidth="2" strokeLinecap="round"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></svg>
                  </div>
                  <div>
                    <div style={{ fontFamily: FONT_D, fontSize: 12, fontWeight: 700, color: C.text, letterSpacing: '0.04em' }}>Scenario Comparison</div>
                    <div style={{ fontFamily: FONT_M, fontSize: 9, color: C.muted, marginTop: 1 }}>Compare optimization strategies side by side</div>
                  </div>
                </div>
                <button type="button" onClick={() => setShowScenarioComparison(false)} style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 6, width: 26, height: 26, color: C.muted, cursor: 'pointer', fontSize: 13, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>×</button>
              </div>
              {/* Cards */}
              <div style={{ padding: '16px 22px 20px', display: 'grid', gridTemplateColumns: `repeat(${scenarioData.length}, 1fr)`, gap: 14 }}>
                {scenarioData.map(s => {
                  const isActive = selectedProfileId === s.profile.id
                  const isBest = scenarioData.every(o => o.annualSaving <= s.annualSaving)
                  return (
                    <div key={s.profile.id} style={{ background: isActive ? `${C.accent}0C` : C.surface, border: `1px solid ${isActive ? `${C.accent}35` : C.border}`, borderRadius: 12, padding: 0, overflow: 'hidden', position: 'relative', transition: 'all 0.2s' }}>
                      {/* Top accent bar */}
                      <div style={{ height: 3, background: isActive ? `linear-gradient(90deg, ${C.accent}, ${C.success})` : `linear-gradient(90deg, transparent, ${C.border}, transparent)`, opacity: isActive ? 1 : 0.5 }} />

                      <div style={{ padding: '14px 16px 16px' }}>
                        {/* Profile header */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                          <span style={{ fontSize: 18, filter: isActive ? 'none' : 'grayscale(0.5)' }}>{s.profile.icon}</span>
                          <div style={{ flex: 1 }}>
                            <div style={{ fontFamily: FONT_D, fontSize: 13, fontWeight: 700, color: C.text }}>{s.profile.name}</div>
                          </div>
                          {isActive && <span style={{ fontSize: 8, fontFamily: FONT_M, color: C.accent, background: `${C.accent}15`, padding: '2px 8px', borderRadius: 4, fontWeight: 700, letterSpacing: '0.06em' }}>ACTIVE</span>}
                          {isBest && !isActive && <span style={{ fontSize: 8, fontFamily: FONT_M, color: C.success, background: `${C.success}15`, padding: '2px 8px', borderRadius: 4, fontWeight: 700, letterSpacing: '0.06em' }}>BEST</span>}
                        </div>

                        {/* Hero: Annual savings */}
                        <div style={{ background: `${C.success}08`, borderRadius: 8, padding: '10px 12px', marginBottom: 12, textAlign: 'center' }}>
                          <div style={{ fontFamily: FONT_M, fontSize: 20, fontWeight: 800, color: C.success, letterSpacing: '-0.02em' }}>₹{formatCurrency(s.annualSaving)}</div>
                          <div style={{ fontFamily: FONT_M, fontSize: 8, color: C.muted, textTransform: 'uppercase', letterSpacing: '0.08em', marginTop: 2 }}>Annual Saving</div>
                        </div>

                        {/* Detail metrics */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 14 }}>
                          {[
                            { label: 'Distance Reduced', value: `${s.avgDistReduction} km`, color: C.accent, icon: '↓' },
                            { label: 'OTIF Improvement', value: `+${s.otifGain}pp`, color: C.success, icon: '↑' },
                            { label: 'Lanes Reassigned', value: `${s.lanesChanged} / ${CONSIGNEES.length}`, color: `${C.text}CC`, icon: '⇄' },
                          ].map(m => (
                            <div key={m.label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '4px 0' }}>
                              <span style={{ fontFamily: FONT_B, fontSize: 10, color: C.muted }}>{m.label}</span>
                              <span style={{ fontFamily: FONT_M, fontSize: 11, color: m.color, fontWeight: 600 }}>{m.icon} {m.value}</span>
                            </div>
                          ))}
                        </div>

                        {/* Apply button */}
                        {!isActive && (
                          <button type="button" onClick={() => { setSelectedProfileId(s.profile.id); setShowScenarioComparison(false) }} style={{ width: '100%', fontSize: 11, fontWeight: 700, fontFamily: FONT_D, color: C.text, background: `${C.accent}12`, border: `1px solid ${C.accent}25`, borderRadius: 8, padding: '8px 0', cursor: 'pointer', transition: 'all 0.2s', letterSpacing: '0.04em' }}
                            onMouseEnter={e => { e.currentTarget.style.background = `${C.accent}25`; e.currentTarget.style.borderColor = `${C.accent}50` }}
                            onMouseLeave={e => { e.currentTarget.style.background = `${C.accent}12`; e.currentTarget.style.borderColor = `${C.accent}25` }}>
                            Apply Scenario
                          </button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </>
      )}

      {/* ═══ STATE 3: OPTIMIZED ═══ */}
      {mode === 'optimized' && (
        <>
          {/* Delta card — bottom-left */}
          <div style={{ position: 'absolute', bottom: 90, left: 20, zIndex: 10, ...GLASS, borderRadius: 14, padding: 0, minWidth: 380, maxWidth: 420, animation: 'fade-in 0.6s ease-out', overflow: 'hidden', border: `1px solid ${C.border}` }}>
            {/* Header with accent gradient */}
            <div style={{ padding: '14px 20px 12px', background: `linear-gradient(135deg, ${C.accent}12, ${C.success}08)`, borderBottom: `1px solid ${C.border}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <div style={{ width: 28, height: 28, borderRadius: 8, background: `${C.accent}15`, border: `1px solid ${C.accent}25`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={C.accent} strokeWidth="2" strokeLinecap="round"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg>
                </div>
                <div>
                  <div style={{ fontFamily: FONT_D, fontSize: 12, fontWeight: 700, color: C.text, letterSpacing: '0.04em' }}>Network Comparison</div>
                  <div style={{ fontFamily: FONT_M, fontSize: 9, color: C.muted, marginTop: 1 }}>{recommendations.length} lanes optimized across {PLANTS.length} plants</div>
                </div>
              </div>
            </div>

            {/* Hero metric — annual savings */}
            <div style={{ padding: '16px 20px', background: `${C.success}06`, borderBottom: `1px solid ${C.border}` }}>
              <div style={{ fontFamily: FONT_M, fontSize: 9, color: C.muted, textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 4 }}>Projected Annual Savings</div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                <span style={{ fontFamily: FONT_M, fontSize: 26, fontWeight: 800, color: C.success, letterSpacing: '-0.02em', textShadow: `0 0 20px ${C.success}30` }}>₹{formatCurrency(stats.annualSaving)}</span>
                <span style={{ fontFamily: FONT_M, fontSize: 10, color: C.muted }}>/ year</span>
              </div>
              <div style={{ fontFamily: FONT_M, fontSize: 10, color: `${C.text}50`, marginTop: 2 }}>₹{formatCurrency(Math.round(stats.annualSaving / 12))} monthly</div>
            </div>

            {/* Comparison rows */}
            <div style={{ padding: '12px 20px 16px' }}>
              {/* Column headers */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 72px 72px 80px', gap: 0, marginBottom: 4 }}>
                <span style={{ fontFamily: FONT_M, fontSize: 8, color: C.muted, letterSpacing: '0.08em', textTransform: 'uppercase', padding: '4px 0' }}>METRIC</span>
                <span style={{ fontFamily: FONT_M, fontSize: 8, color: C.muted, letterSpacing: '0.08em', textTransform: 'uppercase', padding: '4px 0', textAlign: 'right' }}>CURRENT</span>
                <span style={{ fontFamily: FONT_M, fontSize: 8, color: C.accent, letterSpacing: '0.08em', textTransform: 'uppercase', padding: '4px 0', textAlign: 'right' }}>OPTIMA</span>
                <span style={{ fontFamily: FONT_M, fontSize: 8, color: C.muted, letterSpacing: '0.08em', textTransform: 'uppercase', padding: '4px 0', textAlign: 'right' }}>IMPACT</span>
              </div>

              <div style={{ height: 1, background: C.border, marginBottom: 2 }} />

              {/* Monthly Cost */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 72px 72px 80px', gap: 0, padding: '7px 0', borderBottom: `1px solid ${C.border}50` }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <div style={{ width: 6, height: 6, borderRadius: 2, background: C.warning }} />
                  <span style={{ fontFamily: FONT_B, fontSize: 11, color: `${C.text}CC` }}>Monthly Cost</span>
                </div>
                <span style={{ fontFamily: FONT_M, fontSize: 11, color: `${C.text}70`, textAlign: 'right' }}>₹{formatCurrency(stats.curCost)}</span>
                <span style={{ fontFamily: FONT_M, fontSize: 11, color: C.text, textAlign: 'right', fontWeight: 600 }}>₹{formatCurrency(stats.optCost)}</span>
                <span style={{ fontFamily: FONT_M, fontSize: 11, color: C.success, fontWeight: 700, textAlign: 'right' }}>↓ {stats.curCost > 0 ? Math.round((stats.curCost - stats.optCost) / stats.curCost * 100) : 0}%</span>
              </div>

              {/* Total KMs Saved */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 72px 72px 80px', gap: 0, padding: '7px 0', borderBottom: `1px solid ${C.border}50` }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <div style={{ width: 6, height: 6, borderRadius: 2, background: C.accent }} />
                  <span style={{ fontFamily: FONT_B, fontSize: 11, color: `${C.text}CC` }}>Total KMs Saved</span>
                </div>
                <span style={{ fontFamily: FONT_M, fontSize: 11, color: `${C.text}70`, textAlign: 'right' }}>—</span>
                <span style={{ fontFamily: FONT_M, fontSize: 11, color: C.text, textAlign: 'right', fontWeight: 600 }}>—</span>
                <span style={{ fontFamily: FONT_M, fontSize: 11, color: C.success, fontWeight: 700, textAlign: 'right' }}>↓ {formatCurrency(stats.totalKmSaved)}</span>
              </div>

              {/* Avg Distance */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 72px 72px 80px', gap: 0, padding: '7px 0', borderBottom: `1px solid ${C.border}50` }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <div style={{ width: 6, height: 6, borderRadius: 2, background: C.accent }} />
                  <span style={{ fontFamily: FONT_B, fontSize: 11, color: `${C.text}CC` }}>Avg Distance</span>
                </div>
                <span style={{ fontFamily: FONT_M, fontSize: 11, color: `${C.text}70`, textAlign: 'right' }}>{stats.avgCurDist} km</span>
                <span style={{ fontFamily: FONT_M, fontSize: 11, color: C.text, textAlign: 'right', fontWeight: 600 }}>{stats.avgOptDist} km</span>
                <span style={{ fontFamily: FONT_M, fontSize: 11, color: C.success, fontWeight: 700, textAlign: 'right' }}>↓ {stats.avgDistReduction} km</span>
              </div>

              {/* Network OTIF */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 72px 72px 80px', gap: 0, padding: '7px 0', borderBottom: `1px solid ${C.border}50` }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <div style={{ width: 6, height: 6, borderRadius: 2, background: C.success }} />
                  <span style={{ fontFamily: FONT_B, fontSize: 11, color: `${C.text}CC` }}>Network OTIF</span>
                </div>
                <span style={{ fontFamily: FONT_M, fontSize: 11, color: `${C.text}70`, textAlign: 'right' }}>{stats.curOtif}%</span>
                <span style={{ fontFamily: FONT_M, fontSize: 11, color: C.text, textAlign: 'right', fontWeight: 600 }}>{stats.optOtif}%</span>
                <span style={{ fontFamily: FONT_M, fontSize: 11, color: C.success, fontWeight: 700, textAlign: 'right' }}>↑ {stats.otifGain}pp</span>
              </div>

              {/* Lanes Reassigned */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 72px 72px 80px', gap: 0, padding: '7px 0' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <div style={{ width: 6, height: 6, borderRadius: 2, background: `${C.text}60` }} />
                  <span style={{ fontFamily: FONT_B, fontSize: 11, color: `${C.text}CC` }}>Lanes Reassigned</span>
                </div>
                <span style={{ fontFamily: FONT_M, fontSize: 11, color: `${C.text}70`, textAlign: 'right' }}>{CONSIGNEES.length} total</span>
                <span style={{ fontFamily: FONT_M, fontSize: 11, color: C.text, textAlign: 'right', fontWeight: 600 }}>{recommendations.length} changed</span>
                <span style={{ fontFamily: FONT_M, fontSize: 11, color: C.accent, fontWeight: 700, textAlign: 'right' }}>{Math.round(recommendations.length / CONSIGNEES.length * 100)}%</span>
              </div>

              {/* Mini bar chart showing cost reduction proportion */}
              <div style={{ marginTop: 12, padding: '10px 0 0', borderTop: `1px solid ${C.border}` }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                  <span style={{ fontFamily: FONT_M, fontSize: 9, color: C.muted, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Cost Reduction</span>
                  <span style={{ fontFamily: FONT_M, fontSize: 9, color: C.success, fontWeight: 600 }}>{stats.curCost > 0 ? Math.round((stats.curCost - stats.optCost) / stats.curCost * 100) : 0}%</span>
                </div>
                <div style={{ width: '100%', height: 6, borderRadius: 3, background: C.border, overflow: 'hidden' }}>
                  <div style={{ height: '100%', borderRadius: 3, background: `linear-gradient(90deg, ${C.accent}, ${C.success})`, width: `${stats.curCost > 0 ? Math.max(2, Math.round(stats.optCost / stats.curCost * 100)) : 100}%`, transition: 'width 0.6s ease-out', boxShadow: `0 0 8px ${C.success}40` }} />
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 4 }}>
                  <span style={{ fontFamily: FONT_M, fontSize: 8, color: `${C.text}40` }}>Optimized</span>
                  <span style={{ fontFamily: FONT_M, fontSize: 8, color: `${C.text}40` }}>Current</span>
                </div>
              </div>
            </div>
          </div>

          {/* Bottom banner */}
          <div style={{ position: 'absolute', bottom: 28, left: '50%', transform: 'translateX(-50%)', zIndex: 10, ...GLASS, borderColor: `${C.success}25`, borderRadius: 16, padding: '12px 28px', display: 'flex', alignItems: 'center', gap: 14, animation: 'fade-in 0.5s ease-out', whiteSpace: 'nowrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ color: C.success, fontSize: 14, filter: `drop-shadow(0 0 6px ${C.success})` }}>✓</span>
              <span style={{ fontSize: 12, fontWeight: 600, color: C.text }}>Optima — Optimized</span>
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
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 24 }}>
                  {[
                    { value: `₹${formatCurrency(stats.annualSaving)}`, label: 'Annual Saving', color: C.success, sub: `₹${formatCurrency(Math.round(stats.annualSaving / 12))}/mo` },
                    { value: `${formatCurrency(stats.totalKmSaved)} km`, label: 'Total KMs Saved/yr', color: C.accent, sub: `${stats.avgDistReduction} km avg per shipment` },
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
                        <span style={{ color: `${C.text}70`, padding: '5px 8px', textAlign: 'right', borderTop: `1px solid ${C.border}50` }}>₹{r.currentCost.toLocaleString('en-IN')}</span>
                        <span style={{ color: C.text, padding: '5px 8px', textAlign: 'right', borderTop: `1px solid ${C.border}50`, fontWeight: 600 }}>₹{r.recommendedCost.toLocaleString('en-IN')}</span>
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

                {/* Multi-stop route recommendations */}
                {multiStopRecs.length > 0 && (
                  <>
                    <div style={{ width: '100%', height: 1, background: C.border, margin: '20px 0' }} />
                    <div style={{ fontFamily: FONT_M, fontSize: 10, color: C.warning, textTransform: 'uppercase', letterSpacing: '0.12em', marginBottom: 14 }}>Multi-Stop Route Optimization ({multiStopRecs.length})</div>
                    {multiStopRecs.map((msr, i) => {
                      const origRoute = MULTI_STOP_ROUTES.find(r => r.id === msr.routeId)
                      const origPlant = origRoute ? PLANTS.find(p => p.id === origRoute.plantId) : null
                      const recPlant = PLANTS.find(p => p.id === msr.recommendedPlantId)
                      const stopNames = msr.stops.map(sid => CONSIGNEES.find(c => c.id === sid)?.name ?? sid).join(' → ')
                      return (
                        <div key={msr.routeId} style={{ background: C.surface2, border: `1px solid ${C.border}`, borderRadius: 10, padding: 14, marginBottom: 10, animation: `fade-in 0.3s ease-out ${i * 30}ms both` }}>
                          <div style={{ fontSize: 12, fontWeight: 600, color: C.text, fontFamily: FONT_B, marginBottom: 4 }}>Route: {stopNames}</div>
                          <div style={{ fontSize: 10, color: C.muted, fontFamily: FONT_M, marginBottom: 10 }}>{origRoute?.tripsPerMonth ?? 0} trips/mo</div>
                          <div style={{ background: `${C.warning}08`, border: `1px solid ${C.warning}15`, borderRadius: 8, padding: '8px 12px', marginBottom: 10 }}>
                            <div style={{ fontSize: 11, color: C.text, fontFamily: FONT_B }}>
                              Switch origin from <span style={{ fontWeight: 600, color: `${C.text}cc` }}>{origPlant?.name ?? '—'}</span> to <span style={{ fontWeight: 700, color: C.warning }}>{recPlant?.name ?? '—'}</span>
                            </div>
                          </div>
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr auto auto', gap: 0, fontSize: 10, fontFamily: FONT_M }}>
                            <span style={{ color: C.muted, padding: '4px 0', fontSize: 9 }}></span>
                            <span style={{ color: C.muted, padding: '4px 8px', fontSize: 9, textAlign: 'right' }}>BEFORE</span>
                            <span style={{ color: C.muted, padding: '4px 0', fontSize: 9, textAlign: 'right' }}>AFTER</span>
                            <span style={{ color: `${C.text}99`, padding: '4px 0', borderTop: `1px solid ${C.border}50` }}>Distance</span>
                            <span style={{ color: `${C.text}70`, padding: '4px 8px', textAlign: 'right', borderTop: `1px solid ${C.border}50` }}>{msr.currentDistance} km</span>
                            <span style={{ color: C.success, padding: '4px 0', textAlign: 'right', fontWeight: 600, borderTop: `1px solid ${C.border}50` }}>{msr.recommendedDistance} km</span>
                            <span style={{ color: `${C.text}99`, padding: '4px 0', borderTop: `1px solid ${C.border}30` }}>Cost/trip</span>
                            <span style={{ color: `${C.text}70`, padding: '4px 8px', textAlign: 'right', borderTop: `1px solid ${C.border}30` }}>₹{msr.currentCost.toLocaleString('en-IN')}</span>
                            <span style={{ color: C.success, padding: '4px 0', textAlign: 'right', fontWeight: 600, borderTop: `1px solid ${C.border}30` }}>₹{msr.recommendedCost.toLocaleString('en-IN')}</span>
                          </div>
                          <div style={{ marginTop: 10, background: `${C.success}0c`, border: `1px solid ${C.success}20`, borderRadius: 6, padding: '8px 10px', textAlign: 'center' }}>
                            <span style={{ fontSize: 12, fontWeight: 700, fontFamily: FONT_M, color: C.success }}>₹{formatCurrency(msr.monthlySavings)}<span style={{ fontSize: 10, fontWeight: 400, color: `${C.success}99` }}>/month</span></span>
                          </div>
                        </div>
                      )
                    })}
                  </>
                )}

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
                <TipRow label="Monthly volume" value={`${clickInfo.data.volume?.toLocaleString('en-IN')}`} />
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
                {clickInfo.data.cost && <TipRow label="Cost/shipment" value={`₹${clickInfo.data.cost.toLocaleString('en-IN')}`} />}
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

      {/* ═══ Constraints Modal ═══ */}
      <ConstraintsModal
        isOpen={showConstraintsModal}
        plants={PLANTS}
        consignees={CONSIGNEES}
        lanes={LANES}
        initialConstraints={constraints}
        onApply={handleConstraintsApply}
        onClose={() => setShowConstraintsModal(false)}
      />
    </div>
  )
}

// ── Sub-components ──

function StatRow({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
      <span style={{ fontSize: 10, fontFamily: FONT_M, color: C.muted, textTransform: 'uppercase', letterSpacing: '0.08em' }}>{label}</span>
      <span style={{ fontSize: 13, fontFamily: FONT_M, fontWeight: 600, color: accent ? C.accent : C.text }}>{value}</span>
    </div>
  )
}

function StatRowEnhanced({ label, value, icon, valueColor }: { label: string; value: string; icon: string; valueColor?: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <span style={{ width: 24, height: 24, borderRadius: 6, background: 'rgba(255,255,255,0.03)', border: `1px solid ${C.border}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, color: C.muted, flexShrink: 0 }}>{icon}</span>
      <div style={{ flex: 1 }}>
        <div style={{ fontSize: 8, fontFamily: FONT_M, color: C.muted, textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 1 }}>{label}</div>
        <div style={{ fontSize: 15, fontFamily: FONT_M, fontWeight: 700, color: valueColor ?? C.text }}>{value}</div>
      </div>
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
