import { useState, useEffect, useCallback, useMemo } from 'react'
import DeckGL from '@deck.gl/react'
import { PathLayer, ScatterplotLayer, PolygonLayer } from '@deck.gl/layers'
import { createIndiaBoundaryLayer } from '../../map/layers/indiaBoundaryLayer'
import { HeatmapLayer } from '@deck.gl/aggregation-layers'
import MapLibreMap from 'react-map-gl/maplibre'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { ActiveTrip, DiversionVerdict } from './types'
import { fetchActiveTripsForAnalysis } from './diversionDataService'
import { analyzeAllTrips } from './diversionAgent'
import { C, FONT_D, FONT_M, FONT_B } from '../summary-dashboard/components/Agents/agentTheme'
import { AlertTriangle, CheckCircle, Eye, Shield, MapPin, Clock, X, Play, Crosshair, Route, Flag, RotateCw } from 'lucide-react'
import WelcomeScreen from './WelcomeScreen'

// ── Constants ───────────────────────────────────────────────────────────

const MAP_STYLE = 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json'
const GL_OPTS = { preserveDrawingBuffer: true, antialias: false, stencil: false, depth: true, powerPreference: 'high-performance' as const }

const INDIA_VIEW = { latitude: 20.5, longitude: 78.9, zoom: 4.5, pitch: 0, bearing: 0 }

const VERDICT_COLORS: Record<string, [number, number, number]> = {
  clean: [0, 255, 136],
  watch: [255, 184, 0],
  suspected: [255, 140, 0],
  confirmed: [255, 51, 102],
}

const VERDICT_HEX: Record<string, string> = {
  clean: 'var(--color-positive)',
  watch: 'var(--warning)',
  suspected: 'color-mix(in srgb, var(--warning) 80%, var(--critical))',
  confirmed: 'var(--critical)',
}

const SUSPECTED_COLOR = VERDICT_HEX.suspected
const SUSPECTED_BG = 'color-mix(in srgb, var(--warning) 12%, transparent)'
const SUSPECTED_BORDER = 'color-mix(in srgb, var(--warning) 24%, transparent)'
const PANEL_BG = 'color-mix(in srgb, var(--bg-primary) 90%, transparent)'
const PANEL_BG_STRONG = 'color-mix(in srgb, var(--bg-primary) 95%, transparent)'
const PANEL_BG_SOFT = 'color-mix(in srgb, var(--bg-primary) 80%, transparent)'
const BORDER_SOFT = 'color-mix(in srgb, var(--border-primary) 40%, transparent)'
const BORDER_SUBTLE = 'color-mix(in srgb, var(--border-primary) 30%, transparent)'
const BORDER_STRONG = 'color-mix(in srgb, var(--border-primary) 60%, transparent)'
const TEXT_MUTED = 'color-mix(in srgb, var(--primary) 50%, transparent)'
const TEXT_FAINT = 'color-mix(in srgb, var(--primary) 25%, transparent)'

const VERDICT_ICONS = { clean: CheckCircle, watch: Eye, suspected: AlertTriangle, confirmed: Shield }

type AnalysisState = 'idle' | 'running' | 'complete' | 'error'

// ── Analysis step labels ────────────────────────────────────────────────

const ANALYSIS_STEPS = [
  'Fetching active trip data',
  'Preprocessing GPS pings',
  'Generating planned routes via OSRM',
  'Scoring route deviations',
  'Classifying stop events',
  'Reverse geocoding stop locations',
  'Analyzing post-stop behavior',
  'Comparing against historical baselines',
  'Aggregating evidence',
]

// ═══════════════════════════════════════════════════════════════════════════
// Component
// ═══════════════════════════════════════════════════════════════════════════

