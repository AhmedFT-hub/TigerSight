import type {
  ActiveTrip,
  DeviationSignals,
  StopEvent,
  PostStopBehavior,
  DiversionVerdict,
} from './types'

// ── Module 7: Evidence Aggregation & Verdict Engine ─────────────────────

export interface EvidenceInput {
  trip: ActiveTrip
  deviationSignals: DeviationSignals[]
  deviationTripScore: number
  stopEvents: StopEvent[]
  postStopBehaviors: PostStopBehavior[]
  historicalAnomalyScore: number
}

// Verdict thresholds
const THRESHOLDS = {
  confirmed: 0.70,
  suspected: 0.50,
  watch: 0.30,
}

export function aggregateEvidence(input: EvidenceInput): DiversionVerdict {
  const { trip, deviationSignals, deviationTripScore, stopEvents, postStopBehaviors, historicalAnomalyScore } = input

  // 1. Component scores
  const routeDeviationScore = deviationTripScore

  // Sustained bearing divergence (rolling-5 median, not peak)
  const bearingDivergenceScore = computePeakSustainedBearing(deviationSignals)

  // Unloading signature: highest unloading score among stops
  const unloadingSignatureScore = stopEvents.length > 0
    ? Math.max(...stopEvents.map((s) => s.unloadingScore))
    : 0

  // Post-stop behavior score
  const postStopBehaviorScore = computePostStopScore(postStopBehaviors, stopEvents)

  // 2. Final weighted score — stop evidence gets highest weight
  const finalDiversionScore = Math.min(1,
    0.25 * routeDeviationScore +
    0.20 * bearingDivergenceScore +
    0.30 * unloadingSignatureScore +   // highest weight — stop evidence is strongest
    0.15 * postStopBehaviorScore +
    0.10 * historicalAnomalyScore,
  )

  // 3. Verdict
  const verdict = determineVerdict(finalDiversionScore)

  // 4. Confidence
  const confidence = computeConfidence(trip, deviationSignals, stopEvents)

  // 5. Suspected unloading stop
  const suspectedUnloadingStop = stopEvents
    .filter((s) => s.unloadingScore > 0.5)
    .sort((a, b) => b.unloadingScore - a.unloadingScore)[0] ?? null

  // Boost with post-stop behavior evidence
  if (!suspectedUnloadingStop && stopEvents.length > 0) {
    // Check if any stop has combined evidence > 0.4
    for (let i = 0; i < stopEvents.length; i++) {
      let combined = stopEvents[i].unloadingScore
      if (i < postStopBehaviors.length) {
        if (postStopBehaviors[i].returnedToOrigin) combined += 0.3
        if (postStopBehaviors[i].estimatedLoadState === 'empty') combined += 0.2
      }
      if (combined > 0.5) {
        // Use this as suspected stop
        break
      }
    }
  }

  // 6. Human-readable evidence summary
  const evidenceSummary = buildEvidenceSummary({
    routeDeviationScore,
    bearingDivergenceScore,
    unloadingSignatureScore,
    postStopBehaviorScore,
    historicalAnomalyScore,
    deviationSignals,
    stopEvents,
    postStopBehaviors,
    suspectedUnloadingStop,
  })

  return {
    tripId: trip.id,
    vehicleNumber: trip.vehicleNumber,
    origin: trip.plantName,
    destination: trip.consigneeName,
    startTime: trip.startTime,
    currentStatus: trip.currentSpeed > 3 ? 'in_transit' : 'stopped',

    deviationSignals,
    stopEvents,
    postStopBehaviors,
    suspectedUnloadingStop,

    routeDeviationScore,
    bearingDivergenceScore,
    unloadingSignatureScore,
    postStopBehaviorScore,
    historicalAnomalyScore,
    finalDiversionScore,

    verdict,
    confidence,
    evidenceSummary,

    suspectedUnloadingLocation: suspectedUnloadingStop?.locationName ?? null,
    suspectedUnloadingCoords: suspectedUnloadingStop
      ? [suspectedUnloadingStop.lon, suspectedUnloadingStop.lat]
      : null,
    suspectedUnloadingLocationType: suspectedUnloadingStop?.locationType ?? null,

    lastUpdated: Date.now(),
  }
}

// ── Bearing divergence: sustained, not momentary ────────────────────────

function computePeakSustainedBearing(signals: DeviationSignals[]): number {
  if (signals.length === 0) return 0
  if (signals.length < 5) return Math.max(...signals.map((s) => s.bearingDivergenceScore))

  let maxMedian = 0
  for (let i = 0; i <= signals.length - 5; i++) {
    const w = signals.slice(i, i + 5).map((s) => s.bearingDivergenceScore)
    w.sort((a, b) => a - b)
    maxMedian = Math.max(maxMedian, w[2])
  }
  return maxMedian
}

// ── Post-stop behavior scoring ──────────────────────────────────────────

