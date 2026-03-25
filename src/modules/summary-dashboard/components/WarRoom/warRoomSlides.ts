import { ScatterplotLayer, ColumnLayer, ArcLayer } from '@deck.gl/layers'
import { HeatmapLayer } from '@deck.gl/aggregation-layers'
import { FlyToInterpolator } from '@deck.gl/core'
import type { LiveVehicle, ExceptionDetail, ExceptionType } from '../../data/warRoomApiService'
import { CITY_COORDS, clampPositionToIndia } from '../../data/warRoomApiService'

// ── Types ────────────────────────────────────────────────────────────

type RGBA = [number, number, number, number]

export interface SlideViewState {
  longitude: number
  latitude: number
  zoom: number
  pitch: number
  bearing: number
  minZoom: number
  maxZoom: number
  transitionDuration: number
  transitionInterpolator: InstanceType<typeof FlyToInterpolator>
}

export interface SlideStat {
  label: string
  value: number
  suffix?: string
  color?: string
}

export interface SlideConfig {
  id: string
  title: string
  narrative: string
  accentColor: string
  durationMs: number
  animDurationMs: number
  viewState: SlideViewState
  buildLayers: (animT: number) => unknown[]
  stats: SlideStat[]
  topItems?: { label: string; value: string }[]
}

interface HexData {
  position: [number, number]
  journeyCount: number
  cityName: string
}

interface ArcDatum {
  source: [number, number]
  target: [number, number]
  id: string
}

// ── Constants ────────────────────────────────────────────────────────

const flyTo = new FlyToInterpolator()

const BLUE: RGBA = [59, 130, 246, 200]
const RED: RGBA = [239, 68, 68, 230]
const ORANGE: RGBA = [251, 146, 60, 230]
const YELLOW: RGBA = [250, 204, 21, 230]
const GREEN: RGBA = [34, 197, 94, 200]
const PURPLE: RGBA = [168, 85, 247, 230]
const TEAL: RGBA = [20, 184, 166, 230]
const WHITE_GLOW: RGBA = [255, 255, 255, 220]

// ── View State Factory ───────────────────────────────────────────────

function vs(o: Partial<SlideViewState> = {}): SlideViewState {
  return {
    longitude: 78.96, latitude: 22.59, zoom: 4.5, pitch: 0, bearing: 0,
    minZoom: 3, maxZoom: 15,
    transitionDuration: 600,
    transitionInterpolator: flyTo,
    ...o,
  }
}

// ── Hex / Arc Data Helpers ───────────────────────────────────────────

function computeHex(vehicles: LiveVehicle[], field: 'destination' | 'origin'): HexData[] {
  const groups = new Map<string, number>()
  vehicles.forEach(v => { const c = v[field]; groups.set(c, (groups.get(c) || 0) + 1) })
  const out: HexData[] = []
  groups.forEach((count, city) => {
    const p = CITY_COORDS[city]
    if (p) out.push({ position: p, journeyCount: count, cityName: city })
  })
  return out.sort((a, b) => b.journeyCount - a.journeyCount)
}

function vehicleArcs(vehicles: LiveVehicle[]): ArcDatum[] {
  return vehicles
    .map(v => {
      const t = CITY_COORDS[v.destination]
      return t ? { source: v.position, target: t, id: v.id } : null
    })
    .filter((d): d is ArcDatum => d !== null)
}

function fanOutArcs(vehicles: LiveVehicle[], originCity: string): ArcDatum[] {
  const oc = CITY_COORDS[originCity]
  if (!oc) return []
  const dests = new Map<string, number>()
  vehicles.filter(v => v.origin === originCity).forEach(v => dests.set(v.destination, (dests.get(v.destination) || 0) + 1))
  const out: ArcDatum[] = []
  dests.forEach((_, dest) => {
    const dc = CITY_COORDS[dest]
    if (dc) out.push({ source: oc, target: dc, id: `${originCity}-${dest}` })
  })
  return out
}

