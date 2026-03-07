import { useState, useMemo, useCallback, useEffect, useRef } from 'react'
import DeckGL from '@deck.gl/react'
import { ScatterplotLayer, ArcLayer, PolygonLayer } from '@deck.gl/layers'
import MapLibreMap from 'react-map-gl/maplibre'
import 'maplibre-gl/dist/maplibre-gl.css'
import { PLANTS, CONSIGNEES, LANES } from './mockData'
import type { Plant, Consignee } from './mockData'
import { generateRecommendations } from './scoringModel'
import type { Recommendation } from './types'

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
const PLANT_COLORS: Record<string, [number, number, number]> = { P1: [99, 102, 241], P2: [0, 212, 255], P3: [251, 146, 60] }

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

type ViewMode = 'current' | 'transitioning' | 'optimized'
type AnimPhase = 'idle' | 'fadeRed' | 'drawGreen' | 'allGreen' | 'catchment' | 'done'

const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Syne:wght@600;700;800&family=JetBrains+Mono:wght@400;500;600;700&family=Inter:wght@400;500;600;700&display=swap');
.maplibregl-ctrl-attrib,.maplibregl-ctrl-logo,.maplibregl-ctrl-bottom-left,.maplibregl-ctrl-bottom-right{display:none!important}
@keyframes pulse-red{0%,100%{opacity:1}50%{opacity:0.65}}
@keyframes fade-in{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}
@keyframes slide-right{from{transform:translateX(100%)}to{transform:translateX(0)}}
@keyframes count-glow{0%,100%{text-shadow:0 0 20px rgba(0,255,136,0.3)}50%{text-shadow:0 0 40px rgba(0,255,136,0.6)}}
@keyframes shimmer-line{0%{transform:translateX(-100%)}100%{transform:translateX(200%)}}
.opt-scrollbar::-webkit-scrollbar{width:3px}.opt-scrollbar::-webkit-scrollbar-track{background:transparent}.opt-scrollbar::-webkit-scrollbar-thumb{background:${C.border};border-radius:2px}
`

interface ClickInfo { x: number; y: number; type: 'plant' | 'consignee'; data: any }

export default function NetworkOptimizer() {
  const [viewState, setViewState] = useState(INITIAL_VIEW)
  const [mode, setMode] = useState<ViewMode>('current')
  const [animPhase, setAnimPhase] = useState<AnimPhase>('idle')
  const [greenArcCount, setGreenArcCount] = useState(0)
  const [countUp, setCountUp] = useState(0)
  const [showDetails, setShowDetails] = useState(false)
  const [clickInfo, setClickInfo] = useState<ClickInfo | null>(null)
  const animRef = useRef<number[]>([])

  const recommendations = useMemo(() => generateRecommendations(PLANTS, CONSIGNEES, LANES), [])
  const recMap = useMemo(() => { const m = new Map<string, Recommendation>(); for (const r of recommendations) m.set(r.consigneeId, r); return m }, [recommendations])

  // Compute aggregate metrics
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
    return { curCost: curCost, optCost, annualSaving, avgCurDist: totalShip > 0 ? Math.round(curDist / totalShip) : 0, avgOptDist: totalShip > 0 ? Math.round(optDist / totalShip) : 0, avgDistReduction, curOtif: totalShip > 0 ? (curOtif / totalShip).toFixed(1) : '0', optOtif: totalShip > 0 ? (optOtif / totalShip).toFixed(1) : '0', otifGain }
  }, [recMap])

  // Current arcs: red for inefficient, grey for optimal
  const currentArcs = useMemo(() => CONSIGNEES.map(c => {
    const plant = PLANTS.find(p => p.id === c.currentPlant)!
    const lane = LANES.find(l => l.plantId === c.currentPlant && l.consigneeId === c.id)
    const hasRec = recMap.has(c.id)
    return { sourcePosition: [plant.lon, plant.lat] as [number, number], targetPosition: [c.lon, c.lat] as [number, number], plantName: plant.name, consigneeName: c.name, monthlyShipments: c.monthlyShipments, distanceKm: lane?.distanceKm ?? 0, otif: lane?.otif ?? 0, costPerShipment: lane?.costPerShipment ?? 0, hasRec, consigneeId: c.id }
  }), [recMap])

  // Optimized arcs: only the changed lanes (recommendations)
  const optimizedArcs = useMemo(() => recommendations.map(r => {
    const plant = PLANTS.find(p => p.id === r.recommendedPlantId)!
    const c = CONSIGNEES.find(cc => cc.id === r.consigneeId)!
    return { sourcePosition: [plant.lon, plant.lat] as [number, number], targetPosition: [c.lon, c.lat] as [number, number], plantName: plant.name, consigneeName: c.name, monthlyShipments: c.monthlyShipments, distanceKm: r.recommendedDistanceKm, otif: r.recommendedOtif, costPerShipment: r.recommendedCost, idx: recommendations.indexOf(r) }
  }), [recommendations])

  // Unchanged arcs (consignees already optimal — no recommendation)
  const unchangedArcs = useMemo(() => CONSIGNEES.filter(c => !recMap.has(c.id)).map(c => {
    const plant = PLANTS.find(p => p.id === c.currentPlant)!
    const lane = LANES.find(l => l.plantId === c.currentPlant && l.consigneeId === c.id)
    return { sourcePosition: [plant.lon, plant.lat] as [number, number], targetPosition: [c.lon, c.lat] as [number, number], plantName: plant.name, consigneeName: c.name, monthlyShipments: c.monthlyShipments, distanceKm: lane?.distanceKm ?? 0, otif: lane?.otif ?? 0, costPerShipment: lane?.costPerShipment ?? 0 }
  }), [recMap])

  // Catchment zones for optimized state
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
  }, [recMap])

  const plantData = useMemo(() => PLANTS.map(p => ({ ...p, position: [p.lon, p.lat] as [number, number] })), [])
  const consigneeData = useMemo(() => CONSIGNEES.map(c => ({ ...c, position: [c.lon, c.lat] as [number, number] })), [])

  // ── Transition Animation ──
  const startTransition = useCallback(() => {
    setMode('transitioning'); setAnimPhase('fadeRed'); setGreenArcCount(0); setCountUp(0); setClickInfo(null)
    animRef.current.forEach(clearTimeout); animRef.current = []

    // Step 1: fade red arcs (0–500ms)
    animRef.current.push(window.setTimeout(() => setAnimPhase('drawGreen'), 500) as unknown as number)
    // Step 2: draw green arcs one by one (500ms–1500ms)
    const total = recommendations.length
    for (let i = 0; i < total; i++) {
      animRef.current.push(window.setTimeout(() => setGreenArcCount(i + 1), 500 + i * (1000 / Math.max(total, 1))) as unknown as number)
    }
    // Step 3: all green (1500ms)
    animRef.current.push(window.setTimeout(() => setAnimPhase('allGreen'), 1600) as unknown as number)
    // Step 4: catchment zones (2000ms)
    animRef.current.push(window.setTimeout(() => setAnimPhase('catchment'), 2000) as unknown as number)
    // Step 5: count up savings (2000ms–3000ms)
    const steps = 30; const target = stats.annualSaving
    for (let i = 1; i <= steps; i++) {
      animRef.current.push(window.setTimeout(() => setCountUp(Math.round(target * (i / steps))), 2000 + i * (1000 / steps)) as unknown as number)
    }
    // Done
    animRef.current.push(window.setTimeout(() => { setAnimPhase('done'); setMode('optimized') }, 3200) as unknown as number)
  }, [recommendations.length, stats.annualSaving])

  const resetToCurrentView = useCallback(() => {
    setMode('current'); setAnimPhase('idle'); setGreenArcCount(0); setCountUp(0); setShowDetails(false); setClickInfo(null)
    animRef.current.forEach(clearTimeout); animRef.current = []
  }, [])

  useEffect(() => { return () => { animRef.current.forEach(clearTimeout) } }, [])

  const handleViewStateChange = useCallback(({ viewState: vs }: any) => setViewState(vs), [])

  // Hover tooltip
  const makeHover = useCallback((info: any) => {
    // no-op, we use click
  }, [])

  // ── Layers ──
  const layers = useMemo(() => {
    const result: any[] = []

    // Plant glow
    result.push(new ScatterplotLayer({ id: 'plant-glow', data: plantData, getPosition: (d: any) => d.position, getRadius: (d: any) => 1400 + (d.monthlyVolume / 3100) * 2000, getFillColor: (d: any) => { const c = PLANT_COLORS[d.id] ?? [0, 212, 255]; return [...c, 15] as any }, radiusMinPixels: 16, radiusMaxPixels: 32, pickable: false }))

    if (mode === 'current' || (mode === 'transitioning' && (animPhase === 'fadeRed' || animPhase === 'idle'))) {
      // Current arcs
      const opacity = animPhase === 'fadeRed' ? 0 : 1
      result.push(new ArcLayer({
        id: 'current-arcs', data: currentArcs,
        getSourcePosition: (d: any) => d.sourcePosition, getTargetPosition: (d: any) => d.targetPosition,
        getSourceColor: (d: any) => d.hasRec ? [255, 51, 102, 180] as any : [60, 80, 110, 140] as any,
        getTargetColor: (d: any) => d.hasRec ? [255, 51, 102, 180] as any : [60, 80, 110, 140] as any,
        getWidth: (d: any) => Math.max(1, d.monthlyShipments / 25), widthMinPixels: 1, widthMaxPixels: 7, getHeight: 0.4, pickable: true,
        transitions: { getSourceColor: { duration: 500 }, getTargetColor: { duration: 500 } },
        onHover: () => {},
        onClick: (info: any) => { if (info.object) setClickInfo({ x: info.x, y: info.y, type: 'consignee', data: { name: info.object.consigneeName, plant: info.object.plantName, shipments: info.object.monthlyShipments, distance: info.object.distanceKm, cost: info.object.costPerShipment, otif: info.object.otif, rec: recMap.get(info.object.consigneeId) } }) },
      }))
    }

    if (mode === 'transitioning' && (animPhase === 'drawGreen' || animPhase === 'allGreen' || animPhase === 'catchment' || animPhase === 'done')) {
      // Unchanged arcs (always visible in green)
      result.push(new ArcLayer({
        id: 'unchanged-arcs', data: unchangedArcs,
        getSourcePosition: (d: any) => d.sourcePosition, getTargetPosition: (d: any) => d.targetPosition,
        getSourceColor: [0, 255, 136, 160] as any, getTargetColor: [0, 255, 136, 160] as any,
        getWidth: (d: any) => Math.max(1, d.monthlyShipments / 25), widthMinPixels: 1, widthMaxPixels: 7, getHeight: 0.4, pickable: false,
      }))
      // Draw green optimized arcs one by one
      const visibleArcs = optimizedArcs.slice(0, greenArcCount)
      result.push(new ArcLayer({
        id: 'optimized-arcs', data: visibleArcs,
        getSourcePosition: (d: any) => d.sourcePosition, getTargetPosition: (d: any) => d.targetPosition,
        getSourceColor: [0, 255, 136, 220] as any, getTargetColor: [0, 255, 136, 220] as any,
        getWidth: (d: any) => Math.max(1, d.monthlyShipments / 25), widthMinPixels: 1, widthMaxPixels: 7, getHeight: 0.4, pickable: false,
      }))
    }

    if (mode === 'optimized') {
      // All optimized arcs (unchanged + recommendations)
      const allArcs = [...unchangedArcs.map(a => ({ ...a, isRec: false })), ...optimizedArcs.map(a => ({ ...a, isRec: true }))]
      result.push(new ArcLayer({
        id: 'opt-all-arcs', data: allArcs,
        getSourcePosition: (d: any) => d.sourcePosition, getTargetPosition: (d: any) => d.targetPosition,
        getSourceColor: (d: any) => d.isRec ? [0, 255, 136, 220] as any : [0, 255, 136, 140] as any,
        getTargetColor: (d: any) => d.isRec ? [0, 255, 136, 220] as any : [0, 255, 136, 140] as any,
        getWidth: (d: any) => Math.max(1, d.monthlyShipments / 25), widthMinPixels: 1, widthMaxPixels: 7, getHeight: 0.4, pickable: true,
        onClick: (info: any) => { if (info.object) setClickInfo({ x: info.x, y: info.y, type: 'consignee', data: { name: info.object.consigneeName, plant: info.object.plantName, shipments: info.object.monthlyShipments, distance: info.object.distanceKm, cost: info.object.costPerShipment, otif: info.object.otif } }) },
      }))
    }

    // Catchment zones (transition step 4 + optimized)
    if ((mode === 'transitioning' && (animPhase === 'catchment' || animPhase === 'done')) || mode === 'optimized') {
      result.push(new PolygonLayer({ id: 'catchment', data: catchmentData, getPolygon: (d: any) => d.polygon, getFillColor: (d: any) => d.fillColor, getLineColor: (d: any) => d.lineColor, getLineWidth: 2, lineWidthMinPixels: 1, filled: true, stroked: true, pickable: false }))
    }

    // Plants
    result.push(new ScatterplotLayer({
      id: 'plants', data: plantData, getPosition: (d: any) => d.position,
      getRadius: (d: any) => 900 + (d.monthlyVolume / 3100) * 1300, getFillColor: (d: any) => utilizationColor(d.utilization),
      getLineColor: [240, 244, 255, 120], lineWidthMinPixels: 2, stroked: true, radiusMinPixels: 9, radiusMaxPixels: 20, pickable: true,
      onClick: (info: any) => { if (info.object) { const p = info.object as Plant; const served = CONSIGNEES.filter(c => c.currentPlant === p.id).length; setClickInfo({ x: info.x, y: info.y, type: 'plant', data: { name: p.name, state: p.state, volume: p.monthlyVolume, utilization: p.utilization, served } }) } },
    }))
    // Consignees
    result.push(new ScatterplotLayer({
      id: 'consignees', data: consigneeData, getPosition: (d: any) => d.position, getRadius: 450,
      getFillColor: [240, 244, 255, 140] as any, getLineColor: [240, 244, 255, 60], lineWidthMinPixels: 1, stroked: true, radiusMinPixels: 3, radiusMaxPixels: 8, pickable: true,
      onClick: (info: any) => { if (info.object) { const cc = info.object as Consignee; const cl = LANES.find(l => l.plantId === cc.currentPlant && l.consigneeId === cc.id); const rec = recMap.get(cc.id); const cp = PLANTS.find(p => p.id === cc.currentPlant); setClickInfo({ x: info.x, y: info.y, type: 'consignee', data: { name: cc.name, city: cc.city, plant: cp?.name, shipments: cc.monthlyShipments, distance: cl?.distanceKm, cost: cl?.costPerShipment, otif: cl?.otif, rec: rec ? { plantName: rec.recommendedPlantName, distance: rec.recommendedDistanceKm, cost: rec.recommendedCost, otif: rec.recommendedOtif, saving: rec.monthlySavings } : null } }) } },
    }))
    return result
  }, [mode, animPhase, greenArcCount, plantData, consigneeData, currentArcs, optimizedArcs, unchangedArcs, catchmentData, recMap])

  const flyToConsignee = useCallback((cid: string) => {
    const c = CONSIGNEES.find(cc => cc.id === cid); if (!c) return
    setViewState(v => ({ ...v, longitude: c.lon, latitude: c.lat, zoom: 7, transitionDuration: 800 }))
  }, [])

  return (
    <div style={{ position: 'relative', width: '100%', height: 'calc(100vh - 140px)', minHeight: '500px', background: C.bg, fontFamily: FONT_B, color: C.text, overflow: 'hidden' }}>
      <style>{CSS}</style>

      {/* ═══ MAP (always 100%) ═══ */}
      <DeckGL viewState={viewState} onViewStateChange={handleViewStateChange} controller={true} layers={layers} style={{ position: 'absolute', inset: 0 }} glOptions={{ preserveDrawingBuffer: true, antialias: false, stencil: false, depth: true, powerPreference: 'high-performance' }}
        onClick={(info: any) => { if (!info.object) setClickInfo(null) }}>
        <MapLibreMap mapStyle={MAP_STYLE} attributionControl={false} />
      </DeckGL>

      {/* Vignette */}
      <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 2, background: `radial-gradient(ellipse at center, transparent 35%, ${C.bg}80 100%)` }} />

      {/* ═══ STATE 1: CURRENT NETWORK ═══ */}
      {mode === 'current' && (
        <>
          {/* Red arc pulse overlay indicator */}
          <style>{`.red-pulse-overlay { animation: pulse-red 2.5s ease-in-out infinite; }`}</style>

          {/* Top-left: current stats card */}
          <div style={{ position: 'absolute', top: 20, left: 20, zIndex: 10, ...GLASS, borderRadius: 12, padding: '18px 22px', minWidth: 200, animation: 'fade-in 0.6s ease-out' }}>
            <div style={{ fontFamily: FONT_D, fontSize: 11, fontWeight: 700, color: C.muted, letterSpacing: '0.18em', textTransform: 'uppercase', marginBottom: 14 }}>CURRENT NETWORK</div>
            <div style={{ width: '100%', height: 1, background: C.border, marginBottom: 14 }} />
            <StatRow label="Monthly Cost" value={`₹${formatCurrency(stats.curCost)}`} />
            <StatRow label="Avg Distance" value={`${stats.avgCurDist} km`} />
            <StatRow label="Network OTIF" value={`${stats.curOtif}%`} />
          </div>

          {/* Top-right: plant legend */}
          <div style={{ position: 'absolute', top: 20, right: 20, zIndex: 10, display: 'flex', gap: 8, animation: 'fade-in 0.6s ease-out 0.2s both' }}>
            {PLANTS.map(p => {
              const col = PLANT_COLORS[p.id] ?? [150, 150, 150]
              return (
                <div key={p.id} style={{ ...GLASS, borderRadius: 20, padding: '6px 14px 6px 10px', display: 'flex', alignItems: 'center', gap: 7 }}>
                  <div style={{ width: 8, height: 8, borderRadius: '50%', background: `rgb(${col.join(',')})`, boxShadow: `0 0 8px rgba(${col.join(',')},0.4)` }} />
                  <span style={{ fontSize: 10, fontFamily: FONT_M, color: C.text, opacity: 0.8 }}>{p.name.replace(' Plant', '')}</span>
                </div>
              )
            })}
          </div>

          {/* Bottom banner: inefficiency detection */}
          <div style={{ position: 'absolute', bottom: 28, left: '50%', transform: 'translateX(-50%)', zIndex: 10, ...GLASS, borderColor: `${C.danger}30`, borderRadius: 16, padding: '14px 28px', display: 'flex', alignItems: 'center', gap: 16, animation: 'fade-in 0.8s ease-out 0.4s both', whiteSpace: 'nowrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 14 }}>⚠</span>
              <span style={{ fontSize: 13, color: C.text, fontWeight: 500 }}>
                <span style={{ fontFamily: FONT_M, color: C.danger, fontWeight: 700 }}>{recommendations.length}</span> inefficient lanes detected
              </span>
            </div>
            <div style={{ width: 1, height: 20, background: `${C.border}` }} />
            <span style={{ fontFamily: FONT_M, fontSize: 15, fontWeight: 700, color: C.accent }}>₹{formatCurrency(stats.annualSaving)}</span>
            <span style={{ fontSize: 11, color: C.muted }}>potential annual saving</span>
            <div style={{ width: 1, height: 20, background: `${C.border}` }} />
            <button type="button" onClick={startTransition} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, fontWeight: 700, fontFamily: FONT_D, color: C.bg, background: C.accent, border: 'none', borderRadius: 10, padding: '10px 22px', cursor: 'pointer', letterSpacing: '0.04em', boxShadow: `0 0 20px ${C.accent}40`, transition: 'all 0.2s' }}
              onMouseEnter={e => { (e.currentTarget).style.boxShadow = `0 0 30px ${C.accent}60` }}
              onMouseLeave={e => { (e.currentTarget).style.boxShadow = `0 0 20px ${C.accent}40` }}>
              Show Optimized Network <span style={{ fontSize: 16 }}>→</span>
            </button>
          </div>
        </>
      )}

      {/* ═══ STATE 2: TRANSITIONING ═══ */}
      {mode === 'transitioning' && (
        <div style={{ position: 'absolute', bottom: 28, left: '50%', transform: 'translateX(-50%)', zIndex: 10, ...GLASS, borderColor: `${C.accent}30`, borderRadius: 16, padding: '14px 32px', display: 'flex', alignItems: 'center', gap: 16, animation: 'fade-in 0.4s ease-out' }}>
          {animPhase !== 'done' && (
            <>
              {/* Shimmer line */}
              <div style={{ width: 20, height: 2, borderRadius: 1, background: C.border, overflow: 'hidden', position: 'relative' }}>
                <div style={{ width: '50%', height: '100%', background: C.accent, animation: 'shimmer-line 1.2s linear infinite' }} />
              </div>
              <span style={{ fontFamily: FONT_M, fontSize: 11, color: C.muted, letterSpacing: '0.1em' }}>OPTIMIZING NETWORK...</span>
            </>
          )}
          {countUp > 0 && (
            <>
              <div style={{ width: 1, height: 20, background: C.border }} />
              <span style={{ fontFamily: FONT_M, fontSize: 18, fontWeight: 700, color: C.success, animation: animPhase === 'done' ? 'count-glow 2s ease-in-out infinite' : 'none' }}>₹{formatCurrency(countUp)}</span>
              <span style={{ fontSize: 10, fontFamily: FONT_M, color: C.muted }}>ANNUAL SAVING</span>
            </>
          )}
        </div>
      )}

      {/* ═══ STATE 3: OPTIMIZED ═══ */}
      {mode === 'optimized' && (
        <>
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
            <span style={{ fontFamily: FONT_M, fontSize: 12, color: C.accent }}>↓{stats.avgDistReduction} km</span>
            <span style={{ fontSize: 10, color: C.muted }}>avg distance</span>
            <div style={{ width: 1, height: 18, background: C.border }} />
            <span style={{ fontFamily: FONT_M, fontSize: 12, color: C.accent }}>+{stats.otifGain}pp</span>
            <span style={{ fontSize: 10, color: C.muted }}>OTIF</span>
            <div style={{ width: 1, height: 18, background: C.border }} />
            <button type="button" onClick={() => setShowDetails(true)} style={{ fontSize: 11, fontWeight: 600, fontFamily: FONT_M, color: C.accent, background: C.accentDim, border: `1px solid ${C.accent}30`, borderRadius: 8, padding: '7px 16px', cursor: 'pointer', letterSpacing: '0.06em' }}>VIEW DETAILS</button>
            <button type="button" onClick={() => exportCSV(recommendations)} style={{ fontSize: 11, fontWeight: 600, fontFamily: FONT_M, color: C.text, background: 'transparent', border: `1px solid ${C.border}`, borderRadius: 8, padding: '7px 16px', cursor: 'pointer', letterSpacing: '0.06em' }}>EXPORT</button>
            <button type="button" onClick={resetToCurrentView} style={{ fontSize: 11, fontWeight: 600, fontFamily: FONT_M, color: C.muted, background: 'transparent', border: `1px solid ${C.border}`, borderRadius: 8, padding: '7px 14px', cursor: 'pointer' }}>← RESET</button>
          </div>

          {/* Top-left: optimized stats */}
          <div style={{ position: 'absolute', top: 20, left: 20, zIndex: 10, ...GLASS, borderColor: `${C.success}15`, borderRadius: 12, padding: '18px 22px', minWidth: 200, animation: 'fade-in 0.6s ease-out' }}>
            <div style={{ fontFamily: FONT_D, fontSize: 11, fontWeight: 700, color: C.success, letterSpacing: '0.18em', textTransform: 'uppercase', marginBottom: 14 }}>OPTIMIZED NETWORK</div>
            <div style={{ width: '100%', height: 1, background: C.border, marginBottom: 14 }} />
            <StatRow label="Monthly Cost" value={`₹${formatCurrency(stats.optCost)}`} accent />
            <StatRow label="Avg Distance" value={`${stats.avgOptDist} km`} accent />
            <StatRow label="Network OTIF" value={`${stats.optOtif}%`} accent />
          </div>

          {/* Top-right: plant legend */}
          <div style={{ position: 'absolute', top: 20, right: 20, zIndex: 10, display: 'flex', gap: 8, animation: 'fade-in 0.6s ease-out' }}>
            {PLANTS.map(p => {
              const col = PLANT_COLORS[p.id] ?? [150, 150, 150]
              return (
                <div key={p.id} style={{ ...GLASS, borderRadius: 20, padding: '6px 14px 6px 10px', display: 'flex', alignItems: 'center', gap: 7 }}>
                  <div style={{ width: 8, height: 8, borderRadius: '50%', background: `rgb(${col.join(',')})`, boxShadow: `0 0 8px rgba(${col.join(',')},0.4)` }} />
                  <span style={{ fontSize: 10, fontFamily: FONT_M, color: C.text, opacity: 0.8 }}>{p.name.replace(' Plant', '')}</span>
                </div>
              )
            })}
          </div>

          {/* Details slide-in panel */}
          {showDetails && (
            <div className="opt-scrollbar" style={{ position: 'absolute', top: 0, right: 0, bottom: 0, width: 380, zIndex: 20, background: 'rgba(2,4,8,0.92)', backdropFilter: 'blur(30px)', WebkitBackdropFilter: 'blur(30px)', borderLeft: `1px solid ${C.border}`, overflowY: 'auto', animation: 'slide-right 0.3s ease-out' }}>
              <div style={{ padding: '24px 22px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
                  <span style={{ fontFamily: FONT_D, fontSize: 13, fontWeight: 700, letterSpacing: '0.14em', color: C.text }}>OPTIMIZATION SUMMARY</span>
                  <button type="button" onClick={() => setShowDetails(false)} style={{ background: C.surface2, border: `1px solid ${C.border}`, borderRadius: 6, width: 28, height: 28, color: C.muted, cursor: 'pointer', fontSize: 14, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>×</button>
                </div>

                {/* Big impact numbers */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12, marginBottom: 28 }}>
                  <div style={{ textAlign: 'center' }}>
                    <div style={{ fontFamily: FONT_M, fontSize: 22, fontWeight: 700, color: C.success, marginBottom: 4 }}>₹{formatCurrency(stats.annualSaving)}</div>
                    <div style={{ fontSize: 9, fontFamily: FONT_M, color: C.muted, textTransform: 'uppercase', letterSpacing: '0.1em' }}>Annual Saving</div>
                  </div>
                  <div style={{ textAlign: 'center' }}>
                    <div style={{ fontFamily: FONT_M, fontSize: 22, fontWeight: 700, color: C.accent, marginBottom: 4 }}>{stats.avgDistReduction} km</div>
                    <div style={{ fontSize: 9, fontFamily: FONT_M, color: C.muted, textTransform: 'uppercase', letterSpacing: '0.1em' }}>Avg Dist Reduction</div>
                  </div>
                  <div style={{ textAlign: 'center' }}>
                    <div style={{ fontFamily: FONT_M, fontSize: 22, fontWeight: 700, color: C.accent, marginBottom: 4 }}>+{stats.otifGain}pp</div>
                    <div style={{ fontSize: 9, fontFamily: FONT_M, color: C.muted, textTransform: 'uppercase', letterSpacing: '0.1em' }}>OTIF Gain</div>
                  </div>
                </div>

                <div style={{ width: '100%', height: 1, background: C.border, marginBottom: 20 }} />

                {/* Changed lanes list */}
                <div style={{ fontFamily: FONT_M, fontSize: 9, color: C.muted, textTransform: 'uppercase', letterSpacing: '0.14em', marginBottom: 12 }}>OPTIMIZED LANES ({recommendations.length})</div>
                {recommendations.map((r, i) => (
                  <button key={r.consigneeId} type="button" onClick={() => flyToConsignee(r.consigneeId)} style={{ display: 'block', width: '100%', textAlign: 'left', background: C.surface2, border: `1px solid ${C.border}`, borderLeft: `3px solid ${C.success}`, borderRadius: 8, padding: '12px 14px', marginBottom: 8, cursor: 'pointer', transition: 'all 0.2s', animation: `fade-in 0.3s ease-out ${i * 40}ms both` }}
                    onMouseEnter={e => { (e.currentTarget).style.borderColor = `${C.success}40`; (e.currentTarget).style.transform = 'translateX(2px)' }}
                    onMouseLeave={e => { (e.currentTarget).style.borderColor = C.border; (e.currentTarget).style.transform = 'translateX(0)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                      <span style={{ fontSize: 12, fontWeight: 600, color: C.text }}>{r.consigneeName}</span>
                      <span style={{ fontFamily: FONT_M, fontSize: 11, fontWeight: 700, color: C.success }}>₹{formatCurrency(r.monthlySavings)}/mo</span>
                    </div>
                    <div style={{ display: 'flex', gap: 12, fontSize: 10, fontFamily: FONT_M, color: C.muted }}>
                      <span style={{ color: C.text, opacity: 0.5 }}>{r.currentPlantName.replace(' Plant', '').toUpperCase()}</span>
                      <span style={{ color: C.accent }}>→</span>
                      <span style={{ color: C.accent }}>{r.recommendedPlantName.replace(' Plant', '').toUpperCase()}</span>
                      <span>↓{r.distanceDelta}km</span>
                      <span>↓₹{formatCurrency(r.costDelta)}/ship</span>
                      <span>↑{r.otifDelta}pp</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {/* ═══ CLICK TOOLTIP (all states) ═══ */}
      {clickInfo && (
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