function computePostStopScore(behaviors: PostStopBehavior[], stops: StopEvent[]): number {
  if (behaviors.length === 0) return 0

  let maxScore = 0
  for (let i = 0; i < behaviors.length; i++) {
    const b = behaviors[i]
    const stop = i < stops.length ? stops[i] : null
    let score = 0

    // returnedToOrigin is the strongest signal
    if (b.returnedToOrigin) {
      score = 0.9
    } else if (b.implausibleTiming && stop && stop.locationType !== 'highway') {
      score = 0.7
    } else if (!b.resumedTowardDestination) {
      score = 0.5
    } else {
      score = 0.1 // normal resumption
    }

    // Boost for empty load state
    if (b.estimatedLoadState === 'empty') score = Math.max(score, score + 0.1)
    if (b.estimatedLoadState === 'partial') score = Math.max(score, score + 0.05)

    maxScore = Math.max(maxScore, Math.min(1, score))
  }

  return maxScore
}

// ── Verdict determination ───────────────────────────────────────────────

function determineVerdict(score: number): DiversionVerdict['verdict'] {
  if (score >= THRESHOLDS.confirmed) return 'confirmed'
  if (score >= THRESHOLDS.suspected) return 'suspected'
  if (score >= THRESHOLDS.watch) return 'watch'
  return 'clean'
}

// ── Confidence assessment ───────────────────────────────────────────────

function computeConfidence(
  trip: ActiveTrip,
  signals: DeviationSignals[],
  stops: StopEvent[],
): DiversionVerdict['confidence'] {
  const pingCount = signals.length
  const hasGeocodedStops = stops.some((s) => s.locationName !== null)
  const hasProcessedPings = trip.processedPings.length > 0

  // High: > 80 pings, stops geocoded, route matched
  if (pingCount > 80 && hasGeocodedStops && hasProcessedPings) return 'high'
  // Medium: 40-80 pings or missing geocode
  if (pingCount > 40) return 'medium'
  // Low: < 40 pings or trip still early
  return 'low'
}

// ── Evidence summary builder ────────────────────────────────────────────

interface EvidenceSummaryParams {
  routeDeviationScore: number
  bearingDivergenceScore: number
  unloadingSignatureScore: number
  postStopBehaviorScore: number
  historicalAnomalyScore: number
  deviationSignals: DeviationSignals[]
  stopEvents: StopEvent[]
  postStopBehaviors: PostStopBehavior[]
  suspectedUnloadingStop: StopEvent | null
}

function buildEvidenceSummary(params: EvidenceSummaryParams): string[] {
  const summary: string[] = []

  // Route deviation
  if (params.routeDeviationScore > 0.5) {
    // Find max off-route distance from signals
    const outsidePings = params.deviationSignals.filter((s) => s.routeAffinityScore > 0.1)
    const pctOutside = Math.round((outsidePings.length / Math.max(1, params.deviationSignals.length)) * 100)
    summary.push(`Vehicle traveled outside planned corridor for ${pctOutside}% of journey`)
  } else if (params.routeDeviationScore > 0.3) {
    summary.push(`Minor route deviation detected (score: ${(params.routeDeviationScore * 100).toFixed(0)}%)`)
  }

  // Bearing divergence
  if (params.bearingDivergenceScore > 0.5) {
    const divergedPings = params.deviationSignals.filter((s) => s.bearingDivergenceScore > 0.4)
    summary.push(`Bearing diverged from destination direction over ${divergedPings.length} pings`)
  }

  // Suspected unloading stop
  if (params.suspectedUnloadingStop) {
    const s = params.suspectedUnloadingStop
    const locName = s.locationName || 'unknown location'
    summary.push(
      `${s.durationMinutes.toFixed(0)}-minute stop at ${locName} (${s.locationType}), ${s.distanceFromPlannedRouteKm.toFixed(1)}km off planned route`,
    )
  }

  // Post-stop behaviors
  for (const b of params.postStopBehaviors) {
    if (b.returnedToOrigin) {
      summary.push('Vehicle resumed toward origin after off-route stop — possible empty return')
    }
    if (b.implausibleTiming && b.timeToDestinationAfterStop !== null) {
      summary.push(`Projected arrival significantly exceeds expected delivery time`)
    }
    if (b.estimatedLoadState === 'empty') {
      summary.push('Speed profile suggests vehicle may be running empty after stop')
    }
  }

  // Historical anomaly
  if (params.historicalAnomalyScore > 0.6) {
    summary.push('Route pattern deviates significantly from historical trips on this lane')
  } else if (params.historicalAnomalyScore > 0.3) {
    summary.push('Route pattern shows moderate deviation from historical baseline')
  }

  // Off-route stops
  const offRouteStops = params.stopEvents.filter((s) => !s.isOnPlannedRoute)
  if (offRouteStops.length > 0 && !params.suspectedUnloadingStop) {
    summary.push(`${offRouteStops.length} stop(s) at locations not on planned route`)
  }

  if (summary.length === 0) {
    summary.push('No significant anomalies detected')
  }

  return summary
}
