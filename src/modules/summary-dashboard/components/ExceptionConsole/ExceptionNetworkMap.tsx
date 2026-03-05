import { useState, useMemo, useEffect, useRef, useCallback } from 'react'
import { useTheme } from '../../context/ThemeContext'
import DeckGL from '@deck.gl/react'
import { FlyToInterpolator, WebMercatorViewport } from '@deck.gl/core'
import { ScatterplotLayer, PathLayer, TextLayer } from '@deck.gl/layers'
import { HexagonLayer } from '@deck.gl/aggregation-layers'
import { ScenegraphLayer } from '@deck.gl/mesh-layers'
import { PathStyleExtension } from '@deck.gl/extensions'
import MapLibreMap from 'react-map-gl/maplibre'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { ExceptionItem, Severity, ExceptionCategory } from '../../data/exceptionCommandService'
import type { LiveVehicleLocation, JourneyTrackingDetails, PathPoint, JourneyAlert } from '../../data/liveVehicleService'
import { HEATMAP_RANGES, ALERT_COLORS, TRUCK_COLORS, STOP_COLORS, ROUTE_COLORS } from '../../../../map/constants/ftDsColors'
import type { DetentionEvent } from '../../../../map/layers/detentionLayers'
import { useZoomLayerSwitch } from '../../../../map/hooks/useZoomLayerSwitch'

interface ExceptionNetworkMapProps {
  exceptions: ExceptionItem[]
  liveVehicles: LiveVehicleLocation[]
  selectedExceptionId: string | null
  selectedVehicleId: string | null
  vehicleTrackingDetails?: JourneyTrackingDetails | null
  journeyPath?: PathPoint[]
  onExceptionClick: (exception: ExceptionItem) => void
  onVehicleClick: (vehicle: LiveVehicleLocation) => void
  isLoading: boolean
  viewMode?: 'exceptions' | 'vehicles'
  activeCategoryFilter?: ExceptionCategory | null
  deferRender?: boolean
  isReplaying?: boolean
  isReplayPaused?: boolean
  replayProgress?: number
  isFollowingReplay?: boolean
  onReplayPlayPause?: () => void
  onReplayStop?: () => void
  onFollowToggle?: () => void
  replaySpeed?: number
  onReplaySpeedChange?: (speed: number) => void
  onReplaySeek?: (progress: number) => void
  onReplaySkip?: (delta: number) => void
  replayDurationMs?: number
  journeyAlerts?: JourneyAlert[]
  hoveredAlertId?: string | null
  onAlertHover?: (id: string | null) => void
  tigerSightActive?: boolean
}

const INITIAL_VIEW = {
  longitude: 78.9629,
  latitude: 22.5937,
  zoom: 4.5,
  pitch: 0,
  bearing: 0,
  minZoom: 3,
  maxZoom: 18,
}

function buildMapStyle(isDark: boolean, show3dBuildings: boolean) {
  const variant = isDark ? 'dark_all' : 'light_all'
  const sources: Record<string, any> = {
    'raster-tiles': {
      type: 'raster',
      tiles: [
        `https://a.basemaps.cartocdn.com/${variant}/{z}/{x}/{y}{r}.png`,
        `https://b.basemaps.cartocdn.com/${variant}/{z}/{x}/{y}{r}.png`,
        `https://c.basemaps.cartocdn.com/${variant}/{z}/{x}/{y}{r}.png`,
      ],
      tileSize: 256,
      attribution: '',
    },
  }
  const layers: any[] = [
    { id: 'base-tiles', type: 'raster', source: 'raster-tiles', minzoom: 0, maxzoom: 22 },
  ]

  if (show3dBuildings) {
    sources['openfreemap'] = {
      type: 'vector',
      url: 'https://tiles.openfreemap.org/planet',
    }
    layers.push({
      id: '3d-buildings',
      source: 'openfreemap',
      'source-layer': 'building',
      type: 'fill-extrusion',
      minzoom: 15,
      filter: ['!=', ['get', 'hide_3d'], true],
      paint: {
        'fill-extrusion-color': isDark
          ? ['interpolate', ['linear'], ['get', 'render_height'], 0, '#1a1a2e', 200, '#2d2b55', 400, '#3a3578']
          : ['interpolate', ['linear'], ['get', 'render_height'], 0, 'lightgray', 200, 'royalblue', 400, 'lightblue'],
        'fill-extrusion-height': [
          'interpolate', ['linear'], ['zoom'],
          15, 0,
          16, ['*', ['get', 'render_height'], 3],
        ],
        'fill-extrusion-base': ['case',
          ['>=', ['get', 'zoom'], 16],
          ['get', 'render_min_height'], 0,
        ],
        'fill-extrusion-opacity': isDark ? 0.7 : 0.5,
      },
    })
  }

  return { version: 8 as const, sources, layers }
}

// FT DS-derived severity colors: danger family for critical/high, warning for medium, neutral for low
const SEVERITY_COLORS: Record<Severity, [number, number, number, number]> = {
  critical: [ALERT_COLORS.ICON[0], ALERT_COLORS.ICON[1], ALERT_COLORS.ICON[2], 230],       // danger-600
  high: [TRUCK_COLORS.UNTRACKED_MOVING[0], TRUCK_COLORS.UNTRACKED_MOVING[1], TRUCK_COLORS.UNTRACKED_MOVING[2], 210], // warning-600
  medium: [TRUCK_COLORS.UNTRACKED_AT_STOP[0], TRUCK_COLORS.UNTRACKED_AT_STOP[1], TRUCK_COLORS.UNTRACKED_AT_STOP[2], 190], // warning-200
  low: [TRUCK_COLORS.NORMAL_MOVING[0], TRUCK_COLORS.NORMAL_MOVING[1], TRUCK_COLORS.NORMAL_MOVING[2], 170],           // neutral-700
}

const SEVERITY_GLOW: Record<Severity, [number, number, number]> = {
  critical: [ALERT_COLORS.ICON[0], ALERT_COLORS.ICON[1], ALERT_COLORS.ICON[2]],
  high: [TRUCK_COLORS.UNTRACKED_MOVING[0], TRUCK_COLORS.UNTRACKED_MOVING[1], TRUCK_COLORS.UNTRACKED_MOVING[2]],
  medium: [TRUCK_COLORS.UNTRACKED_AT_STOP[0], TRUCK_COLORS.UNTRACKED_AT_STOP[1], TRUCK_COLORS.UNTRACKED_AT_STOP[2]],
  low: [TRUCK_COLORS.NORMAL_MOVING[0], TRUCK_COLORS.NORMAL_MOVING[1], TRUCK_COLORS.NORMAL_MOVING[2]],
}

// FT DS vehicle colors (kept for exception alert layers)


// Transit status colors
const TRANSIT_STATUS_COLORS: Record<string, [number, number, number, number]> = {
  IN_TRANSIT:        [0, 109, 211, 220],    // blue — actively moving
  AT_ORIGIN:         [0, 153, 77, 220],     // green — at origin/loading
  BEFORE_ORIGIN:     [245, 124, 0, 220],    // orange — before origin
  AT_DESTINATION:    [122, 47, 0, 220],     // brown — at destination
  IN_RETURN:         [128, 0, 128, 220],    // purple — return leg
  AFTER_DESTINATION: [73, 85, 106, 220],    // grey — after destination
  PLANNED:           [179, 217, 255, 220],  // light blue — planned
  CLOSED:            [197, 202, 211, 180],  // muted grey — closed
}
const TRANSIT_STATUS_DEFAULT: [number, number, number, number] = [179, 217, 255, 200]

function getVehicleColorByStatus(vehicle: LiveVehicleLocation): [number, number, number, number] {
  return TRANSIT_STATUS_COLORS[vehicle.journeyStatus] || TRANSIT_STATUS_DEFAULT
}
const VEHICLE_NATURAL_COLOR: [number, number, number, number] = [255, 255, 255, 255]
const BEACON_COLOR: [number, number, number] = [56, 189, 248] // cyan beacon
const BEACON_COLOR_ALERT: [number, number, number] = [239, 68, 68] // red beacon when active alert


const TRUCK_MODEL_URL = `${import.meta.env.PROD ? 'https://tiger-sight.vercel.app' : ''}/truck.glb`

/** Map live-lite alert_name values to ExceptionCategory */
const ALERT_TO_CATEGORY: Record<string, ExceptionCategory> = {
  long_stoppage: 'long_stoppages',
  route_deviation: 'route_deviations',
  transit_delay: 'reporting_delays',
  eway_bill: 'reporting_delays',
  sta_breach: 'detention',
  diversion: 'diversions',
}

/** Filter live vehicles that have alerts matching the given category */
function filterVehiclesByAlert(vehicles: LiveVehicleLocation[], category: ExceptionCategory | null): LiveVehicleLocation[] {
  if (!category) {
    // No category filter: return all vehicles that have any alert
    return vehicles.filter(v => v.alerts && v.alerts.length > 0)
  }
  return vehicles.filter(v =>
    v.alerts?.some(a => ALERT_TO_CATEGORY[a.alert_name] === category)
  )
}

/**
 * Find the road-aligned bearing at the point closest to a given position.
 * Works with [lng, lat] coordinate arrays (e.g. OSRM planned route).
 * The bearing points in the direction of travel (towards destination).
 */
function getRoadBearingFromCoords(coords: [number, number][], lat: number, lng: number): number | null {
  if (coords.length < 2) return null
  let bestDist = Infinity
  let bestIdx = 0
  for (let i = 0; i < coords.length; i++) {
    const d = (coords[i][1] - lat) ** 2 + (coords[i][0] - lng) ** 2
    if (d < bestDist) {
      bestDist = d
      bestIdx = i
    }
  }
  // Use the segment starting at the closest point (forward direction)
  // If at the last point, use the previous segment
  const segIdx = bestIdx < coords.length - 1 ? bestIdx : coords.length - 2
  const dlng = coords[segIdx + 1][0] - coords[segIdx][0]
  const dlat = coords[segIdx + 1][1] - coords[segIdx][1]
  if (dlng === 0 && dlat === 0) return null
  return (Math.atan2(dlng, dlat) * 180) / Math.PI
}

/** Find the bearing along the road at the point closest to a given position (PathPoint[] version) */
function getRoadBearing(path: PathPoint[], lat: number, lng: number): number | null {
  if (path.length < 2) return null
  return getRoadBearingFromCoords(path.map(p => [p.lng, p.lat]), lat, lng)
}

/** Interpolate a position along a path at a given progress (0..1) */
function interpolateAlongPath(path: PathPoint[], progress: number): { lat: number; lng: number; bearing: number; segmentIndex: number } {
  if (path.length < 2) return { lat: path[0]?.lat ?? 0, lng: path[0]?.lng ?? 0, bearing: 0, segmentIndex: 0 }
  const clampedProgress = Math.max(0, Math.min(1, progress))

  // Compute cumulative segment lengths
  const segLengths: number[] = []
  let totalLength = 0
  for (let i = 1; i < path.length; i++) {
    const dlat = path[i].lat - path[i - 1].lat
    const dlng = path[i].lng - path[i - 1].lng
    const len = Math.sqrt(dlat * dlat + dlng * dlng)
    segLengths.push(len)
    totalLength += len
  }

  const targetDist = clampedProgress * totalLength
  let accumulated = 0
  for (let i = 0; i < segLengths.length; i++) {
    if (accumulated + segLengths[i] >= targetDist || i === segLengths.length - 1) {
      const segFraction = segLengths[i] > 0 ? (targetDist - accumulated) / segLengths[i] : 0
      const lat = path[i].lat + (path[i + 1].lat - path[i].lat) * segFraction
      const lng = path[i].lng + (path[i + 1].lng - path[i].lng) * segFraction
      const dlng = path[i + 1].lng - path[i].lng
      const dlat = path[i + 1].lat - path[i].lat
      const bearing = (Math.atan2(dlng, dlat) * 180) / Math.PI
      return { lat, lng, bearing, segmentIndex: i }
    }
    accumulated += segLengths[i]
  }

  const last = path[path.length - 1]
  return { lat: last.lat, lng: last.lng, bearing: 0, segmentIndex: path.length - 2 }
}

const INDIA_BOUNDS = { minLng: 68.1, maxLng: 97.4, minLat: 6.7, maxLat: 35.5 }
function clampIndia(p: [number, number]): [number, number] {
  return [
    Math.min(INDIA_BOUNDS.maxLng, Math.max(INDIA_BOUNDS.minLng, p[0])),
    Math.min(INDIA_BOUNDS.maxLat, Math.max(INDIA_BOUNDS.minLat, p[1])),
  ]
}

function seededRandom(seed: number) {
  let s = seed
  return () => { s = (s * 16807 + 0) % 2147483647; return (s - 1) / 2147483646 }
}

function generateRoadPath(from: [number, number], to: [number, number], direction = 1): [number, number][] {
  const dx = to[0] - from[0]
  const dy = to[1] - from[1]
  const dist = Math.sqrt(dx * dx + dy * dy)
  if (dist < 0.01) return [from, to]

  const seed = Math.abs(Math.round((from[0] + from[1]) * 10000 + (to[0] + to[1]) * 10000 + direction * 7919))
  const rng = seededRandom(seed)

  const perpX = -dy / dist
  const perpY = dx / dist

  // More waypoints for longer routes, gives a smoother road feel
  const numWaypoints = Math.max(8, Math.min(20, Math.round(dist * 2.5)))

  // Mean-reverting random walk for lateral offset — mimics a road
  // that gently curves toward one side then gradually back
  let lateralOffset = 0
  const maxDrift = dist * 0.06
  const bias = direction * dist * 0.02 // subtle consistent bias for deviation vs planned separation
  const reversion = 0.15 // how strongly it pulls back toward center
  const stepScale = dist * 0.018

  const raw: [number, number][] = [from]
  for (let i = 1; i < numWaypoints; i++) {
    const t = i / numWaypoints
    // Random walk step with mean reversion (Ornstein-Uhlenbeck style)
    lateralOffset += (rng() - 0.5) * stepScale - reversion * lateralOffset + bias * (1 - Math.abs(2 * t - 1))
    lateralOffset = Math.max(-maxDrift, Math.min(maxDrift, lateralOffset))
    // Taper offset to zero at endpoints so the path joins cleanly
    const taper = Math.sin(t * Math.PI)
    const offset = lateralOffset * taper

    raw.push(clampIndia([
      from[0] + dx * t + perpX * offset,
      from[1] + dy * t + perpY * offset,
    ]))
  }
  raw.push(to)

  // Catmull-Rom spline interpolation for smooth curves
  const result: [number, number][] = []
  const segPerSpan = 8
  for (let i = 0; i < raw.length - 1; i++) {
    const p0 = raw[Math.max(0, i - 1)]
    const p1 = raw[i]
    const p2 = raw[Math.min(raw.length - 1, i + 1)]
    const p3 = raw[Math.min(raw.length - 1, i + 2)]
    for (let s = 0; s < segPerSpan; s++) {
      const t = s / segPerSpan
      const t2 = t * t, t3 = t2 * t
      const lng = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3)
      const lat = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)
      result.push(clampIndia([lng, lat]))
    }
  }
  result.push(to)
  return result
}

/** Build green/red segments from a slice of the journeyPath (used during replay). */
function segmentReplayPath(
  pathPoints: PathPoint[],
  endIndex: number,
  interpCoord: [number, number] | null,
  alerts: JourneyAlert[],
): { coords: [number, number][]; color: [number, number, number, number]; alertId: string | null }[] {
  const deviationAlerts = alerts.filter(a => a.alert_name === 'route_deviation' && a.alert_start_time)
  if (deviationAlerts.length === 0) return [] // caller should fall back to single green

  const ranges = deviationAlerts.map(a => {
    const start = new Date(a.alert_start_time!).getTime()
    const end = start + (a.alert_duration || 0) * 60000
    return { start, end, alertId: a.alert_id }
  })
  const normalizeTs = (ts: number) => ts < 1e12 ? ts * 1000 : ts

  type Seg = { coords: [number, number][]; color: [number, number, number, number]; alertId: string | null }
  const segments: Seg[] = []
  let curAlertId: string | null = null
  const sliceEnd = Math.min(endIndex + 1, pathPoints.length)

  for (let i = 0; i < sliceEnd; i++) {
    const p = pathPoints[i]
    const ts = normalizeTs(p.timestamp)
    const match = ranges.find(r => ts >= r.start && ts <= r.end)
    const aid = match?.alertId ?? null

    if (i === 0 || aid !== curAlertId) {
      const isDev = aid !== null
      const color: [number, number, number, number] = isDev ? [239, 68, 68, 220] : [56, 148, 255, 220]
      if (i > 0 && segments.length > 0) {
        const prev: [number, number] = [pathPoints[i - 1].lng, pathPoints[i - 1].lat]
        segments.push({ coords: [prev], color, alertId: aid })
      } else {
        segments.push({ coords: [], color, alertId: aid })
      }
      curAlertId = aid
    }
    segments[segments.length - 1].coords.push([p.lng, p.lat])
  }

  // Replace last coord of the last segment with the interpolated replay position
  if (interpCoord && segments.length > 0) {
    const lastSeg = segments[segments.length - 1]
    if (lastSeg.coords.length > 0) {
      lastSeg.coords[lastSeg.coords.length - 1] = interpCoord
    } else {
      lastSeg.coords.push(interpCoord)
    }
  }

  return segments.filter(s => s.coords.length >= 2)
}

