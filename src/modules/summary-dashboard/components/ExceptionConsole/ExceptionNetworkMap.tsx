import { useState, useMemo, useEffect, useRef, useCallback } from 'react'
import DeckGL from '@deck.gl/react'
import { FlyToInterpolator } from '@deck.gl/core'
import { ScatterplotLayer, PathLayer, TextLayer } from '@deck.gl/layers'
import { HexagonLayer } from '@deck.gl/aggregation-layers'
import { ScenegraphLayer } from '@deck.gl/mesh-layers'
import { PathStyleExtension } from '@deck.gl/extensions'
import MapLibreMap from 'react-map-gl/maplibre'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { ExceptionItem, Severity, ExceptionCategory } from '../../data/exceptionCommandService'
import type { LiveVehicleLocation, JourneyTrackingDetails, PathPoint } from '../../data/liveVehicleService'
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
}

const INITIAL_VIEW = {
  longitude: 78.9629,
  latitude: 22.5937,
  zoom: 4.5,
  pitch: 0,
  bearing: 0,
  minZoom: 3,
  maxZoom: 15,
}

const MAP_STYLE = {
  version: 8 as const,
  sources: {
    'raster-tiles': {
      type: 'raster' as const,
      tiles: [
        'https://a.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
        'https://b.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
        'https://c.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
      ],
      tileSize: 256,
      attribution: '',
    },
  },
  layers: [
    { id: 'base-tiles', type: 'raster' as const, source: 'raster-tiles', minzoom: 0, maxzoom: 22 },
  ],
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

// FT DS vehicle colors — SLA-based: on-time (green) vs delayed (red)
const VEHICLE_ONTIME_COLOR: [number, number, number, number] = [STOP_COLORS.ORIGIN[0], STOP_COLORS.ORIGIN[1], STOP_COLORS.ORIGIN[2], 200] // positive-600 green
const VEHICLE_DELAYED_COLOR: [number, number, number, number] = [ALERT_COLORS.ICON[0], ALERT_COLORS.ICON[1], ALERT_COLORS.ICON[2], 200] // danger-600 red
const VEHICLE_SELECTED_COLOR: [number, number, number, number] = [167, 139, 250, 255]

// Glow ring colors for SLA status
const GLOW_ONTIME: [number, number, number, number] = [STOP_COLORS.ORIGIN[0], STOP_COLORS.ORIGIN[1], STOP_COLORS.ORIGIN[2], 15]
const GLOW_DELAYED: [number, number, number, number] = [ALERT_COLORS.ICON[0], ALERT_COLORS.ICON[1], ALERT_COLORS.ICON[2], 15]

const TRUCK_MODEL_URL = '/truck.glb'

/** Map live-lite alert_name values to ExceptionCategory */
const ALERT_TO_CATEGORY: Record<string, ExceptionCategory> = {
  long_stoppage: 'long_stoppages',
  route_deviation: 'route_deviations',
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
}: ExceptionNetworkMapProps) {
  const [webglReady, setWebglReady] = useState(false)
  const [showHeatmap, setShowHeatmap] = useState(true)
  const [showVehicles, setShowVehicles] = useState(true)
  const { currentZoom, onViewStateChange: onZoomChange, showHeatmap: zoomShowHeatmap, showScatter: zoomShowScatter, showHexFlat: _showHexFlat, showHexExtruded: _showHexExtruded } = useZoomLayerSwitch(4.5)
  const [tooltip, setTooltip] = useState<{ x: number; y: number; item: ExceptionItem } | null>(null)
  const [vehicleTooltip, setVehicleTooltip] = useState<{ x: number; y: number; item: LiveVehicleLocation } | null>(null)
  const pulseRef = useRef(0)
  const pulseIntervalRef = useRef<ReturnType<typeof setInterval>>(0 as any)
  const [_pulseTick, setPulseTick] = useState(0)

  // ── Controlled view state for smooth fly-to animations ──
  const [viewState, setViewState] = useState(INITIAL_VIEW)
  const handleViewStateChange = useCallback(({ viewState: vs }: any) => {
    setViewState(vs)
    onZoomChange({ viewState: vs })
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

  // Camera follow during replay — smoothly pan to truck's interpolated position
  useEffect(() => {
    if (!isFollowingReplay || !isReplaying || journeyPath.length < 2) return
    const pos = interpolateAlongPath(journeyPath, replayProgress)
    setViewState(prev => ({
      ...prev,
      longitude: pos.lng,
      latitude: pos.lat,
      zoom: Math.max(prev.zoom, 10),
      transitionDuration: 200,
      transitionInterpolator: new FlyToInterpolator(),
    } as any))
  }, [isFollowingReplay, isReplaying, replayProgress, journeyPath])

  // When replay stops (but vehicle still selected), fly back to truck's live GPS position
  const prevReplayingRef = useRef(isReplaying)
  useEffect(() => {
    const wasReplaying = prevReplayingRef.current
    prevReplayingRef.current = isReplaying
    if (wasReplaying && !isReplaying && selectedVehicleId) {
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
  }, [isReplaying, selectedVehicleId, liveVehicles])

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

  // ── OSRM planned route between origin & destination when a vehicle is selected ──
  const [osrmPlannedRoute, setOsrmPlannedRoute] = useState<[number, number][] | null>(null)
  useEffect(() => {
    if (!selectedVehicleId || !vehicleTrackingDetails) {
      setOsrmPlannedRoute(null)
      return
    }
    const origin = vehicleTrackingDetails.plannedRoute.find(p => p.stopType === 'origin')
    const dest = vehicleTrackingDetails.plannedRoute.find(p => p.stopType === 'destination')
    if (!origin || !dest) { setOsrmPlannedRoute(null); return }

    const cache = osrmCacheRef.current
    const key = `${origin.lon.toFixed(3)},${origin.lat.toFixed(3)}-${dest.lon.toFixed(3)},${dest.lat.toFixed(3)}`
    const hit = cache.get(key)
    if (hit) { setOsrmPlannedRoute(hit); return }

    let cancelled = false
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 8000)

    fetch(
      `https://router.project-osrm.org/route/v1/driving/${origin.lon},${origin.lat};${dest.lon},${dest.lat}?overview=full&geometries=geojson`,
      { signal: controller.signal },
    )
      .then(r => r.json())
      .then(data => {
        clearTimeout(timeout)
        if (!cancelled && data.code === 'Ok' && data.routes?.[0]?.geometry?.coordinates) {
          const coords = data.routes[0].geometry.coordinates as [number, number][]
          cache.set(key, coords)
          setOsrmPlannedRoute(coords)
        }
      })
      .catch(() => { /* timeout / abort */ })

    return () => { cancelled = true; controller.abort(); clearTimeout(timeout) }
  }, [selectedVehicleId, vehicleTrackingDetails])

  // Pulse animation at ~10fps — used for critical exception glow + selected vehicle indicator
  useEffect(() => {
    const critCount = exceptions.filter(e => e.severity === 'critical').length
    const needsPulse = critCount > 0 || !!selectedVehicleId
    if (!needsPulse) return

    pulseIntervalRef.current = setInterval(() => {
      pulseRef.current = (pulseRef.current + 0.2) % (Math.PI * 2)
      setPulseTick(t => t + 1)
    }, 100)
    return () => clearInterval(pulseIntervalRef.current)
  }, [exceptions, selectedVehicleId])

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
              getFillColor: ALERT_COLORS.ICON as [number, number, number],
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
        result.push(new PathLayer({
          id: 'exc-route-glow',
          data: [{ path: excPlannedPath }],
          getPath: (d: any) => d.path,
          getColor: [ROUTE_COLORS.FORWARD_PLANNED[0], ROUTE_COLORS.FORWARD_PLANNED[1], ROUTE_COLORS.FORWARD_PLANNED[2], 25],
          getWidth: 12,
          widthMinPixels: 6, widthMaxPixels: 16,
          capRounded: true, jointRounded: true, pickable: false,
        }))
        result.push(new PathLayer({
          id: 'exc-route-line',
          data: [{ path: excPlannedPath }],
          getPath: (d: any) => d.path,
          getColor: [ROUTE_COLORS.FORWARD_PLANNED[0], ROUTE_COLORS.FORWARD_PLANNED[1], ROUTE_COLORS.FORWARD_PLANNED[2], 140],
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
      }

      // Draw actual traveled path from path API (solid line on top)
      if (journeyPath.length >= 2) {
        // During replay, only show the portion of the path up to the current replay position
        const replayInterp = isReplaying ? interpolateAlongPath(journeyPath, replayProgress) : null
        const pathSlice = isReplaying && replayInterp
          ? journeyPath.slice(0, replayInterp.segmentIndex + 2).map(p => [p.lng, p.lat] as [number, number])
          : journeyPath.map(p => [p.lng, p.lat] as [number, number])

        // If replaying, replace the last coord with the interpolated position
        if (isReplaying && replayInterp && pathSlice.length > 0) {
          pathSlice[pathSlice.length - 1] = [replayInterp.lng, replayInterp.lat]
        }

        const traveledCoords = pathSlice
        // Glow under traveled path
        result.push(new PathLayer({
          id: 'exc-traveled-glow',
          data: [{ path: traveledCoords }],
          getPath: (d: any) => d.path,
          getColor: [52, 211, 153, 40],
          getWidth: 14,
          widthMinPixels: 6, widthMaxPixels: 18,
          capRounded: true, jointRounded: true, pickable: false,
        }))
        // Solid traveled line
        result.push(new PathLayer({
          id: 'exc-traveled-line',
          data: [{ path: traveledCoords }],
          getPath: (d: any) => d.path,
          getColor: [52, 211, 153, 220],
          getWidth: 4,
          widthMinPixels: 2, widthMaxPixels: 6,
          capRounded: true, jointRounded: true, pickable: false,
        }))
      }

      // Current vehicle location — prominent pulsing cyan marker (uses live-lite GPS or replay position)
      if (selVehicle.length > 0) {
        const replayPos = isReplaying && journeyPath.length >= 2
          ? interpolateAlongPath(journeyPath, replayProgress)
          : null

        const getPos = (d: LiveVehicleLocation): [number, number] =>
          replayPos ? [replayPos.lng, replayPos.lat] : [d.longitude, d.latitude]

        const pulse = Math.sin(pulseRef.current) * 0.5 + 0.5
        result.push(
          new ScatterplotLayer<LiveVehicleLocation>({
            id: 'exc-selected-vehicle-pulse',
            data: selVehicle,
            getPosition: getPos,
            getRadius: 800 + pulse * 400,
            getFillColor: [56, 189, 248, Math.round(8 + pulse * 12)],
            getLineColor: [56, 189, 248, Math.round(40 + pulse * 60)],
            lineWidthMinPixels: 2,
            stroked: true, filled: true, pickable: false,
            radiusMinPixels: 22 + Math.round(pulse * 8), radiusMaxPixels: 44,
          }),
          new ScatterplotLayer<LiveVehicleLocation>({
            id: 'exc-selected-vehicle-ring',
            data: selVehicle,
            getPosition: getPos,
            getRadius: 350,
            getFillColor: [56, 189, 248, 30],
            getLineColor: [56, 189, 248, 200],
            lineWidthMinPixels: 2.5,
            stroked: true, filled: true, pickable: false,
            radiusMinPixels: 12, radiusMaxPixels: 24,
          }),
          new ScenegraphLayer<LiveVehicleLocation>({
            id: 'exc-selected-vehicle-3d',
            data: selVehicle,
            scenegraph: TRUCK_MODEL_URL,
            getPosition: (d) => replayPos ? [replayPos.lng, replayPos.lat, 0] : [d.longitude, d.latitude, 0],
            getOrientation: replayPos
              ? () => [0, 270 - replayPos.bearing, 90] as [number, number, number]
              : (d: LiveVehicleLocation) => [0, d.bearing != null ? 270 - d.bearing : 270, 90] as [number, number, number],
            getColor: VEHICLE_SELECTED_COLOR,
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
          new TextLayer<LiveVehicleLocation>({
            id: 'exc-selected-vehicle-label',
            data: selVehicle,
            getPosition: (d: LiveVehicleLocation) => replayPos ? [replayPos.lng, replayPos.lat] : [d.longitude, d.latitude],
            getText: () => isReplaying ? 'REPLAY' : 'LIVE',
            getSize: 11,
            getColor: isReplaying ? [167, 139, 250, 220] : [56, 189, 248, 220],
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
      }

      // Stop labels for exceptions view
      if (vehicleTrackingDetails && vehicleTrackingDetails.plannedRoute.length >= 2) {
        const labelStops = vehicleTrackingDetails.plannedRoute
          .filter(p => p.stopType === 'origin' || p.stopType === 'destination')
          .map(p => ({
            position: [p.lon, p.lat] as [number, number],
            label: p.stopType === 'origin' ? 'ORIGIN' : 'DEST',
            name: p.name || '',
          }))
        result.push(new TextLayer<{ position: [number, number]; label: string; name: string }>({
          id: 'exc-stop-labels',
          data: labelStops,
          getPosition: (d: { position: [number, number]; label: string; name: string }) => d.position,
          getText: (d: { position: [number, number]; label: string; name: string }) => d.name ? `${d.label}\n${d.name}` : d.label,
          getSize: 10,
          getColor: [255, 255, 255, 180],
          getPixelOffset: [0, -22],
          fontFamily: 'system-ui, -apple-system, sans-serif',
          fontWeight: 600,
          outlineWidth: 3,
          outlineColor: [0, 0, 0, 200],
          getTextAnchor: 'middle',
          getAlignmentBaseline: 'bottom',
          pickable: false,
          maxWidth: 200,
        } as any))
      }
    }

    // Live vehicle layers — only shown in vehicles view, hidden when a single vehicle is focused
    if (isVehiclesView && showVehicles && liveVehicles.length > 0 && !hasSelection) {
      // ScatterplotLayer dots — color by SLA: green = on-time, red = delayed
      result.push(
        new ScatterplotLayer<LiveVehicleLocation>({
          id: 'live-vehicles-dots',
          data: liveVehicles,
          getPosition: (d) => [d.longitude, d.latitude],
          getRadius: 300,
          radiusMinPixels: 4,
          radiusMaxPixels: 10,
          getFillColor: (d) =>
            d.slaStatus === 'DELAYED'
              ? VEHICLE_DELAYED_COLOR
              : VEHICLE_ONTIME_COLOR,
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
        // Route glow
        result.push(new PathLayer({
          id: 'vehicle-route-glow',
          data: [{ path: vehPlannedPath }],
          getPath: (d: any) => d.path,
          getColor: [ROUTE_COLORS.FORWARD_PLANNED[0], ROUTE_COLORS.FORWARD_PLANNED[1], ROUTE_COLORS.FORWARD_PLANNED[2], 25],
          getWidth: 12,
          widthMinPixels: 6,
          widthMaxPixels: 16,
          capRounded: true, jointRounded: true, pickable: false,
        }))
        // Route line (dashed)
        result.push(new PathLayer({
          id: 'vehicle-route-line',
          data: [{ path: vehPlannedPath }],
          getPath: (d: any) => d.path,
          getColor: [ROUTE_COLORS.FORWARD_PLANNED[0], ROUTE_COLORS.FORWARD_PLANNED[1], ROUTE_COLORS.FORWARD_PLANNED[2], 140],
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
      }

      // Draw actual traveled path from path API (solid green line on top)
      if (journeyPath.length >= 2) {
        // During replay, only show the portion of the path up to the current replay position
        const replayInterp = isReplaying ? interpolateAlongPath(journeyPath, replayProgress) : null
        const pathSlice = isReplaying && replayInterp
          ? journeyPath.slice(0, replayInterp.segmentIndex + 2).map(p => [p.lng, p.lat] as [number, number])
          : journeyPath.map(p => [p.lng, p.lat] as [number, number])

        // If replaying, replace the last coord with the interpolated position
        if (isReplaying && replayInterp && pathSlice.length > 0) {
          pathSlice[pathSlice.length - 1] = [replayInterp.lng, replayInterp.lat]
        }

        const traveledCoords = pathSlice
        // Glow under traveled path
        result.push(new PathLayer({
          id: 'vehicle-traveled-glow',
          data: [{ path: traveledCoords }],
          getPath: (d: any) => d.path,
          getColor: [52, 211, 153, 40],
          getWidth: 14,
          widthMinPixels: 6, widthMaxPixels: 18,
          capRounded: true, jointRounded: true, pickable: false,
        }))
        // Solid traveled line
        result.push(new PathLayer({
          id: 'vehicle-traveled-line',
          data: [{ path: traveledCoords }],
          getPath: (d: any) => d.path,
          getColor: [52, 211, 153, 220],
          getWidth: 4,
          widthMinPixels: 2, widthMaxPixels: 6,
          capRounded: true, jointRounded: true, pickable: false,
        }))
      }

      // Current vehicle location — 3D truck (uses live-lite GPS or replay position)
      if (selVehicle.length > 0) {
        const replayPos = isReplaying && journeyPath.length >= 2
          ? interpolateAlongPath(journeyPath, replayProgress)
          : null

        // Orientation getter — during replay, use interpolated bearing; otherwise live GPS bearing
        const getOrientation = replayPos
          ? () => [0, 270 - replayPos.bearing, 90] as [number, number, number]
          : (d: LiveVehicleLocation) => [0, d.bearing != null ? 270 - d.bearing : 270, 90] as [number, number, number]

        // 3D truck at current GPS or replay position
        result.push(
          new ScenegraphLayer<LiveVehicleLocation>({
            id: 'selected-vehicle-3d',
            data: selVehicle,
            scenegraph: TRUCK_MODEL_URL,
            getPosition: (d) => replayPos ? [replayPos.lng, replayPos.lat, 0] : [d.longitude, d.latitude, 0],
            getOrientation: getOrientation,
            getColor: VEHICLE_SELECTED_COLOR,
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
          // "LIVE" or "REPLAY" label under the vehicle
          new TextLayer<LiveVehicleLocation>({
            id: 'selected-vehicle-label',
            data: selVehicle,
            getPosition: (d: LiveVehicleLocation) => replayPos ? [replayPos.lng, replayPos.lat] : [d.longitude, d.latitude],
            getText: () => isReplaying ? 'REPLAY' : 'LIVE',
            getSize: 11,
            getColor: isReplaying ? [167, 139, 250, 220] : [56, 189, 248, 220],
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
      }

      // Stop labels (Origin / Destination text)
      if (vehicleTrackingDetails && vehicleTrackingDetails.plannedRoute.length >= 2) {
        const labelStops = vehicleTrackingDetails.plannedRoute
          .filter(p => p.stopType === 'origin' || p.stopType === 'destination')
          .map(p => ({
            position: [p.lon, p.lat] as [number, number],
            label: p.stopType === 'origin' ? 'ORIGIN' : 'DEST',
            name: p.name || '',
          }))
        result.push(new TextLayer<{ position: [number, number]; label: string; name: string }>({
          id: 'vehicle-stop-labels',
          data: labelStops,
          getPosition: (d: { position: [number, number]; label: string; name: string }) => d.position,
          getText: (d: { position: [number, number]; label: string; name: string }) => d.name ? `${d.label}\n${d.name}` : d.label,
          getSize: 10,
          getColor: [255, 255, 255, 180],
          getPixelOffset: [0, -22],
          fontFamily: 'system-ui, -apple-system, sans-serif',
          fontWeight: 600,
          outlineWidth: 3,
          outlineColor: [0, 0, 0, 200],
          getTextAnchor: 'middle',
          getAlignmentBaseline: 'bottom',
          pickable: false,
          maxWidth: 200,
        } as any))
      }
    }

    return result
  }, [viewMode, activeCategoryFilter, exceptions, liveVehicles, showHeatmap, showVehicles, selectedExceptionId, selectedVehicleId, vehicleTrackingDetails, journeyPath, osrmPlannedRoute, hasSelection, onExceptionClick, onVehicleClick, routeCompleted, routeRemaining, routePlanned, isDeviation, detentionEvents, currentZoom, zoomShowHeatmap, zoomShowScatter, _pulseTick, isReplaying, replayProgress])

  if (deferRender || !webglReady) {
    return (
      <div style={{
        width: '100%', height: '100%',
        backgroundColor: '#000000',
      }} />
    )
  }

  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <style>{`
        .maplibregl-ctrl-attrib, .maplibregl-ctrl-logo,
        .maplibregl-ctrl-bottom-left, .maplibregl-ctrl-bottom-right { display: none !important; }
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

      {/* Map controls — bottom-center: action panel when journey selected, else default bar */}
      <div style={{
        position: 'absolute', bottom: '14px', left: '50%', transform: 'translateX(-50%)',
        zIndex: 5, display: 'flex', alignItems: 'center', gap: '8px',
        padding: '6px 8px', borderRadius: '14px',
        background: 'rgba(15,23,42,0.72)',
        backdropFilter: 'blur(16px) saturate(1.4)',
        WebkitBackdropFilter: 'blur(16px) saturate(1.4)',
        border: '1px solid rgba(255,255,255,0.07)',
        boxShadow: '0 4px 24px rgba(0,0,0,0.3)',
      }}>
        {hasSelection ? (
          /* Action panel: replay controls when a journey is selected */
          <>
            {onFollowToggle && (
              <button
                type="button"
                onClick={onFollowToggle}
                title={isFollowingReplay ? 'Stop following' : 'Follow truck'}
                style={{
                  width: '36px', height: '36px', borderRadius: '50%',
                  border: isFollowingReplay ? '1px solid rgba(56,189,248,0.3)' : '1px solid rgba(255,255,255,0.08)',
                  backgroundColor: isFollowingReplay ? 'rgba(56,189,248,0.12)' : 'rgba(255,255,255,0.04)',
                  cursor: 'pointer',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  color: isFollowingReplay ? '#38BDF8' : 'rgba(255,255,255,0.5)',
                  transition: 'all 0.15s',
                }}
                onMouseEnter={e => {
                  e.currentTarget.style.backgroundColor = isFollowingReplay ? 'rgba(56,189,248,0.2)' : 'rgba(255,255,255,0.06)'
                  e.currentTarget.style.color = isFollowingReplay ? '#7DD3FC' : '#fff'
                }}
                onMouseLeave={e => {
                  e.currentTarget.style.backgroundColor = isFollowingReplay ? 'rgba(56,189,248,0.12)' : 'rgba(255,255,255,0.04)'
                  e.currentTarget.style.color = isFollowingReplay ? '#38BDF8' : 'rgba(255,255,255,0.5)'
                }}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <circle cx="12" cy="12" r="4" />
                  <line x1="12" y1="2" x2="12" y2="6" />
                  <line x1="12" y1="18" x2="12" y2="22" />
                  <line x1="2" y1="12" x2="6" y2="12" />
                  <line x1="18" y1="12" x2="22" y2="12" />
                </svg>
              </button>
            )}
            {onReplayPlayPause && journeyPath.length >= 2 && (
              <button
                type="button"
                onClick={onReplayPlayPause}
                title={!isReplaying ? 'Replay journey' : isReplayPaused ? 'Resume replay' : 'Pause replay'}
                style={{
                  width: '36px', height: '36px', borderRadius: '50%',
                  border: isReplaying ? '1px solid rgba(167,139,250,0.3)' : '1px solid rgba(255,255,255,0.08)',
                  backgroundColor: isReplaying ? 'rgba(167,139,250,0.12)' : 'rgba(255,255,255,0.04)',
                  cursor: 'pointer',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  color: isReplaying ? '#A78BFA' : 'rgba(255,255,255,0.5)',
                  transition: 'all 0.15s',
                }}
                onMouseEnter={e => {
                  e.currentTarget.style.backgroundColor = isReplaying ? 'rgba(167,139,250,0.2)' : 'rgba(255,255,255,0.06)'
                  e.currentTarget.style.color = isReplaying ? '#C4B5FD' : '#fff'
                }}
                onMouseLeave={e => {
                  e.currentTarget.style.backgroundColor = isReplaying ? 'rgba(167,139,250,0.12)' : 'rgba(255,255,255,0.04)'
                  e.currentTarget.style.color = isReplaying ? '#A78BFA' : 'rgba(255,255,255,0.5)'
                }}
              >
                {isReplaying && !isReplayPaused ? (
                  /* Pause icon */
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                    <rect x="5" y="4" width="5" height="16" rx="1" />
                    <rect x="14" y="4" width="5" height="16" rx="1" />
                  </svg>
                ) : (
                  /* Play icon */
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                    <polygon points="6,3 20,12 6,21" />
                  </svg>
                )}
              </button>
            )}
            {onReplayStop && isReplaying && (
              <button
                type="button"
                onClick={onReplayStop}
                title="Stop replay"
                style={{
                  width: '36px', height: '36px', borderRadius: '50%',
                  border: '1px solid rgba(239,68,68,0.3)',
                  backgroundColor: 'rgba(239,68,68,0.12)',
                  cursor: 'pointer',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  color: '#F87171',
                  transition: 'all 0.15s',
                }}
                onMouseEnter={e => {
                  e.currentTarget.style.backgroundColor = 'rgba(239,68,68,0.2)'
                  e.currentTarget.style.color = '#FCA5A5'
                }}
                onMouseLeave={e => {
                  e.currentTarget.style.backgroundColor = 'rgba(239,68,68,0.12)'
                  e.currentTarget.style.color = '#F87171'
                }}
              >
                {/* Stop icon */}
                <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                  <rect x="4" y="4" width="16" height="16" rx="2" />
                </svg>
              </button>
            )}
            {onReplaySpeedChange && journeyPath.length >= 2 && (
              <>
                <div style={{ width: '1px', height: '20px', backgroundColor: 'rgba(255,255,255,0.08)' }} />
                <div style={{ display: 'flex', alignItems: 'center', gap: '2px' }}>
                  {[0.5, 1, 2].map(speed => {
                    const isActive = replaySpeed === speed
                    return (
                      <button
                        key={speed}
                        type="button"
                        onClick={() => onReplaySpeedChange(speed)}
                        title={`${speed}x speed`}
                        style={{
                          padding: '4px 10px',
                          borderRadius: '8px',
                          border: isActive ? '1px solid rgba(167,139,250,0.4)' : '1px solid rgba(255,255,255,0.08)',
                          backgroundColor: isActive ? 'rgba(167,139,250,0.15)' : 'rgba(255,255,255,0.04)',
                          color: isActive ? '#A78BFA' : 'rgba(255,255,255,0.5)',
                          fontSize: '11px',
                          fontWeight: 600,
                          cursor: 'pointer',
                          transition: 'all 0.15s',
                          fontVariantNumeric: 'tabular-nums',
                        }}
                        onMouseEnter={e => {
                          if (!isActive) {
                            e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.06)'
                            e.currentTarget.style.color = 'rgba(255,255,255,0.8)'
                          }
                        }}
                        onMouseLeave={e => {
                          if (!isActive) {
                            e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.04)'
                            e.currentTarget.style.color = 'rgba(255,255,255,0.5)'
                          }
                        }}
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
          /* Default bar: Hotspots, Vehicles, legends */
          <>
        <button type="button" onClick={() => setShowHeatmap(!showHeatmap)} style={{
          padding: '5px 14px', borderRadius: '10px',
          border: '1px solid rgba(255,255,255,0.08)',
          backgroundColor: showHeatmap ? 'rgba(99,102,241,0.2)' : 'rgba(255,255,255,0.04)',
          color: showHeatmap ? '#A5B4FC' : 'rgba(255,255,255,0.5)',
          fontSize: '11px', fontWeight: 600, cursor: 'pointer',
          transition: 'all 0.15s',
          letterSpacing: '0.02em',
        }}>
          Hotspots
        </button>

        <button type="button" onClick={() => setShowVehicles(!showVehicles)} style={{
          padding: '5px 14px', borderRadius: '10px',
          border: '1px solid rgba(255,255,255,0.08)',
          backgroundColor: showVehicles ? 'rgba(34,197,94,0.2)' : 'rgba(255,255,255,0.04)',
          color: showVehicles ? '#86EFAC' : 'rgba(255,255,255,0.5)',
          fontSize: '11px', fontWeight: 600, cursor: 'pointer',
          transition: 'all 0.15s',
          letterSpacing: '0.02em',
        }}>
          Vehicles {liveVehicles.length > 0 ? `(${liveVehicles.length})` : ''}
          {liveVehicles.length > 0 && (() => {
            const delayed = liveVehicles.filter(v => v.slaStatus === 'DELAYED').length
            return delayed > 0 ? ` · ${delayed} delayed` : ''
          })()}
        </button>

        <div style={{ width: '1px', height: '18px', backgroundColor: 'rgba(255,255,255,0.08)' }} />

        {/* Severity legend inline */}
        {(['critical', 'high', 'medium', 'low'] as const).map(sev => (
          <div key={sev} style={{ display: 'flex', alignItems: 'center', gap: '4px', padding: '0 4px' }}>
            <span style={{
              width: '6px', height: '6px', borderRadius: '50%',
              backgroundColor: `rgb(${SEVERITY_COLORS[sev].slice(0, 3).join(',')})`,
              boxShadow: `0 0 6px rgba(${SEVERITY_GLOW[sev].join(',')},0.5)`,
            }} />
            <span style={{ fontSize: '10px', color: 'rgba(255,255,255,0.45)', textTransform: 'capitalize' }}>{sev}</span>
          </div>
        ))}

        <div style={{ width: '1px', height: '18px', backgroundColor: 'rgba(255,255,255,0.08)' }} />

        <div style={{ width: '1px', height: '18px', backgroundColor: 'rgba(255,255,255,0.08)' }} />

        {/* Vehicle SLA legend */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px', padding: '0 4px' }}>
          <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: `rgb(${STOP_COLORS.ORIGIN[0]},${STOP_COLORS.ORIGIN[1]},${STOP_COLORS.ORIGIN[2]})`, boxShadow: `0 0 6px rgba(${STOP_COLORS.ORIGIN[0]},${STOP_COLORS.ORIGIN[1]},${STOP_COLORS.ORIGIN[2]},0.5)` }} />
          <span style={{ fontSize: '10px', color: 'rgba(255,255,255,0.45)' }}>On Time</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px', padding: '0 4px' }}>
          <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: `rgb(${ALERT_COLORS.ICON[0]},${ALERT_COLORS.ICON[1]},${ALERT_COLORS.ICON[2]})`, boxShadow: `0 0 6px rgba(${ALERT_COLORS.ICON[0]},${ALERT_COLORS.ICON[1]},${ALERT_COLORS.ICON[2]},0.5)` }} />
          <span style={{ fontSize: '10px', color: 'rgba(255,255,255,0.45)' }}>Delayed</span>
        </div>

        <div style={{ width: '1px', height: '18px', backgroundColor: 'rgba(255,255,255,0.08)' }} />

        <div style={{ display: 'flex', alignItems: 'center', gap: '5px', padding: '0 6px' }}>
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
      {tooltip && (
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
      {vehicleTooltip && !selectedVehicleId && !selectedExceptionId && (() => {
        const v = vehicleTooltip.item
        const isDelayed = v.slaStatus === 'DELAYED'
        const statusColor = isDelayed ? '#FF3533' : '#34D399'
        const statusBg = isDelayed ? 'rgba(255,53,51,0.12)' : 'rgba(52,211,153,0.12)'
        const statusLabel = isDelayed ? 'Delayed' : 'On Time'
        return (
          <div style={{
            position: 'absolute',
            left: Math.min(vehicleTooltip.x + 14, window.innerWidth - 300),
            top: vehicleTooltip.y - 10,
            padding: '14px 16px',
            background: 'rgba(0,0,0,0.95)',
            border: '1px solid #1a1a1a',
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
            {/* Header: Vehicle No + Status badge */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
              <span style={{ fontSize: '14px', fontWeight: 600, color: '#f0f0f0', lineHeight: 1.4 }}>
                {v.vehicleNo || 'Unknown Vehicle'}
              </span>
              <span style={{
                fontSize: '11px', fontWeight: 600, padding: '2px 8px', borderRadius: '4px',
                backgroundColor: statusBg, color: statusColor,
                whiteSpace: 'nowrap', lineHeight: 1.4,
              }}>
                {statusLabel}
              </span>
            </div>

            {/* Divider */}
            <div style={{ height: 0, borderTop: '1px solid rgba(255,255,255,0.06)' }} />

            {/* Info rows */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {(v.origin || v.destination) && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#a0a0a0" strokeWidth="2" strokeLinecap="round" style={{ flexShrink: 0 }}>
                    <circle cx="5" cy="6" r="3" /><circle cx="19" cy="18" r="3" /><line x1="7" y1="8" x2="17" y2="16" />
                  </svg>
                  <span style={{ fontSize: '12px', color: '#d0d0d0', lineHeight: 1.4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {v.origin || '—'} → {v.destination || '—'}
                  </span>
                </div>
              )}
              {v.transporterName && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#a0a0a0" strokeWidth="2" strokeLinecap="round" style={{ flexShrink: 0 }}>
                    <rect x="1" y="3" width="15" height="13" rx="2" /><polygon points="16,8 20,11 20,16 16,16" /><circle cx="5.5" cy="18.5" r="2.5" /><circle cx="18.5" cy="18.5" r="2.5" />
                  </svg>
                  <span style={{ fontSize: '12px', color: '#d0d0d0', lineHeight: 1.4 }}>
                    {v.transporterName}
                  </span>
                </div>
              )}
              {v.driverName && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#a0a0a0" strokeWidth="2" strokeLinecap="round" style={{ flexShrink: 0 }}>
                    <path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2" /><circle cx="12" cy="7" r="4" />
                  </svg>
                  <span style={{ fontSize: '12px', color: '#d0d0d0', lineHeight: 1.4 }}>
                    {v.driverName}
                  </span>
                </div>
              )}
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#a0a0a0" strokeWidth="2" strokeLinecap="round" style={{ flexShrink: 0 }}>
                  <circle cx="12" cy="12" r="10" /><polyline points="12,6 12,12 16,14" />
                </svg>
                <span style={{ fontSize: '12px', color: '#a0a0a0', lineHeight: 1.4 }}>
                  {v.speed > 0 ? `${Math.round(v.speed)} km/h` : 'Stationary'}
                  {v.milestone ? ` · ${v.milestone}` : ''}
                </span>
              </div>
            </div>

            {/* Footer: Journey ID */}
            <div style={{ fontSize: '11px', color: '#666', fontVariantNumeric: 'tabular-nums' }}>
              {v.journeyId}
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
    </div>
  )
}

function formatDur(mins: number): string {
  if (mins < 60) return `${mins} min`
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return m > 0 ? `${h}h ${m}m` : `${h}h`
}
