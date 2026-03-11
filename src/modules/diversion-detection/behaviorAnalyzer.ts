import type { ProcessedPing, StopEvent, PostStopBehavior, PlannedRoute, ActiveTrip } from './types'
import { computeBearing, haversineKm } from './pingPreprocessor'
import { getNetworkDistanceToDestination } from './routeBaseline'

// ── Module 5: Post-Stop Behavior Analysis ───────────────────────────────

export async function analyzePostStopBehavior(
  allPings: ProcessedPing[],
  stopEvents: StopEvent[],
  _plannedRoute: PlannedRoute,
  trip: ActiveTrip,
): Promise<PostStopBehavior[]> {
  const results: PostStopBehavior[] = []

  for (let idx = 0; idx < stopEvents.length; idx++) {
    const stop = stopEvents[idx]
    const pingsAfterStop = allPings.filter((p) => p.timestamp > stop.endTimestamp)
    const pingsBeforeStop = allPings.filter((p) => p.timestamp < stop.startTimestamp)

    if (pingsAfterStop.length < 3) {
      results.push({
        stopEventId: `${stop.tripId}_${stop.startTimestamp}`,
        resumedTowardDestination: false,
        returnedToOrigin: false,
        postStopSpeedProfile: 'stationary',
        estimatedLoadState: 'unknown',
        timeToDestinationAfterStop: null,
        implausibleTiming: false,
      })
      continue
    }

    // 1. Direction analysis — take first 10 moving pings after stop
    const movingPings = pingsAfterStop.filter((p) => p.speed > 5).slice(0, 10)
    const headingResult = analyzePostStopDirection(
      movingPings.length >= 2 ? movingPings : pingsAfterStop.slice(0, 10),
      trip.destLat, trip.destLon,
      trip.originLat, trip.originLon,
    )

    // 2. Speed profile comparison
    const postStopSpeeds = pingsAfterStop.slice(0, 20).map((p) => p.speed).filter((s) => s > 0)
    const avgPostStopSpeed = postStopSpeeds.length > 0
      ? postStopSpeeds.reduce((a, b) => a + b, 0) / postStopSpeeds.length
      : 0

    const preStopSpeeds = pingsBeforeStop.slice(-20).map((p) => p.speed).filter((s) => s > 5)
    const avgPreStopSpeed = preStopSpeeds.length > 0
      ? preStopSpeeds.reduce((a, b) => a + b, 0) / preStopSpeeds.length
      : avgPostStopSpeed

    const speedProfile: PostStopBehavior['postStopSpeedProfile'] =
      avgPostStopSpeed < 5 ? 'stationary' :
      avgPostStopSpeed > avgPreStopSpeed * 1.08 ? 'fast' :
      avgPostStopSpeed < avgPreStopSpeed * 0.85 ? 'slow' : 'normal'

    // 3. Timing plausibility check via OSRM
    let timeToDestHrs: number | null = null
    let implausibleTiming = false

    if (pingsAfterStop.length >= 5) {
      const checkPing = pingsAfterStop[Math.min(5, pingsAfterStop.length - 1)]
      try {
        const { durationHrs } = await getNetworkDistanceToDestination(
          checkPing.snappedLat, checkPing.snappedLon,
          trip.destLat, trip.destLon,
        )
        timeToDestHrs = durationHrs
        const projectedArrival = stop.endTimestamp + durationHrs * 3600000
        implausibleTiming = projectedArrival > trip.expectedArrival + 4 * 3600000
      } catch {
        // Fallback: use haversine
        const distKm = haversineKm(
          pingsAfterStop[0].snappedLat, pingsAfterStop[0].snappedLon,
          trip.destLat, trip.destLon,
        )
        timeToDestHrs = (distKm * 1.3) / 50
      }
    }

    // 4. Estimate load state
    const estimatedLoadState = estimateLoadState({
      resumedTowardDestination: headingResult.towardDest,
      returnedToOrigin: headingResult.towardOrigin,
      stopUnloadingScore: stop.unloadingScore,
      implausibleTiming,
      speedProfile,
    })

    const behavior: PostStopBehavior = {
      stopEventId: `${stop.tripId}_${stop.startTimestamp}`,
      resumedTowardDestination: headingResult.towardDest,
      returnedToOrigin: headingResult.towardOrigin,
      postStopSpeedProfile: speedProfile,
      estimatedLoadState,
      timeToDestinationAfterStop: timeToDestHrs,
      implausibleTiming,
    }

    console.log(`[behaviorAnalyzer] Trip ${trip.id} stop #${idx + 1} post-stop:`, {
      towardDest: headingResult.towardDest,
      towardOrigin: headingResult.towardOrigin,
      speedProfile,
      estimatedLoadState,
      implausibleTiming,
      timeToDestHrs: timeToDestHrs?.toFixed(1) ?? 'N/A',
    })

    results.push(behavior)
  }

  return results
}