export default function DiversionDetection() {
  const [trips, setTrips] = useState<ActiveTrip[]>([])
  const [verdicts, setVerdicts] = useState<DiversionVerdict[]>([])
  const [analysisState, setAnalysisState] = useState<AnalysisState>('idle')
  const [selectedTripId, setSelectedTripId] = useState<string | null>(null)
  const [viewState, setViewState] = useState(INDIA_VIEW)
  const [completedSteps, setCompletedSteps] = useState<number[]>([])
  const [currentStep, setCurrentStep] = useState<string>('')
  const [showHeatmap, setShowHeatmap] = useState(false)
  const [showCorridor, setShowCorridor] = useState(true)
  const [lastRunTime, setLastRunTime] = useState<number | null>(null)


  // Pulse animation
  const [pulse, setPulse] = useState(0)
  useEffect(() => {
    let raf: number
    const tick = () => {
      setPulse((p) => (p + 0.02) % (Math.PI * 2))
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [])

  // ── Analysis runner ─────────────────────────────────────────────────

  const runAnalysis = useCallback(async () => {
    setAnalysisState('running')
    setCompletedSteps([])
    setCurrentStep(ANALYSIS_STEPS[0])
    setSelectedTripId(null)

    try {
      // Step 1: Fetch active trips from API
      const activeTrips = await fetchActiveTripsForAnalysis((loaded, total) => {
        console.log(`[DiversionDetection] Loading trips: ${loaded}/${total}`)
      })
      setCompletedSteps([0])

      if (activeTrips.length === 0) {
        console.warn('[DiversionDetection] No active trips found')
        setTrips([])
        setVerdicts([])
        setAnalysisState('complete')
        setLastRunTime(Date.now())
        setCompletedSteps(ANALYSIS_STEPS.map((_, i) => i))
        return
      }

      // Steps 2-9: Run diversion analysis — animate remaining steps in parallel
      const stepTimers: number[] = []
      for (let i = 1; i < ANALYSIS_STEPS.length; i++) {
        stepTimers.push(window.setTimeout(() => {
          setCurrentStep(ANALYSIS_STEPS[i] || '')
          setCompletedSteps((prev) => [...prev, i - 1])
        }, (i - 1) * 800))
      }

      const results = await analyzeAllTrips(activeTrips)
      stepTimers.forEach(clearTimeout)
      setTrips(activeTrips)
      setVerdicts(results)
      setAnalysisState('complete')
      setLastRunTime(Date.now())
      setCompletedSteps(ANALYSIS_STEPS.map((_, i) => i))
    } catch (err) {
      console.error('[DiversionDetection] Analysis failed:', err)
      setAnalysisState('error')
    }
  }, [])

  // ── Sorted trips ──────────────────────────────────────────────────

  const sortedTrips = useMemo(() => {
    const order = { confirmed: 0, suspected: 1, watch: 2, clean: 3 }
    return [...trips].sort((a, b) => {
      const va = a.verdict?.verdict ?? 'clean'
      const vb = b.verdict?.verdict ?? 'clean'
      return (order[va] ?? 4) - (order[vb] ?? 4)
    })
  }, [trips])

  const selectedTrip = selectedTripId ? trips.find((t) => t.id === selectedTripId) : null
  const selectedVerdict = selectedTripId ? verdicts.find((v) => v.tripId === selectedTripId) : null

  // ── Map interactions ──────────────────────────────────────────────

  const flyToTrip = useCallback((trip: ActiveTrip) => {
    setViewState({
      ...viewState,
      latitude: trip.currentLat,
      longitude: trip.currentLon,
      zoom: 8,
      pitch: 0,
      bearing: 0,
    })
  }, [viewState])

  const flyToFullRoute = useCallback((trip: ActiveTrip) => {
    if (!trip.plannedRoute) return
    const coords = trip.plannedRoute.primaryRoute.coordinates
    if (coords.length === 0) return
    const lats = coords.map((c) => c[1])
    const lons = coords.map((c) => c[0])
    const minLat = Math.min(...lats)
    const maxLat = Math.max(...lats)
    const minLon = Math.min(...lons)
    const maxLon = Math.max(...lons)
    setViewState({
      latitude: (minLat + maxLat) / 2,
      longitude: (minLon + maxLon) / 2,
      zoom: 5.5,
      pitch: 0,
      bearing: 0,
    })
  }, [])

  const flyToDeviation = useCallback((verdict: DiversionVerdict) => {
    if (verdict.suspectedUnloadingCoords) {
      setViewState({
        ...viewState,
        latitude: verdict.suspectedUnloadingCoords[1],
        longitude: verdict.suspectedUnloadingCoords[0],
        zoom: 11,
        pitch: 0,
        bearing: 0,
      })
    }
  }, [viewState])

  // ── Deck.gl layers ────────────────────────────────────────────────

  const layers = useMemo(() => {
    if (trips.length === 0) return [createIndiaBoundaryLayer()]

    const layerList: unknown[] = [createIndiaBoundaryLayer()]

    // Layer 6: Corridor polygon for selected trip
    if (selectedTrip?.plannedRoute && showCorridor) {
      layerList.push(
        new PolygonLayer({
          id: 'corridor',
          data: [{ polygon: selectedTrip.plannedRoute.corridorPolygon }],
          getPolygon: (d: { polygon: number[][] }) => d.polygon,
          getFillColor: [100, 150, 255, 15],
          getLineColor: [100, 150, 255, 40],
          getLineWidth: 1,
          filled: true,
          stroked: true,
          pickable: false,
        }),
      )
    }

    // Layer 1: Planned route for selected trip
    if (selectedTrip?.plannedRoute) {
      layerList.push(
        new PathLayer({
          id: 'planned-route',
          data: [{ path: selectedTrip.plannedRoute.primaryRoute.coordinates }],
          getPath: (d: { path: [number, number][] }) => d.path,
          getColor: [255, 255, 255, 60],
          getWidth: 3,
          widthUnits: 'pixels',
          getDashArray: [8, 4],
          dashJustified: true,
          extensions: [],
        }),
      )
    }

    // Layer 2: Actual paths — all trips
    for (const trip of trips) {
      if (trip.processedPings.length < 2) continue
      const v = trip.verdict?.verdict ?? 'clean'
      const color = VERDICT_COLORS[v] || [150, 150, 150]
      const isSelected = trip.id === selectedTripId
      const path = trip.processedPings.map((p) => [p.snappedLon, p.snappedLat] as [number, number])

      layerList.push(
        new PathLayer({
          id: `path-${trip.id}`,
          data: [{ path }],
          getPath: (d: { path: [number, number][] }) => d.path,
          getColor: isSelected ? [...color, 220] : [...color, 60],
          getWidth: isSelected ? 4 : 2,
          widthUnits: 'pixels',
          pickable: true,
        }),
      )
    }

    // Layer 3: Current vehicle positions
    const vehicleData = trips.map((trip) => ({
      position: [trip.currentLon, trip.currentLat],
      verdict: trip.verdict?.verdict ?? 'clean',
      tripId: trip.id,
      vehicle: trip.vehicleNumber,
      isSelected: trip.id === selectedTripId,
    }))

    layerList.push(
      new ScatterplotLayer({
        id: 'vehicles',
        data: vehicleData,
        getPosition: (d: (typeof vehicleData)[0]) => d.position as [number, number],
        getRadius: (d: (typeof vehicleData)[0]) => {
          const base = d.isSelected ? 8000 : 5000
          if (d.verdict === 'confirmed' || d.verdict === 'suspected') {
            return base + Math.sin(pulse) * 2000
          }
          return base
        },
        getFillColor: (d: (typeof vehicleData)[0]) => [...(VERDICT_COLORS[d.verdict] || [150, 150, 150]), 200] as [number, number, number, number],
        getLineColor: (d: (typeof vehicleData)[0]) => [...(VERDICT_COLORS[d.verdict] || [150, 150, 150]), 100] as [number, number, number, number],
        getLineWidth: 2,
        stroked: true,
        filled: true,
        pickable: true,
        updateTriggers: { getRadius: [pulse, selectedTripId] },
      }),
    )

    // Layer 4: Stop events for selected trip
    if (selectedTrip?.stopEvents) {
      const stopData = selectedTrip.stopEvents.map((s) => ({
        position: [s.lon, s.lat],
        radius: Math.max(3000, s.durationMinutes * 30),
        unloadingScore: s.unloadingScore,
        stop: s,
      }))

      layerList.push(
        new ScatterplotLayer({
          id: 'stops',
          data: stopData,
          getPosition: (d: (typeof stopData)[0]) => d.position as [number, number],
          getRadius: (d: (typeof stopData)[0]) => d.radius,
          getFillColor: (d: (typeof stopData)[0]) => {
            const score = d.unloadingScore
            if (score > 0.6) return [255, 51, 102, 150]
            if (score > 0.3) return [255, 184, 0, 120]
            return [0, 255, 136, 80]
          },
          getLineColor: [255, 255, 255, 50],
          getLineWidth: 1,
          stroked: true,
          filled: true,
          pickable: true,
        }),
      )
    }

    // Layer 5: Suspected unloading location
    const suspectedTrips = trips.filter((t) => t.verdict?.suspectedUnloadingCoords)
    if (suspectedTrips.length > 0) {
      const suspectedData = suspectedTrips.map((t) => ({
        position: t.verdict!.suspectedUnloadingCoords!,
        tripId: t.id,
        verdict: t.verdict!.verdict,
      }))

      layerList.push(
        new ScatterplotLayer({
          id: 'suspected-unloading',
          data: suspectedData,
          getPosition: (d: (typeof suspectedData)[0]) => d.position as [number, number],
          getRadius: 10000 + Math.sin(pulse) * 3000,
          getFillColor: [255, 51, 102, 80],
          getLineColor: [255, 51, 102, 200],
          getLineWidth: 3,
          stroked: true,
          filled: true,
          pickable: true,
          updateTriggers: { getRadius: [pulse] },
        }),
      )
    }

    // Layer 7: Deviation heatmap
    if (showHeatmap) {
      const heatData: { position: [number, number]; weight: number }[] = []
      for (const trip of trips) {
        for (const ping of trip.processedPings) {
          if (!ping.insideCorridor) {
            heatData.push({
              position: [ping.snappedLon, ping.snappedLat],
              weight: ping.distanceFromPlanned / 1000,
            })
          }
        }
      }

      layerList.push(
        new HeatmapLayer({
          id: 'deviation-heat',
          data: heatData,
          getPosition: (d: (typeof heatData)[0]) => d.position,
          getWeight: (d: (typeof heatData)[0]) => d.weight,
          radiusPixels: 40,
          intensity: 1,
          threshold: 0.1,
          colorRange: [
            [255, 255, 178], [254, 204, 92], [253, 141, 60],
            [240, 59, 32], [189, 0, 38], [128, 0, 38],
          ],
        }),
      )
    }

    return layerList
  }, [trips, selectedTripId, selectedTrip, pulse, showHeatmap, showCorridor])

  // ── Counts ────────────────────────────────────────────────────────

  const counts = useMemo(() => {
    const c = { clean: 0, watch: 0, suspected: 0, confirmed: 0, total: 0 }
    for (const v of verdicts) {
      c[v.verdict]++
      c.total++
    }
    return c
  }, [verdicts])

  const minutesAgo = lastRunTime ? Math.round((Date.now() - lastRunTime) / 60000) : null

  // ═════════════════════════════════════════════════════════════════════
  // RENDER
  // ═════════════════════════════════════════════════════════════════════

  return (
    <div style={{ position: 'relative', width: '100%', height: 'calc(100vh - 140px)', minHeight: 500, background: C.bg, overflow: 'hidden' }}>

      {/* ── Map ──────────────────────────────────────────────────── */}
      <DeckGL
        viewState={viewState}
        onViewStateChange={(e) => setViewState(e.viewState as typeof viewState)}
        controller={true}
        layers={layers as never[]}
        style={{ position: 'absolute', inset: '0' }}
        glOptions={GL_OPTS}
      >
        <MapLibreMap mapStyle={MAP_STYLE} />
      </DeckGL>

      {/* ── Top bar ──────────────────────────────────────────────── */}
      <div style={{
        position: 'absolute', top: 0, left: 0, right: 0, height: 56, zIndex: 20,
        background: PANEL_BG, backdropFilter: 'blur(16px)', WebkitBackdropFilter: 'blur(16px)',
        borderBottom: `1px solid ${C.border}`,
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '0 20px',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <AlertTriangle size={18} color={SUSPECTED_COLOR} />
          <span style={{ fontSize: 13, fontWeight: 600, fontFamily: FONT_D, color: C.text, letterSpacing: '0.02em' }}>
            DIVERSION DETECTION
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
          {analysisState === 'complete' && (
            <div style={{ display: 'flex', gap: 16, fontSize: 12, fontFamily: FONT_M }}>
              {counts.confirmed > 0 && <span style={{ color: VERDICT_HEX.confirmed }}>{counts.confirmed} Confirmed</span>}
              {counts.suspected > 0 && <span style={{ color: VERDICT_HEX.suspected }}>{counts.suspected} Suspected</span>}
              {counts.watch > 0 && <span style={{ color: VERDICT_HEX.watch }}>{counts.watch} Watch</span>}
              {counts.clean > 0 && <span style={{ color: VERDICT_HEX.clean }}>{counts.clean} Clean</span>}
              {minutesAgo !== null && (
                <span style={{ color: C.muted }}>Last run: {minutesAgo < 1 ? 'just now' : `${minutesAgo}m ago`}</span>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={runAnalysis}
            disabled={analysisState === 'running'}
            style={{
              padding: '7px 18px', borderRadius: 8, border: `1px solid ${SUSPECTED_BORDER}`,
              background: analysisState === 'running' ? 'color-mix(in srgb, var(--warning) 14%, transparent)' : SUSPECTED_BG,
              color: SUSPECTED_COLOR, fontSize: 12, fontWeight: 600, fontFamily: FONT_M,
              cursor: analysisState === 'running' ? 'wait' : 'pointer',
              letterSpacing: '0.03em', display: 'flex', alignItems: 'center', gap: 6,
            }}
          >
            {analysisState === 'running' ? (
              <>
                <span style={{ display: 'inline-block', animation: 'spin 1s linear infinite', width: 14, height: 14, border: `2px solid ${SUSPECTED_BORDER}`, borderTop: `2px solid ${SUSPECTED_COLOR}`, borderRadius: '50%' }} />
                Analyzing...
              </>
            ) : (
              <><Play size={13} /> Run Analysis</>
            )}
          </button>
        </div>
      </div>

      {/* ── Left panel — Trip list ────────────────────────────────── */}
      {analysisState !== 'idle' && (
        <div style={{
          position: 'absolute', top: 56, left: 0, bottom: 0, width: 320, zIndex: 15,
          background: PANEL_BG, backdropFilter: 'blur(16px)', WebkitBackdropFilter: 'blur(16px)',
          borderRight: `1px solid ${C.border}`, overflowY: 'auto',
        }}>
          <div style={{ padding: '16px 16px 8px', borderBottom: `1px solid ${BORDER_SOFT}` }}>
            <div style={{ fontSize: 11, fontWeight: 600, fontFamily: FONT_M, color: C.muted, letterSpacing: '0.06em' }}>
              ACTIVE JOURNEYS ({trips.length})
            </div>
            {/* Layer toggles */}
            <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
              <ToggleChip label="Heatmap" active={showHeatmap} onClick={() => setShowHeatmap(!showHeatmap)} />
              <ToggleChip label="Corridor" active={showCorridor} onClick={() => setShowCorridor(!showCorridor)} />
            </div>
          </div>

          {sortedTrips.map((trip) => {
            const v = trip.verdict
            const vKey = v?.verdict ?? 'clean'
            const isSelected = trip.id === selectedTripId
            const lastPing = trip.processedPings[trip.processedPings.length - 1] || trip.rawPings[trip.rawPings.length - 1]
            const minsAgo = lastPing ? Math.round((Date.now() - lastPing.timestamp) / 60000) : null

            return (
              <button
                key={trip.id}
                type="button"
                onClick={() => { setSelectedTripId(isSelected ? null : trip.id); if (!isSelected) flyToTrip(trip) }}
                style={{
                  width: '100%', textAlign: 'left', padding: '14px 16px',
                  border: 'none', borderBottom: `1px solid ${BORDER_SUBTLE}`,
                  background: isSelected ? `color-mix(in srgb, ${VERDICT_HEX[vKey]} 12%, transparent)` : 'transparent',
                  cursor: 'pointer', color: C.text, fontFamily: FONT_B,
                  transition: 'background 0.2s',
                }}
              >
                {/* Top row: vehicle + badge */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    {(vKey === 'confirmed' || vKey === 'suspected') && (
                      <div style={{ width: 7, height: 7, borderRadius: '50%', background: VERDICT_HEX[vKey], boxShadow: `0 0 6px ${VERDICT_HEX[vKey]}`, animation: 'pulse-dot 2s infinite' }} />
                    )}
                    <span style={{ fontSize: 13, fontWeight: 600, fontFamily: FONT_D }}>{trip.vehicleNumber}</span>
                  </div>
                  {v && <VerdictBadge verdict={vKey} small />}
                </div>
                {/* Route */}
                <div style={{ fontSize: 11, color: C.muted, marginBottom: 8 }}>
                  {trip.plantName} → {trip.consigneeName}
                </div>
                {/* Progress bar */}
                <div style={{ marginBottom: 6 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
                    <span style={{ fontSize: 10, color: C.muted, fontFamily: FONT_M }}>Progress</span>
                    <span style={{ fontSize: 10, color: C.muted, fontFamily: FONT_M }}>{trip.progressPct}%</span>
                  </div>
                  <div style={{ height: 3, borderRadius: 2, background: 'color-mix(in srgb, var(--primary) 10%, transparent)' }}>
                    <div style={{ width: `${trip.progressPct}%`, height: '100%', borderRadius: 2, background: VERDICT_HEX[vKey], transition: 'width 0.6s' }} />
                  </div>
                </div>
                {/* Last ping */}
                <div style={{ fontSize: 10, color: TEXT_MUTED, fontFamily: FONT_M }}>
                  {minsAgo !== null && `Last ping: ${minsAgo}m ago`}
                  {trip.currentSpeed > 0 && ` · ${trip.currentSpeed.toFixed(0)} km/h`}
                </div>
              </button>
            )
          })}
        </div>
      )}

      {/* ── Right panel — Evidence view ───────────────────────────── */}
      {selectedTrip && selectedVerdict && (
        <div style={{
          position: 'absolute', top: 56, right: 0, bottom: 0, width: 400, zIndex: 15,
          background: PANEL_BG_STRONG, backdropFilter: 'blur(20px)', WebkitBackdropFilter: 'blur(20px)',
          borderLeft: `1px solid ${C.border}`, overflowY: 'auto',
          animation: 'slide-in-right 0.3s ease-out',
        }}>
          {/* Close button */}
          <button type="button" onClick={() => setSelectedTripId(null)} style={{
            position: 'absolute', top: 12, right: 12, zIndex: 2, background: 'none', border: 'none', color: C.muted, cursor: 'pointer', padding: 4,
          }}>
            <X size={16} />
          </button>

          {/* Section 1: Header */}
          <div style={{ padding: '20px 20px 16px', borderBottom: `1px solid ${BORDER_SOFT}` }}>
            <div style={{ fontSize: 16, fontWeight: 700, fontFamily: FONT_D, marginBottom: 4 }}>
              {selectedTrip.vehicleNumber}
            </div>
            <div style={{ fontSize: 12, color: C.muted, marginBottom: 4 }}>
              {selectedTrip.plantName} → {selectedTrip.consigneeName}
            </div>
            <div style={{ fontSize: 11, color: TEXT_MUTED, fontFamily: FONT_M, marginBottom: 12 }}>
              <Clock size={10} style={{ marginRight: 4, verticalAlign: 'middle' }} />
              {new Date(selectedTrip.startTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              {' · '}
              {selectedTrip.progressPct}% complete
              {' · '}
              {selectedTrip.driverName}
            </div>
            <VerdictBadge verdict={selectedVerdict.verdict} large confidence={selectedVerdict.confidence} />
          </div>

          {/* Section 2: Score breakdown */}
          <div style={{ padding: '16px 20px', borderBottom: `1px solid ${BORDER_SOFT}` }}>
            <div style={{ fontSize: 11, fontWeight: 600, fontFamily: FONT_M, color: C.muted, letterSpacing: '0.06em', marginBottom: 12 }}>
              EVIDENCE SCORES
            </div>
            {[
              { label: 'Route Deviation', value: selectedVerdict.routeDeviationScore },
              { label: 'Bearing Divergence', value: selectedVerdict.bearingDivergenceScore },
              { label: 'Unloading Signature', value: selectedVerdict.unloadingSignatureScore },
              { label: 'Post-Stop Behavior', value: selectedVerdict.postStopBehaviorScore },
              { label: 'Historical Anomaly', value: selectedVerdict.historicalAnomalyScore },
            ].map((item, i) => {
              const isMax = item.value === Math.max(
                selectedVerdict.routeDeviationScore,
                selectedVerdict.bearingDivergenceScore,
                selectedVerdict.unloadingSignatureScore,
                selectedVerdict.postStopBehaviorScore,
                selectedVerdict.historicalAnomalyScore,
              ) && item.value > 0.3
              const barColor = item.value > 0.6 ? VERDICT_HEX.confirmed : item.value > 0.3 ? VERDICT_HEX.watch : VERDICT_HEX.clean

              return (
                <div key={item.label} style={{ marginBottom: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
                    <span style={{ fontSize: 11, color: C.muted }}>{item.label}</span>
                    <span style={{ fontSize: 11, fontWeight: 600, fontFamily: FONT_M, color: barColor }}>
                      {(item.value * 100).toFixed(0)}%{isMax ? ' ←' : ''}
                    </span>
                  </div>
                  <div style={{ height: 5, borderRadius: 3, background: 'color-mix(in srgb, var(--primary) 8%, transparent)', overflow: 'hidden', boxShadow: isMax ? `0 0 8px color-mix(in srgb, ${barColor} 30%, transparent)` : 'none' }}>
                    <div style={{
                      width: `${item.value * 100}%`, height: '100%', borderRadius: 3,
                      background: barColor, transition: 'width 0.8s ease',
                      animationDelay: `${i * 0.1}s`,
                    }} />
                  </div>
                </div>
              )
            })}
            {/* Final score */}
            <div style={{ marginTop: 14, padding: '10px 12px', borderRadius: 8, background: C.surface, border: `1px solid ${BORDER_STRONG}` }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 12, fontWeight: 600, fontFamily: FONT_D }}>Final Score</span>
                <span style={{ fontSize: 20, fontWeight: 700, fontFamily: FONT_M, color: VERDICT_HEX[selectedVerdict.verdict] }}>
                  {(selectedVerdict.finalDiversionScore * 100).toFixed(0)}%
                </span>
              </div>
            </div>
          </div>

          {/* Section 3: Evidence summary */}
          <div style={{ padding: '16px 20px', borderBottom: `1px solid ${BORDER_SOFT}` }}>
            <div style={{ fontSize: 11, fontWeight: 600, fontFamily: FONT_M, color: C.muted, letterSpacing: '0.06em', marginBottom: 10 }}>
              EVIDENCE
            </div>
            {selectedVerdict.evidenceSummary.map((ev, i) => {
              const isStrong = ev.includes('stop at') || ev.includes('origin') || ev.includes('empty')
              return (
                <div key={i} style={{ display: 'flex', gap: 8, marginBottom: 8, fontSize: 12, lineHeight: 1.5 }}>
                  <span style={{ color: isStrong ? VERDICT_HEX.confirmed : VERDICT_HEX.watch, flexShrink: 0, fontSize: 13 }}>
                    {isStrong ? '●' : '▲'}
                  </span>
                  <span style={{ color: 'color-mix(in srgb, var(--primary) 70%, white)' }}>{ev}</span>
                </div>
              )
            })}
          </div>

          {/* Section 4: Stop events timeline */}
          {selectedVerdict.stopEvents.length > 0 && (
            <div style={{ padding: '16px 20px', borderBottom: `1px solid ${BORDER_SOFT}` }}>
              <div style={{ fontSize: 11, fontWeight: 600, fontFamily: FONT_M, color: C.muted, letterSpacing: '0.06em', marginBottom: 10 }}>
                STOP EVENTS ({selectedVerdict.stopEvents.length})
              </div>
              {selectedVerdict.stopEvents.map((stop, i) => {
                const isFlagged = stop.unloadingScore > 0.5
                return (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setViewState({ ...viewState, latitude: stop.lat, longitude: stop.lon, zoom: 13 })}
                    style={{
                      width: '100%', textAlign: 'left', display: 'flex', gap: 10, padding: '10px 12px', marginBottom: 6,
                      borderRadius: 8, border: `1px solid ${isFlagged ? `color-mix(in srgb, ${VERDICT_HEX.confirmed} 30%, transparent)` : BORDER_STRONG}`,
                      background: isFlagged ? `color-mix(in srgb, ${VERDICT_HEX.confirmed} 8%, transparent)` : C.surface,
                      cursor: 'pointer', color: C.text, fontFamily: FONT_B,
                    }}
                  >
                    <div style={{ flexShrink: 0, width: 36, textAlign: 'center' }}>
                      <div style={{ fontSize: 11, fontFamily: FONT_M, color: C.muted }}>
                        {new Date(stop.startTimestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </div>
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 12, fontWeight: 500, marginBottom: 2, display: 'flex', justifyContent: 'space-between' }}>
                        <span>{stop.locationName?.split(',')[0] || stop.locationType}</span>
                        <span style={{ fontSize: 11, fontFamily: FONT_M, color: isFlagged ? VERDICT_HEX.confirmed : C.muted }}>
                          {stop.durationMinutes.toFixed(0)}m
                        </span>
                      </div>
                      <div style={{ fontSize: 10, color: C.muted, display: 'flex', gap: 8 }}>
                        <span>{stop.distanceFromPlannedRouteKm.toFixed(1)}km off route</span>
                        <span>{stop.isOnPlannedRoute ? 'On route' : 'Off route'}</span>
                        {isFlagged && <span style={{ color: VERDICT_HEX.confirmed, fontWeight: 600 }}>FLAGGED</span>}
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>
          )}

          {/* Section 5: Map actions */}
          <div style={{ padding: '16px 20px' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <ActionButton icon={<Crosshair size={13} />} label="Fly to current position" onClick={() => flyToTrip(selectedTrip)} />
              <ActionButton icon={<Route size={13} />} label="Show full route" onClick={() => flyToFullRoute(selectedTrip)} />
              {selectedVerdict.suspectedUnloadingCoords && (
                <ActionButton icon={<MapPin size={13} />} label="Show deviation zone" onClick={() => flyToDeviation(selectedVerdict)} accent />
              )}
              <ActionButton icon={<Flag size={13} />} label="Flag for review" onClick={() => console.log('Flagged:', selectedTrip.id)} />
              <ActionButton icon={<RotateCw size={13} />} label="Re-run analysis" onClick={runAnalysis} />
            </div>
          </div>
        </div>
      )}

      {/* ── Analysis overlay ─────────────────────────────────────── */}
      {analysisState === 'running' && (
        <div style={{
          position: 'absolute', inset: 0, zIndex: 30,
          background: PANEL_BG_SOFT, backdropFilter: 'blur(8px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <div style={{
            width: 480, padding: '28px 32px', borderRadius: 16,
            background: C.surface, border: `1px solid ${C.border}`,
            boxShadow: 'var(--shadow-2xl)',
          }}>
            <div style={{ fontSize: 14, fontWeight: 600, fontFamily: FONT_D, color: C.text, marginBottom: 20 }}>
              Analyzing active journeys...
            </div>
            {ANALYSIS_STEPS.map((step, i) => {
              const isDone = completedSteps.includes(i)
              const isCurrent = !isDone && currentStep === step
              return (
                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6, fontSize: 12, fontFamily: FONT_M }}>
                  <span style={{ width: 16, textAlign: 'center', fontSize: 12 }}>
                    {isDone ? <span style={{ color: C.success }}>✓</span> : isCurrent ? <span style={{ color: SUSPECTED_COLOR, animation: 'spin 1s linear infinite', display: 'inline-block' }}>◌</span> : <span style={{ color: TEXT_FAINT }}>·</span>}
                  </span>
                  <span style={{ color: isDone ? 'color-mix(in srgb, var(--primary) 80%, transparent)' : isCurrent ? C.text : 'color-mix(in srgb, var(--primary) 30%, transparent)' }}>
                    {step}...
                  </span>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* ── Welcome screen ────────────────────────────────────────── */}
      {analysisState === 'idle' && <WelcomeScreen onRunAnalysis={runAnalysis} />}

      {/* ── Global styles ────────────────────────────────────────── */}
      <style>{`
        @keyframes spin { from { transform: rotate(0deg) } to { transform: rotate(360deg) } }
        @keyframes pulse-dot { 0%,100% { opacity: 1 } 50% { opacity: 0.4 } }
        @keyframes slide-in-right { from { transform: translateX(100%) } to { transform: translateX(0) } }
        .maplibregl-ctrl-attrib,.maplibregl-ctrl-logo,.maplibregl-ctrl-bottom-left,.maplibregl-ctrl-bottom-right{display:none!important}
      `}</style>
    </div>
  )
}

// ── Sub-components ──────────────────────────────────────────────────────

function VerdictBadge({ verdict, small, large, confidence }: { verdict: string; small?: boolean; large?: boolean; confidence?: string }) {
  const Icon = VERDICT_ICONS[verdict as keyof typeof VERDICT_ICONS] || Eye
  const color = VERDICT_HEX[verdict] || C.muted
  const label = verdict.charAt(0).toUpperCase() + verdict.slice(1)

  if (large) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <div style={{
          padding: '6px 14px', borderRadius: 8, display: 'inline-flex', alignItems: 'center', gap: 6,
          background: `color-mix(in srgb, ${color} 18%, transparent)`, border: `1px solid color-mix(in srgb, ${color} 40%, transparent)`, color,
          fontSize: 13, fontWeight: 700, fontFamily: FONT_D, textTransform: 'uppercase', letterSpacing: '0.04em',
        }}>
          <Icon size={15} />
          {label}
        </div>
        {confidence && (
          <span style={{ fontSize: 11, color: C.muted, fontFamily: FONT_M }}>
            Confidence: {confidence.toUpperCase()}
          </span>
        )}
      </div>
    )
  }

  return (
    <span style={{
      fontSize: small ? 9 : 10, fontWeight: 600, color, letterSpacing: '0.04em', textTransform: 'uppercase',
      background: `color-mix(in srgb, ${color} 14%, transparent)`, border: `1px solid color-mix(in srgb, ${color} 30%, transparent)`, borderRadius: 5, padding: small ? '1px 6px' : '2px 8px',
      fontFamily: FONT_M,
    }}>
      {label}
    </span>
  )
}

function ToggleChip({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} style={{
      padding: '3px 10px', borderRadius: 6, border: `1px solid ${active ? SUSPECTED_BORDER : C.border}`,
      background: active ? SUSPECTED_BG : 'transparent', color: active ? SUSPECTED_COLOR : C.muted,
      fontSize: 10, fontWeight: 500, fontFamily: FONT_M, cursor: 'pointer', letterSpacing: '0.02em',
    }}>
      {label}
    </button>
  )
}

function ActionButton({ icon, label, onClick, accent }: { icon: React.ReactNode; label: string; onClick: () => void; accent?: boolean }) {
  return (
    <button type="button" onClick={onClick} style={{
      width: '100%', padding: '8px 12px', borderRadius: 8,
      border: `1px solid ${accent ? `color-mix(in srgb, ${VERDICT_HEX.confirmed} 30%, transparent)` : BORDER_STRONG}`,
      background: accent ? `color-mix(in srgb, ${VERDICT_HEX.confirmed} 8%, transparent)` : C.surface,
      color: accent ? VERDICT_HEX.confirmed : C.text, fontSize: 12, fontFamily: FONT_B,
      cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8, textAlign: 'left',
    }}>
      {icon} {label}
    </button>
  )
}