function convergingArcs(vehicles: LiveVehicle[], destCity: string): ArcDatum[] {
  const dc = CITY_COORDS[destCity]
  if (!dc) return []
  return vehicles
    .filter(v => v.destination === destCity)
    .map(v => ({ source: v.position, target: dc, id: v.id }))
}

// ── Reusable Layer Factories ─────────────────────────────────────────

/**
 * Background scatter — same ID across all slides so deck.gl transitions colors smoothly.
 */
function bgScatter(
  vehicles: LiveVehicle[],
  highlightSet?: Set<string>,
  hlColor: RGBA = RED,
  dimAlpha = 35,
): unknown {
  return new ScatterplotLayer<LiveVehicle>({
    id: 'bg-vehicles',
    data: vehicles,
    getPosition: d => clampPositionToIndia(d.position),
    getFillColor: d => highlightSet?.has(d.id)
      ? hlColor
      : [59, 130, 246, dimAlpha] as RGBA,
    getRadius: d => highlightSet?.has(d.id) ? 160 : 70,
    radiusMinPixels: 2,
    radiusMaxPixels: 11,
    pickable: false,
    transitions: {
      getFillColor: { duration: 900 },
      getRadius: { duration: 700 },
    },
    updateTriggers: {
      getFillColor: [highlightSet, dimAlpha],
      getRadius: [highlightSet],
    },
  })
}

/**
 * Pulse rings — concentric expanding rings on critical items during entry.
 */
function pulseRings(
  data: LiveVehicle[],
  color: RGBA,
  animT: number,
  ringCount = 3,
  idPrefix = 'pulse',
): unknown[] {
  if (data.length === 0 || animT === 0) return []
  const out: unknown[] = []
  for (let i = 0; i < ringCount; i++) {
    const delay = i * 0.18
    const t = Math.max(0, Math.min(1, (animT - delay) / 0.45))
    if (t <= 0) continue
    out.push(new ScatterplotLayer<LiveVehicle>({
      id: `${idPrefix}-${i}`,
      data,
      getPosition: d => clampPositionToIndia(d.position),
      getRadius: t * 700,
      getFillColor: [0, 0, 0, 0] as RGBA,
      getLineColor: [color[0], color[1], color[2], Math.round(180 * (1 - t))] as RGBA,
      stroked: true,
      filled: false,
      lineWidthMinPixels: 1.5,
      radiusMinPixels: t * 12,
      radiusMaxPixels: t * 40,
      pickable: false,
    }))
  }
  return out
}

/**
 * Growing arcs + beacon dots at tips.
 */
function growArcs(
  data: ArcDatum[],
  srcColor: RGBA,
  tgtColor: RGBA,
  animT: number,
  idSuffix = '',
  delay = 0.15,
): unknown[] {
  if (data.length === 0) return []
  const arcT = Math.max(0, Math.min(1, (animT - delay) / (0.85 - delay)))
  if (arcT <= 0) return []

  const fadeAlpha = Math.min(1, arcT * 4)
  const out: unknown[] = []

  out.push(new ArcLayer<ArcDatum>({
    id: `arcs${idSuffix}`,
    data,
    getSourcePosition: d => clampPositionToIndia(d.source),
    getTargetPosition: d => clampPositionToIndia([
      d.source[0] + (d.target[0] - d.source[0]) * arcT,
      d.source[1] + (d.target[1] - d.source[1]) * arcT,
    ] as [number, number]),
    getSourceColor: [srcColor[0], srcColor[1], srcColor[2], Math.round(srcColor[3] * fadeAlpha)] as RGBA,
    getTargetColor: [tgtColor[0], tgtColor[1], tgtColor[2], Math.round(tgtColor[3] * fadeAlpha)] as RGBA,
    getWidth: 2.5,
    greatCircle: true,
    getHeight: 0.35 * arcT,
    pickable: false,
    updateTriggers: { getTargetPosition: [arcT], getHeight: [arcT], getSourceColor: [fadeAlpha], getTargetColor: [fadeAlpha] },
  }))

  // Beacon glow + core at arc tip
  if (arcT < 1) {
    const tips = data.map(d => ({
      position: [
        d.source[0] + (d.target[0] - d.source[0]) * arcT,
        d.source[1] + (d.target[1] - d.source[1]) * arcT,
      ] as [number, number],
    }))
    out.push(new ScatterplotLayer({
      id: `beacon-glow${idSuffix}`,
      data: tips,
      getPosition: (d: any) => clampPositionToIndia(d.position),
      getFillColor: [tgtColor[0], tgtColor[1], tgtColor[2], 140] as RGBA,
      getRadius: 250,
      radiusMinPixels: 5,
      radiusMaxPixels: 12,
      pickable: false,
      updateTriggers: { getPosition: [arcT] },
    }))
    out.push(new ScatterplotLayer({
      id: `beacon-core${idSuffix}`,
      data: tips,
      getPosition: (d: any) => clampPositionToIndia(d.position),
      getFillColor: WHITE_GLOW,
      getRadius: 80,
      radiusMinPixels: 2,
      radiusMaxPixels: 5,
      pickable: false,
      updateTriggers: { getPosition: [arcT] },
    }))
  }

  return out
}

