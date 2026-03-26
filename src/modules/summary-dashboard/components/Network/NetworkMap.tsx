import { useMemo, useState, useRef, useEffect } from 'react'
import { useFTTheme } from 'ft-design-system'
import type { FtMapTheme } from '../../utils/mapTheme'
import { getCartoTileUrlsForTheme, resolveFtMapTheme } from '../../utils/mapTheme'
import { FIGMA_DARK_MAP } from '../ExceptionConsole/figmaDarkMapTokens'
import { FT_NIGHT_MAP } from '../ExceptionConsole/ftNightMapTokens'
import MapBasemapVeil from '../ExceptionConsole/shared/MapBasemapVeil'
import DeckGL from '@deck.gl/react'
import { ScatterplotLayer, ArcLayer, TextLayer, PathLayer, PolygonLayer } from '@deck.gl/layers'
import { createIndiaBoundaryLayer } from '../../../../map/layers/indiaBoundaryLayer'
import MapLibreMap from 'react-map-gl/maplibre'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { NetworkFacility, NetworkConsignee, NetworkTrip } from '../../data/networkData'
import type { BranchForNetwork } from '../../data/branchApiService'
import { getFacilityColor, type FacilityType } from '../../data/networkData'

const buildDarkMapStyle = (theme: FtMapTheme) => {
  const tiles = getCartoTileUrlsForTheme(theme)
  const fillExtrusionColor =
    theme === 'light'
      ? (['interpolate', ['linear'], ['get', 'render_height'], 0, 'lightgray', 200, 'royalblue', 400, 'lightblue'] as const)
      : theme === 'night'
        ? (['interpolate', ['linear'], ['get', 'render_height'], 0, FT_NIGHT_MAP.bgPrimary, 200, FT_NIGHT_MAP.bgSecondary, 400, FT_NIGHT_MAP.borderPrimary] as const)
        : (['interpolate', ['linear'], ['get', 'render_height'], 0, FIGMA_DARK_MAP.bgPrimary, 200, FIGMA_DARK_MAP.bgSecondary, 400, FIGMA_DARK_MAP.borderPrimary] as const)

  return {
    version: 8 as const,
    sources: {
      'raster-tiles': {
        type: 'raster' as const,
        tiles,
        tileSize: 256,
        attribution: '',
      },
      'openfreemap': {
        type: 'vector' as const,
        url: 'https://tiles.openfreemap.org/planet',
      },
    },
    layers: [
      { id: 'base-tiles', type: 'raster' as const, source: 'raster-tiles', minzoom: 0, maxzoom: 22 },
      {
        id: '3d-buildings',
        source: 'openfreemap',
        'source-layer': 'building',
        type: 'fill-extrusion' as const,
        minzoom: 15,
        filter: ['!=', ['get', 'hide_3d'], true],
        paint: {
          'fill-extrusion-color': fillExtrusionColor,
          'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 15, 0, 16, ['*', ['get', 'render_height'], 3]],
          'fill-extrusion-base': ['case', ['>=', ['get', 'zoom'], 16], ['get', 'render_min_height'], 0],
          'fill-extrusion-opacity': theme === 'light' ? 0.5 : 0.7,
        },
      },
    ],
  }
}

export interface ArcData {
  sourcePosition: [number, number]
  targetPosition: [number, number]
  sourceName?: string
  targetName?: string
  count?: number
  laneId?: string
  /** When set, arc is from journey data: identifies the consignee (or origin for inbound) for selection */
  consigneeKey?: string
  performance?: 'healthy' | 'moderate' | 'high_delay'
}

const LANE_PERFORMANCE_COLOR: Record<string, [number, number, number, number]> = {
  healthy: [34, 197, 94, 200],
  moderate: [234, 179, 8, 200],
  high_delay: [239, 68, 68, 200],
}

/** Arc color by inbound/outbound (pastel); when Served Consignees is on */
const ARC_DIRECTION_COLOR: Record<'inbound' | 'outbound', [number, number, number, number]> = {
  inbound: [147, 197, 253, 220],
  outbound: [254, 215, 170, 220],
}

const TRIP_STATUS_COLOR: Record<string, [number, number, number, number]> = {
  on_time: [34, 197, 94, 220],
  delayed: [234, 179, 8, 220],
  at_risk: [239, 68, 68, 220],
}

