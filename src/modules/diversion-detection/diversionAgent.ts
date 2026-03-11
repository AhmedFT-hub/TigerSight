import type { ActiveTrip, DiversionVerdict } from './types'
import { preprocessPings } from './pingPreprocessor'
import { generatePlannedRoute, isInsideCorridor, computeRouteProgress, distanceFromRoute } from './routeBaseline'
import { scoreDeviations } from './deviationScorer'
import { classifyStops } from './stopClassifier'
import { analyzePostStopBehavior } from './behaviorAnalyzer'
import { getLaneBaseline, computeHistoricalAnomalyScore } from './historicalBaseline'
import { aggregateEvidence } from './evidenceAggregator'

// ── Progress callback for UI ────────────────────────────────────────────

export interface AnalysisProgress {
  step: number
  totalSteps: number
  label: string
  detail?: string
}

export type ProgressCallback = (progress: AnalysisProgress) => void

// ── Orchestrator: runs all modules in sequence for a trip ───────────────

export async function runDiversionAnalysis(
  trip: ActiveTrip,
  onProgress?: ProgressCallback,
): Promise<DiversionVerdict> {
  const progress = (step: number, label: string, detail?: string) => {
    onProgress?.({ step, totalSteps: 9, label, detail })
  }

  console.log(`[diversionAgent] Analyzing trip ${trip.id} (${trip.vehicleNumber})...`)

  // Module 1: Preprocess pings
  progress(1, 'Preprocessing GPS pings', `${trip.rawPings.length} pings`)
  const processedPings = await preprocessPings(trip.rawPings)
  trip.processedPings = processedPings

  // Module 2: Generate planned route baseline
  progress(2, 'Generating planned route via OSRM')
  const waypoints = trip.id === 'TRIP-005'
    ? [[75.7873, 26.9124] as [number, number]] // multi-stop: Jaipur waypoint
    : undefined
  const plannedRoute = await generatePlannedRoute(
    trip.id,
    trip.originLat, trip.originLon,
    trip.destLat, trip.destLon,
    waypoints,
  )
  trip.plannedRoute = plannedRoute

  // Enrich processed pings with corridor + distance info
  for (const ping of processedPings) {
    ping.insideCorridor = isInsideCorridor(ping, plannedRoute.corridorPolygon)
    ping.distanceFromPlanned = distanceFromRoute(
      ping.snappedLat, ping.snappedLon,
      plannedRoute.primaryRoute.coordinates,
    ) * 1000
  }

  trip.progressPct = computeRouteProgress(trip.currentLat, trip.currentLon, plannedRoute)

  // Module 3: Deviation scoring
  progress(3, 'Scoring route deviations')
  const destination = { lat: trip.destLat, lon: trip.destLon }
  const { pingSignals: deviationSignals, tripScore: deviationTripScore } = await scoreDeviations(
    processedPings, plannedRoute, destination, trip.plantId, trip.consigneeId,
  )

  // Log deviation breakdown
  const avgBearing = deviationSignals.length > 0 ? deviationSignals.reduce((s, d) => s + d.bearingDivergenceScore, 0) / deviationSignals.length : 0
  const avgRouteAff = deviationSignals.length > 0 ? deviationSignals.reduce((s, d) => s + d.routeAffinityScore, 0) / deviationSignals.length : 0
  const avgNetDist = deviationSignals.length > 0 ? deviationSignals.reduce((s, d) => s + d.networkDistanceScore, 0) / deviationSignals.length : 0
  const avgVelocity = deviationSignals.length > 0 ? deviationSignals.reduce((s, d) => s + d.velocityAnomalyScore, 0) / deviationSignals.length : 0
  console.log(`[diversionAgent] Trip ${trip.id} deviation:`, {
    tripScore: deviationTripScore.toFixed(3),
    avgBearing: avgBearing.toFixed(3),
    avgRouteAff: avgRouteAff.toFixed(3),
    avgNetDist: avgNetDist.toFixed(3),
    avgVelocity: avgVelocity.toFixed(3),
    outsideCorridor: processedPings.filter((p) => !p.insideCorridor).length,
    total: processedPings.length,
  })

  // Module 4: Stop classification
  progress(4, 'Classifying stop events')
  const stopEvents = await classifyStops(processedPings, plannedRoute, trip)
  trip.stopEvents = stopEvents
  progress(5, 'Reverse geocoding stop locations', `${stopEvents.length} stops`)

  // Module 5: Post-stop behavior (async — uses OSRM)
  progress(6, 'Analyzing post-stop behavior')
  const postStopBehaviors = await analyzePostStopBehavior(processedPings, stopEvents, plannedRoute, trip)

  // Module 6: Historical baseline
  progress(7, 'Comparing against historical baseline')
  const baseline = getLaneBaseline(trip.plantId, trip.consigneeId)
  const historicalAnomalyScore = computeHistoricalAnomalyScore(processedPings, stopEvents, baseline)

  // Module 7: Evidence aggregation
  progress(8, 'Aggregating evidence')
  const verdict = aggregateEvidence({
    trip,
    deviationSignals,
    deviationTripScore,
    stopEvents,
    postStopBehaviors,
    historicalAnomalyScore,
  })

  trip.verdict = verdict
  progress(9, 'Analysis complete', `${verdict.verdict} (${(verdict.finalDiversionScore * 100).toFixed(0)}%)`)

  console.log(
    `[diversionAgent] Trip ${trip.id}: ${verdict.verdict} (${(verdict.finalDiversionScore * 100).toFixed(1)}%, ${verdict.confidence})`,
  )
  console.log(`[diversionAgent] Evidence: ${verdict.evidenceSummary.join(' | ')}`)

  return verdict
}

// ── Batch analysis with concurrency control ─────────────────────────────

export async function analyzeAllTrips(
  trips: ActiveTrip[],
  onProgress?: (tripIdx: number, total: number, tripProgress?: AnalysisProgress) => void,
): Promise<DiversionVerdict[]> {
  console.log(`[diversionAgent] Starting analysis of ${trips.length} trips...`)

  const verdicts: DiversionVerdict[] = []

  // Process max 2 trips concurrently to avoid OSRM rate limiting
  for (let i = 0; i < trips.length; i += 2) {
    const batch = trips.slice(i, i + 2)
    const batchResults = await Promise.all(
      batch.map((trip, batchIdx) =>
        runDiversionAnalysis(trip, (p) => {
          onProgress?.(i + batchIdx, trips.length, p)
        }).catch((err) => {
          console.error(`[diversionAgent] Failed trip ${trip.id}:`, err)
          return null
        }),
      ),
    )
    for (const r of batchResults) {
      if (r) verdicts.push(r)
    }
  }

  // Log summary
  const counts = { clean: 0, watch: 0, suspected: 0, confirmed: 0 }
  for (const v of verdicts) counts[v.verdict]++
  console.log(`[diversionAgent] Complete: ${counts.clean} clean, ${counts.watch} watch, ${counts.suspected} suspected, ${counts.confirmed} confirmed`)

  return verdicts
}