/**
 * 3D columns that extrude upward during entry animation.
 */
function growCols(
  hexData: HexData[],
  maxCount: number,
  colorFn: (d: HexData) => RGBA,
  animT: number,
  idPrefix: string,
): unknown[] {
  if (hexData.length === 0) return []
  const colT = Math.max(0, Math.min(1, (animT - 0.08) / 0.7))
  if (colT <= 0) return []

  return [
    new ColumnLayer<HexData>({
      id: `${idPrefix}-col`,
      data: hexData,
      diskResolution: 6,
      radius: 28000,
      extruded: true,
      filled: true,
      wireframe: false,
      flatShading: true,
      elevationScale: 1,
      opacity: 1,
      getPosition: d => clampPositionToIndia(d.position),
      getFillColor: d => colorFn(d),
      getElevation: d => (d.journeyCount / maxCount) * 220000 * colT,
      material: false,
      pickable: false,
      updateTriggers: { getElevation: [colT] },
    }),
    new ColumnLayer<HexData>({
      id: `${idPrefix}-wire`,
      data: hexData,
      diskResolution: 6,
      radius: 28000,
      extruded: true,
      filled: false,
      wireframe: true,
      flatShading: true,
      elevationScale: 1,
      opacity: 1,
      getPosition: d => clampPositionToIndia(d.position),
      getLineColor: [40, 40, 80, 255],
      getElevation: d => (d.journeyCount / maxCount) * 220000 * colT,
      material: false,
      pickable: false,
      updateTriggers: { getElevation: [colT] },
    }),
  ]
}

// ── Main Export ───────────────────────────────────────────────────────