/** Build a polygon approximating a circle (for geofence radius in meters). */
function circlePolygon(lng: number, lat: number, radiusMeters: number, segments = 32): number[][] {
  const ring: number[][] = []
  const latDegPerM = 1 / 111320
  const lngDegPerM = 1 / (111320 * Math.cos((lat * Math.PI) / 180))
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2
    ring.push([
      lng + (radiusMeters * lngDegPerM) * Math.cos(a),
      lat + (radiusMeters * latDegPerM) * Math.sin(a),
    ])
  }
  return ring
}

/** Interpolate position along path: progress 0 = start, 1 = end. */
function interpolatePath(path: [number, number][], progress: number): [number, number] {
  if (!path.length) return [0, 0]
  if (path.length === 1 || progress <= 0) return path[0]
  if (progress >= 1) return path[path.length - 1]
  const i = progress * (path.length - 1)
  const idx = Math.floor(i)
  const t = i - idx
  const a = path[idx]
  const b = path[Math.min(idx + 1, path.length - 1)]
  return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]
}

/** Path from start up to progress (0–1); last segment truncated for smooth animation. */
function pathUpToProgress(path: [number, number][], progress: number): [number, number][] {
  if (!path.length || progress <= 0) return [path[0]].filter(Boolean) as [number, number][]
  if (progress >= 1) return path
  const i = progress * (path.length - 1)
  const idx = Math.floor(i)
  const t = i - idx
  const result = path.slice(0, idx + 1) as [number, number][]
  if (t > 1e-6 && idx + 1 < path.length) {
    const a = path[idx]
    const b = path[idx + 1]
    result.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])])
  }
  return result
}

/** Trail animation: one full path loop in ms (TripsLayer-style slow trail). */
const TRIP_TRAIL_LOOP_DURATION_MS = 60_000

interface NetworkMapProps {
  facilities: (NetworkFacility | BranchForNetwork)[]
  consignees: NetworkConsignee[]
  arcs: ArcData[]
  showConsigneeLabels: boolean
  showLanePerformance: boolean
  showLiveTrips: boolean
  liveTrips: NetworkTrip[]
  geofencePolygon: number[][][] | null
  viewState: { longitude: number; latitude: number; zoom: number; pitch: number; bearing: number }
  onViewStateChange?: (args: { viewState: { longitude: number; latitude: number; zoom: number; pitch: number; bearing: number } }) => void
  selectedFacilityId?: string | null
  selectedLaneId?: string | null
  onFacilityClick?: (id: string) => void
  onLaneClick?: (laneId: string) => void
  /** When an arc with consigneeKey is clicked (e.g. Served Consignees mode) */
  onArcClick?: (arc: ArcData) => void
  onResetView?: () => void
  onClearSelection?: () => void
  /** When set, arcs use direction color: inbound = blue, outbound = orange (overrides default unless showLanePerformance per-arc) */
  arcDirection?: 'inbound' | 'outbound' | null
  /** When set, the arc with this consigneeKey is highlighted and others are lightened */
  selectedConsigneeKey?: string | null
  /** Active trips to show: path (current → destination), current position marker, destination marker */
  tripJourneys?: Array<{ journey_id: string; current_lat: number; current_lng: number; dest_lat: number; dest_lng: number; path?: [number, number][]; origin_lat?: number; origin_lng?: number; vehicle_number?: string; destination_city?: string }>
}