export default function ExceptionNetworkMap({
  exceptions,
  liveVehicles,
  selectedExceptionId,
  selectedVehicleId,
  vehicleTrackingDetails = null,
  journeyPath = [],
  onExceptionClick,
  onVehicleClick,
  isLoading,
  viewMode = 'vehicles',
  activeCategoryFilter = null,
  deferRender = false,
  isReplaying = false,
  isReplayPaused = false,
  replayProgress = 0,
  isFollowingReplay = false,
  onReplayPlayPause,
  onReplayStop,
  onFollowToggle,
  replaySpeed = 1,
  onReplaySpeedChange,
  onReplaySeek,
  onReplaySkip,
  replayDurationMs = 30000,
  journeyAlerts = [],
  hoveredAlertId = null,
  onAlertHover,
  tigerSightActive = false,
}: ExceptionNetworkMapProps) {
  const { isDark } = useTheme()
  const [webglReady, setWebglReady] = useState(false)
  const showHeatmap = true
  const showVehicles = true
  const { currentZoom, onViewStateChange: onZoomChange, showHeatmap: zoomShowHeatmap, showScatter: zoomShowScatter, showHexFlat: _showHexFlat, showHexExtruded: _showHexExtruded } = useZoomLayerSwitch(4.5)
  const [tooltip, setTooltip] = useState<{ x: number; y: number; item: ExceptionItem } | null>(null)
  const [vehicleTooltip, setVehicleTooltip] = useState<{ x: number; y: number; item: LiveVehicleLocation } | null>(null)
  const [alertTooltip, setAlertTooltip] = useState<{ x: number; y: number; alert: JourneyAlert; kind: 'stoppage' | 'deviation' | 'transit_delay' } | null>(null)
  const [showTooltips, setShowTooltips] = useState(true)
  const [use3dTruck, setUse3dTruck] = useState(true)
  const [show3dBuildings, setShow3dBuildings] = useState(false)
  const [showMapControls, setShowMapControls] = useState(false)
  const MAP_STYLE = useMemo(() => buildMapStyle(isDark, show3dBuildings), [isDark, show3dBuildings])
  const mapControlsRef = useRef<HTMLDivElement>(null)
  const pulseRef = useRef(0)
  const rafIdRef = useRef(0)
  const lastPulseTimeRef = useRef(0)
  const [_pulseTick, setPulseTick] = useState(0)

  // ── Click-outside to close map controls dropdown ──
  useEffect(() => {
    if (!showMapControls) return
    const handler = (e: MouseEvent) => {
      if (mapControlsRef.current && !mapControlsRef.current.contains(e.target as Node)) {
        setShowMapControls(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [showMapControls])

  // ── Controlled view state for smooth fly-to animations ──
  const [viewState, setViewState] = useState(INITIAL_VIEW)
  const handleViewStateChange = useCallback(({ viewState: vs, interactionState }: any) => {
    // When the user is actively panning/zooming, strip transition props so DeckGL
    // doesn't snap back to a previous fly-to target after the user releases.
    if (interactionState?.isDragging || interactionState?.isZooming || interactionState?.isPanning) {
      const { transitionDuration, transitionInterpolator, transitionEasing, ...clean } = vs
      setViewState(clean)
      onZoomChange({ viewState: clean })
    } else {
      setViewState(vs)
      onZoomChange({ viewState: vs })
    }
  }, [onZoomChange])

  // Fly to selected vehicle; zoom back to India when deselected
  const prevSelectedRef = useRef<string | null>(null)
  useEffect(() => {
    const selectedId = selectedVehicleId || selectedExceptionId
    if (selectedId === prevSelectedRef.current) return
    prevSelectedRef.current = selectedId
    // Clear tooltips when selection changes
    setVehicleTooltip(null)
    setTooltip(null)

    if (selectedVehicleId) {
      const vehicle = liveVehicles.find(v => v.journeyId === selectedVehicleId)
      if (vehicle) {
        console.log(`[Map] Flying to vehicle GPS (live-lite): [${vehicle.longitude}, ${vehicle.latitude}] — ${vehicle.vehicleNo} / ${vehicle.journeyId}`)
        setViewState(prev => ({
          ...prev,
          longitude: vehicle.longitude,
          latitude: vehicle.latitude,
          zoom: 8,
          pitch: 0,
          bearing: 0,
          transitionDuration: 1800,
          transitionInterpolator: new FlyToInterpolator(),
        } as any))
      }
    } else if (selectedExceptionId) {
      const exc = exceptions.find(e => e.id === selectedExceptionId)
      if (exc) {
        setViewState(prev => ({
          ...prev,
          longitude: exc.position[0],
          latitude: exc.position[1],
          zoom: 8,
          pitch: 0,
          bearing: 0,
          transitionDuration: 1800,
          transitionInterpolator: new FlyToInterpolator(),
        } as any))
      }
    } else {
      // Deselected — zoom back to India overview
      setViewState(prev => ({
        ...prev,
        ...INITIAL_VIEW,
        transitionDuration: 1200,
        transitionInterpolator: new FlyToInterpolator(),
      } as any))
    }
  }, [selectedVehicleId, selectedExceptionId, liveVehicles, exceptions])

  // Replay phases: first 8% traces the planned path, then vehicle moves from 8-100%
  const TRACE_PHASE = 0.08
  const replayVehicleProgress = isReplaying
    ? replayProgress <= TRACE_PHASE ? 0 : (replayProgress - TRACE_PHASE) / (1 - TRACE_PHASE)
    : 0
  const replayTraceProgress = isReplaying
    ? Math.min(1, replayProgress / TRACE_PHASE)
    : 0

  // Compute pause points along the path for stops and alerts, then remap progress to include brief pauses
  const pausePoints = useMemo(() => {
    if (journeyPath.length < 2) return []
    // Compute cumulative distances along the path
    const segLens: number[] = []
    let totalLen = 0
    for (let i = 1; i < journeyPath.length; i++) {
      const dl = Math.sqrt((journeyPath[i].lat - journeyPath[i - 1].lat) ** 2 + (journeyPath[i].lng - journeyPath[i - 1].lng) ** 2)
      segLens.push(dl)
      totalLen += dl
    }
    if (totalLen === 0) return []

    // Find the progress fraction for a given lat/lon
    const progressForPoint = (lat: number, lon: number): number => {
      let bestDist = Infinity
      let bestProgress = 0
      let acc = 0
      for (let i = 0; i < journeyPath.length; i++) {
        const d = Math.sqrt((journeyPath[i].lat - lat) ** 2 + (journeyPath[i].lng - lon) ** 2)
        if (d < bestDist) {
          bestDist = d
          bestProgress = acc / totalLen
        }
        if (i < segLens.length) acc += segLens[i]
      }
      return Math.max(0, Math.min(1, bestProgress))
    }

    const points: number[] = []

    // Add stop positions
    if (vehicleTrackingDetails) {
      vehicleTrackingDetails.stops.forEach(s => {
        if (s.point && s.point.lat !== 0 && s.point.lon !== 0 && s.journey_stop_type !== 'origin') {
          points.push(progressForPoint(s.point.lat, s.point.lon))
        }
      })
    }

    // Add alert positions
    journeyAlerts.forEach(a => {
      if (a.alert_start_position && a.alert_start_position.lat !== 0) {
        points.push(progressForPoint(a.alert_start_position.lat, a.alert_start_position.lon))
      }
    })

    // Deduplicate points that are very close together
    const sorted = [...new Set(points)].sort((a, b) => a - b)
    const deduped: number[] = []
    for (const p of sorted) {
      if (deduped.length === 0 || p - deduped[deduped.length - 1] > 0.02) deduped.push(p)
    }
    return deduped
  }, [journeyPath, vehicleTrackingDetails, journeyAlerts])

  // Remap linear progress to include smooth ease-in/out pauses at each point
  const PAUSE_FRACTION = 0.035 // fraction of total timeline each pause occupies (~1s at 1x with 30s base)
  const remapProgressWithPauses = useCallback((linearProgress: number): number => {
    if (pausePoints.length === 0 || linearProgress <= 0) return linearProgress
    const n = pausePoints.length
    const totalPause = n * PAUSE_FRACTION
    if (totalPause >= 0.9) return linearProgress // safety: too many pauses, skip remapping

    // Map input [0,1] to output [0,1] where each pause point gets a flat segment
    // "moving" fraction of input that maps to actual path travel
    const moveFraction = 1 - totalPause

    // Check if we're in a pause zone
    let consumedInput = 0
    let consumedOutput = 0
    for (let i = 0; i < n; i++) {
      const pp = pausePoints[i]
      // Distance from previous pause (or 0) to this one, in output space
      const prevPp = i === 0 ? 0 : pausePoints[i - 1]
      const outputGap = pp - prevPp
      // How much input time this gap takes
      const inputGap = outputGap / 1 * moveFraction

      if (linearProgress <= consumedInput + inputGap) {
        // We're in a moving segment before this pause
        const frac = (linearProgress - consumedInput) / inputGap
        return consumedOutput + outputGap * frac
      }
      consumedInput += inputGap
      consumedOutput += outputGap

      // Pause zone — hold position completely (true stop, no creep)
      if (linearProgress <= consumedInput + PAUSE_FRACTION) {
        return consumedOutput
      }
      consumedInput += PAUSE_FRACTION
      // consumedOutput stays the same — no movement consumed during pause
    }

    // After last pause, map remaining
    const remainingOutput = 1 - consumedOutput
    const remainingInput = 1 - consumedInput
    if (remainingInput <= 0) return 1
    const frac = (linearProgress - consumedInput) / remainingInput
    return Math.min(1, consumedOutput + remainingOutput * frac)
  }, [pausePoints])

  // Apply pause remapping to get the effective vehicle progress
  const effectiveVehicleProgress = remapProgressWithPauses(replayVehicleProgress)

  // Camera follow during replay — smoothly pan to truck's interpolated position
  useEffect(() => {
    if (!isFollowingReplay || !isReplaying || journeyPath.length < 2 || effectiveVehicleProgress <= 0) return
    const pos = interpolateAlongPath(journeyPath, effectiveVehicleProgress)
    setViewState(prev => ({
      ...prev,
      longitude: pos.lng,
      latitude: pos.lat,
      zoom: Math.max(prev.zoom, 10),
      transitionDuration: 200,
      transitionInterpolator: new FlyToInterpolator(),
    } as any))
  }, [isFollowingReplay, isReplaying, replayProgress, journeyPath])

  // When replay starts, zoom out to fit the full journey path
  // When replay stops, fly back to vehicle's live GPS position
  const prevReplayingRef = useRef(isReplaying)
  useEffect(() => {
    const wasReplaying = prevReplayingRef.current
    prevReplayingRef.current = isReplaying

    if (!wasReplaying && isReplaying && journeyPath.length >= 2) {
      // Replay just started — fit the whole path in view
      let minLng = Infinity, maxLng = -Infinity, minLat = Infinity, maxLat = -Infinity
      for (const p of journeyPath) {
        if (p.lng < minLng) minLng = p.lng
        if (p.lng > maxLng) maxLng = p.lng
        if (p.lat < minLat) minLat = p.lat
        if (p.lat > maxLat) maxLat = p.lat
      }
      // Also include origin/destination stops if available
      if (vehicleTrackingDetails?.stops) {
        for (const s of vehicleTrackingDetails.stops) {
          if (s.point?.lat && s.point?.lon) {
            if (s.point.lon < minLng) minLng = s.point.lon
            if (s.point.lon > maxLng) maxLng = s.point.lon
            if (s.point.lat < minLat) minLat = s.point.lat
            if (s.point.lat > maxLat) maxLat = s.point.lat
          }
        }
      }
      try {
        const vp = new WebMercatorViewport({ width: window.innerWidth, height: window.innerHeight })
        const { longitude, latitude, zoom } = vp.fitBounds(
          [[minLng, minLat], [maxLng, maxLat]],
          { padding: 80 }
        )
        setViewState(prev => ({
          ...prev,
          longitude,
          latitude,
          zoom: Math.min(zoom, 12),
          pitch: 0,
          bearing: 0,
          transitionDuration: 1500,
          transitionInterpolator: new FlyToInterpolator(),
        } as any))
      } catch {
        // fitBounds can fail with degenerate bounds — ignore
      }
    }

    if (wasReplaying && !isReplaying && selectedVehicleId) {
      // Replay ended — fly back to truck's live GPS position
      const vehicle = liveVehicles.find(v => v.journeyId === selectedVehicleId)
      if (vehicle) {
        setViewState(prev => ({
          ...prev,
          longitude: vehicle.longitude,
          latitude: vehicle.latitude,
          zoom: 8,
          pitch: 0,
          bearing: 0,
          transitionDuration: 1200,
          transitionInterpolator: new FlyToInterpolator(),
        } as any))
      }
    }
  }, [isReplaying, selectedVehicleId, liveVehicles, journeyPath, vehicleTrackingDetails])

  // ── TigerSight analysis: zoom out to full journey + cycle alerts ──
  const prevTigerSightRef = useRef(tigerSightActive)
  useEffect(() => {
    const wasActive = prevTigerSightRef.current
    prevTigerSightRef.current = tigerSightActive

    if (!wasActive && tigerSightActive && journeyPath.length >= 2) {
      // Zoom out to fit full journey path + stops
      let minLng = Infinity, maxLng = -Infinity, minLat = Infinity, maxLat = -Infinity
      for (const p of journeyPath) {
        if (p.lng < minLng) minLng = p.lng
        if (p.lng > maxLng) maxLng = p.lng
        if (p.lat < minLat) minLat = p.lat
        if (p.lat > maxLat) maxLat = p.lat
      }
      if (vehicleTrackingDetails?.stops) {
        for (const s of vehicleTrackingDetails.stops) {
          if (s.point?.lat && s.point?.lon) {
            if (s.point.lon < minLng) minLng = s.point.lon
            if (s.point.lon > maxLng) maxLng = s.point.lon
            if (s.point.lat < minLat) minLat = s.point.lat
            if (s.point.lat > maxLat) maxLat = s.point.lat
          }
        }
      }
      try {
        const vp = new WebMercatorViewport({ width: window.innerWidth, height: window.innerHeight })
        const { longitude, latitude, zoom } = vp.fitBounds(
          [[minLng, minLat], [maxLng, maxLat]],
          { padding: 100 }
        )
        setViewState(prev => ({
          ...prev,
          longitude,
          latitude,
          zoom: Math.min(zoom, 12),
          pitch: 0,
          bearing: 0,
          transitionDuration: 1500,
          transitionInterpolator: new FlyToInterpolator(),
        } as any))
      } catch { /* fitBounds can fail */ }
    }

    if (wasActive && !tigerSightActive && selectedVehicleId) {
      // Zoom back to vehicle position
      const vehicle = liveVehicles.find(v => v.journeyId === selectedVehicleId)
      if (vehicle) {
        setViewState(prev => ({
          ...prev,
          longitude: vehicle.longitude,
          latitude: vehicle.latitude,
          zoom: 8,
          pitch: 0,
          bearing: 0,
          transitionDuration: 1200,
          transitionInterpolator: new FlyToInterpolator(),
        } as any))
      }
    }
  }, [tigerSightActive, selectedVehicleId, liveVehicles, journeyPath, vehicleTrackingDetails])

  // Auto-cycle hoveredAlertId through alerts during TigerSight analysis
  useEffect(() => {
    if (!tigerSightActive || journeyAlerts.length === 0) return
    let idx = 0
    const iv = setInterval(() => {
      onAlertHover?.(journeyAlerts[idx % journeyAlerts.length].alert_id)
      idx++
    }, 1200)
    // Set the first one immediately
    onAlertHover?.(journeyAlerts[0].alert_id)
    return () => { clearInterval(iv); onAlertHover?.(null) }
  }, [tigerSightActive, journeyAlerts])

  useEffect(() => {
    try {
      const canvas = document.createElement('canvas')
      const gl = canvas.getContext('webgl2') || canvas.getContext('webgl')
      if (gl) setWebglReady(true)
    } catch { /* noop */ }
  }, [])

  const [routeCompleted, setRouteCompleted] = useState<[number, number][] | null>(null)
  const [routeRemaining, setRouteRemaining] = useState<[number, number][] | null>(null)
  const [routePlanned, setRoutePlanned] = useState<[number, number][] | null>(null)
  const [isDeviation, setIsDeviation] = useState(false)
  const osrmCacheRef = useRef(new Map<string, [number, number][]>())

  // ── OSRM planned route through ALL stops when a vehicle is selected ──
  const [osrmPlannedRoute, setOsrmPlannedRoute] = useState<[number, number][] | null>(null)
  useEffect(() => {
    if (!selectedVehicleId || !vehicleTrackingDetails) {
      setOsrmPlannedRoute(null)
      return
    }
    // Use ALL planned stops (origin → via1 → via2 → ... → destination)
    const allStops = vehicleTrackingDetails.plannedRoute.filter(p => p.lat && p.lon)
    if (allStops.length < 2) { setOsrmPlannedRoute(null); return }

    const cache = osrmCacheRef.current
    const key = allStops.map(s => `${s.lon.toFixed(3)},${s.lat.toFixed(3)}`).join('|')
    const hit = cache.get(key)
    if (hit) { setOsrmPlannedRoute(hit); return }

    let cancelled = false
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 10000)

    // Build OSRM coords string with all stops as waypoints
    const coords = allStops.map(s => `${s.lon},${s.lat}`).join(';')
    fetch(
      `https://router.project-osrm.org/route/v1/driving/${coords}?overview=full&geometries=geojson&steps=true`,
      { signal: controller.signal },
    )
      .then(r => r.json())
      .then(data => {
        clearTimeout(timeout)
        if (!cancelled && data.code === 'Ok' && data.routes?.[0]) {
          // Use step-level geometry for full road detail
          const route = data.routes[0]
          const allCoords: [number, number][] = []
          if (route.legs) {
            for (const leg of route.legs) {
              for (const step of leg.steps ?? []) {
                const geom: [number, number][] = step.geometry?.coordinates ?? []
                if (geom.length === 0) continue
                if (allCoords.length > 0) {
                  const last = allCoords[allCoords.length - 1]
                  const startIdx = (geom[0][0] === last[0] && geom[0][1] === last[1]) ? 1 : 0
                  for (let i = startIdx; i < geom.length; i++) allCoords.push(geom[i])
                } else {
                  allCoords.push(...geom)
                }
              }
            }
          }
          // Fallback to overview geometry
          const coords = allCoords.length > 0
            ? allCoords
            : (route.geometry?.coordinates as [number, number][] ?? [])
          if (coords.length > 0) {
            cache.set(key, coords)
            setOsrmPlannedRoute(coords)
          }
        }
      })
      .catch(() => { /* timeout / abort */ })

    return () => { cancelled = true; controller.abort(); clearTimeout(timeout) }
  }, [selectedVehicleId, vehicleTrackingDetails])

  // ── Alert visualization memos ──
  const stoppageAlerts = useMemo(() =>
    journeyAlerts.filter(a => a.alert_name === 'long_stoppage' && a.alert_start_position),
    [journeyAlerts]
  )

  // Pulse animation at ~10fps — used for critical exception glow + selected vehicle indicator
  useEffect(() => {
    const critCount = exceptions.filter(e => e.severity === 'critical').length
    const needsPulse = critCount > 0 || !!selectedVehicleId || stoppageAlerts.length > 0
    if (!needsPulse) return

    let active = true
    let lastTickTime = 0
    const animate = (time: number) => {
      if (!active) return
      const dt = lastPulseTimeRef.current ? (time - lastPulseTimeRef.current) / 1000 : 0.016
      lastPulseTimeRef.current = time
      // Smooth continuous ref update (~2 rad/s, full cycle ~3.14s)
      pulseRef.current = (pulseRef.current + dt * 2) % (Math.PI * 2)
      // Throttle React re-renders to ~30fps for performance
      if (time - lastTickTime > 33) {
        lastTickTime = time
        setPulseTick(t => t + 1)
      }
      rafIdRef.current = requestAnimationFrame(animate)
    }
    rafIdRef.current = requestAnimationFrame(animate)
    return () => { active = false; cancelAnimationFrame(rafIdRef.current); lastPulseTimeRef.current = 0 }
  }, [exceptions, selectedVehicleId, stoppageAlerts.length])

  // Transform detention exceptions → DetentionEvent[] for hex layers (EP.md TASK 5)
  const detentionEvents = useMemo<DetentionEvent[]>(() => {
    return exceptions
      .filter(e => e.category === 'detention')
      .map(e => ({
        locationLng: e.position[0],
        locationLat: e.position[1],
        detentionHours: Math.round(e.durationMins / 60),
        detentionType: 'origin' as const,
      }))
  }, [exceptions])

  /**
   * During replay: compute which alerts have been "triggered" (the truck has passed the alert location).
   * An alert is triggered when the replay's interpolated timestamp >= alert_start_time.
   * Once triggered, it stays visible until replay ends.
   * Each item includes a displayPos for tooltip placement (derived from alert_start_position
   * or from the path point closest to the alert start time for route deviations).
   */
  const triggeredReplayAlerts = useMemo<(JourneyAlert & { displayPos: { lon: number; lat: number } })[]>(() => {
    if (!isReplaying || journeyPath.length < 2 || journeyAlerts.length === 0) return []
    if (replayVehicleProgress <= 0) return [] // no alerts during path tracing phase
    const normalizeTs = (ts: number) => ts < 1e12 ? ts * 1000 : ts

    // Interpolate along path to get current segment, then estimate current timestamp
    const interp = interpolateAlongPath(journeyPath, effectiveVehicleProgress)
    const idx = interp.segmentIndex
    const p0 = journeyPath[idx]
    const p1 = journeyPath[Math.min(idx + 1, journeyPath.length - 1)]
    const ts0 = normalizeTs(p0.timestamp)
    const ts1 = normalizeTs(p1.timestamp)
    const segLen = Math.sqrt((p1.lat - p0.lat) ** 2 + (p1.lng - p0.lng) ** 2)
    const distFromP0 = Math.sqrt((interp.lat - p0.lat) ** 2 + (interp.lng - p0.lng) ** 2)
    const segFrac = segLen > 0 ? Math.min(1, distFromP0 / segLen) : 0
    const currentTs = ts0 + (ts1 - ts0) * segFrac

    return journeyAlerts
      .filter(a => {
        if (!a.alert_start_time) return false
        const alertTs = new Date(a.alert_start_time).getTime()
        return currentTs >= alertTs
      })
      .map(a => {
        // Use explicit position if available
        if (a.alert_start_position) {
          return { ...a, displayPos: a.alert_start_position }
        }
        // For route deviations without position: find the path point closest to alert_start_time
        const alertTs = new Date(a.alert_start_time!).getTime()
        let bestPt = journeyPath[0]
        let bestDiff = Infinity
        for (const pt of journeyPath) {
          const diff = Math.abs(normalizeTs(pt.timestamp) - alertTs)
          if (diff < bestDiff) { bestDiff = diff; bestPt = pt }
        }
        return { ...a, displayPos: { lon: bestPt.lng, lat: bestPt.lat } }
      })
  }, [isReplaying, replayVehicleProgress, effectiveVehicleProgress, journeyPath, journeyAlerts])

  /**
   * During replay: compute which stops the vehicle has reached.
   * A stop is "reached" when the replay timestamp >= stop gate_in time,
   * or when the vehicle is close enough to the stop point.
   */
  const triggeredReplayStops = useMemo<Set<number>>(() => {
    if (!isReplaying || !vehicleTrackingDetails || journeyPath.length < 2) return new Set()
    if (replayVehicleProgress <= 0) return new Set()
    const normalizeTs = (ts: number) => ts < 1e12 ? ts * 1000 : ts

    const interp = interpolateAlongPath(journeyPath, effectiveVehicleProgress)
    const idx = interp.segmentIndex
    const p0 = journeyPath[idx]
    const p1 = journeyPath[Math.min(idx + 1, journeyPath.length - 1)]
    const ts0 = normalizeTs(p0.timestamp)
    const ts1 = normalizeTs(p1.timestamp)
    const segLen = Math.sqrt((p1.lat - p0.lat) ** 2 + (p1.lng - p0.lng) ** 2)
    const distFromP0 = Math.sqrt((interp.lat - p0.lat) ** 2 + (interp.lng - p0.lng) ** 2)
    const segFrac = segLen > 0 ? Math.min(1, distFromP0 / segLen) : 0
    const currentTs = ts0 + (ts1 - ts0) * segFrac

    const reached = new Set<number>()
    vehicleTrackingDetails.stops.forEach((stop, i) => {
      // Check by gate_in time
      if (stop.gate_in) {
        const gateTs = new Date(stop.gate_in).getTime()
        if (currentTs >= gateTs) { reached.add(i); return }
      }
      // Check by proximity — if vehicle is within ~0.01 degrees (~1km) of the stop
      if (stop.point && stop.point.lat !== 0 && stop.point.lon !== 0) {
        const dlat = interp.lat - stop.point.lat
        const dlng = interp.lng - stop.point.lon
        if (Math.sqrt(dlat * dlat + dlng * dlng) < 0.015) { reached.add(i); return }
      }
      // Origin is always shown once vehicle starts moving
      if (stop.journey_stop_type === 'origin' && replayVehicleProgress > 0) reached.add(i)
    })
    return reached
  }, [isReplaying, replayVehicleProgress, effectiveVehicleProgress, journeyPath, vehicleTrackingDetails])

  /** Split the traveled path into green (normal) and red (deviation) segments */
  const pathSegments = useMemo(() => {
    if (!journeyPath.length || !journeyAlerts.length) return null
    const deviationAlerts = journeyAlerts.filter(a =>
      a.alert_name === 'route_deviation' && a.alert_start_time
    )
    if (deviationAlerts.length === 0) return null

    // Build time ranges for deviations
    const ranges = deviationAlerts.map(a => {
      const start = new Date(a.alert_start_time!).getTime()
      const end = start + (a.alert_duration || 0) * 60000
      return { start, end, alertId: a.alert_id }
    })

    // Normalize timestamps — detect seconds vs ms
    const normalizeTs = (ts: number) => ts < 1e12 ? ts * 1000 : ts

    type Segment = { coords: [number, number][]; color: [number, number, number, number]; alertId: string | null }
    const segments: Segment[] = []
    let currentAlertId: string | null = null

    for (let i = 0; i < journeyPath.length; i++) {
      const p = journeyPath[i]
      const ts = normalizeTs(p.timestamp)
      const matchedRange = ranges.find(r => ts >= r.start && ts <= r.end)
      const alertId = matchedRange?.alertId ?? null

      if (i === 0 || alertId !== currentAlertId) {
        // Start a new segment; overlap boundary point for visual continuity
        const isDeviation = alertId !== null
        const isHovered = alertId != null && alertId === hoveredAlertId
        const color: [number, number, number, number] = isDeviation
          ? (isHovered ? [255, 60, 60, 255] : [239, 68, 68, 220])
          : [56, 148, 255, 220]

        // Overlap: add the previous point to the new segment for continuity
        if (i > 0 && segments.length > 0) {
          const prevPoint: [number, number] = [journeyPath[i - 1].lng, journeyPath[i - 1].lat]
          segments.push({ coords: [prevPoint], color, alertId })
        } else {
          segments.push({ coords: [], color, alertId })
        }
        currentAlertId = alertId
      }
      segments[segments.length - 1].coords.push([p.lng, p.lat])
    }

    return segments.filter(s => s.coords.length >= 2)
  }, [journeyPath, journeyAlerts, hoveredAlertId])

  // Show generated path instantly, then upgrade to OSRM when available
  useEffect(() => {
    if (!selectedExceptionId) {
      setRouteCompleted(null)
      setRouteRemaining(null)
      setRoutePlanned(null)
      setIsDeviation(false)
      return
    }

    const exc = exceptions.find(e => e.id === selectedExceptionId)
    if (!exc) {
      setRouteCompleted(null)
      setRouteRemaining(null)
      setRoutePlanned(null)
      setIsDeviation(false)
      return
    }

    const vehicle = exc.position
    const origin: [number, number] = exc.originPosition || [vehicle[0] - 3 - Math.random() * 2, vehicle[1] - 2 - Math.random() * 2]
    const dest: [number, number] = exc.destinationPosition || [vehicle[0] + 3 + Math.random() * 2, vehicle[1] + 2 + Math.random() * 2]
    const deviation = exc.category === 'route_deviations' || exc.category === 'diversions'
    setIsDeviation(deviation)

    // Phase 1: instant generated paths
    if (deviation) {
      setRoutePlanned(generateRoadPath(origin, dest))
      setRouteCompleted(generateRoadPath(origin, vehicle, -1))
      setRouteRemaining(null)
    } else {
      setRoutePlanned(null)
      setRouteCompleted(generateRoadPath(origin, vehicle))
      setRouteRemaining(generateRoadPath(vehicle, dest))
    }

    // Phase 2: async OSRM upgrade
    const abortCtrl = new AbortController()
    const cache = osrmCacheRef.current

    const fetchOsrm = async (from: [number, number], to: [number, number]): Promise<[number, number][] | null> => {
      const key = `${from[0].toFixed(3)},${from[1].toFixed(3)}-${to[0].toFixed(3)},${to[1].toFixed(3)}`
      const hit = cache.get(key)
      if (hit) return hit
      try {
        const timer = setTimeout(() => abortCtrl.abort(), 6000)
        const res = await fetch(
          `https://router.project-osrm.org/route/v1/driving/${from[0]},${from[1]};${to[0]},${to[1]}?overview=full&geometries=geojson`,
          { signal: abortCtrl.signal },
        )
        clearTimeout(timer)
        const data = await res.json()
        if (data.code === 'Ok' && data.routes?.[0]?.geometry?.coordinates) {
          const coords = data.routes[0].geometry.coordinates as [number, number][]
          cache.set(key, coords)
          return coords
        }
      } catch { /* timeout / abort / network error */ }
      return null
    }

    ;(async () => {
      try {
        if (deviation) {
          const [osrmPlanned, osrmDeviated] = await Promise.all([
            fetchOsrm(origin, dest),
            fetchOsrm(origin, vehicle),
          ])
          if (!abortCtrl.signal.aborted) {
            if (osrmPlanned) setRoutePlanned(osrmPlanned)
            if (osrmDeviated) setRouteCompleted(osrmDeviated)
          }
        } else {
          const [osrmDone, osrmLeft] = await Promise.all([
            fetchOsrm(origin, vehicle),
            fetchOsrm(vehicle, dest),
          ])
          if (!abortCtrl.signal.aborted) {
            if (osrmDone) setRouteCompleted(osrmDone)
            if (osrmLeft) setRouteRemaining(osrmLeft)
          }
        }
      } catch { /* aborted */ }
    })()

    return () => { abortCtrl.abort() }
  }, [selectedExceptionId, exceptions])

  const hasSelection = !!(selectedExceptionId || selectedVehicleId)

  const layers = useMemo(() => {
    const result: any[] = []

    const isVehiclesView = viewMode === 'vehicles'
    const isExceptionsView = viewMode === 'exceptions'

    // ── VEHICLES VIEW: only show vehicle locations ──
    // (vehicle ScenegraphLayer is added further below)

    // ── EXCEPTIONS VIEW: use real vehicle locations filtered by alerts ──
    if (isExceptionsView) {
      // Filter live vehicles by active category alert
      const alertVehicles = filterVehiclesByAlert(liveVehicles, activeCategoryFilter)

      if (!hasSelection && alertVehicles.length > 0) {
        // Category-specific aggregate layer (only one at a time)
        if (activeCategoryFilter === 'long_stoppages') {
          // Scatter plot for long stoppages
          result.push(
            new ScatterplotLayer<LiveVehicleLocation>({
              id: 'exception-long-stoppages',
              data: alertVehicles,
              getPosition: (d) => [d.longitude, d.latitude] as [number, number],
              getFillColor: [ALERT_COLORS.ICON[0], ALERT_COLORS.ICON[1], ALERT_COLORS.ICON[2]] as [number, number, number],
              getRadius: 8,
              radiusMinPixels: 4,
              radiusMaxPixels: 14,
              pickable: true,
            })
          )
        } else if (activeCategoryFilter === 'detention' || activeCategoryFilter === 'diversions') {
          // Hexbin for detention and diversions
          result.push(
            new HexagonLayer<LiveVehicleLocation>({
              id: 'exception-hexbin',
              data: alertVehicles,
              getPosition: (d) => [d.longitude, d.latitude] as [number, number],
              radius: 25000,
              extruded: false,
              elevationScale: 0,
              colorRange: HEATMAP_RANGES.EXCEPTIONS as unknown as [number, number, number][],
              pickable: true,
            })
          )
        }
        // route_deviations + reporting_delays: scatter only (no aggregate layer)

        // Scatter dots for vehicles with matching alerts
        // At-risk (stopped/has alerts) and delayed (slaStatus DELAYED) vehicles are red, rest are blue
        result.push(
          new ScatterplotLayer<LiveVehicleLocation>({
            id: 'exception-alert-vehicles',
            data: alertVehicles,
            getPosition: (d) => [d.longitude, d.latitude] as [number, number],
            getRadius: 200,
            getFillColor: (d) => {
              const isDelayed = d.slaStatus === 'DELAYED'
              const isAtRisk = d.speed === 0 || (d.alerts && d.alerts.length > 0)
              if (isDelayed || isAtRisk) return [209, 26, 26, 220] as [number, number, number, number]  // red
              return [0, 109, 211, 200] as [number, number, number, number]  // blue
            },
            getLineColor: (d) => {
              const isDelayed = d.slaStatus === 'DELAYED'
              const isAtRisk = d.speed === 0 || (d.alerts && d.alerts.length > 0)
              if (isDelayed || isAtRisk) return [209, 26, 26, 80] as [number, number, number, number]
              return [0, 109, 211, 80] as [number, number, number, number]
            },
            lineWidthMinPixels: 1.5,
            stroked: true,
            pickable: true,
            radiusMinPixels: 5,
            radiusMaxPixels: 14,
            onClick: (info) => {
              if (info.object) onVehicleClick(info.object)
            },
            onHover: (info) => {
              if (info.object) {
                setVehicleTooltip({ x: info.x, y: info.y, item: info.object })
                setTooltip(null)
              } else {
                setVehicleTooltip(null)
              }
            },
          })
        )
      }
    }

    // ── VEHICLE SELECTED IN EXCEPTIONS VIEW: show route, stops, and current location ──
    if (isExceptionsView && selectedVehicleId && liveVehicles.length > 0) {
      const selVehicle = liveVehicles.filter(v => v.journeyId === selectedVehicleId)

      // Draw planned route (OSRM road path if available, else tracking API stops)
      const excPlannedPath = osrmPlannedRoute
        || (vehicleTrackingDetails && vehicleTrackingDetails.plannedRoute.length >= 2
          ? vehicleTrackingDetails.plannedRoute.map(p => [p.lon, p.lat] as [number, number])
          : null)

      if (excPlannedPath && excPlannedPath.length >= 2) {
        // During replay trace phase, progressively reveal the planned path
        const plannedPathToShow = isReplaying && replayTraceProgress < 1
          ? excPlannedPath.slice(0, Math.max(2, Math.ceil(excPlannedPath.length * replayTraceProgress)))
          : excPlannedPath
        result.push(new PathLayer({
          id: 'exc-route-glow',
          data: [{ path: plannedPathToShow }],
          getPath: (d: any) => d.path,
          getColor: [160, 165, 175, 15],
          getWidth: 12,
          widthMinPixels: 6, widthMaxPixels: 16,
          capRounded: true, jointRounded: true, pickable: false,
        }))
        result.push(new PathLayer({
          id: 'exc-route-line',
          data: [{ path: plannedPathToShow }],
          getPath: (d: any) => d.path,
          getColor: [160, 165, 175, 100],
          getWidth: 3,
          widthMinPixels: 2, widthMaxPixels: 5,
          capRounded: true, jointRounded: true,
          getDashArray: [8, 4],
          dashJustified: true,
          extensions: [new PathStyleExtension({ dash: true })],
          pickable: false,
        } as any))
      }

      if (vehicleTrackingDetails && vehicleTrackingDetails.plannedRoute.length >= 2) {
        const stopData = vehicleTrackingDetails.plannedRoute.map(p => ({
          position: [p.lon, p.lat] as [number, number],
          stopType: p.stopType,
          name: p.name,
          isAchieved: p.isAchieved,
        }))
        result.push(new ScatterplotLayer({
          id: 'exc-stops-glow',
          data: stopData,
          getPosition: (d) => d.position,
          getRadius: 400,
          getFillColor: (d) =>
            d.stopType === 'origin'
              ? [STOP_COLORS.ORIGIN[0], STOP_COLORS.ORIGIN[1], STOP_COLORS.ORIGIN[2], 25] as [number, number, number, number]
              : d.stopType === 'destination'
              ? [STOP_COLORS.DROP[0], STOP_COLORS.DROP[1], STOP_COLORS.DROP[2], 25] as [number, number, number, number]
              : [ROUTE_COLORS.FORWARD_PLANNED[0], ROUTE_COLORS.FORWARD_PLANNED[1], ROUTE_COLORS.FORWARD_PLANNED[2], 25] as [number, number, number, number],
          stroked: false, pickable: false,
          radiusMinPixels: 14, radiusMaxPixels: 28,
        }))
        result.push(new ScatterplotLayer({
          id: 'exc-stops',
          data: stopData,
          getPosition: (d) => d.position,
          getRadius: 180,
          getFillColor: (d) =>
            d.stopType === 'origin'
              ? [STOP_COLORS.ORIGIN[0], STOP_COLORS.ORIGIN[1], STOP_COLORS.ORIGIN[2], d.isAchieved ? 220 : 140] as [number, number, number, number]
              : d.stopType === 'destination'
              ? [STOP_COLORS.DROP[0], STOP_COLORS.DROP[1], STOP_COLORS.DROP[2], d.isAchieved ? 220 : 140] as [number, number, number, number]
              : [ROUTE_COLORS.FORWARD_PLANNED[0], ROUTE_COLORS.FORWARD_PLANNED[1], ROUTE_COLORS.FORWARD_PLANNED[2], d.isAchieved ? 220 : 140] as [number, number, number, number],
          getLineColor: [255, 255, 255, 180],
          lineWidthMinPixels: 2,
          stroked: true, pickable: false,
          radiusMinPixels: 5, radiusMaxPixels: 11,
        }))

        // Stop geofence circles
        const geofenceStops = vehicleTrackingDetails.stops
          .filter(s => s.primary_geofence && s.point && s.point.lat !== 0 && s.point.lon !== 0)
          .map(s => ({
            position: [s.point.lon, s.point.lat] as [number, number],
            radius: s.primary_geofence!.radius,
            stopType: s.journey_stop_type,
          }))
        if (geofenceStops.length > 0) {
          result.push(new ScatterplotLayer({
            id: 'exc-stop-geofences',
            data: geofenceStops,
            getPosition: (d) => d.position,
            getRadius: (d) => d.radius,
            getFillColor: (d) =>
              d.stopType === 'origin'
                ? [STOP_COLORS.ORIGIN[0], STOP_COLORS.ORIGIN[1], STOP_COLORS.ORIGIN[2], 10] as [number, number, number, number]
                : d.stopType === 'destination'
                ? [STOP_COLORS.DROP[0], STOP_COLORS.DROP[1], STOP_COLORS.DROP[2], 10] as [number, number, number, number]
                : [ROUTE_COLORS.FORWARD_PLANNED[0], ROUTE_COLORS.FORWARD_PLANNED[1], ROUTE_COLORS.FORWARD_PLANNED[2], 10] as [number, number, number, number],
            getLineColor: (d) =>
              d.stopType === 'origin'
                ? [STOP_COLORS.ORIGIN[0], STOP_COLORS.ORIGIN[1], STOP_COLORS.ORIGIN[2], 50] as [number, number, number, number]
                : d.stopType === 'destination'
                ? [STOP_COLORS.DROP[0], STOP_COLORS.DROP[1], STOP_COLORS.DROP[2], 50] as [number, number, number, number]
                : [ROUTE_COLORS.FORWARD_PLANNED[0], ROUTE_COLORS.FORWARD_PLANNED[1], ROUTE_COLORS.FORWARD_PLANNED[2], 50] as [number, number, number, number],
            lineWidthMinPixels: 1.5,
            stroked: true, filled: true, pickable: false,
            radiusUnits: 'meters' as const,
          } as any))
        }
      }

      // Draw actual traveled path from path API (solid line on top)
      if (journeyPath.length >= 2) {
        // During replay, only show the portion of the path up to the current replay position
        const replayInterp = isReplaying && replayVehicleProgress > 0 ? interpolateAlongPath(journeyPath, effectiveVehicleProgress) : null
        const pathSlice = isReplaying && replayInterp
          ? journeyPath.slice(0, replayInterp.segmentIndex + 2).map(p => [p.lng, p.lat] as [number, number])
          : isReplaying ? [] : journeyPath.map(p => [p.lng, p.lat] as [number, number])

        // If replaying, replace the last coord with the interpolated position
        if (isReplaying && replayInterp && pathSlice.length > 0) {
          pathSlice[pathSlice.length - 1] = [replayInterp.lng, replayInterp.lat]
        }

        // Use segmented path coloring when we have alert segments and not replaying
        if (pathSegments && pathSegments.length > 0 && !isReplaying) {
          pathSegments.forEach((seg, i) => {
            const isDeviation = seg.alertId !== null
            const isHovered = seg.alertId != null && seg.alertId === hoveredAlertId
            const glowColor: [number, number, number, number] = isDeviation
              ? [239, 68, 68, isHovered ? 50 : 30]
              : [56, 148, 255, 40]
            result.push(new PathLayer({
              id: `exc-seg-glow-${i}`,
              data: [{ path: seg.coords }],
              getPath: (d: any) => d.path,
              getColor: glowColor,
              getWidth: isHovered ? 18 : 14,
              widthMinPixels: 6, widthMaxPixels: isHovered ? 22 : 18,
              capRounded: true, jointRounded: true, pickable: false,
            }))
            result.push(new PathLayer({
              id: `exc-seg-line-${i}`,
              data: [{ path: seg.coords }],
              getPath: (d: any) => d.path,
              getColor: seg.color,
              getWidth: isHovered ? 6 : 4,
              widthMinPixels: 2, widthMaxPixels: isHovered ? 8 : 6,
              capRounded: true, jointRounded: true,
              pickable: isDeviation,
              onHover: isDeviation ? (info: any) => {
                if (info.object) {
                  onAlertHover?.(seg.alertId)
                  const matchedAlert = journeyAlerts.find(a => a.alert_id === seg.alertId)
                  if (matchedAlert) setAlertTooltip({ x: info.x, y: info.y, alert: matchedAlert, kind: matchedAlert.alert_name === 'transit_delay' ? 'transit_delay' : 'deviation' })
                } else {
                  onAlertHover?.(null)
                  setAlertTooltip(null)
                }
              } : undefined,
            }))
          })
        } else if (pathSlice.length >= 2) {
          // During replay with deviation alerts: show red segments inline
          const replaySegs = isReplaying && replayInterp
            ? segmentReplayPath(journeyPath, replayInterp.segmentIndex + 1, [replayInterp.lng, replayInterp.lat], journeyAlerts)
            : []

          if (replaySegs.length > 0) {
            replaySegs.forEach((seg, i) => {
              const isDev = seg.alertId !== null
              result.push(new PathLayer({
                id: `exc-rseg-glow-${i}`,
                data: [{ path: seg.coords }],
                getPath: (d: any) => d.path,
                getColor: isDev ? [239, 68, 68, 30] as [number, number, number, number] : [56, 148, 255, 40] as [number, number, number, number],
                getWidth: 14,
                widthMinPixels: 6, widthMaxPixels: 18,
                capRounded: true, jointRounded: true, pickable: false,
              }))
              result.push(new PathLayer({
                id: `exc-rseg-line-${i}`,
                data: [{ path: seg.coords }],
                getPath: (d: any) => d.path,
                getColor: seg.color,
                getWidth: 4,
                widthMinPixels: 2, widthMaxPixels: 6,
                capRounded: true, jointRounded: true, pickable: false,
              }))
            })
          } else {
            const traveledCoords = pathSlice
            result.push(new PathLayer({
              id: 'exc-traveled-glow',
              data: [{ path: traveledCoords }],
              getPath: (d: any) => d.path,
              getColor: [56, 148, 255, 40],
              getWidth: 14,
              widthMinPixels: 6, widthMaxPixels: 18,
              capRounded: true, jointRounded: true, pickable: false,
            }))
            result.push(new PathLayer({
              id: 'exc-traveled-line',
              data: [{ path: traveledCoords }],
              getPath: (d: any) => d.path,
              getColor: [56, 148, 255, 220],
              getWidth: 4,
              widthMinPixels: 2, widthMaxPixels: 6,
              capRounded: true, jointRounded: true, pickable: false,
            }))
          }
        }
      }

      // Long stoppage geofence circles
      if (stoppageAlerts.length > 0 && !isReplaying) {
        const pulse = Math.sin(pulseRef.current) * 0.5 + 0.5
        stoppageAlerts.forEach((sa, i) => {
          const pos = sa.alert_start_position!
          const isHovered = sa.alert_id === hoveredAlertId
          // TigerSight orange vs default red
          const geoR = tigerSightActive ? 254 : ALERT_COLORS.GEOFENCE[0]
          const geoG = tigerSightActive ? 142 : ALERT_COLORS.GEOFENCE[1]
          const geoB = tigerSightActive ? 17 : ALERT_COLORS.GEOFENCE[2]
          const lineR = tigerSightActive ? 254 : ALERT_COLORS.ICON[0]
          const lineG = tigerSightActive ? 142 : ALERT_COLORS.ICON[1]
          const lineB = tigerSightActive ? 17 : ALERT_COLORS.ICON[2]
          // Geofence ring
          result.push(new ScatterplotLayer({
            id: `exc-geofence-${i}`,
            data: [{ position: [pos.lon, pos.lat] as [number, number] }],
            getPosition: (d: any) => d.position,
            getRadius: 1000,
            getFillColor: [geoR, geoG, geoB, isHovered ? Math.round(25 + pulse * 20) : 12] as [number, number, number, number],
            getLineColor: [lineR, lineG, lineB, isHovered ? Math.round(140 + pulse * 60) : 80] as [number, number, number, number],
            lineWidthMinPixels: isHovered ? 2.5 : 1.5,
            stroked: true, filled: true, pickable: true,
            radiusMinPixels: 20, radiusMaxPixels: 60,
            updateTriggers: {
              getFillColor: [hoveredAlertId, _pulseTick],
              getLineColor: [hoveredAlertId, _pulseTick],
            },
            onHover: (info: any) => {
              if (info.object) {
                onAlertHover?.(sa.alert_id)
                setAlertTooltip({ x: info.x, y: info.y, alert: sa, kind: 'stoppage' })
              } else {
                onAlertHover?.(null)
                setAlertTooltip(null)
              }
            },
          }))
          // Center dot
          result.push(new ScatterplotLayer({
            id: `exc-geofence-dot-${i}`,
            data: [{ position: [pos.lon, pos.lat] as [number, number] }],
            getPosition: (d: any) => d.position,
            getRadius: 100,
            getFillColor: [ALERT_COLORS.ICON[0], ALERT_COLORS.ICON[1], ALERT_COLORS.ICON[2], 220] as [number, number, number, number],
            stroked: false, pickable: false,
            radiusMinPixels: 4, radiusMaxPixels: 8,
          }))
        })
      }

      // Replay alert markers — show triggered alerts at their locations during replay
      if (isReplaying && triggeredReplayAlerts.length > 0) {
        const pulse = Math.sin(pulseRef.current) * 0.5 + 0.5
        triggeredReplayAlerts.forEach((ra, i) => {
          const pos = ra.displayPos
          const isStoppage = ra.alert_name === 'long_stoppage'
          // Pulsing ring at alert location
          result.push(new ScatterplotLayer({
            id: `exc-replay-alert-ring-${i}`,
            data: [{ position: [pos.lon, pos.lat] as [number, number] }],
            getPosition: (d: any) => d.position,
            getRadius: isStoppage ? 800 + pulse * 400 : 500 + pulse * 300,
            getFillColor: [239, 68, 68, Math.round(15 + pulse * 20)] as [number, number, number, number],
            getLineColor: [239, 68, 68, Math.round(120 + pulse * 80)] as [number, number, number, number],
            lineWidthMinPixels: 2,
            stroked: true, filled: true, pickable: false,
            radiusMinPixels: 14 + Math.round(pulse * 8), radiusMaxPixels: 50,
          }))
          // Solid center dot
          result.push(new ScatterplotLayer({
            id: `exc-replay-alert-dot-${i}`,
            data: [{ position: [pos.lon, pos.lat] as [number, number] }],
            getPosition: (d: any) => d.position,
            getRadius: 120,
            getFillColor: [239, 68, 68, 240] as [number, number, number, number],
            getLineColor: [255, 255, 255, 200] as [number, number, number, number],
            lineWidthMinPixels: 1.5,
            stroked: true, pickable: false,
            radiusMinPixels: 5, radiusMaxPixels: 10,
          }))
          // Alert label near the marker
          result.push(new TextLayer({
            id: `exc-replay-alert-label-${i}`,
            data: [{ position: [pos.lon, pos.lat] as [number, number], text: isStoppage ? 'STOPPAGE' : ra.alert_name === 'transit_delay' ? 'DELAY' : 'DEVIATION' }],
            getPosition: (d: any) => d.position,
            getText: (d: any) => d.text,
            getSize: 10,
            getColor: [239, 68, 68, 220],
            getPixelOffset: [0, -24],
            fontFamily: 'system-ui, -apple-system, sans-serif',
            fontWeight: 700,
            outlineWidth: 3,
            outlineColor: [0, 0, 0, 220],
            getTextAnchor: 'middle',
            getAlignmentBaseline: 'bottom',
            pickable: false,
          } as any))
        })
      }

      // Current vehicle location — prominent pulsing cyan marker (uses live-lite GPS or replay position)
      // During replay trace phase (replayVehicleProgress=0), hide vehicle
      if (selVehicle.length > 0 && !(isReplaying && replayVehicleProgress <= 0)) {
        const replayPos = isReplaying && journeyPath.length >= 2 && replayVehicleProgress > 0
          ? interpolateAlongPath(journeyPath, effectiveVehicleProgress)
          : null

        const getPos = (d: LiveVehicleLocation): [number, number] =>
          replayPos ? [replayPos.lng, replayPos.lat] : [d.longitude, d.latitude]

        const pulse = Math.sin(pulseRef.current) * 0.5 + 0.5
        const hasActiveAlert = journeyAlerts.some(a => a.alert_status === 'IN_PROGRESS')
        const bc = hasActiveAlert ? BEACON_COLOR_ALERT : BEACON_COLOR
        // Vehicle marker — 3D truck or simple nav icon
        const excBearing = replayPos
          ? replayPos.bearing
          : (() => {
              const d = selVehicle[0]
              const plannedB = osrmPlannedRoute ? getRoadBearingFromCoords(osrmPlannedRoute, d.latitude, d.longitude) : null
              const traveledB = journeyPath.length >= 2 ? getRoadBearing(journeyPath, d.latitude, d.longitude) : null
              return plannedB ?? traveledB ?? d.bearing ?? 0
            })()
        if (use3dTruck) {
          result.push(
            new ScenegraphLayer<LiveVehicleLocation>({
              id: 'exc-selected-vehicle-3d',
              data: selVehicle,
              scenegraph: TRUCK_MODEL_URL,
              getPosition: (d) => replayPos ? [replayPos.lng, replayPos.lat, 0] : [d.longitude, d.latitude, 0],
              getOrientation: replayPos
                ? () => [0, 270 - replayPos.bearing, 90] as [number, number, number]
                : (d: LiveVehicleLocation) => {
                    const plannedBearing = osrmPlannedRoute ? getRoadBearingFromCoords(osrmPlannedRoute, d.latitude, d.longitude) : null
                    const traveledBearing = journeyPath.length >= 2 ? getRoadBearing(journeyPath, d.latitude, d.longitude) : null
                    const b = plannedBearing ?? traveledBearing ?? d.bearing ?? 0
                    return [0, 270 - b, 90] as [number, number, number]
                  },
              getColor: VEHICLE_NATURAL_COLOR,
              sizeScale: 5,
              sizeMinPixels: 5,
              sizeMaxPixels: 20,
              pickable: !isReplaying,
              _lighting: 'pbr',
              onClick: (info) => {
                if (info.object && !isReplaying) {
                  setViewState(prev => ({
                    ...prev,
                    longitude: info.object!.longitude,
                    latitude: info.object!.latitude,
                    zoom: 15,
                    transitionDuration: 2000,
                    transitionInterpolator: new FlyToInterpolator(),
                  } as any))
                }
              },
            }),
          )
        } else {
          // Simple nav icon: colored dot + rotated arrow
          result.push(
            new ScatterplotLayer<LiveVehicleLocation>({
              id: 'exc-selected-vehicle-dot',
              data: selVehicle,
              getPosition: getPos,
              getRadius: 350,
              getFillColor: [56, 189, 248, 220],
              getLineColor: [255, 255, 255, 200],
              lineWidthMinPixels: 2,
              stroked: true, filled: true,
              radiusMinPixels: 8, radiusMaxPixels: 16,
              pickable: !isReplaying,
              onClick: (info) => {
                if (info.object && !isReplaying) {
                  setViewState(prev => ({
                    ...prev,
                    longitude: info.object!.longitude,
                    latitude: info.object!.latitude,
                    zoom: 15,
                    transitionDuration: 2000,
                    transitionInterpolator: new FlyToInterpolator(),
                  } as any))
                }
              },
            }),
            new TextLayer<LiveVehicleLocation>({
              id: 'exc-selected-vehicle-arrow',
              data: selVehicle,
              getPosition: getPos,
              getText: () => '▲',
              getSize: 16,
              getColor: [255, 255, 255, 255],
              getAngle: -excBearing,
              getPixelOffset: [0, 0],
              fontFamily: 'system-ui, -apple-system, sans-serif',
              fontWeight: 900,
              getTextAnchor: 'middle',
              getAlignmentBaseline: 'center',
              pickable: false,
            } as any),
          )
        }
        result.push(
          new TextLayer<LiveVehicleLocation>({
            id: 'exc-selected-vehicle-label',
            data: selVehicle,
            getPosition: (d: LiveVehicleLocation) => replayPos ? [replayPos.lng, replayPos.lat] : [d.longitude, d.latitude],
            getText: () => isReplaying ? 'REPLAY' : 'LIVE',
            getSize: 11,
            getColor: isReplaying ? [167, 139, 250, 220] : hasActiveAlert ? [239, 68, 68, 220] : [56, 189, 248, 220],
            getPixelOffset: [0, 28],
            fontFamily: 'system-ui, -apple-system, sans-serif',
            fontWeight: 700,
            outlineWidth: 3,
            outlineColor: [0, 0, 0, 200],
            getTextAnchor: 'middle',
            getAlignmentBaseline: 'top',
            pickable: false,
          } as any),
        )
        // Beacon blinker — rendered AFTER truck so it appears on top
        result.push(
          new ScatterplotLayer<LiveVehicleLocation>({
            id: 'exc-beacon-outer',
            data: selVehicle,
            getPosition: getPos,
            getRadius: 600 + pulse * 800,
            getFillColor: [bc[0], bc[1], bc[2], Math.round(4 + (1 - pulse) * 16)],
            getLineColor: [bc[0], bc[1], bc[2], Math.round((1 - pulse) * 80)],
            lineWidthMinPixels: 1.5,
            stroked: true, filled: true, pickable: false,
            radiusMinPixels: 18 + Math.round(pulse * 20), radiusMaxPixels: 60,
          }),
          new ScatterplotLayer<LiveVehicleLocation>({
            id: 'exc-beacon-inner',
            data: selVehicle,
            getPosition: getPos,
            getRadius: 200 + pulse * 200,
            getFillColor: [bc[0], bc[1], bc[2], Math.round(15 + (1 - pulse) * 25)],
            getLineColor: [bc[0], bc[1], bc[2], Math.round(60 + (1 - pulse) * 140)],
            lineWidthMinPixels: 2,
            stroked: true, filled: true, pickable: false,
            radiusMinPixels: 8 + Math.round(pulse * 6), radiusMaxPixels: 24,
          }),
          new ScatterplotLayer<LiveVehicleLocation>({
            id: 'exc-beacon-dot',
            data: selVehicle,
            getPosition: getPos,
            getRadius: 80,
            getFillColor: [bc[0], bc[1], bc[2], 220],
            getLineColor: [255, 255, 255, 200],
            lineWidthMinPixels: 1.5,
            stroked: true, filled: true, pickable: false,
            radiusMinPixels: 4, radiusMaxPixels: 8,
          }),
        )
      }

      // Stop labels removed — replaced by HTML floating tooltips below
    }

    // Live vehicle layers — only shown in vehicles view, hidden when a single vehicle is focused
    if (isVehiclesView && showVehicles && liveVehicles.length > 0 && !hasSelection) {
      // ScatterplotLayer dots — color by transit status
      result.push(
        new ScatterplotLayer<LiveVehicleLocation>({
          id: 'live-vehicles-dots',
          data: liveVehicles,
          getPosition: (d) => [d.longitude, d.latitude],
          getRadius: 300,
          radiusMinPixels: 4,
          radiusMaxPixels: 10,
          getFillColor: (d) => getVehicleColorByStatus(d),
          getLineColor: [255, 255, 255, 120],
          lineWidthMinPixels: 1,
          stroked: true,
          filled: true,
          pickable: true,
          onClick: (info) => {
            if (info.object) onVehicleClick(info.object)
          },
          onHover: (info) => {
            if (info.object) {
              setVehicleTooltip({ x: info.x, y: info.y, item: info.object })
              setTooltip(null)
            } else {
              setVehicleTooltip(null)
            }
          },
        })
      )
    }

    // Selected vehicle — route, stops, traveled path, and highlighted 3D truck
    if (isVehiclesView && selectedVehicleId && liveVehicles.length > 0) {
      const selVehicle = liveVehicles.filter(v => v.journeyId === selectedVehicleId)

      // Draw planned route (OSRM road path if available, else tracking API stops)
      const vehPlannedPath = osrmPlannedRoute
        || (vehicleTrackingDetails && vehicleTrackingDetails.plannedRoute.length >= 2
          ? vehicleTrackingDetails.plannedRoute.map(p => [p.lon, p.lat] as [number, number])
          : null)

      if (vehPlannedPath && vehPlannedPath.length >= 2) {
        // During replay trace phase, progressively reveal the planned path
        const vehPlannedToShow = isReplaying && replayTraceProgress < 1
          ? vehPlannedPath.slice(0, Math.max(2, Math.ceil(vehPlannedPath.length * replayTraceProgress)))
          : vehPlannedPath
        // Route glow (grey)
        result.push(new PathLayer({
          id: 'vehicle-route-glow',
          data: [{ path: vehPlannedToShow }],
          getPath: (d: any) => d.path,
          getColor: [160, 165, 175, 15],
          getWidth: 12,
          widthMinPixels: 6,
          widthMaxPixels: 16,
          capRounded: true, jointRounded: true, pickable: false,
        }))
        // Route line (grey dashed)
        result.push(new PathLayer({
          id: 'vehicle-route-line',
          data: [{ path: vehPlannedToShow }],
          getPath: (d: any) => d.path,
          getColor: [160, 165, 175, 100],
          getWidth: 3,
          widthMinPixels: 2,
          widthMaxPixels: 5,
          capRounded: true, jointRounded: true,
          getDashArray: [8, 4],
          dashJustified: true,
          extensions: [new PathStyleExtension({ dash: true })],
          pickable: false,
        } as any))
      }

      if (vehicleTrackingDetails && vehicleTrackingDetails.plannedRoute.length >= 2) {
        // Stop markers from tracking API
        const stopData = vehicleTrackingDetails.plannedRoute.map(p => ({
          position: [p.lon, p.lat] as [number, number],
          stopType: p.stopType,
          name: p.name,
          isAchieved: p.isAchieved,
        }))

        // Stop marker glows
        result.push(new ScatterplotLayer({
          id: 'vehicle-stops-glow',
          data: stopData,
          getPosition: (d) => d.position,
          getRadius: 400,
          getFillColor: (d) =>
            d.stopType === 'origin'
              ? [STOP_COLORS.ORIGIN[0], STOP_COLORS.ORIGIN[1], STOP_COLORS.ORIGIN[2], 25] as [number, number, number, number]
              : d.stopType === 'destination'
              ? [STOP_COLORS.DROP[0], STOP_COLORS.DROP[1], STOP_COLORS.DROP[2], 25] as [number, number, number, number]
              : [ROUTE_COLORS.FORWARD_PLANNED[0], ROUTE_COLORS.FORWARD_PLANNED[1], ROUTE_COLORS.FORWARD_PLANNED[2], 25] as [number, number, number, number],
          stroked: false, pickable: false,
          radiusMinPixels: 14, radiusMaxPixels: 28,
        }))

        // Stop marker dots
        result.push(new ScatterplotLayer({
          id: 'vehicle-stops',
          data: stopData,
          getPosition: (d) => d.position,
          getRadius: 180,
          getFillColor: (d) =>
            d.stopType === 'origin'
              ? [STOP_COLORS.ORIGIN[0], STOP_COLORS.ORIGIN[1], STOP_COLORS.ORIGIN[2], d.isAchieved ? 220 : 140] as [number, number, number, number]
              : d.stopType === 'destination'
              ? [STOP_COLORS.DROP[0], STOP_COLORS.DROP[1], STOP_COLORS.DROP[2], d.isAchieved ? 220 : 140] as [number, number, number, number]
              : [ROUTE_COLORS.FORWARD_PLANNED[0], ROUTE_COLORS.FORWARD_PLANNED[1], ROUTE_COLORS.FORWARD_PLANNED[2], d.isAchieved ? 220 : 140] as [number, number, number, number],
          getLineColor: [255, 255, 255, 180],
          lineWidthMinPixels: 2,
          stroked: true, pickable: false,
          radiusMinPixels: 5, radiusMaxPixels: 11,
        }))

        // Stop geofence circles
        const vGeofenceStops = vehicleTrackingDetails.stops
          .filter(s => s.primary_geofence && s.point && s.point.lat !== 0 && s.point.lon !== 0)
          .map(s => ({
            position: [s.point.lon, s.point.lat] as [number, number],
            radius: s.primary_geofence!.radius,
            stopType: s.journey_stop_type,
          }))
        if (vGeofenceStops.length > 0) {
          result.push(new ScatterplotLayer({
            id: 'vehicle-stop-geofences',
            data: vGeofenceStops,
            getPosition: (d) => d.position,
            getRadius: (d) => d.radius,
            getFillColor: (d) =>
              d.stopType === 'origin'
                ? [STOP_COLORS.ORIGIN[0], STOP_COLORS.ORIGIN[1], STOP_COLORS.ORIGIN[2], 10] as [number, number, number, number]
                : d.stopType === 'destination'
                ? [STOP_COLORS.DROP[0], STOP_COLORS.DROP[1], STOP_COLORS.DROP[2], 10] as [number, number, number, number]
                : [ROUTE_COLORS.FORWARD_PLANNED[0], ROUTE_COLORS.FORWARD_PLANNED[1], ROUTE_COLORS.FORWARD_PLANNED[2], 10] as [number, number, number, number],
            getLineColor: (d) =>
              d.stopType === 'origin'
                ? [STOP_COLORS.ORIGIN[0], STOP_COLORS.ORIGIN[1], STOP_COLORS.ORIGIN[2], 50] as [number, number, number, number]
                : d.stopType === 'destination'
                ? [STOP_COLORS.DROP[0], STOP_COLORS.DROP[1], STOP_COLORS.DROP[2], 50] as [number, number, number, number]
                : [ROUTE_COLORS.FORWARD_PLANNED[0], ROUTE_COLORS.FORWARD_PLANNED[1], ROUTE_COLORS.FORWARD_PLANNED[2], 50] as [number, number, number, number],
            lineWidthMinPixels: 1.5,
            stroked: true, filled: true, pickable: false,
            radiusUnits: 'meters' as const,
          } as any))
        }
      }

      // Draw actual traveled path from path API (solid blue line on top)
      if (journeyPath.length >= 2) {
        // During replay, only show the portion of the path up to the current replay position
        const replayInterp = isReplaying && replayVehicleProgress > 0 ? interpolateAlongPath(journeyPath, effectiveVehicleProgress) : null
        const pathSlice = isReplaying && replayInterp
          ? journeyPath.slice(0, replayInterp.segmentIndex + 2).map(p => [p.lng, p.lat] as [number, number])
          : isReplaying ? [] : journeyPath.map(p => [p.lng, p.lat] as [number, number])

        // If replaying, replace the last coord with the interpolated position
        if (isReplaying && replayInterp && pathSlice.length > 0) {
          pathSlice[pathSlice.length - 1] = [replayInterp.lng, replayInterp.lat]
        }

        // Use segmented path coloring when we have alert segments and not replaying
        if (pathSegments && pathSegments.length > 0 && !isReplaying) {
          pathSegments.forEach((seg, i) => {
            const isDeviation = seg.alertId !== null
            const isHovered = seg.alertId != null && seg.alertId === hoveredAlertId
            const glowColor: [number, number, number, number] = isDeviation
              ? [239, 68, 68, isHovered ? 50 : 30]
              : [56, 148, 255, 40]
            result.push(new PathLayer({
              id: `veh-seg-glow-${i}`,
              data: [{ path: seg.coords }],
              getPath: (d: any) => d.path,
              getColor: glowColor,
              getWidth: isHovered ? 18 : 14,
              widthMinPixels: 6, widthMaxPixels: isHovered ? 22 : 18,
              capRounded: true, jointRounded: true, pickable: false,
            }))
            result.push(new PathLayer({
              id: `veh-seg-line-${i}`,
              data: [{ path: seg.coords }],
              getPath: (d: any) => d.path,
              getColor: seg.color,
              getWidth: isHovered ? 6 : 4,
              widthMinPixels: 2, widthMaxPixels: isHovered ? 8 : 6,
              capRounded: true, jointRounded: true,
              pickable: isDeviation,
              onHover: isDeviation ? (info: any) => {
                if (info.object) {
                  onAlertHover?.(seg.alertId)
                  const matchedAlert = journeyAlerts.find(a => a.alert_id === seg.alertId)
                  if (matchedAlert) setAlertTooltip({ x: info.x, y: info.y, alert: matchedAlert, kind: matchedAlert.alert_name === 'transit_delay' ? 'transit_delay' : 'deviation' })
                } else {
                  onAlertHover?.(null)
                  setAlertTooltip(null)
                }
              } : undefined,
            }))
          })
        } else if (pathSlice.length >= 2) {
          // During replay with deviation alerts: show red segments inline
          const replaySegs = isReplaying && replayInterp
            ? segmentReplayPath(journeyPath, replayInterp.segmentIndex + 1, [replayInterp.lng, replayInterp.lat], journeyAlerts)
            : []

          if (replaySegs.length > 0) {
            replaySegs.forEach((seg, i) => {
              const isDev = seg.alertId !== null
              result.push(new PathLayer({
                id: `veh-rseg-glow-${i}`,
                data: [{ path: seg.coords }],
                getPath: (d: any) => d.path,
                getColor: isDev ? [239, 68, 68, 30] as [number, number, number, number] : [56, 148, 255, 40] as [number, number, number, number],
                getWidth: 14,
                widthMinPixels: 6, widthMaxPixels: 18,
                capRounded: true, jointRounded: true, pickable: false,
              }))
              result.push(new PathLayer({
                id: `veh-rseg-line-${i}`,
                data: [{ path: seg.coords }],
                getPath: (d: any) => d.path,
                getColor: seg.color,
                getWidth: 4,
                widthMinPixels: 2, widthMaxPixels: 6,
                capRounded: true, jointRounded: true, pickable: false,
              }))
            })
          } else {
            const traveledCoords = pathSlice
            result.push(new PathLayer({
              id: 'vehicle-traveled-glow',
              data: [{ path: traveledCoords }],
              getPath: (d: any) => d.path,
              getColor: [56, 148, 255, 40],
              getWidth: 14,
              widthMinPixels: 6, widthMaxPixels: 18,
              capRounded: true, jointRounded: true, pickable: false,
            }))
            result.push(new PathLayer({
              id: 'vehicle-traveled-line',
              data: [{ path: traveledCoords }],
              getPath: (d: any) => d.path,
              getColor: [56, 148, 255, 220],
              getWidth: 4,
              widthMinPixels: 2, widthMaxPixels: 6,
              capRounded: true, jointRounded: true, pickable: false,
            }))
          }
        }
      }

      // Long stoppage geofence circles (vehicles view)
      if (stoppageAlerts.length > 0 && !isReplaying) {
        const pulse = Math.sin(pulseRef.current) * 0.5 + 0.5
        stoppageAlerts.forEach((sa, i) => {
          const pos = sa.alert_start_position!
          const isHovered = sa.alert_id === hoveredAlertId
          const geoR = tigerSightActive ? 254 : ALERT_COLORS.GEOFENCE[0]
          const geoG = tigerSightActive ? 142 : ALERT_COLORS.GEOFENCE[1]
          const geoB = tigerSightActive ? 17 : ALERT_COLORS.GEOFENCE[2]
          const lineR = tigerSightActive ? 254 : ALERT_COLORS.ICON[0]
          const lineG = tigerSightActive ? 142 : ALERT_COLORS.ICON[1]
          const lineB = tigerSightActive ? 17 : ALERT_COLORS.ICON[2]
          result.push(new ScatterplotLayer({
            id: `veh-geofence-${i}`,
            data: [{ position: [pos.lon, pos.lat] as [number, number] }],
            getPosition: (d: any) => d.position,
            getRadius: 1000,
            getFillColor: [geoR, geoG, geoB, isHovered ? Math.round(25 + pulse * 20) : 12] as [number, number, number, number],
            getLineColor: [lineR, lineG, lineB, isHovered ? Math.round(140 + pulse * 60) : 80] as [number, number, number, number],
            lineWidthMinPixels: isHovered ? 2.5 : 1.5,
            stroked: true, filled: true, pickable: true,
            radiusMinPixels: 20, radiusMaxPixels: 60,
            updateTriggers: {
              getFillColor: [hoveredAlertId, _pulseTick],
              getLineColor: [hoveredAlertId, _pulseTick],
            },
            onHover: (info: any) => {
              if (info.object) {
                onAlertHover?.(sa.alert_id)
                setAlertTooltip({ x: info.x, y: info.y, alert: sa, kind: 'stoppage' })
              } else {
                onAlertHover?.(null)
                setAlertTooltip(null)
              }
            },
          }))
          result.push(new ScatterplotLayer({
            id: `veh-geofence-dot-${i}`,
            data: [{ position: [pos.lon, pos.lat] as [number, number] }],
            getPosition: (d: any) => d.position,
            getRadius: 100,
            getFillColor: [ALERT_COLORS.ICON[0], ALERT_COLORS.ICON[1], ALERT_COLORS.ICON[2], 220] as [number, number, number, number],
            stroked: false, pickable: false,
            radiusMinPixels: 4, radiusMaxPixels: 8,
          }))
        })
      }

      // Replay alert markers — vehicles view
      if (isReplaying && triggeredReplayAlerts.length > 0) {
        const pulse = Math.sin(pulseRef.current) * 0.5 + 0.5
        triggeredReplayAlerts.forEach((ra, i) => {
          const pos = ra.displayPos
          const isStoppage = ra.alert_name === 'long_stoppage'
          result.push(new ScatterplotLayer({
            id: `veh-replay-alert-ring-${i}`,
            data: [{ position: [pos.lon, pos.lat] as [number, number] }],
            getPosition: (d: any) => d.position,
            getRadius: isStoppage ? 800 + pulse * 400 : 500 + pulse * 300,
            getFillColor: [239, 68, 68, Math.round(15 + pulse * 20)] as [number, number, number, number],
            getLineColor: [239, 68, 68, Math.round(120 + pulse * 80)] as [number, number, number, number],
            lineWidthMinPixels: 2,
            stroked: true, filled: true, pickable: false,
            radiusMinPixels: 14 + Math.round(pulse * 8), radiusMaxPixels: 50,
          }))
          result.push(new ScatterplotLayer({
            id: `veh-replay-alert-dot-${i}`,
            data: [{ position: [pos.lon, pos.lat] as [number, number] }],
            getPosition: (d: any) => d.position,
            getRadius: 120,
            getFillColor: [239, 68, 68, 240] as [number, number, number, number],
            getLineColor: [255, 255, 255, 200] as [number, number, number, number],
            lineWidthMinPixels: 1.5,
            stroked: true, pickable: false,
            radiusMinPixels: 5, radiusMaxPixels: 10,
          }))
          result.push(new TextLayer({
            id: `veh-replay-alert-label-${i}`,
            data: [{ position: [pos.lon, pos.lat] as [number, number], text: isStoppage ? 'STOPPAGE' : ra.alert_name === 'transit_delay' ? 'DELAY' : 'DEVIATION' }],
            getPosition: (d: any) => d.position,
            getText: (d: any) => d.text,
            getSize: 10,
            getColor: [239, 68, 68, 220],
            getPixelOffset: [0, -24],
            fontFamily: 'system-ui, -apple-system, sans-serif',
            fontWeight: 700,
            outlineWidth: 3,
            outlineColor: [0, 0, 0, 220],
            getTextAnchor: 'middle',
            getAlignmentBaseline: 'bottom',
            pickable: false,
          } as any))
        })
      }

      // Current vehicle location — 3D truck (uses live-lite GPS or replay position)
      // During replay trace phase, hide vehicle
      if (selVehicle.length > 0 && !(isReplaying && replayVehicleProgress <= 0)) {
        const replayPos = isReplaying && journeyPath.length >= 2 && replayVehicleProgress > 0
          ? interpolateAlongPath(journeyPath, effectiveVehicleProgress)
          : null

        // Orientation getter — during replay, use interpolated bearing; otherwise road-aligned bearing towards destination
        const getOrientation = replayPos
          ? () => [0, 270 - replayPos.bearing, 90] as [number, number, number]
          : (d: LiveVehicleLocation) => {
              // Prefer planned route (goes to destination) for road-aligned bearing
              const plannedBearing = osrmPlannedRoute ? getRoadBearingFromCoords(osrmPlannedRoute, d.latitude, d.longitude) : null
              const traveledBearing = journeyPath.length >= 2 ? getRoadBearing(journeyPath, d.latitude, d.longitude) : null
              const b = plannedBearing ?? traveledBearing ?? d.bearing ?? 0
              return [0, 270 - b, 90] as [number, number, number]
            }

        const getPos = (d: LiveVehicleLocation): [number, number] =>
          replayPos ? [replayPos.lng, replayPos.lat] : [d.longitude, d.latitude]
        const vPulse = Math.sin(pulseRef.current) * 0.5 + 0.5
        const vHasActiveAlert = journeyAlerts.some(a => a.alert_status === 'IN_PROGRESS')
        const vbc = vHasActiveAlert ? BEACON_COLOR_ALERT : BEACON_COLOR

        // Vehicle marker — 3D truck or simple nav icon
        const vehBearing = replayPos
          ? replayPos.bearing
          : (() => {
              const d = selVehicle[0]
              const plannedB = osrmPlannedRoute ? getRoadBearingFromCoords(osrmPlannedRoute, d.latitude, d.longitude) : null
              const traveledB = journeyPath.length >= 2 ? getRoadBearing(journeyPath, d.latitude, d.longitude) : null
              return plannedB ?? traveledB ?? d.bearing ?? 0
            })()
        if (use3dTruck) {
          result.push(
            new ScenegraphLayer<LiveVehicleLocation>({
              id: 'selected-vehicle-3d',
              data: selVehicle,
              scenegraph: TRUCK_MODEL_URL,
              getPosition: (d) => replayPos ? [replayPos.lng, replayPos.lat, 0] : [d.longitude, d.latitude, 0],
              getOrientation: getOrientation,
              getColor: VEHICLE_NATURAL_COLOR,
              sizeScale: 5,
              sizeMinPixels: 5,
              sizeMaxPixels: 20,
              pickable: !isReplaying,
              _lighting: 'pbr',
              onClick: (info) => {
                if (info.object && !isReplaying) {
                  setViewState(prev => ({
                    ...prev,
                    longitude: info.object!.longitude,
                    latitude: info.object!.latitude,
                    zoom: 15,
                    transitionDuration: 2000,
                    transitionInterpolator: new FlyToInterpolator(),
                  } as any))
                }
              },
            }),
          )
        } else {
          result.push(
            new ScatterplotLayer<LiveVehicleLocation>({
              id: 'selected-vehicle-dot',
              data: selVehicle,
              getPosition: getPos,
              getRadius: 350,
              getFillColor: [56, 189, 248, 220],
              getLineColor: [255, 255, 255, 200],
              lineWidthMinPixels: 2,
              stroked: true, filled: true,
              radiusMinPixels: 8, radiusMaxPixels: 16,
              pickable: !isReplaying,
              onClick: (info) => {
                if (info.object && !isReplaying) {
                  setViewState(prev => ({
                    ...prev,
                    longitude: info.object!.longitude,
                    latitude: info.object!.latitude,
                    zoom: 15,
                    transitionDuration: 2000,
                    transitionInterpolator: new FlyToInterpolator(),
                  } as any))
                }
              },
            }),
            new TextLayer<LiveVehicleLocation>({
              id: 'selected-vehicle-arrow',
              data: selVehicle,
              getPosition: getPos,
              getText: () => '▲',
              getSize: 16,
              getColor: [255, 255, 255, 255],
              getAngle: -vehBearing,
              getPixelOffset: [0, 0],
              fontFamily: 'system-ui, -apple-system, sans-serif',
              fontWeight: 900,
              getTextAnchor: 'middle',
              getAlignmentBaseline: 'center',
              pickable: false,
            } as any),
          )
        }
        // "LIVE" or "REPLAY" label under the vehicle
        result.push(
          new TextLayer<LiveVehicleLocation>({
            id: 'selected-vehicle-label',
            data: selVehicle,
            getPosition: (d: LiveVehicleLocation) => replayPos ? [replayPos.lng, replayPos.lat] : [d.longitude, d.latitude],
            getText: () => isReplaying ? 'REPLAY' : 'LIVE',
            getSize: 11,
            getColor: isReplaying ? [167, 139, 250, 220] : vHasActiveAlert ? [239, 68, 68, 220] : [56, 189, 248, 220],
            getPixelOffset: [0, 28],
            fontFamily: 'system-ui, -apple-system, sans-serif',
            fontWeight: 700,
            outlineWidth: 3,
            outlineColor: [0, 0, 0, 200],
            getTextAnchor: 'middle',
            getAlignmentBaseline: 'top',
            pickable: false,
          } as any),
        )
        // Beacon blinker — rendered AFTER truck so it appears on top
        result.push(
          new ScatterplotLayer<LiveVehicleLocation>({
            id: 'veh-beacon-outer',
            data: selVehicle,
            getPosition: getPos,
            getRadius: 600 + vPulse * 800,
            getFillColor: [vbc[0], vbc[1], vbc[2], Math.round(4 + (1 - vPulse) * 16)],
            getLineColor: [vbc[0], vbc[1], vbc[2], Math.round((1 - vPulse) * 80)],
            lineWidthMinPixels: 1.5,
            stroked: true, filled: true, pickable: false,
            radiusMinPixels: 18 + Math.round(vPulse * 20), radiusMaxPixels: 60,
          }),
          new ScatterplotLayer<LiveVehicleLocation>({
            id: 'veh-beacon-inner',
            data: selVehicle,
            getPosition: getPos,
            getRadius: 200 + vPulse * 200,
            getFillColor: [vbc[0], vbc[1], vbc[2], Math.round(15 + (1 - vPulse) * 25)],
            getLineColor: [vbc[0], vbc[1], vbc[2], Math.round(60 + (1 - vPulse) * 140)],
            lineWidthMinPixels: 2,
            stroked: true, filled: true, pickable: false,
            radiusMinPixels: 8 + Math.round(vPulse * 6), radiusMaxPixels: 24,
          }),
          new ScatterplotLayer<LiveVehicleLocation>({
            id: 'veh-beacon-dot',
            data: selVehicle,
            getPosition: getPos,
            getRadius: 80,
            getFillColor: [vbc[0], vbc[1], vbc[2], 220],
            getLineColor: [255, 255, 255, 200],
            lineWidthMinPixels: 1.5,
            stroked: true, filled: true, pickable: false,
            radiusMinPixels: 4, radiusMaxPixels: 8,
          }),
        )
      }

      // Stop labels removed — replaced by HTML floating tooltips below
    }

    return result
  }, [viewMode, activeCategoryFilter, exceptions, liveVehicles, showHeatmap, showVehicles, selectedExceptionId, selectedVehicleId, vehicleTrackingDetails, journeyPath, osrmPlannedRoute, hasSelection, onExceptionClick, onVehicleClick, routeCompleted, routeRemaining, routePlanned, isDeviation, detentionEvents, currentZoom, zoomShowHeatmap, zoomShowScatter, _pulseTick, isReplaying, replayProgress, replayVehicleProgress, replayTraceProgress, effectiveVehicleProgress, journeyAlerts, hoveredAlertId, onAlertHover, pathSegments, stoppageAlerts, triggeredReplayAlerts, triggeredReplayStops, tigerSightActive, use3dTruck])

  if (deferRender || !webglReady) {
    return (
      <div style={{
        width: '100%', height: '100%',
        backgroundColor: 'var(--background)',
      }} />
    )
  }

  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <style>{`
        .maplibregl-ctrl-attrib, .maplibregl-ctrl-logo,
        .maplibregl-ctrl-bottom-left, .maplibregl-ctrl-bottom-right { display: none !important; }
        .enm-bottom-bar::-webkit-scrollbar { display: none; }
      `}</style>

      <DeckGL
        viewState={viewState as any}
        controller={true}
        layers={layers}
        onViewStateChange={handleViewStateChange}
        style={{ position: 'absolute', inset: '0' }}
      >
        <MapLibreMap mapStyle={MAP_STYLE as any} attributionControl={false} />
      </DeckGL>

      {/* Map controls — bottom-center: replay player when journey selected, else default bar */}
      <div className="enm-bottom-bar" style={{
        position: 'absolute', bottom: '14px', left: '50%', transform: 'translateX(-50%)',
        zIndex: 5,
        width: hasSelection && isReplaying ? 'min(480px, calc(100vw - 40px))' : undefined,
        padding: hasSelection && isReplaying ? '12px 16px 10px' : '6px 8px',
        borderRadius: hasSelection ? '12px' : '14px',
        background: hasSelection ? 'var(--background)' : 'rgba(0,0,0,0.85)',
        backdropFilter: 'none',
        WebkitBackdropFilter: 'none',
        border: hasSelection ? '1px solid var(--border)' : '1px solid rgba(255,255,255,0.10)',
        boxShadow: '0 4px 24px rgba(0,0,0,0.5)',
        display: 'flex',
        flexDirection: hasSelection && isReplaying ? 'column' : 'row',
        alignItems: hasSelection && isReplaying ? 'stretch' : 'center',
        flexWrap: 'nowrap',
        overflowX: hasSelection && isReplaying ? undefined : 'auto',
        overflowY: 'hidden',
        maxWidth: hasSelection && isReplaying ? undefined : 'calc(100vw - 40px)',
        gap: hasSelection && isReplaying ? '8px' : '8px',
        transition: 'width 0.3s ease, padding 0.3s ease',
        scrollbarWidth: 'none',
      }}>
        {hasSelection && isReplaying ? (
          /* ── Expanded replay player with progress bar — black overlay theme ── */
          <>
            {/* Progress bar with drag support */}
            {(() => {
              const totalSec = replayDurationMs / (replaySpeed * 1000)
              const elapsedSec = replayProgress * totalSec
              const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
              return (
                <>
                  {/* Clickable/draggable progress track */}
                  <div
                    style={{ width: '100%', height: '20px', cursor: 'pointer', display: 'flex', alignItems: 'center', position: 'relative' }}
                    onMouseDown={e => {
                      const rect = e.currentTarget.getBoundingClientRect()
                      const seek = (clientX: number) => {
                        const p = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width))
                        onReplaySeek?.(p)
                      }
                      seek(e.clientX)
                      const onMove = (ev: MouseEvent) => seek(ev.clientX)
                      const onUp = () => { document.removeEventListener('mousemove', onMove); document.removeEventListener('mouseup', onUp) }
                      document.addEventListener('mousemove', onMove)
                      document.addEventListener('mouseup', onUp)
                    }}
                  >
                    {/* Track background */}
                    <div style={{ position: 'absolute', left: 0, right: 0, top: '50%', transform: 'translateY(-50%)', height: '4px', borderRadius: '2px', backgroundColor: 'var(--input)' }}>
                      {/* Filled portion */}
                      <div style={{ width: `${replayProgress * 100}%`, height: '100%', borderRadius: '2px', backgroundColor: '#A78BFA', transition: 'none' }} />
                      {/* Pause point markers */}
                      {pausePoints.map((pp, i) => (
                        <div key={i} style={{
                          position: 'absolute', left: `${pp * 100}%`, top: '50%', transform: 'translate(-50%, -50%)',
                          width: '6px', height: '6px', borderRadius: '50%',
                          backgroundColor: i < (vehicleTrackingDetails?.stops?.length ?? 0) ? '#808080' : '#F87171',
                          boxShadow: i < (vehicleTrackingDetails?.stops?.length ?? 0) ? 'none' : '0 0 4px rgba(248,113,113,0.5)',
                        }} />
                      ))}
                    </div>
                    {/* Knob */}
                    <div style={{
                      position: 'absolute', left: `${replayProgress * 100}%`, top: '50%',
                      transform: 'translate(-50%, -50%)',
                      width: '12px', height: '12px', borderRadius: '50%',
                      backgroundColor: '#fff', boxShadow: '0 1px 6px rgba(0,0,0,0.6)',
                      transition: 'none',
                    }} />
                  </div>
                  {/* Time display */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0 2px' }}>
                    <span style={{ fontSize: '10px', color: 'var(--muted-foreground)', fontVariantNumeric: 'tabular-nums', fontWeight: 500 }}>{fmt(elapsedSec)}</span>
                    <span style={{ fontSize: '10px', color: '#606060', fontVariantNumeric: 'tabular-nums', fontWeight: 500 }}>{fmt(totalSec)}</span>
                  </div>
                </>
              )
            })()}
            {/* Divider line */}
            <div style={{ height: '1px', backgroundColor: 'var(--input)', margin: '0 -4px' }} />
            {/* Controls row */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', justifyContent: 'center' }}>
              {/* Skip back */}
              {onReplaySkip && (
                <button type="button" onClick={() => onReplaySkip(-0.05)} title="Skip back 5%"
                  style={{ width: '32px', height: '32px', borderRadius: '8px', border: '1px solid var(--border)', backgroundColor: 'var(--border)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--muted-foreground)', transition: 'all 0.15s' }}
                  onMouseEnter={e => { e.currentTarget.style.backgroundColor = 'var(--input)'; e.currentTarget.style.color = 'var(--foreground)'; e.currentTarget.style.borderColor = 'var(--border)' }}
                  onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'var(--border)'; e.currentTarget.style.color = 'var(--muted-foreground)'; e.currentTarget.style.borderColor = 'var(--border)' }}
                >
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><polygon points="12,3 2,12 12,21" /><polygon points="22,3 12,12 22,21" /></svg>
                </button>
              )}
              {/* Play/Pause */}
              {onReplayPlayPause && (
                <button type="button" onClick={onReplayPlayPause}
                  title={isReplayPaused ? 'Resume replay' : 'Pause replay'}
                  style={{ width: '38px', height: '38px', borderRadius: '10px', border: '1px solid rgba(167,139,250,0.3)', backgroundColor: 'rgba(167,139,250,0.1)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#A78BFA', transition: 'all 0.15s' }}
                  onMouseEnter={e => { e.currentTarget.style.backgroundColor = 'rgba(167,139,250,0.18)'; e.currentTarget.style.color = '#C4B5FD' }}
                  onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'rgba(167,139,250,0.1)'; e.currentTarget.style.color = '#A78BFA' }}
                >
                  {!isReplayPaused ? (
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><rect x="5" y="4" width="5" height="16" rx="1" /><rect x="14" y="4" width="5" height="16" rx="1" /></svg>
                  ) : (
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><polygon points="6,3 20,12 6,21" /></svg>
                  )}
                </button>
              )}
              {/* Skip forward */}
              {onReplaySkip && (
                <button type="button" onClick={() => onReplaySkip(0.05)} title="Skip forward 5%"
                  style={{ width: '32px', height: '32px', borderRadius: '8px', border: '1px solid var(--border)', backgroundColor: 'var(--border)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--muted-foreground)', transition: 'all 0.15s' }}
                  onMouseEnter={e => { e.currentTarget.style.backgroundColor = 'var(--input)'; e.currentTarget.style.color = 'var(--foreground)'; e.currentTarget.style.borderColor = 'var(--border)' }}
                  onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'var(--border)'; e.currentTarget.style.color = 'var(--muted-foreground)'; e.currentTarget.style.borderColor = 'var(--border)' }}
                >
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><polygon points="2,3 12,12 2,21" /><polygon points="12,3 22,12 12,21" /></svg>
                </button>
              )}
              {/* Stop */}
              {onReplayStop && (
                <button type="button" onClick={onReplayStop} title="Stop replay"
                  style={{ width: '32px', height: '32px', borderRadius: '8px', border: '1px solid rgba(239,68,68,0.25)', backgroundColor: 'rgba(239,68,68,0.08)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#F87171', transition: 'all 0.15s' }}
                  onMouseEnter={e => { e.currentTarget.style.backgroundColor = 'rgba(239,68,68,0.15)'; e.currentTarget.style.color = '#FCA5A5' }}
                  onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'rgba(239,68,68,0.08)'; e.currentTarget.style.color = '#F87171' }}
                >
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><rect x="4" y="4" width="16" height="16" rx="2" /></svg>
                </button>
              )}
              {/* Divider */}
              <div style={{ width: '1px', height: '22px', backgroundColor: 'var(--border)' }} />
              {/* Follow toggle */}
              {onFollowToggle && (
                <button type="button" onClick={onFollowToggle}
                  title={isFollowingReplay ? 'Stop following' : 'Follow truck'}
                  style={{
                    padding: '5px 10px', borderRadius: '8px', display: 'flex', alignItems: 'center', gap: '5px',
                    border: isFollowingReplay ? '1px solid rgba(56,189,248,0.3)' : '1px solid #333',
                    backgroundColor: isFollowingReplay ? 'rgba(56,189,248,0.1)' : 'var(--border)',
                    color: isFollowingReplay ? '#38BDF8' : '#808080',
                    cursor: 'pointer', fontSize: '11px', fontWeight: 600, transition: 'all 0.15s',
                  }}
                  onMouseEnter={e => { e.currentTarget.style.backgroundColor = isFollowingReplay ? 'rgba(56,189,248,0.18)' : '#262626'; e.currentTarget.style.borderColor = isFollowingReplay ? 'rgba(56,189,248,0.4)' : '#404040' }}
                  onMouseLeave={e => { e.currentTarget.style.backgroundColor = isFollowingReplay ? 'rgba(56,189,248,0.1)' : 'var(--border)'; e.currentTarget.style.borderColor = isFollowingReplay ? 'rgba(56,189,248,0.3)' : 'var(--border)' }}
                >
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <circle cx="12" cy="12" r="4" /><line x1="12" y1="2" x2="12" y2="6" /><line x1="12" y1="18" x2="12" y2="22" /><line x1="2" y1="12" x2="6" y2="12" /><line x1="18" y1="12" x2="22" y2="12" />
                  </svg>
                  Follow
                </button>
              )}
              {/* Divider */}
              <div style={{ width: '1px', height: '22px', backgroundColor: 'var(--border)' }} />
              {/* Speed buttons */}
              {onReplaySpeedChange && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '2px' }}>
                  {[0.5, 1, 2, 4].map(speed => {
                    const isActive = replaySpeed === speed
                    return (
                      <button key={speed} type="button" onClick={() => onReplaySpeedChange(speed)} title={`${speed}x speed`}
                        style={{
                          padding: '4px 8px', borderRadius: '6px', fontSize: '11px', fontWeight: 600, cursor: 'pointer', fontVariantNumeric: 'tabular-nums', transition: 'all 0.15s',
                          border: isActive ? '1px solid rgba(167,139,250,0.35)' : '1px solid #333',
                          backgroundColor: isActive ? 'rgba(167,139,250,0.1)' : 'var(--border)',
                          color: isActive ? '#A78BFA' : '#808080',
                        }}
                        onMouseEnter={e => { if (!isActive) { e.currentTarget.style.backgroundColor = 'var(--input)'; e.currentTarget.style.color = 'var(--foreground)'; e.currentTarget.style.borderColor = 'var(--border)' } }}
                        onMouseLeave={e => { if (!isActive) { e.currentTarget.style.backgroundColor = 'var(--border)'; e.currentTarget.style.color = 'var(--muted-foreground)'; e.currentTarget.style.borderColor = 'var(--border)' } }}
                      >
                        {speed}x
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          </>
        ) : hasSelection ? (
          /* ── Compact player: Follow, Replay, speed buttons — black overlay theme ── */
          <>
            {onFollowToggle && (
              <button type="button" onClick={onFollowToggle}
                title={isFollowingReplay ? 'Stop following' : 'Follow truck'}
                style={{
                  padding: '5px 12px', borderRadius: '8px', display: 'flex', alignItems: 'center', gap: '5px',
                  border: isFollowingReplay ? '1px solid rgba(56,189,248,0.3)' : '1px solid #333',
                  backgroundColor: isFollowingReplay ? 'rgba(56,189,248,0.1)' : 'var(--border)',
                  color: isFollowingReplay ? '#38BDF8' : '#808080',
                  cursor: 'pointer', fontSize: '11px', fontWeight: 600, transition: 'all 0.15s',
                }}
                onMouseEnter={e => { e.currentTarget.style.backgroundColor = isFollowingReplay ? 'rgba(56,189,248,0.18)' : '#262626'; e.currentTarget.style.color = isFollowingReplay ? '#7DD3FC' : '#fff' }}
                onMouseLeave={e => { e.currentTarget.style.backgroundColor = isFollowingReplay ? 'rgba(56,189,248,0.1)' : 'var(--border)'; e.currentTarget.style.color = isFollowingReplay ? '#38BDF8' : '#808080' }}
              >
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <circle cx="12" cy="12" r="4" /><line x1="12" y1="2" x2="12" y2="6" /><line x1="12" y1="18" x2="12" y2="22" /><line x1="2" y1="12" x2="6" y2="12" /><line x1="18" y1="12" x2="22" y2="12" />
                </svg>
                Follow
              </button>
            )}
            {onReplayPlayPause && journeyPath.length >= 2 && (
              <button type="button" onClick={onReplayPlayPause}
                title="Replay journey"
                style={{
                  padding: '5px 12px', borderRadius: '8px', display: 'flex', alignItems: 'center', gap: '5px',
                  border: '1px solid rgba(167,139,250,0.3)',
                  backgroundColor: 'rgba(167,139,250,0.1)',
                  color: '#A78BFA',
                  cursor: 'pointer', fontSize: '11px', fontWeight: 600, transition: 'all 0.15s',
                }}
                onMouseEnter={e => { e.currentTarget.style.backgroundColor = 'rgba(167,139,250,0.18)'; e.currentTarget.style.color = '#C4B5FD' }}
                onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'rgba(167,139,250,0.1)'; e.currentTarget.style.color = '#A78BFA' }}
              >
                <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><polygon points="6,3 20,12 6,21" /></svg>
                Replay
              </button>
            )}
            {onReplaySpeedChange && journeyPath.length >= 2 && (
              <>
                <div style={{ width: '1px', height: '22px', backgroundColor: 'var(--border)' }} />
                <div style={{ display: 'flex', alignItems: 'center', gap: '2px' }}>
                  {[0.5, 1, 2, 4].map(speed => {
                    const isActive = replaySpeed === speed
                    return (
                      <button key={speed} type="button" onClick={() => onReplaySpeedChange(speed)} title={`${speed}x speed`}
                        style={{
                          padding: '4px 10px', borderRadius: '6px', fontSize: '11px', fontWeight: 600, cursor: 'pointer', fontVariantNumeric: 'tabular-nums', transition: 'all 0.15s',
                          border: isActive ? '1px solid rgba(167,139,250,0.35)' : '1px solid #333',
                          backgroundColor: isActive ? 'rgba(167,139,250,0.1)' : 'var(--border)',
                          color: isActive ? '#A78BFA' : '#808080',
                        }}
                        onMouseEnter={e => { if (!isActive) { e.currentTarget.style.backgroundColor = 'var(--input)'; e.currentTarget.style.color = 'var(--foreground)'; e.currentTarget.style.borderColor = 'var(--border)' } }}
                        onMouseLeave={e => { if (!isActive) { e.currentTarget.style.backgroundColor = 'var(--border)'; e.currentTarget.style.color = 'var(--muted-foreground)'; e.currentTarget.style.borderColor = 'var(--border)' } }}
                      >
                        {speed}x
                      </button>
                    )
                  })}
                </div>
              </>
            )}
          </>
        ) : (
          /* Default bar: severity + transit status legends */
          <>
        {/* Severity legend inline */}
        {(['critical', 'high', 'medium', 'low'] as const).map(sev => (
          <div key={sev} style={{ display: 'flex', alignItems: 'center', gap: '4px', padding: '0 4px', flexShrink: 0, whiteSpace: 'nowrap' }}>
            <span style={{
              width: '6px', height: '6px', borderRadius: '50%',
              backgroundColor: `rgb(${SEVERITY_COLORS[sev].slice(0, 3).join(',')})`,
              boxShadow: `0 0 6px rgba(${SEVERITY_GLOW[sev].join(',')},0.5)`,
            }} />
            <span style={{ fontSize: '10px', color: 'rgba(255,255,255,0.45)', textTransform: 'capitalize' }}>{sev}</span>
          </div>
        ))}

        <div style={{ width: '1px', height: '18px', backgroundColor: 'rgba(255,255,255,0.08)', flexShrink: 0 }} />

        {/* Transit status legend */}
        {([
          ['IN_TRANSIT', 'In Transit'],
          ['AT_ORIGIN', 'At Origin'],
          ['BEFORE_ORIGIN', 'Before Origin'],
          ['AT_DESTINATION', 'At Dest'],
        ] as const).map(([key, label]) => {
          const c = TRANSIT_STATUS_COLORS[key]
          return (
            <div key={key} style={{ display: 'flex', alignItems: 'center', gap: '4px', padding: '0 4px', flexShrink: 0, whiteSpace: 'nowrap' }}>
              <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: `rgb(${c[0]},${c[1]},${c[2]})`, boxShadow: `0 0 6px rgba(${c[0]},${c[1]},${c[2]},0.5)` }} />
              <span style={{ fontSize: '10px', color: 'rgba(255,255,255,0.45)' }}>{label}</span>
            </div>
          )
        })}

        <div style={{ width: '1px', height: '18px', backgroundColor: 'rgba(255,255,255,0.08)', flexShrink: 0 }} />

        <div style={{ display: 'flex', alignItems: 'center', gap: '5px', padding: '0 6px', flexShrink: 0, whiteSpace: 'nowrap' }}>
          <span style={{
            width: '6px', height: '6px', borderRadius: '50%',
            backgroundColor: isLoading ? '#F59E0B' : '#22C55E',
            boxShadow: isLoading ? '0 0 8px #F59E0B80' : '0 0 8px #22C55E80',
          }} />
          <span style={{ fontSize: '10px', color: 'rgba(255,255,255,0.5)', fontVariantNumeric: 'tabular-nums' }}>
            {exceptions.length} exc · {liveVehicles.length} vehicles
          </span>
        </div>
          </>
        )}
      </div>

      {/* Glassmorphism hover tooltip */}
      {showTooltips && tooltip && (
        <div style={{
          position: 'absolute',
          left: Math.min(tooltip.x + 14, window.innerWidth - 280),
          top: tooltip.y - 10,
          padding: '12px 16px',
          background: 'linear-gradient(135deg, rgba(15,23,42,0.88), rgba(30,41,59,0.85))',
          backdropFilter: 'blur(20px) saturate(1.6)',
          WebkitBackdropFilter: 'blur(20px) saturate(1.6)',
          border: '1px solid rgba(255,255,255,0.1)',
          borderRadius: '12px',
          boxShadow: '0 8px 32px rgba(0,0,0,0.4), 0 0 0 1px rgba(255,255,255,0.04)',
          pointerEvents: 'none',
          zIndex: 20,
          minWidth: '200px',
          maxWidth: '260px',
          animation: 'exc-fade-up 0.15s ease-out',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
            <span style={{
              width: '8px', height: '8px', borderRadius: '50%',
              backgroundColor: `rgb(${SEVERITY_COLORS[tooltip.item.severity].slice(0, 3).join(',')})`,
              boxShadow: `0 0 8px rgba(${SEVERITY_GLOW[tooltip.item.severity].join(',')},0.6)`,
            }} />
            <span style={{
              fontSize: '10px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em',
              color: `rgb(${SEVERITY_COLORS[tooltip.item.severity].slice(0, 3).join(',')})`,
            }}>
              {tooltip.item.severity}
            </span>
          </div>
          <div style={{ fontSize: '13px', fontWeight: 600, color: '#F1F5F9', lineHeight: 1.3, marginBottom: '6px' }}>
            {tooltip.item.title}
          </div>
          <div style={{ display: 'flex', gap: '12px', fontSize: '11px', color: 'rgba(255,255,255,0.5)' }}>
            <span>{tooltip.item.transporterName}</span>
            <span>{tooltip.item.affectedJourneys} journeys</span>
          </div>
          <div style={{ marginTop: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span style={{
              fontSize: '10px', fontWeight: 600, padding: '2px 8px', borderRadius: '6px',
              backgroundColor: 'rgba(99,102,241,0.15)', color: '#A5B4FC',
            }}>
              {tooltip.item.durationMins} min
            </span>
            {tooltip.item.slaBreach && (
              <span style={{
                fontSize: '10px', fontWeight: 600, padding: '2px 8px', borderRadius: '6px',
                backgroundColor: 'rgba(239,68,68,0.15)', color: '#FCA5A5',
              }}>
                SLA Breach
              </span>
            )}
          </div>
        </div>
      )}

      {/* Vehicle hover tooltip — only in all-vehicles view (no selection) */}
      {showTooltips && vehicleTooltip && !selectedVehicleId && !selectedExceptionId && (() => {
        const v = vehicleTooltip.item
        const sc = TRANSIT_STATUS_COLORS[v.journeyStatus] || TRANSIT_STATUS_DEFAULT
        const statusColor = `rgb(${sc[0]},${sc[1]},${sc[2]})`
        const statusBg = `rgba(${sc[0]},${sc[1]},${sc[2]},0.12)`
        const statusLabel = (v.journeyStatus || 'UNKNOWN').replace(/_/g, ' ')
        return (
          <div style={{
            position: 'absolute',
            left: Math.min(vehicleTooltip.x + 14, window.innerWidth - 300),
            top: vehicleTooltip.y - 10,
            padding: '14px 16px',
            background: 'var(--popover)',
            border: '1px solid var(--border)',
            borderRadius: '8px',
            boxShadow: '0 8px 32px rgba(0,0,0,0.6)',
            pointerEvents: 'none',
            zIndex: 20,
            minWidth: '220px',
            maxWidth: '280px',
            animation: 'exc-fade-up 0.15s ease-out',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
          }}>
            {/* Vehicle Number */}
            <span style={{ fontSize: '14px', fontWeight: 600, color: 'var(--foreground)', lineHeight: 1.4 }}>
              {v.vehicleNo || 'Unknown Vehicle'}
            </span>

            {/* SLA + Status */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{
                fontSize: '11px', fontWeight: 600, padding: '2px 8px', borderRadius: '4px',
                backgroundColor: v.slaStatus === 'DELAYED'
                  ? 'rgba(239,68,68,0.15)' : 'rgba(34,197,94,0.15)',
                color: v.slaStatus === 'DELAYED' ? '#ef4444' : '#22c55e',
                whiteSpace: 'nowrap', lineHeight: 1.4,
              }}>
                {v.slaStatus === 'DELAYED' ? 'Delayed' : 'On Time'}
              </span>
              <span style={{
                fontSize: '11px', fontWeight: 600, padding: '2px 8px', borderRadius: '4px',
                backgroundColor: statusBg, color: statusColor,
                whiteSpace: 'nowrap', lineHeight: 1.4,
              }}>
                {statusLabel}
              </span>
            </div>
          </div>
        )
      })()}

      {/* Selected exception — persistent info card on map */}
      {selectedExceptionId && (() => {
        const exc = exceptions.find(e => e.id === selectedExceptionId)
        if (!exc) return null
        const sevCfg = SEVERITY_COLORS[exc.severity]
        const isHalted = exc.category === 'long_stoppages'
        const originLabel = exc.originName || exc.location || 'Origin'
        const destLabel = exc.destinationName || 'Destination'
        const deviated = exc.category === 'route_deviations' || exc.category === 'diversions'
        return (
          <div style={{
            position: 'absolute',
            top: '70px',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 15,
            pointerEvents: 'none',
            animation: 'exc-fade-up 0.25s ease-out',
          }}>
            <div style={{
              display: 'flex', alignItems: 'center', gap: '0',
              background: 'rgba(15,23,42,0.85)',
              backdropFilter: 'blur(16px)',
              WebkitBackdropFilter: 'blur(16px)',
              border: '1px solid rgba(255,255,255,0.08)',
              borderRadius: '14px',
              boxShadow: '0 8px 32px rgba(0,0,0,0.35)',
              overflow: 'hidden',
            }}>
              {/* Origin — FT DS positive-600 */}
              <div style={{ padding: '10px 16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <div style={{
                  width: '24px', height: '24px', borderRadius: '50%',
                  backgroundColor: `rgba(${STOP_COLORS.ORIGIN[0]},${STOP_COLORS.ORIGIN[1]},${STOP_COLORS.ORIGIN[2]},0.15)`,
                  border: `2px solid rgba(${STOP_COLORS.ORIGIN[0]},${STOP_COLORS.ORIGIN[1]},${STOP_COLORS.ORIGIN[2]},0.6)`,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: '9px', fontWeight: 800, color: `rgb(${STOP_COLORS.ORIGIN[0]},${STOP_COLORS.ORIGIN[1]},${STOP_COLORS.ORIGIN[2]})`,
                }}>O</div>
                <div>
                  <div style={{ fontSize: '11px', fontWeight: 600, color: '#E2E8F0' }}>{originLabel}</div>
                  <div style={{ fontSize: '9px', color: 'rgba(148,163,184,0.6)' }}>Origin</div>
                </div>
              </div>

              {/* Route visualization — FT DS colors */}
              <div style={{ flex: '0 0 100px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', position: 'relative', gap: '3px' }}>
                {deviated ? (
                  <>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px', width: '100%' }}>
                      <div style={{ flex: 1, height: '2px', background: `rgb(${ROUTE_COLORS.FORWARD_PLANNED[0]},${ROUTE_COLORS.FORWARD_PLANNED[1]},${ROUTE_COLORS.FORWARD_PLANNED[2]})`, borderRadius: '1px', opacity: 0.5, backgroundImage: `repeating-linear-gradient(90deg, rgb(${ROUTE_COLORS.FORWARD_PLANNED[0]},${ROUTE_COLORS.FORWARD_PLANNED[1]},${ROUTE_COLORS.FORWARD_PLANNED[2]}) 0, rgb(${ROUTE_COLORS.FORWARD_PLANNED[0]},${ROUTE_COLORS.FORWARD_PLANNED[1]},${ROUTE_COLORS.FORWARD_PLANNED[2]}) 5px, transparent 5px, transparent 9px)` }} />
                      <span style={{ fontSize: '7px', fontWeight: 700, color: `rgb(${ROUTE_COLORS.FORWARD_PLANNED[0]},${ROUTE_COLORS.FORWARD_PLANNED[1]},${ROUTE_COLORS.FORWARD_PLANNED[2]})`, letterSpacing: '0.05em' }}>PLANNED</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px', width: '100%' }}>
                      <div style={{ flex: 1, height: '2px', background: `rgb(${ALERT_COLORS.ICON[0]},${ALERT_COLORS.ICON[1]},${ALERT_COLORS.ICON[2]})`, borderRadius: '1px' }} />
                      <span style={{ fontSize: '7px', fontWeight: 700, color: `rgb(${ALERT_COLORS.GEOFENCE[0]},${ALERT_COLORS.GEOFENCE[1]},${ALERT_COLORS.GEOFENCE[2]})`, letterSpacing: '0.05em' }}>DEVIATED</span>
                    </div>
                  </>
                ) : (
                  <>
                    <div style={{ width: '100%', height: '2px', background: `linear-gradient(90deg, rgb(${ROUTE_COLORS.FORWARD_ACTUAL[0]},${ROUTE_COLORS.FORWARD_ACTUAL[1]},${ROUTE_COLORS.FORWARD_ACTUAL[2]}), rgb(${ROUTE_COLORS.RETURN_PLANNED[0]},${ROUTE_COLORS.RETURN_PLANNED[1]},${ROUTE_COLORS.RETURN_PLANNED[2]}))`, borderRadius: '1px' }} />
                    <div style={{
                      position: 'absolute', width: '8px', height: '8px', borderRadius: '50%',
                      backgroundColor: `rgb(${sevCfg.slice(0,3).join(',')})`,
                      boxShadow: `0 0 8px rgba(${sevCfg.slice(0,3).join(',')},0.6)`,
                    }} />
                  </>
                )}
              </div>

              {/* Destination — FT DS warning-700 (drop) */}
              <div style={{ padding: '10px 16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <div style={{
                  width: '24px', height: '24px', borderRadius: '50%',
                  backgroundColor: `rgba(${STOP_COLORS.DROP[0]},${STOP_COLORS.DROP[1]},${STOP_COLORS.DROP[2]},0.15)`,
                  border: `2px solid rgba(${STOP_COLORS.DROP[0]},${STOP_COLORS.DROP[1]},${STOP_COLORS.DROP[2]},0.6)`,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: '9px', fontWeight: 800, color: `rgb(${STOP_COLORS.DROP[0]},${STOP_COLORS.DROP[1]},${STOP_COLORS.DROP[2]})`,
                }}>D</div>
                <div>
                  <div style={{ fontSize: '11px', fontWeight: 600, color: '#E2E8F0' }}>{destLabel}</div>
                  <div style={{ fontSize: '9px', color: 'rgba(148,163,184,0.6)' }}>Destination</div>
                </div>
              </div>

              <div style={{ width: '1px', height: '28px', backgroundColor: 'rgba(255,255,255,0.06)' }} />

              {/* Status chip — FT DS colors */}
              <div style={{ padding: '10px 16px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px' }}>
                <span style={{
                  fontSize: '10px', fontWeight: 700, padding: '3px 10px', borderRadius: '6px',
                  backgroundColor: deviated || isHalted ? `rgba(${ALERT_COLORS.ICON[0]},${ALERT_COLORS.ICON[1]},${ALERT_COLORS.ICON[2]},0.15)` : `rgba(${ROUTE_COLORS.FORWARD_ACTUAL[0]},${ROUTE_COLORS.FORWARD_ACTUAL[1]},${ROUTE_COLORS.FORWARD_ACTUAL[2]},0.15)`,
                  color: deviated || isHalted ? `rgb(${ALERT_COLORS.GEOFENCE[0]},${ALERT_COLORS.GEOFENCE[1]},${ALERT_COLORS.GEOFENCE[2]})` : `rgb(${ROUTE_COLORS.FORWARD_PLANNED[0]},${ROUTE_COLORS.FORWARD_PLANNED[1]},${ROUTE_COLORS.FORWARD_PLANNED[2]})`,
                }}>
                  {deviated ? 'Route Deviated' : isHalted ? `Halted ${formatDur(exc.durationMins)}` : 'In transit'}
                </span>
                <span style={{ fontSize: '9px', color: 'rgba(148,163,184,0.5)' }}>
                  {exc.vehicle.vehicleNo}
                </span>
              </div>
            </div>
          </div>
        )
      })()}

      {/* Replay alert tooltips — floating above alert location with connector stem */}
      {showTooltips && isReplaying && triggeredReplayAlerts.length > 0 && (() => {
        try {
          const vp = new WebMercatorViewport({ width: window.innerWidth, height: window.innerHeight, ...viewState })
          const STEM_HEIGHT = 40 // px distance tooltip floats above the dot
          return triggeredReplayAlerts.map((ra) => {
            const pos = ra.displayPos
            if (!pos) return null
            const [sx, sy] = vp.project([pos.lon, pos.lat])
            if (sx < -100 || sx > window.innerWidth + 100 || sy < -100 || sy > window.innerHeight + 100) return null
            const isStoppage = ra.alert_name === 'long_stoppage'
            const alertLabel = ra.alert_name === 'long_stoppage' ? 'Long Stoppage'
              : ra.alert_name === 'route_deviation' ? 'Route Deviation'
              : ra.alert_name === 'transit_delay' ? 'Transit Delay'
              : ra.alert_name === 'sta_breach' ? 'STA Breach'
              : ra.alert_name === 'untracked' ? 'Untracked'
              : ra.alert_name.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
            return (
              <div key={ra.alert_id} style={{ position: 'absolute', left: sx, top: sy - STEM_HEIGHT, zIndex: 18, pointerEvents: 'none', transform: 'translate(-50%, -100%)' }}>
                {/* Tooltip card */}
                <div style={{
                  padding: '8px 12px',
                  borderRadius: '8px',
                  background: 'rgba(15,23,42,0.92)',
                  backdropFilter: 'blur(12px)',
                  WebkitBackdropFilter: 'blur(12px)',
                  border: '1px solid rgba(239,68,68,0.3)',
                  boxShadow: '0 4px 20px rgba(0,0,0,0.4), 0 0 12px rgba(239,68,68,0.15)',
                  maxWidth: '220px',
                  whiteSpace: 'nowrap',
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 3 }}>
                    {isStoppage ? (
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#EF4444" strokeWidth="2.5" strokeLinecap="round">
                        <circle cx="12" cy="12" r="10" /><rect x="9" y="9" width="6" height="6" rx="1" />
                      </svg>
                    ) : (
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#EF4444" strokeWidth="2.5" strokeLinecap="round">
                        <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
                        <line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" />
                      </svg>
                    )}
                    <span style={{ fontSize: 11, fontWeight: 700, color: '#F87171' }}>{alertLabel}</span>
                    {ra.alert_duration > 0 && (
                      <span style={{
                        fontSize: 9, fontWeight: 600, padding: '1px 5px', borderRadius: '4px',
                        background: 'rgba(239,68,68,0.18)', color: '#F87171', marginLeft: 'auto',
                      }}>
                        {formatDur(ra.alert_duration)}
                      </span>
                    )}
                  </div>
                  {ra.alert_display_text && (
                    <p style={{ fontSize: 10, color: 'rgba(255,255,255,0.65)', margin: '0 0 2px', lineHeight: 1.3, whiteSpace: 'normal' }}>
                      {ra.alert_display_text}
                    </p>
                  )}
                  {ra.alert_start_location && (
                    <span style={{ fontSize: 9, color: 'rgba(255,255,255,0.3)' }}>
                      {ra.alert_start_location}
                    </span>
                  )}
                </div>
                {/* Vertical stem connecting tooltip to the dot on the path */}
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                  <div style={{
                    width: 1.5, height: STEM_HEIGHT - 12,
                    background: 'linear-gradient(to bottom, rgba(239,68,68,0.6), rgba(239,68,68,0.1))',
                  }} />
                  <div style={{
                    width: 8, height: 8, borderRadius: '50%',
                    background: '#EF4444',
                    boxShadow: '0 0 8px rgba(239,68,68,0.6)',
                  }} />
                </div>
              </div>
            )
          })
        } catch { return null }
      })()}

      {/* Stop floating tooltips — origin, via, destination with ETA & delay */}
      {/* During replay: only show stops the vehicle has reached */}
      {showTooltips && hasSelection && vehicleTrackingDetails && vehicleTrackingDetails.stops.length > 0 && !(isReplaying && replayVehicleProgress <= 0) && (() => {
        try {
          const vp = new WebMercatorViewport({ width: window.innerWidth, height: window.innerHeight, ...viewState })
          const STOP_STEM = 40
          const stopColorMap: Record<string, string> = {
            origin: 'rgba(0,153,77,', destination: 'rgba(221,106,0,', via: 'rgba(56,189,248,',
          }
          const stopLabelMap: Record<string, string> = {
            origin: 'Origin', destination: 'Destination', via: 'Via Stop',
          }
          const fmtDt = (iso: string | null) => {
            if (!iso) return null
            try {
              const d = new Date(iso)
              return d.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' })
            } catch { return null }
          }
          const computeDelay = (etaIso: string | null, staIso: string | null): { delayed: boolean; delayText: string | null } => {
            if (!etaIso || !staIso) return { delayed: false, delayText: null }
            try {
              const etaMs = new Date(etaIso).getTime()
              const staMs = new Date(staIso).getTime()
              const diffMin = Math.round((etaMs - staMs) / 60000)
              if (diffMin <= 0) return { delayed: false, delayText: null }
              const h = Math.floor(diffMin / 60)
              const m = diffMin % 60
              return { delayed: true, delayText: h > 0 ? (m > 0 ? `${h}h ${m}m` : `${h}h`) : `${m}m` }
            } catch { return { delayed: false, delayText: null } }
          }
          return vehicleTrackingDetails.stops.map((stop, idx) => {
            if (!stop.point || (!stop.point.lat && !stop.point.lon)) return null
            if (stop.point.lat === 0 && stop.point.lon === 0) return null
            // During replay, only show stops the vehicle has reached
            if (isReplaying && !triggeredReplayStops.has(idx)) return null
            const [sx, sy] = vp.project([stop.point.lon, stop.point.lat])
            if (sx < -100 || sx > window.innerWidth + 100 || sy < -100 || sy > window.innerHeight + 100) return null
            const t = stop.journey_stop_type
            const accent = stopColorMap[t] || stopColorMap.via
            const label = stopLabelMap[t] || 'Stop'
            const name = stop.display_name || stop.branch_name || stop.branch_address_label || ''
            const eta = fmtDt(stop.ETA)
            const sta = fmtDt(stop.sta)
            const gateIn = fmtDt(stop.gate_in)
            const gateOut = fmtDt(stop.gate_out)
            const { delayed, delayText } = computeDelay(stop.ETA, stop.sta)
            return (
              <div key={`stop-tt-${idx}`} style={{ position: 'absolute', left: sx, top: sy - STOP_STEM, zIndex: 16, pointerEvents: 'none', transform: 'translate(-50%, -100%)' }}>
                <div style={{
                  padding: '7px 11px',
                  borderRadius: '8px',
                  background: 'rgba(15,23,42,0.92)',
                  backdropFilter: 'blur(12px)',
                  WebkitBackdropFilter: 'blur(12px)',
                  border: delayed ? '1px solid rgba(239,68,68,0.35)' : `1px solid ${accent}0.3)`,
                  boxShadow: delayed
                    ? '0 4px 16px rgba(0,0,0,0.35), 0 0 8px rgba(239,68,68,0.12)'
                    : `0 4px 16px rgba(0,0,0,0.35), 0 0 8px ${accent}0.1)`,
                  maxWidth: '240px',
                  whiteSpace: 'nowrap',
                }}>
                  {/* Header row: badge + achieved/active + delay pill */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginBottom: 3 }}>
                    <span style={{
                      fontSize: 8, fontWeight: 700, padding: '1px 5px', borderRadius: '3px', textTransform: 'uppercase', letterSpacing: '0.5px',
                      background: `${accent}0.15)`, color: `${accent}0.9)`,
                    }}>{label}</span>
                    {stop.is_achieved && (
                      <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="rgba(52,211,153,0.8)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    )}
                    {stop.is_active_stop && (
                      <span style={{ fontSize: 8, fontWeight: 600, padding: '1px 4px', borderRadius: '3px', background: 'rgba(56,189,248,0.15)', color: 'rgba(56,189,248,0.9)' }}>ACTIVE</span>
                    )}
                    {delayed && delayText && (
                      <span style={{
                        fontSize: 8, fontWeight: 700, padding: '1px 5px', borderRadius: '3px', marginLeft: 'auto',
                        background: 'rgba(239,68,68,0.15)', color: '#F87171',
                      }}>DELAYED {delayText}</span>
                    )}
                  </div>
                  {/* Stop name */}
                  {name && (
                    <p style={{ fontSize: 10, color: 'rgba(255,255,255,0.75)', margin: '0 0 2px', lineHeight: 1.3, whiteSpace: 'normal', maxWidth: '220px' }}>{name}</p>
                  )}
                  {/* Completed stop: entry, exit, time spent */}
                  {stop.is_achieved && (gateIn || gateOut) && (() => {
                    let timeSpent: string | null = null
                    if (stop.gate_in && stop.gate_out) {
                      try {
                        const diffMin = Math.round((new Date(stop.gate_out).getTime() - new Date(stop.gate_in).getTime()) / 60000)
                        if (diffMin > 0) {
                          const h = Math.floor(diffMin / 60)
                          const m = diffMin % 60
                          timeSpent = h > 0 ? (m > 0 ? `${h}h ${m}m` : `${h}h`) : `${m}m`
                        }
                      } catch { /* ignore */ }
                    }
                    return (
                      <div style={{ marginTop: 3, fontSize: 9, lineHeight: 1.5 }}>
                        {gateIn && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                            <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="rgba(52,211,153,0.7)" strokeWidth="2.5" strokeLinecap="round">
                              <polyline points="15 3 21 3 21 9" /><line x1="21" y1="3" x2="14" y2="10" /><path d="M21 14v5a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h5" />
                            </svg>
                            <span style={{ color: 'rgba(52,211,153,0.7)' }}>Entry: {gateIn}</span>
                          </div>
                        )}
                        {gateOut && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                            <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="rgba(239,68,68,0.6)" strokeWidth="2.5" strokeLinecap="round">
                              <polyline points="9 21 3 21 3 15" /><line x1="3" y1="21" x2="10" y2="14" /><path d="M21 14v5a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h5" />
                            </svg>
                            <span style={{ color: 'rgba(239,68,68,0.6)' }}>Exit: {gateOut}</span>
                          </div>
                        )}
                        {timeSpent && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 1 }}>
                            <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="2.5" strokeLinecap="round">
                              <circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" />
                            </svg>
                            <span style={{ color: 'rgba(255,255,255,0.5)', fontWeight: 600 }}>Time spent: {timeSpent}</span>
                          </div>
                        )}
                      </div>
                    )
                  })()}
                  {/* ETA row — show for all non-achieved stops */}
                  {!stop.is_achieved && eta && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 2 }}>
                      <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke={delayed ? '#F87171' : 'rgba(255,255,255,0.5)'} strokeWidth="2.5" strokeLinecap="round">
                        <circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" />
                      </svg>
                      <span style={{ fontSize: 10, fontWeight: 600, color: delayed ? '#F87171' : 'rgba(255,255,255,0.7)' }}>ETA: {eta}</span>
                    </div>
                  )}
                  {/* STA row */}
                  {sta && (
                    <span style={{ fontSize: 9, color: 'rgba(255,255,255,0.35)', display: 'block', marginTop: 1 }}>STA: {sta}</span>
                  )}
                </div>
                {/* Stem */}
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                  <div style={{
                    width: 1.5, height: STOP_STEM - 10,
                    background: delayed
                      ? 'linear-gradient(to bottom, rgba(239,68,68,0.5), rgba(239,68,68,0.1))'
                      : `linear-gradient(to bottom, ${accent}0.5), ${accent}0.1))`,
                  }} />
                  <div style={{
                    width: 7, height: 7, borderRadius: '50%',
                    background: delayed ? 'rgba(239,68,68,0.8)' : `${accent}0.8)`,
                    boxShadow: delayed ? '0 0 6px rgba(239,68,68,0.4)' : `0 0 6px ${accent}0.4)`,
                  }} />
                </div>
              </div>
            )
          })
        } catch { return null }
      })()}

      {/* ── TigerSight orange alert tooltips — all alerts shown simultaneously ── */}
      {showTooltips && tigerSightActive && journeyAlerts.length > 0 && (() => {
        try {
          const vp = new WebMercatorViewport({ width: window.innerWidth, height: window.innerHeight, ...viewState })
          const TS_STEM = 44
          return journeyAlerts.map((alert) => {
            const pos = alert.alert_start_position
            if (!pos) return null
            const [sx, sy] = vp.project([pos.lon, pos.lat])
            if (sx < -100 || sx > window.innerWidth + 100 || sy < -100 || sy > window.innerHeight + 100) return null
            const isStoppage = alert.alert_name === 'long_stoppage'
            const alertLabel = alert.alert_name === 'long_stoppage' ? 'Long Stoppage'
              : alert.alert_name === 'route_deviation' ? 'Route Deviation'
              : alert.alert_name === 'transit_delay' ? 'Transit Delay'
              : alert.alert_name === 'sta_breach' ? 'STA Breach'
              : alert.alert_name === 'untracked' ? 'Untracked'
              : alert.alert_name.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
            const isHighlighted = alert.alert_id === hoveredAlertId
            return (
              <div key={`ts-alert-${alert.alert_id}`} style={{
                position: 'absolute', left: sx, top: sy - TS_STEM, zIndex: 19, pointerEvents: 'none',
                transform: 'translate(-50%, -100%)',
                transition: 'transform 0.3s ease, filter 0.3s ease',
                filter: isHighlighted ? 'brightness(1.2)' : 'none',
              }}>
                <div style={{
                  padding: '8px 12px',
                  borderRadius: '8px',
                  background: 'rgba(15,23,42,0.92)',
                  backdropFilter: 'blur(12px)',
                  WebkitBackdropFilter: 'blur(12px)',
                  border: `1px solid rgba(254,142,17,${isHighlighted ? '0.6' : '0.3'})`,
                  boxShadow: isHighlighted
                    ? '0 4px 20px rgba(0,0,0,0.4), 0 0 16px rgba(254,142,17,0.3)'
                    : '0 4px 20px rgba(0,0,0,0.4), 0 0 12px rgba(254,142,17,0.1)',
                  maxWidth: '220px',
                  whiteSpace: 'nowrap',
                  transition: 'border-color 0.3s, box-shadow 0.3s',
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 3 }}>
                    {isStoppage ? (
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#FE8E11" strokeWidth="2.5" strokeLinecap="round">
                        <circle cx="12" cy="12" r="10" /><rect x="9" y="9" width="6" height="6" rx="1" />
                      </svg>
                    ) : (
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#FE8E11" strokeWidth="2.5" strokeLinecap="round">
                        <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
                        <line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" />
                      </svg>
                    )}
                    <span style={{ fontSize: 11, fontWeight: 700, color: '#FE8E11' }}>{alertLabel}</span>
                    {alert.alert_duration > 0 && (
                      <span style={{
                        fontSize: 9, fontWeight: 600, padding: '1px 5px', borderRadius: '4px',
                        background: 'rgba(254,142,17,0.18)', color: '#FE8E11', marginLeft: 'auto',
                      }}>
                        {formatDur(alert.alert_duration)}
                      </span>
                    )}
                  </div>
                  {alert.alert_display_text && (
                    <p style={{ fontSize: 10, color: 'rgba(255,255,255,0.65)', margin: '0 0 2px', lineHeight: 1.3, whiteSpace: 'normal' }}>
                      {alert.alert_display_text}
                    </p>
                  )}
                  {alert.alert_start_location && (
                    <span style={{ fontSize: 9, color: 'rgba(255,255,255,0.3)' }}>
                      {alert.alert_start_location}
                    </span>
                  )}
                </div>
                {/* Stem + dot */}
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                  <div style={{
                    width: 1.5, height: TS_STEM - 12,
                    background: `linear-gradient(to bottom, rgba(254,142,17,${isHighlighted ? '0.8' : '0.5'}), rgba(254,142,17,0.1))`,
                    transition: 'background 0.3s',
                  }} />
                  <div style={{
                    width: isHighlighted ? 10 : 8, height: isHighlighted ? 10 : 8, borderRadius: '50%',
                    background: '#FE8E11',
                    boxShadow: `0 0 ${isHighlighted ? '12' : '8'}px rgba(254,142,17,0.6)`,
                    transition: 'width 0.3s, height 0.3s, box-shadow 0.3s',
                  }} />
                </div>
              </div>
            )
          })
        } catch { return null }
      })()}

      {/* ── TigerSight orange stop tooltips — origin, via, destination ── */}
      {showTooltips && tigerSightActive && vehicleTrackingDetails && vehicleTrackingDetails.stops.length > 0 && (() => {
        try {
          const vp = new WebMercatorViewport({ width: window.innerWidth, height: window.innerHeight, ...viewState })
          const TS_STOP_STEM = 40
          const tsStopColor: Record<string, string> = {
            origin: '#22C55E', destination: '#DD6A00', via: '#38BDF8',
          }
          const tsStopLabel: Record<string, string> = {
            origin: 'Origin', destination: 'Destination', via: 'Via Stop',
          }
          return vehicleTrackingDetails.stops.map((stop, idx) => {
            if (!stop.point || (!stop.point.lat && !stop.point.lon)) return null
            if (stop.point.lat === 0 && stop.point.lon === 0) return null
            const [sx, sy] = vp.project([stop.point.lon, stop.point.lat])
            if (sx < -100 || sx > window.innerWidth + 100 || sy < -100 || sy > window.innerHeight + 100) return null
            const t = stop.journey_stop_type
            const label = tsStopLabel[t] || 'Stop'
            const name = stop.display_name || stop.branch_name || stop.branch_address_label || ''
            const accentColor = tsStopColor[t] || '#FE8E11'
            return (
              <div key={`ts-stop-${idx}`} style={{ position: 'absolute', left: sx, top: sy - TS_STOP_STEM, zIndex: 17, pointerEvents: 'none', transform: 'translate(-50%, -100%)' }}>
                <div style={{
                  padding: '6px 10px',
                  borderRadius: '8px',
                  background: 'rgba(15,23,42,0.92)',
                  backdropFilter: 'blur(12px)',
                  WebkitBackdropFilter: 'blur(12px)',
                  border: '1px solid rgba(254,142,17,0.25)',
                  boxShadow: '0 4px 16px rgba(0,0,0,0.35), 0 0 8px rgba(254,142,17,0.08)',
                  maxWidth: '200px',
                  whiteSpace: 'nowrap',
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginBottom: 2 }}>
                    <span style={{
                      fontSize: 8, fontWeight: 700, padding: '1px 5px', borderRadius: '3px', textTransform: 'uppercase', letterSpacing: '0.5px',
                      background: 'rgba(254,142,17,0.15)', color: '#FE8E11',
                    }}>{label}</span>
                    {stop.is_achieved && (
                      <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke={accentColor} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    )}
                  </div>
                  {name && (
                    <p style={{ fontSize: 10, color: 'rgba(255,255,255,0.75)', margin: 0, lineHeight: 1.3, whiteSpace: 'normal', maxWidth: '180px' }}>{name}</p>
                  )}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                  <div style={{ width: 1.5, height: TS_STOP_STEM - 10, background: 'linear-gradient(to bottom, rgba(254,142,17,0.4), rgba(254,142,17,0.1))' }} />
                  <div style={{ width: 7, height: 7, borderRadius: '50%', background: '#FE8E11', boxShadow: '0 0 6px rgba(254,142,17,0.4)' }} />
                </div>
              </div>
            )
          })
        } catch { return null }
      })()}

      {/* Alert tooltip — appears on hover over geofence or deviation segment */}
      {showTooltips && alertTooltip && !isReplaying && (
        <div style={{
          position: 'absolute',
          left: alertTooltip.x + 12,
          top: alertTooltip.y - 8,
          zIndex: 20,
          pointerEvents: 'none',
          maxWidth: '280px',
          padding: '12px 14px',
          borderRadius: '12px',
          background: 'rgba(15,23,42,0.92)',
          backdropFilter: 'blur(16px)',
          WebkitBackdropFilter: 'blur(16px)',
          border: '1px solid rgba(239,68,68,0.25)',
          borderLeft: '3px solid #EF4444',
          boxShadow: '0 8px 32px rgba(0,0,0,0.4)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
            {alertTooltip.kind === 'stoppage' ? (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#EF4444" strokeWidth="2" strokeLinecap="round">
                <circle cx="12" cy="12" r="10" /><rect x="9" y="9" width="6" height="6" rx="1" />
              </svg>
            ) : (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#EF4444" strokeWidth="2" strokeLinecap="round">
                <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
                <line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" />
              </svg>
            )}
            <span style={{ fontSize: 13, fontWeight: 600, color: '#EF4444' }}>
              {alertTooltip.kind === 'stoppage' ? 'Long Stoppage' : alertTooltip.kind === 'transit_delay' ? 'Transit Delay' : 'Route Deviation'}
            </span>
          </div>
          {alertTooltip.alert.alert_display_text && (
            <p style={{ fontSize: 12, color: 'rgba(255,255,255,0.75)', margin: '0 0 6px', lineHeight: 1.4 }}>
              {alertTooltip.alert.alert_display_text}
            </p>
          )}
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            {alertTooltip.alert.alert_duration > 0 && (
              <span style={{
                fontSize: 10, fontWeight: 600, padding: '2px 8px', borderRadius: '6px',
                background: 'rgba(239,68,68,0.15)', color: '#F87171',
              }}>
                {formatDur(alertTooltip.alert.alert_duration)}
              </span>
            )}
            {alertTooltip.alert.alert_start_location && (
              <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.45)' }}>
                {alertTooltip.alert.alert_start_location}
              </span>
            )}
          </div>
        </div>
      )}

      {/* ── Floating map controls panel — bottom-right gear button + dropdown ── */}
      <div ref={mapControlsRef} style={{ position: 'absolute', right: 20, bottom: 20, zIndex: 15 }}>
        {/* Gear button */}
        <button
          onClick={() => setShowMapControls(prev => !prev)}
          style={{
            width: 36, height: 36, borderRadius: '10px', border: '1px solid rgba(255,255,255,0.12)',
            background: 'linear-gradient(135deg, rgba(15,23,42,0.85), rgba(30,41,59,0.8))',
            backdropFilter: 'blur(16px)', WebkitBackdropFilter: 'blur(16px)',
            boxShadow: '0 4px 16px rgba(0,0,0,0.4)',
            cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
            transition: 'transform 0.2s, border-color 0.2s',
            transform: showMapControls ? 'rotate(60deg)' : 'rotate(0deg)',
            borderColor: showMapControls ? 'rgba(56,189,248,0.4)' : 'rgba(255,255,255,0.12)',
          }}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.7)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83 0 2 2 0 010-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 112.83-2.83l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z" />
          </svg>
        </button>

        {/* Dropdown panel */}
        {showMapControls && (
          <div style={{
            position: 'absolute', bottom: 44, right: 0,
            padding: '12px 14px', borderRadius: '12px',
            background: 'linear-gradient(135deg, rgba(15,23,42,0.92), rgba(30,41,59,0.88))',
            backdropFilter: 'blur(20px) saturate(1.4)', WebkitBackdropFilter: 'blur(20px) saturate(1.4)',
            border: '1px solid rgba(255,255,255,0.1)',
            boxShadow: '0 8px 32px rgba(0,0,0,0.5), 0 0 0 1px rgba(255,255,255,0.04)',
            minWidth: '180px',
            animation: 'exc-fade-up 0.15s ease-out',
          }}>
            <div style={{ fontSize: 10, fontWeight: 700, color: 'rgba(255,255,255,0.35)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 10 }}>
              Map Controls
            </div>

            {/* Toggle: Show Tooltips */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
              <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.75)', fontWeight: 500 }}>Show Tooltips</span>
              <button
                onClick={() => setShowTooltips(prev => !prev)}
                style={{
                  width: 36, height: 20, borderRadius: 10, border: 'none', cursor: 'pointer',
                  background: showTooltips ? 'rgba(56,189,248,0.6)' : 'rgba(255,255,255,0.15)',
                  position: 'relative', transition: 'background 0.2s',
                }}
              >
                <div style={{
                  width: 16, height: 16, borderRadius: '50%', background: '#fff',
                  position: 'absolute', top: 2,
                  left: showTooltips ? 18 : 2,
                  transition: 'left 0.2s',
                  boxShadow: '0 1px 4px rgba(0,0,0,0.3)',
                }} />
              </button>
            </div>

            {/* Toggle: 3D Truck */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
              <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.75)', fontWeight: 500 }}>3D Truck</span>
              <button
                onClick={() => setUse3dTruck(prev => !prev)}
                style={{
                  width: 36, height: 20, borderRadius: 10, border: 'none', cursor: 'pointer',
                  background: use3dTruck ? 'rgba(56,189,248,0.6)' : 'rgba(255,255,255,0.15)',
                  position: 'relative', transition: 'background 0.2s',
                }}
              >
                <div style={{
                  width: 16, height: 16, borderRadius: '50%', background: '#fff',
                  position: 'absolute', top: 2,
                  left: use3dTruck ? 18 : 2,
                  transition: 'left 0.2s',
                  boxShadow: '0 1px 4px rgba(0,0,0,0.3)',
                }} />
              </button>
            </div>

            {/* Toggle: 3D Buildings */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.75)', fontWeight: 500 }}>3D Buildings</span>
              <button
                onClick={() => setShow3dBuildings(prev => !prev)}
                style={{
                  width: 36, height: 20, borderRadius: 10, border: 'none', cursor: 'pointer',
                  background: show3dBuildings ? 'rgba(56,189,248,0.6)' : 'rgba(255,255,255,0.15)',
                  position: 'relative', transition: 'background 0.2s',
                }}
              >
                <div style={{
                  width: 16, height: 16, borderRadius: '50%', background: '#fff',
                  position: 'absolute', top: 2,
                  left: show3dBuildings ? 18 : 2,
                  transition: 'left 0.2s',
                  boxShadow: '0 1px 4px rgba(0,0,0,0.3)',
                }} />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function formatDur(mins: number): string {
  if (mins < 60) return `${mins} min`
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return m > 0 ? `${h}h ${m}m` : `${h}h`
}