// ── Direction Analysis ──────────────────────────────────────────────────

function analyzePostStopDirection(
  postPings: ProcessedPing[],
  destLat: number,
  destLon: number,
  originLat: number,
  originLon: number,
): { towardDest: boolean; towardOrigin: boolean } {
  if (postPings.length < 2) {
    return { towardDest: false, towardOrigin: false }
  }

  // Compute bearing from stop area to destination and origin
  const firstPing = postPings[0]
  const bearingToDest = computeBearing(firstPing.snappedLat, firstPing.snappedLon, destLat, destLon)
  const bearingToOrigin = computeBearing(firstPing.snappedLat, firstPing.snappedLon, originLat, originLon)

  // Compute actual heading from each consecutive ping pair
  const bearings: number[] = []
  for (let i = 1; i < postPings.length; i++) {
    if (haversineKm(
      postPings[i - 1].snappedLat, postPings[i - 1].snappedLon,
      postPings[i].snappedLat, postPings[i].snappedLon,
    ) > 0.1) { // only use pings with real movement (> 100m)
      bearings.push(computeBearing(
        postPings[i - 1].snappedLat, postPings[i - 1].snappedLon,
        postPings[i].snappedLat, postPings[i].snappedLon,
      ))
    }
  }

  if (bearings.length === 0) {
    return { towardDest: false, towardOrigin: false }
  }

  // Use median bearing for robustness
  bearings.sort((a, b) => a - b)
  const medianBearing = bearings[Math.floor(bearings.length / 2)]

  const destDiff = angleDiff(medianBearing, bearingToDest)
  const originDiff = angleDiff(medianBearing, bearingToOrigin)

  return {
    towardDest: destDiff < 50,    // within 50° of destination bearing
    towardOrigin: originDiff < 50, // within 50° of origin bearing
  }
}

function angleDiff(a: number, b: number): number {
  let diff = Math.abs(a - b) % 360
  if (diff > 180) diff = 360 - diff
  return diff
}

// ── Load State Estimation ───────────────────────────────────────────────

interface LoadStateParams {
  resumedTowardDestination: boolean
  returnedToOrigin: boolean
  stopUnloadingScore: number
  implausibleTiming: boolean
  speedProfile: PostStopBehavior['postStopSpeedProfile']
}

function estimateLoadState(params: LoadStateParams): PostStopBehavior['estimatedLoadState'] {
  // Return to origin after high-unloading-score stop = strong empty signal
  if (params.returnedToOrigin && params.stopUnloadingScore > 0.6) return 'empty'

  // Implausible timing + warehouse stop = partial unload
  if (params.implausibleTiming && params.stopUnloadingScore > 0.5) return 'partial'

  // Fast speed profile after suspicious stop = possibly lighter
  if (params.speedProfile === 'fast' && params.stopUnloadingScore > 0.4) return 'partial'

  // Low unloading score = likely still loaded
  if (params.stopUnloadingScore < 0.3) return 'loaded'

  return 'unknown'
}