export default function NetworkMap({
  facilities,
  consignees,
  arcs,
  showConsigneeLabels,
  showLanePerformance,
  showLiveTrips,
  liveTrips,
  geofencePolygon,
  viewState,
  onViewStateChange,
  selectedFacilityId,
  selectedLaneId,
  onFacilityClick,
  onLaneClick,
  onArcClick,
  onResetView,
  onClearSelection,
  arcDirection = null,
  selectedConsigneeKey = null,
  tripJourneys = [],
}: NetworkMapProps) {
  const { isDark, isNight } = useFTTheme()
  const mapTheme = useMemo(() => resolveFtMapTheme(isDark, isNight), [isDark, isNight])
  const darkMapStyle = useMemo(() => buildDarkMapStyle(mapTheme), [mapTheme])

  const [consigneeTooltip, setConsigneeTooltip] = useState<{ x: number; y: number; c: NetworkConsignee } | null>(null)
  const [facilityTooltip, setFacilityTooltip] = useState<{
    x: number
    y: number
    name: string
    coordinateSource?: 'direct' | 'place_api'
  } | null>(null)
  const [pulsePhase, setPulsePhase] = useState(0)
  const pulseRef = useRef(0)
  const animRef = useRef<number>(0)
  /** 0–1 progress for trip trail animation (slow loop, TripsLayer-style) */
  const [tripAnimProgress, setTripAnimProgress] = useState(0)
  const trailStartRef = useRef<number>(typeof performance !== 'undefined' ? performance.now() : 0)

  useEffect(() => {
    const tick = () => {
      pulseRef.current = (pulseRef.current + 0.025) % (Math.PI * 2)
      setPulsePhase(pulseRef.current)
      const elapsed = (typeof performance !== 'undefined' ? performance.now() : 0) - trailStartRef.current
      const progress = (elapsed / TRIP_TRAIL_LOOP_DURATION_MS) % 1
      setTripAnimProgress(progress)
      animRef.current = requestAnimationFrame(tick)
    }
    trailStartRef.current = typeof performance !== 'undefined' ? performance.now() : 0
    animRef.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(animRef.current)
  }, [])


  const facilityType = (f: NetworkFacility | BranchForNetwork): FacilityType =>
    'type' in f ? (f as NetworkFacility).type : 'branch'

  const scatterData = useMemo(() => {
    return facilities.map((f) => {
      const type = facilityType(f)
      const throughput = 'throughput' in f ? (f as NetworkFacility).throughput : 200
      const health = 'health' in f ? (f as NetworkFacility).health : undefined
      const metadata = 'metadata' in f ? (f as BranchForNetwork).metadata : undefined
      return {
        id: f.id,
        position: [f.longitude, f.latitude] as [number, number],
        name: f.name,
        type,
        color: getFacilityColor(type),
        throughput: throughput ?? 200,
        health,
        metadata,
      }
    })
  }, [facilities])

  const consigneeScatterData = useMemo(() => {
    return consignees.map((c) => {
      const n = c.activeShipments ?? 0
      const journeyText = n === 1 ? '1 journey' : `${n} journeys`
      return {
        ...c,
        position: [c.longitude, c.latitude] as [number, number],
        label: `${c.name} (${journeyText})`,
      }
    })
  }, [consignees])

  const arcLayerData = useMemo(() => {
    return arcs.map((a) => ({
      ...a,
      count: a.count ?? 1,
      name: `${a.sourceName ?? 'Source'} → ${a.targetName ?? 'Dest'}`,
    }))
  }, [arcs])

  const zoom = viewState.zoom ?? 5
  /** Show facility labels only when a facility is selected (not on default scatter). */
  const showFacilityLabelsNow = !!selectedFacilityId && scatterData.length > 0
  /** Consignee labels: show when toggle is on and we have consignees. */
  const showConsigneeLabelsNow = showConsigneeLabels && consigneeScatterData.length > 0

  const layers = useMemo(() => {
    const result: any[] = [createIndiaBoundaryLayer()]
    const selectedId = selectedFacilityId
    const showFacilityScatter = tripJourneys.length === 0

    // Live trip paths
    if (showLiveTrips && liveTrips.length > 0) {
      liveTrips.forEach((trip) => {
        if (!trip.path || trip.path.length < 2) return
        const color = TRIP_STATUS_COLOR[trip.status] ?? TRIP_STATUS_COLOR.on_time
        result.push(
          new PathLayer({
            id: `trip-path-glow-${trip.id}`,
            data: [{ path: trip.path }],
            getPath: (d: { path: [number, number][] }) => d.path,
            getColor: [...color.slice(0, 3), 40] as [number, number, number, number],
            getWidth: 8,
            widthMinPixels: 4,
            widthMaxPixels: 12,
            capRounded: true,
            jointRounded: true,
            pickable: false,
          })
        )
        result.push(
          new PathLayer({
            id: `trip-path-${trip.id}`,
            data: [{ path: trip.path }],
            getPath: (d: { path: [number, number][] }) => d.path,
            getColor: color,
            getWidth: 3,
            widthMinPixels: 2,
            widthMaxPixels: 5,
            capRounded: true,
            jointRounded: true,
            pickable: false,
          })
        )
      })
      result.push(
        new ScatterplotLayer<NetworkTrip>({
          id: 'live-trip-vehicles',
          data: liveTrips,
          getPosition: (d) => [d.longitude, d.latitude],
          getRadius: 90,
          getFillColor: (d) => TRIP_STATUS_COLOR[d.status] ?? TRIP_STATUS_COLOR.on_time,
          getLineColor: [255, 255, 255, 120],
          lineWidthMinPixels: 1,
          stroked: true,
          pickable: true,
          radiusMinPixels: 3,
          radiusMaxPixels: 7,
        })
      )
    }

    // Arcs
    if (arcLayerData.length > 0) {
      const hasSelection = selectedConsigneeKey != null
      const getArcColor = (d: ArcData & { performance?: string; consigneeKey?: string }) => {
        const isSelected = hasSelection && d.consigneeKey != null && d.consigneeKey === selectedConsigneeKey
        const lighten = hasSelection && !isSelected
        const alpha = lighten ? 40 : 220
        if (showLanePerformance && d.performance) {
          const c = LANE_PERFORMANCE_COLOR[d.performance] ?? LANE_PERFORMANCE_COLOR.healthy
          return [c[0], c[1], c[2], lighten ? 40 : c[3]] as [number, number, number, number]
        }
        if (arcDirection === 'inbound' || arcDirection === 'outbound') {
          const base = ARC_DIRECTION_COLOR[arcDirection]
          return [base[0], base[1], base[2], alpha] as [number, number, number, number]
        }
        return isSelected ? [255, 200, 60, 255] as [number, number, number, number]
          : [100, 149, 237, alpha] as [number, number, number, number]
      }
      const getArcWidth = (d: ArcData & { count?: number; consigneeKey?: string }) => {
        const base = Math.min(4, 1 + (d.count ?? 1) * 0.5)
        const isSelected = hasSelection && d.consigneeKey != null && d.consigneeKey === selectedConsigneeKey
        return isSelected ? Math.max(5, base * 2.5) : base
      }

      // Glow layer for selected arc
      if (hasSelection) {
        const selectedArcs = arcLayerData.filter(
          (d) => d.consigneeKey != null && d.consigneeKey === selectedConsigneeKey
        )
        if (selectedArcs.length > 0) {
          const glowColor = arcDirection === 'inbound'
            ? [...ARC_DIRECTION_COLOR.inbound.slice(0, 3), 60] as [number, number, number, number]
            : arcDirection === 'outbound'
              ? [...ARC_DIRECTION_COLOR.outbound.slice(0, 3), 60] as [number, number, number, number]
              : [255, 200, 60, 60] as [number, number, number, number]
          result.push(
            new ArcLayer({
              id: 'arc-layer-glow',
              data: selectedArcs,
              getSourcePosition: (d: ArcData) => d.sourcePosition,
              getTargetPosition: (d: ArcData) => d.targetPosition,
              getSourceColor: glowColor,
              getTargetColor: glowColor,
              getWidth: 12,
              getHeight: 0.6,
              widthMinPixels: 8,
              widthMaxPixels: 18,
              pickable: false,
            })
          )
        }
      }

      result.push(
        new ArcLayer({
          id: 'arc-layer',
          data: arcLayerData,
          getSourcePosition: (d: ArcData) => d.sourcePosition,
          getTargetPosition: (d: ArcData) => d.targetPosition,
          getSourceColor: getArcColor,
          getTargetColor: getArcColor,
          getWidth: getArcWidth,
          getHeight: 0.6,
          widthMinPixels: 2,
          widthMaxPixels: 10,
          pickable: !!(onLaneClick || onArcClick),
          onClick: (info) => {
            const d = info.object as ArcData & { laneId?: string; consigneeKey?: string }
            if (d?.consigneeKey && onArcClick) onArcClick(d as ArcData)
            else if (d?.laneId && onLaneClick) onLaneClick(d.laneId)
          },
        })
      )
    }

    // Consignee markers (hidden when View trips is on)
    if (showFacilityScatter && consigneeScatterData.length > 0) {
      if (showConsigneeLabelsNow) {
        result.push(
          new TextLayer({
            id: 'consignee-labels',
            data: consigneeScatterData,
            getPosition: (d: { position: [number, number] }) => d.position,
            getText: (d: { label: string }) => d.label,
            getSize: 16,
            getColor: [255, 220, 140, 255],
            getPixelOffset: [0, -12],
            background: true,
            getBackgroundColor: [15, 23, 42, 240],
            backgroundPadding: [8, 5],
            fontFamily: 'system-ui, -apple-system, sans-serif',
            fontWeight: 600,
            outlineWidth: 2,
            outlineColor: [0, 0, 0, 255],
            characterSet: 'auto',
            fontSettings: { sdf: true },
          })
        )
      }
      result.push(
        new ScatterplotLayer({
          id: 'consignee-markers',
          data: consigneeScatterData,
          getPosition: (d: { position: [number, number] }) => d.position,
          getRadius: 50,
          getFillColor: [245, 124, 0, 220],
          radiusMinPixels: 2,
          radiusMaxPixels: 5,
          pickable: true,
          onHover: (info) => {
            if (info.object) {
              const c = info.object as NetworkConsignee & { position: [number, number] }
              setConsigneeTooltip({ x: info.x, y: info.y, c })
            } else setConsigneeTooltip(null)
          },
        })
      )
    }

    // Facility pulse glow (hidden when View trips is on)
    if (showFacilityScatter) {
    const criticalFacilities = scatterData.filter(
      (d: { health?: string }) => d.health === 'red' || d.health === 'critical' || d.health === 'yellow'
    )
    if (criticalFacilities.length > 0 && !selectedId) {
      result.push(
        new ScatterplotLayer({
          id: 'facility-glow',
          data: criticalFacilities,
          getPosition: (d: { position: [number, number] }) => d.position,
          getRadius: 200,
          getFillColor: (d: { color: [number, number, number] }) => {
            const base = (d as any).color as [number, number, number]
            const alpha = Math.round(20 + Math.sin(pulsePhase) * 12)
            return [base[0], base[1], base[2], alpha] as [number, number, number, number]
          },
          stroked: false,
          pickable: false,
          radiusMinPixels: 8,
          radiusMaxPixels: 16,
          updateTriggers: { getFillColor: [pulsePhase] },
        })
      )
    }
    }

    // Facility nodes (hidden when View trips is on)
    if (showFacilityScatter) {
    const baseRadius = 60
    result.push(
      new ScatterplotLayer({
        id: 'facility-markers',
        data: scatterData,
        getPosition: (d: { position: [number, number] }) => d.position,
        getRadius: (d: { id: string; throughput: number; health?: string }) => {
          const sel = (d as any).id === selectedId
          const scale = 0.8 + Math.min((d as any).throughput / 500, 1) * 0.8
          const pulse = (d as any).health && (d as any).health !== 'green' ? Math.sin(pulsePhase) * 0.15 + 1 : 1
          return sel ? 160 : baseRadius * scale * pulse
        },
        getFillColor: (d: { id: string; color: [number, number, number] }) => {
          const base = (d as any).color as [number, number, number]
          const sel = (d as any).id === selectedId
          if (sel) return [167, 139, 250, 255] as [number, number, number, number]
          const dim = selectedId ? 0.45 : 1
          return [base[0], base[1], base[2], Math.round(220 * dim)] as [number, number, number, number]
        },
        getLineColor: (d: { id: string; color: [number, number, number] }) => {
          const base = (d as any).color as [number, number, number]
          const sel = (d as any).id === selectedId
          if (sel) return [167, 139, 250, 200] as [number, number, number, number]
          return [base[0], base[1], base[2], 100] as [number, number, number, number]
        },
        lineWidthMinPixels: selectedId ? 2.5 : 1,
        stroked: true,
        pickable: true,
        radiusMinPixels: 3,
        radiusMaxPixels: 11,
        onClick: (info) => info.object && onFacilityClick?.((info.object as any).id),
        onHover: (info) => {
          if (info.object) {
            const obj = info.object as { name: string; metadata?: { coordinateSource?: 'direct' | 'place_api' } }
            setFacilityTooltip({ x: info.x, y: info.y, name: obj.name, coordinateSource: obj.metadata?.coordinateSource })
          } else setFacilityTooltip(null)
        },
        updateTriggers: { getRadius: [pulsePhase], getFillColor: [selectedId] },
      })
    )
    }

    // Selected facility ring + highlight (hidden when View trips is on)
    if (showFacilityScatter && selectedId) {
      const selData = scatterData.filter((d: { id: string }) => (d as any).id === selectedId)
      if (selData.length > 0) {
        // Outer glow (pulse)
        result.push(
          new ScatterplotLayer({
            id: 'selected-facility-glow',
            data: selData,
            getPosition: (d: { position: [number, number] }) => d.position,
            getRadius: 320,
            getFillColor: (): [number, number, number, number] => {
              const alpha = Math.round(25 + Math.sin(pulsePhase) * 15)
              return [167, 139, 250, alpha]
            },
            stroked: false,
            pickable: false,
            radiusMinPixels: 14,
            radiusMaxPixels: 28,
            updateTriggers: { getFillColor: [pulsePhase] },
          })
        )
        // Ring
        result.push(
          new ScatterplotLayer({
            id: 'selected-facility-ring',
            data: selData,
            getPosition: (d: { position: [number, number] }) => d.position,
            getRadius: 275,
            getFillColor: [167, 139, 250, 25],
            getLineColor: [167, 139, 250, 200],
            lineWidthMinPixels: 3,
            stroked: true,
            filled: true,
            pickable: false,
            radiusMinPixels: 12,
            radiusMaxPixels: 22,
          })
        )
      }
    }

    // Facility labels (hidden when View trips is on)
    if (showFacilityScatter && showFacilityLabelsNow && scatterData.length > 0) {
      const facilityLabelData = selectedId
        ? scatterData.filter((d: { id: string }) => (d as any).id === selectedId)
        : []
      if (facilityLabelData.length > 0) {
        result.push(
          new TextLayer({
            id: 'facility-labels',
            data: facilityLabelData,
            getPosition: (d: { position: [number, number] }) => d.position,
            getText: (d: { name: string }) => d.name,
            getSize: 20,
            getColor: [255, 255, 255, 255],
            getPixelOffset: [0, -48],
            background: true,
            getBackgroundColor: [30, 41, 59, 248],
            backgroundPadding: [14, 10],
            fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, sans-serif',
            fontWeight: 700,
            outlineWidth: 2.5,
            outlineColor: [0, 0, 0, 255],
            characterSet: 'auto',
            fontSettings: { sdf: true },
            getTextAnchor: 'middle',
            getAlignmentBaseline: 'center',
          })
        )
      }
    }

    // Geofence (selected place/facility — show all rings e.g. MultiPolygon)
    if (geofencePolygon && geofencePolygon.length > 0) {
      result.push(
        new PolygonLayer({
          id: 'geofence-layer',
          data: geofencePolygon.map((polygon) => ({ polygon })),
          getPolygon: (d: { polygon: number[][] }) => d.polygon,
          getFillColor: [100, 149, 237, 25],
          getLineColor: [100, 149, 237, 140],
          getLineWidth: 2,
          lineWidthMinPixels: 2,
        })
      )
    }

    // View trips: path (from API or current → destination), animated trail + moving dot, current position markers, destination markers
    if (tripJourneys.length > 0) {
      const fullPathData = tripJourneys.map((t) => {
        const fullPath =
          t.path && t.path.length >= 2
            ? (t.path as [number, number][])
            : ([[t.current_lng, t.current_lat], [t.dest_lng, t.dest_lat]] as [number, number][])
        return { path: fullPath, journey_id: t.journey_id }
      })
      const pathData = tripJourneys.map((t) => {
        const fullPath =
          t.path && t.path.length >= 2
            ? (t.path as [number, number][])
            : ([[t.current_lng, t.current_lat], [t.dest_lng, t.dest_lat]] as [number, number][])
        const path = pathUpToProgress(fullPath, tripAnimProgress)
        return { path, fullPath, journey_id: t.journey_id }
      })
      const movingHeadData = tripJourneys.map((t) => {
        const fullPath =
          t.path && t.path.length >= 2
            ? (t.path as [number, number][])
            : ([[t.current_lng, t.current_lat], [t.dest_lng, t.dest_lat]] as [number, number][])
        const position = interpolatePath(fullPath, tripAnimProgress)
        return { position, journey_id: t.journey_id }
      })
      // Full route (faint) – TripsLayer-style background so the trail reads as "moving"
      result.push(
        new PathLayer({
          id: 'trip-paths-full',
          data: fullPathData,
          getPath: (d: { path: [number, number][] }) => d.path,
          getColor: [96, 165, 250, 45],
          getWidth: 2,
          widthMinPixels: 1.5,
          widthMaxPixels: 4,
          capRounded: true,
          jointRounded: true,
          pickable: false,
        })
      )
      // Animated trail (bright segment moving along the path)
      result.push(
        new PathLayer({
          id: 'trip-paths-glow',
          data: pathData,
          getPath: (d: { path: [number, number][] }) => d.path,
          getColor: [96, 165, 250, 55],
          getWidth: 5,
          widthMinPixels: 4,
          widthMaxPixels: 12,
          capRounded: true,
          jointRounded: true,
          pickable: false,
          updateTriggers: { getPath: [tripAnimProgress] },
        })
      )
      result.push(
        new PathLayer({
          id: 'trip-paths',
          data: pathData,
          getPath: (d: { path: [number, number][] }) => d.path,
          getColor: [96, 165, 250, 200],
          getWidth: 2,
          widthMinPixels: 2,
          widthMaxPixels: 6,
          capRounded: true,
          jointRounded: true,
          updateTriggers: { getPath: [tripAnimProgress] },
        })
      )
      result.push(
        new ScatterplotLayer({
          id: 'trip-moving-heads',
          data: movingHeadData,
          getPosition: (d: { position: [number, number] }) => d.position,
          getRadius: 100,
          getFillColor: [96, 165, 250, 255],
          getLineColor: [255, 255, 255, 255],
          lineWidthMinPixels: 2,
          radiusMinPixels: 5,
          radiusMaxPixels: 10,
          pickable: false,
          updateTriggers: { getPosition: [tripAnimProgress] },
        })
      )
      result.push(
        new ScatterplotLayer({
          id: 'trip-current-positions',
          data: tripJourneys.map((t) => ({ position: [t.current_lng, t.current_lat] as [number, number], journey_id: t.journey_id, vehicle_number: t.vehicle_number })),
          getPosition: (d: { position: [number, number] }) => d.position,
          getRadius: 80,
          getFillColor: [34, 197, 94, 240],
          getLineColor: [255, 255, 255, 255],
          lineWidthMinPixels: 1.5,
          radiusMinPixels: 6,
          radiusMaxPixels: 12,
          pickable: true,
        })
      )
      result.push(
        new ScatterplotLayer({
          id: 'trip-destinations',
          data: tripJourneys.map((t) => ({ position: [t.dest_lng, t.dest_lat] as [number, number], journey_id: t.journey_id, destination_city: t.destination_city })),
          getPosition: (d: { position: [number, number] }) => d.position,
          getRadius: 60,
          getFillColor: [249, 115, 22, 240],
          getLineColor: [255, 255, 255, 255],
          lineWidthMinPixels: 1,
          radiusMinPixels: 4,
          radiusMaxPixels: 8,
          pickable: true,
        })
      )
    }

    // Consignee geofence circles (from place API)
    const consigneesWithGeofence = consigneeScatterData.filter((c) => c.geofence != null && c.geofence > 0)
    if (consigneesWithGeofence.length > 0) {
      result.push(
        new PolygonLayer({
          id: 'consignee-geofence-circles',
          data: consigneesWithGeofence.map((c) => ({
            polygon: circlePolygon(c.longitude, c.latitude, c.geofence!),
          })),
          getPolygon: (d: { polygon: number[][] }) => d.polygon,
          getFillColor: [245, 124, 0, 18],
          getLineColor: [245, 124, 0, 120],
          getLineWidth: 1,
          lineWidthMinPixels: 1,
        })
      )
    }

    return result
  }, [
    scatterData,
    consigneeScatterData,
    arcLayerData,
    showConsigneeLabels,
    showConsigneeLabelsNow,
    showFacilityLabelsNow,
    showLanePerformance,
    showLiveTrips,
    liveTrips,
    zoom,
    selectedFacilityId,
    selectedLaneId,
    pulsePhase,
    tripAnimProgress,
    geofencePolygon,
    arcDirection,
    tripJourneys,
    onFacilityClick,
    onLaneClick,
    onArcClick,
    selectedConsigneeKey,
  ])

  return (
    <div style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', zIndex: 0 }}>
      <style>{`
        .maplibregl-ctrl-attrib, .maplibregl-ctrl-logo,
        .maplibregl-ctrl-bottom-left, .maplibregl-ctrl-bottom-right { display: none !important; }
      `}</style>
      <DeckGL
        viewState={viewState}
        onViewStateChange={onViewStateChange}
        controller={true}
        layers={layers}
        style={{ position: 'absolute', inset: 0 }}
        glOptions={{
          preserveDrawingBuffer: true,
          antialias: false,
          stencil: false,
          depth: true,
          powerPreference: 'high-performance',
        }}
      >
        <MapLibreMap mapStyle={darkMapStyle as any} attributionControl={false} />
      </DeckGL>

      <MapBasemapVeil theme={mapTheme} />

      {/* Map controls — same glassmorphism bar as Exceptions */}
      <div
        style={{
          position: 'absolute',
          bottom: '14px',
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 5,
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          padding: '6px 10px',
          borderRadius: '14px',
          background: 'rgba(15,23,42,0.72)',
          backdropFilter: 'blur(16px) saturate(1.4)',
          WebkitBackdropFilter: 'blur(16px) saturate(1.4)',
          border: '1px solid rgba(255,255,255,0.07)',
          boxShadow: '0 4px 24px rgba(0,0,0,0.3)',
        }}
      >
        {onResetView && (
          <button
            type="button"
            onClick={onResetView}
            style={{
              padding: '5px 12px',
              borderRadius: '10px',
              border: '1px solid rgba(255,255,255,0.08)',
              backgroundColor: 'rgba(255,255,255,0.04)',
              color: 'rgba(255,255,255,0.7)',
              fontSize: '11px',
              fontWeight: 600,
              cursor: 'pointer',
              transition: 'all 0.15s',
              letterSpacing: '0.02em',
            }}
          >
            Reset view
          </button>
        )}
        {onClearSelection && (selectedFacilityId || selectedLaneId) && (
          <button
            type="button"
            onClick={onClearSelection}
            style={{
              padding: '5px 12px',
              borderRadius: '10px',
              border: '1px solid rgba(255,255,255,0.08)',
              backgroundColor: 'rgba(239,68,68,0.2)',
              color: '#FCA5A5',
              fontSize: '11px',
              fontWeight: 600,
              cursor: 'pointer',
              transition: 'all 0.15s',
              letterSpacing: '0.02em',
            }}
          >
            Clear selection
          </button>
        )}
      </div>

      {/* Consignee tooltip */}
      {consigneeTooltip && (
        <div
          style={{
            position: 'absolute',
            left: Math.min(consigneeTooltip.x + 14, typeof window !== 'undefined' ? window.innerWidth - 260 : consigneeTooltip.x + 200),
            top: consigneeTooltip.y - 10,
            padding: '12px 16px',
            background: 'linear-gradient(135deg, rgba(15,23,42,0.88), rgba(30,41,59,0.85))',
            backdropFilter: 'blur(20px) saturate(1.6)',
            WebkitBackdropFilter: 'blur(20px) saturate(1.6)',
            border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: '12px',
            boxShadow: '0 8px 32px rgba(0,0,0,0.4)',
            pointerEvents: 'none',
            zIndex: 20,
            minWidth: '180px',
            maxWidth: '240px',
            animation: 'exc-fade-up 0.15s ease-out',
          }}
        >
          <div style={{ fontSize: '13px', fontWeight: 600, color: '#F1F5F9', marginBottom: '4px' }}>
            {consigneeTooltip.c.name}
          </div>
          <div style={{ fontSize: '11px', color: 'rgba(255,255,255,0.5)' }}>{consigneeTooltip.c.city}</div>
          <div style={{ display: 'flex', gap: '12px', marginTop: '6px', fontSize: '11px', color: 'rgba(255,255,255,0.6)' }}>
            <span>Active: {consigneeTooltip.c.activeShipments}</span>
            <span>Risk: {consigneeTooltip.c.delayRisk}</span>
            <span>Avg transit: {consigneeTooltip.c.avgTransitTimeHours}h</span>
          </div>
        </div>
      )}

      {/* Facility (branch) tooltip — coordinate source */}
      {facilityTooltip && (
        <div
          style={{
            position: 'absolute',
            left: Math.min(facilityTooltip.x + 14, typeof window !== 'undefined' ? window.innerWidth - 220 : facilityTooltip.x + 180),
            top: facilityTooltip.y - 10,
            padding: '10px 14px',
            background: 'linear-gradient(135deg, rgba(15,23,42,0.88), rgba(30,41,59,0.85))',
            backdropFilter: 'blur(20px) saturate(1.6)',
            WebkitBackdropFilter: 'blur(20px) saturate(1.6)',
            border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: '12px',
            boxShadow: '0 8px 32px rgba(0,0,0,0.4)',
            pointerEvents: 'none',
            zIndex: 20,
            minWidth: '160px',
            animation: 'exc-fade-up 0.15s ease-out',
          }}
        >
          <div style={{ fontSize: '13px', fontWeight: 600, color: '#F1F5F9', marginBottom: '4px' }}>
            {facilityTooltip.name}
          </div>
          {facilityTooltip.coordinateSource && (
            <div style={{ fontSize: '11px', color: 'rgba(255,255,255,0.6)' }}>
              Location: {facilityTooltip.coordinateSource === 'direct' ? 'Exact' : 'Derived from Place'}
            </div>
          )}
        </div>
      )}

    </div>
  )
}