export function buildSlides(
  vehicles: LiveVehicle[],
  exceptions: ExceptionDetail[],
): SlideConfig[] {
  const total = vehicles.length
  const onTime = vehicles.filter(v => v.status === 'on_time').length
  const stopped = vehicles.filter(v => v.status === 'stopped').length
  const delayed = vehicles.filter(v => v.status === 'delayed').length
  const atRisk = vehicles.filter(v => v.status === 'at_risk').length
  const withExc = vehicles.filter(v => v.exceptions.length > 0)

  const findExc = (t: ExceptionType) => exceptions.find(e => e.type === t)
  const stoppageExc = findExc('long_stoppages')
  const delayExc = findExc('delays')
  const diversionExc = findExc('diversions')

  const stoppageIds = new Set(stoppageExc?.affectedVehicleIds ?? [])
  const delayIds = new Set(delayExc?.affectedVehicleIds ?? [])
  const diversionIds = new Set(diversionExc?.affectedVehicleIds ?? [])

  const stoppageVeh = vehicles.filter(v => stoppageIds.has(v.id))
  const delayVeh = vehicles.filter(v => delayIds.has(v.id))
  const diversionVeh = vehicles.filter(v => diversionIds.has(v.id))

  const stoppageArcData = vehicleArcs(stoppageVeh)
  const delayArcData = vehicleArcs(delayVeh)
  const diversionArcData = vehicleArcs(diversionVeh)

  const destHex = computeHex(vehicles, 'destination')
  const origHex = computeHex(vehicles, 'origin')
  const destMax = Math.max(...destHex.map(d => d.journeyCount), 1)
  const origMax = Math.max(...origHex.map(d => d.journeyCount), 1)

  const topDest = destHex[0]?.cityName ?? 'Mumbai'
  const topOrig = origHex[0]?.cityName ?? 'Delhi'
  const topDestArcs = convergingArcs(withExc, topDest)
  const topOrigArcs = fanOutArcs(vehicles, topOrig)

  const excTotal = withExc.length
  const critCount = stoppageVeh.filter(v => v.status === 'stopped').length
  const onTimePct = total > 0 ? Math.round((onTime / total) * 100) : 0

  // Pre-compute the full network web (unique city→city arcs)
  const webPairs = new Map<string, { source: [number, number]; target: [number, number]; count: number }>()
  vehicles.forEach(v => {
    const key = `${v.origin}-${v.destination}`
    const oc = CITY_COORDS[v.origin]; const dc = CITY_COORDS[v.destination]
    if (!oc || !dc) return
    if (!webPairs.has(key)) webPairs.set(key, { source: oc, target: dc, count: 0 })
    webPairs.get(key)!.count++
  })
  const webArcs = Array.from(webPairs.values()).filter(p => p.count >= 2)
  const webMaxCount = Math.max(...webArcs.map(a => a.count), 1)

  const slides: SlideConfig[] = []

  // ─── 1. NETWORK ARTERIES — full web of routes ──────────
  slides.push({
    id: 'network-arteries',
    title: 'Network Arteries',
    narrative: `${webArcs.length} active corridors linking ${Object.keys(CITY_COORDS).length} logistics hubs`,
    accentColor: '#0EA5E9',
    durationMs: 7000,
    animDurationMs: 1800,
    viewState: vs({ pitch: 40, bearing: 18, zoom: 4.6, transitionDuration: 800 }),
    buildLayers: (t) => {
      const fadeIn = Math.min(1, t * 2.5)
      const arcGrow = Math.max(0, Math.min(1, (t - 0.1) / 0.75))
      const layers: unknown[] = [
        bgScatter(vehicles, undefined, [14, 165, 233, 180] as RGBA, 15),
      ]

      if (arcGrow > 0) {
        layers.push(new ArcLayer({
          id: 'web-arcs',
          data: webArcs,
          getSourcePosition: (d: any) => clampPositionToIndia(d.source),
          getTargetPosition: (d: any) => clampPositionToIndia([
            d.source[0] + (d.target[0] - d.source[0]) * arcGrow,
            d.source[1] + (d.target[1] - d.source[1]) * arcGrow,
          ] as [number, number]),
          getSourceColor: [99, 102, 241, Math.round(140 * fadeIn)] as RGBA,
          getTargetColor: [14, 165, 233, Math.round(160 * fadeIn)] as RGBA,
          getWidth: (d: any) => 0.6 + (d.count / webMaxCount) * 3,
          greatCircle: true,
          getHeight: 0.22 * arcGrow,
          pickable: false,
          updateTriggers: { getTargetPosition: [arcGrow], getHeight: [arcGrow], getSourceColor: [fadeIn], getTargetColor: [fadeIn] },
        }))
      }

      // Glowing node dots at city positions (clamped to India)
      const cityData = Object.entries(CITY_COORDS).map(([name, pos]) => ({ position: clampPositionToIndia(pos), name }))
      layers.push(new ScatterplotLayer({
        id: 'city-glow',
        data: cityData,
        getPosition: (d: any) => d.position,
        getFillColor: [14, 165, 233, Math.round(200 * fadeIn)] as RGBA,
        getRadius: 300,
        radiusMinPixels: 4 + t * 4,
        radiusMaxPixels: 14,
        pickable: false,
        updateTriggers: { getFillColor: [fadeIn], radiusMinPixels: [t] },
      }))
      layers.push(new ScatterplotLayer({
        id: 'city-core',
        data: cityData,
        getPosition: (d: any) => d.position,
        getFillColor: [255, 255, 255, Math.round(220 * fadeIn)] as RGBA,
        getRadius: 100,
        radiusMinPixels: 2 + t * 2,
        radiusMaxPixels: 6,
        pickable: false,
        updateTriggers: { getFillColor: [fadeIn] },
      }))

      return layers
    },
    stats: [
      { label: 'Corridors', value: webArcs.length, color: '#0EA5E9' },
      { label: 'Hubs', value: Object.keys(CITY_COORDS).length, color: '#38BDF8' },
      { label: 'Vehicles', value: total, color: '#7DD3FC' },
    ],
    topItems: webArcs
      .sort((a, b) => b.count - a.count)
      .slice(0, 4)
      .map(a => {
        const srcName = Object.entries(CITY_COORDS).find(([_, c]) => c[0] === a.source[0] && c[1] === a.source[1])?.[0] ?? '?'
        const tgtName = Object.entries(CITY_COORDS).find(([_, c]) => c[0] === a.target[0] && c[1] === a.target[1])?.[0] ?? '?'
        return { label: `${srcName} → ${tgtName}`, value: `${a.count} vehicles` }
      }),
  })

  // ─── 2. DISRUPTIONS EMERGE ──────────────────────────────
  slides.push({
    id: 'disruptions',
    title: 'Disruptions Emerge',
    narrative: `${excTotal} disruptions detected \u2014 ${critCount} critical, requiring immediate attention`,
    accentColor: '#EF4444',
    durationMs: 6000,
    animDurationMs: 1600,
    viewState: vs({ pitch: 12, zoom: 5, bearing: -8 }),
    buildLayers: (t) => [
      bgScatter(vehicles, new Set(withExc.map(v => v.id)), RED, 20),
      new HeatmapLayer({
        id: 'exc-heat',
        data: withExc,
        getPosition: (d: LiveVehicle) => clampPositionToIndia(d.position),
        getWeight: 1,
        radiusPixels: 38,
        intensity: 1.1,
        threshold: 0.08,
        colorRange: [
          [239, 68, 68],
          [239, 68, 68],
          [251, 146, 60],
          [250, 204, 21],
          [255, 255, 255],
        ] as [number, number, number][],
        opacity: Math.min(0.85, t * 0.85),
      }),
      ...pulseRings(stoppageVeh.slice(0, 20), RED, t, 3, 'exc-pulse'),
    ],
    stats: [
      { label: 'Exceptions', value: excTotal, color: '#EF4444' },
      { label: 'Stoppages', value: stoppageIds.size, color: '#F87171' },
      { label: 'Delays', value: delayIds.size, color: '#FB923C' },
      { label: 'Diversions', value: diversionIds.size, color: '#FBBF24' },
    ],
  })

  // ─── 2. DESTINATION UNDER PRESSURE ─────────────────────
  slides.push({
    id: 'dest-pressure',
    title: 'Destinations Under Pressure',
    narrative: `${topDest} absorbing maximum disruption impact \u2014 ${destHex[0]?.journeyCount ?? 0} inbound journeys`,
    accentColor: '#A78BFA',
    durationMs: 7000,
    animDurationMs: 1800,
    viewState: vs({ pitch: 62, bearing: 30, zoom: 5, longitude: 79.06, latitude: 21.15, transitionDuration: 800 }),
    buildLayers: (t) => [
      bgScatter(vehicles, undefined, PURPLE, 18),
      ...growCols(destHex, destMax, (d) => {
        const i = d.journeyCount / destMax
        return [
          Math.round(99 + (168 - 99) * i),
          Math.round(102 + (85 - 102) * i),
          Math.round(241 + (247 - 241) * i),
          255,
        ] as RGBA
      }, t, 'dest'),
      ...growArcs(topDestArcs, [99, 102, 241, 180] as RGBA, PURPLE, t, '-destconv', 0.3),
    ],
    stats: [
      { label: 'Destinations', value: destHex.length, color: '#A78BFA' },
      { label: 'Top Volume', value: destHex[0]?.journeyCount ?? 0, color: '#C4B5FD' },
    ],
    topItems: destHex.slice(0, 5).map(d => ({
      label: d.cityName, value: `${d.journeyCount} journeys`,
    })),
  })

  // ─── 3. ORIGIN FOOTPRINT ───────────────────────────────
  slides.push({
    id: 'origin-footprint',
    title: 'Origin Footprint',
    narrative: `${topOrig} generating highest outbound volume \u2014 journeys fanning to ${topOrigArcs.length} destinations`,
    accentColor: '#34D399',
    durationMs: 7000,
    animDurationMs: 1800,
    viewState: vs({ pitch: 62, bearing: -30, zoom: 5, longitude: 79.06, latitude: 21.15, transitionDuration: 800 }),
    buildLayers: (t) => [
      bgScatter(vehicles, undefined, TEAL, 18),
      ...growCols(origHex, origMax, (d) => {
        const i = d.journeyCount / origMax
        return [
          Math.round(16 + (5 - 16) * i),
          Math.round(185 + (150 - 185) * i),
          Math.round(129 + (80 - 129) * i),
          255,
        ] as RGBA
      }, t, 'orig'),
      ...growArcs(topOrigArcs, TEAL, GREEN, t, '-origfan', 0.3),
    ],
    stats: [
      { label: 'Origins', value: origHex.length, color: '#34D399' },
      { label: 'Top Volume', value: origHex[0]?.journeyCount ?? 0, color: '#6EE7B7' },
    ],
    topItems: origHex.slice(0, 5).map(d => ({
      label: d.cityName, value: `${d.journeyCount} journeys`,
    })),
  })

  // ─── 4. NETWORK VITAL SIGNS ───────────────────────────
  slides.push({
    id: 'vital-signs',
    title: 'Network Vital Signs',
    narrative: `Overall health: ${onTimePct}% on-time performance \u2014 monitoring continues`,
    accentColor: '#22C55E',
    durationMs: 6000,
    animDurationMs: 1200,
    viewState: vs({ zoom: 4.2, bearing: 0, pitch: 5 }),
    buildLayers: (t) => [
      new ScatterplotLayer<LiveVehicle>({
        id: 'bg-vehicles',
        data: vehicles,
        getPosition: d => clampPositionToIndia(d.position),
        getFillColor: d => {
          if (d.status === 'stopped') return RED
          if (d.status === 'delayed') return ORANGE
          if (d.status === 'at_risk') return YELLOW
          return GREEN
        },
        getRadius: 120,
        radiusMinPixels: 3,
        radiusMaxPixels: 10,
        pickable: false,
        transitions: { getFillColor: { duration: 900 }, getRadius: { duration: 700 } },
        updateTriggers: { getFillColor: ['vital-signs'] },
      }),
      ...pulseRings(
        vehicles.filter(v => v.status === 'stopped').slice(0, 8),
        RED,
        t,
        2,
        'vital-pulse',
      ),
    ],
    stats: [
      { label: 'On Time', value: onTime, color: '#22C55E' },
      { label: 'Delayed', value: delayed, color: '#FB923C' },
      { label: 'Stopped', value: stopped, color: '#EF4444' },
      { label: 'At Risk', value: atRisk, color: '#FBBF24' },
    ],
    topItems: [
      { label: 'Health Score', value: `${onTimePct}%` },
      { label: 'Active Exceptions', value: `${excTotal}` },
    ],
  })

  return slides
}
