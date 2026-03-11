import type { ProcessedPing, PlannedRoute, DeviationSignals, LaneBaseline } from './types'
import { computeBearing, haversineKm } from './pingPreprocessor'
import { getNetworkDistanceToDestination } from './routeBaseline'
import { getLaneBaseline } from './historicalBaseline'

// ── Module 3: Deviation Scoring Engine ──────────────────────────────────
// Computes per-ping deviation signals + trip-level aggregation

export interface DeviationResult {
  pingSignals: DeviationSignals[]
  tripScore: number
}

// OSRM route affinity sampling: only call OSRM for every Nth outside-corridor ping
// to avoid hammering the public OSRM server (100+ calls per trip otherwise)
const ROUTE_AFFINITY_SAMPLE_RATE = 10

export async function scoreDeviations(
  processedPings: ProcessedPing[],
  plannedRoute: PlannedRoute,
  destination: { lat: number; lon: number },
  plantId?: string,
  consigneeId?: string,
): Promise<DeviationResult> {
  const laneBaseline = plantId && consigneeId
    ? getLaneBaseline(plantId, consigneeId)
    : null

  // Pre-compute OSRM route affinity for sampled outside-corridor pings
  const osrmCache = new Map<number, number>()
  let outsideIdx = 0
  for (let i = 0; i < processedPings.length; i++) {
    const ping = processedPings[i]
    if (!ping.insideCorridor) {
      if (outsideIdx % ROUTE_AFFINITY_SAMPLE_RATE === 0) {
        try {
          const affinity = await scoreRouteAffinityOSRM(ping, plannedRoute, destination)
          osrmCache.set(i, affinity)
        } catch { /* fallback to haversine */ }
      }
      outsideIdx++
    }
  }

  const signals: DeviationSignals[] = []

  for (let i = 0; i < processedPings.length; i++) {
    const signal = scoreSinglePing(
      processedPings[i], i, processedPings,
      plannedRoute, destination, laneBaseline, osrmCache,
    )
    signals.push(signal)
  }

  const tripScore = aggregateTripDeviationScore(signals, processedPings)
  return { pingSignals: signals, tripScore }
}

// ── Per-ping scoring ────────────────────────────────────────────────────

function scoreSinglePing(
  ping: ProcessedPing,
  pingIndex: number,
  allPings: ProcessedPing[],
  plannedRoute: PlannedRoute,
  destination: { lat: number; lon: number },
  laneBaseline: LaneBaseline | null,
  osrmCache: Map<number, number>,
): DeviationSignals {
  const bearingDiv = scoreBearingDivergence(ping, pingIndex, allPings, destination)
  const routeAffinity = scoreRouteAffinity(ping, pingIndex, plannedRoute, destination, osrmCache)
  const networkDist = scoreNetworkDistance(ping, plannedRoute)
  const velocityAnomaly = scoreVelocityAnomaly(ping, pingIndex, allPings, laneBaseline)

  const composite =
    0.30 * bearingDiv +
    0.30 * routeAffinity +
    0.25 * networkDist +
    0.15 * velocityAnomaly

  return {
    pingId: `${ping.tripId}-${ping.timestamp}`,
    timestamp: ping.timestamp,
    lat: ping.snappedLat,
    lon: ping.snappedLon,
    bearingDivergenceScore: bearingDiv,
    routeAffinityScore: routeAffinity,
    networkDistanceScore: networkDist,
    velocityAnomalyScore: velocityAnomaly,
    compositeDeviationScore: Math.min(1, composite),
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// Component 1 — Bearing Divergence Score
// ═══════════════════════════════════════════════════════════════════════════

function scoreBearingDivergence(
  ping: ProcessedPing,
  pingIndex: number,
  allPings: ProcessedPing[],
  destination: { lat: number; lon: number },
): number {
  // Speed gate: only score bearing if speed > 20 km/h
  // Stationary or slow trucks have meaningless headings
  if (ping.speed <= 20) return 0

  // Bearing from current ping to destination
  const bearingToDestination = computeBearing(ping.lat, ping.lon, destination.lat, destination.lon)

  // Truck's actual heading
  const truckHeading = ping.heading

  // Angular difference (accounts for 360° wraparound)
  const angularDiff = Math.abs(((bearingToDestination - truckHeading + 540) % 360) - 180)

  // Single ping bearing means nothing — use rolling window of last 5 pings
  const windowStart = Math.max(0, pingIndex - 4)
  const windowPings = allPings.slice(windowStart, pingIndex + 1).filter((p) => p.speed > 20)

  if (windowPings.length < 2) {
    // Not enough fast pings in window — use single ping with dampened score
    return normalizeAngularDiff(angularDiff) * 0.5
  }

  // Compute angular diffs for each ping in window
  const windowDiffs = windowPings.map((p) => {
    const btd = computeBearing(p.lat, p.lon, destination.lat, destination.lon)
    return Math.abs(((btd - p.heading + 540) % 360) - 180)
  })

  // Use median angular diff (robust to outliers)
  windowDiffs.sort((a, b) => a - b)
  const medianDiff = windowDiffs[Math.floor(windowDiffs.length / 2)]

  return normalizeAngularDiff(medianDiff)
}

function normalizeAngularDiff(diff: number): number {
  // 0° = 0.0, 45° = 0.3, 90° = 0.6, 135° = 0.85, 180° = 1.0
  if (diff <= 0) return 0
  if (diff >= 180) return 1.0
  if (diff <= 45) return (diff / 45) * 0.3
  if (diff <= 90) return 0.3 + ((diff - 45) / 45) * 0.3
  if (diff <= 135) return 0.6 + ((diff - 90) / 45) * 0.25
  return 0.85 + ((diff - 135) / 45) * 0.15
}

// ═══════════════════════════════════════════════════════════════════════════
// Component 2 — Route Affinity Score
// ═══════════════════════════════════════════════════════════════════════════

/** OSRM-based route affinity — only called for sampled pings */
async function scoreRouteAffinityOSRM(
  ping: ProcessedPing,
  plannedRoute: PlannedRoute,
  destination: { lat: number; lon: number },
): Promise<number> {
  if (ping.insideCorridor) return 0.0

  const { distanceKm: currentNetworkDist } = await getNetworkDistanceToDestination(
    ping.lat, ping.lon, destination.lat, destination.lon,
  )

  const progressPct = ping.cumulativeDm / (plannedRoute.plannedDistanceKm * 1000)
  const expectedRemainingKm = plannedRoute.plannedDistanceKm * Math.max(0, 1 - progressPct)
  if (expectedRemainingKm < 1) return Math.min(1, (ping.distanceFromPlanned / 1000) / 20)

  const excessRatio = (currentNetworkDist - expectedRemainingKm) / expectedRemainingKm
  return normalizeExcessRatio(excessRatio)
}

/** Sync route affinity — uses OSRM cache for sampled pings, haversine fallback for the rest */
function scoreRouteAffinity(
  ping: ProcessedPing,
  pingIndex: number,
  plannedRoute: PlannedRoute,
  destination: { lat: number; lon: number },
  osrmCache: Map<number, number>,
): number {
  if (ping.insideCorridor) return 0.0

  // Use cached OSRM result if available for this ping
  if (osrmCache.has(pingIndex)) return osrmCache.get(pingIndex)!

  // Interpolate from nearest cached values
  let nearestBefore = -1
  let nearestAfter = -1
  for (const key of osrmCache.keys()) {
    if (key <= pingIndex && key > nearestBefore) nearestBefore = key
    if (key >= pingIndex && (nearestAfter === -1 || key < nearestAfter)) nearestAfter = key
  }
  if (nearestBefore >= 0 && nearestAfter >= 0 && nearestBefore !== nearestAfter) {
    const t = (pingIndex - nearestBefore) / (nearestAfter - nearestBefore)
    return osrmCache.get(nearestBefore)! * (1 - t) + osrmCache.get(nearestAfter)! * t
  }
  if (nearestBefore >= 0) return osrmCache.get(nearestBefore)!
  if (nearestAfter >= 0) return osrmCache.get(nearestAfter)!

  // Haversine fallback: estimate excess distance without OSRM
  const distKm = ping.distanceFromPlanned / 1000
  const haversineToDest = haversineKm(ping.lat, ping.lon, destination.lat, destination.lon) * 1.3
  const progressPct = ping.cumulativeDm / (plannedRoute.plannedDistanceKm * 1000)
  const expectedRemainingKm = plannedRoute.plannedDistanceKm * Math.max(0, 1 - progressPct)
  if (expectedRemainingKm < 1) return Math.min(1, distKm / 20)

  const excessRatio = (haversineToDest - expectedRemainingKm) / expectedRemainingKm
  return normalizeExcessRatio(excessRatio)
}

function normalizeExcessRatio(ratio: number): number {
  if (ratio <= 0.05) return 0.0
  if (ratio <= 0.15) return 0.1 + ((ratio - 0.05) / 0.10) * 0.2
  if (ratio <= 0.35) return 0.3 + ((ratio - 0.15) / 0.20) * 0.3
  if (ratio <= 0.60) return 0.6 + ((ratio - 0.35) / 0.25) * 0.25
  return Math.min(1.0, 0.85 + ((ratio - 0.60) / 0.40) * 0.15)
}

// ═══════════════════════════════════════════════════════════════════════════
// Component 3 — Network Distance Score
// ═══════════════════════════════════════════════════════════════════════════

function scoreNetworkDistance(
  ping: ProcessedPing,
  plannedRoute: PlannedRoute,
): number {
  // Divide planned route into 10 progress buckets
  const routeCoords = plannedRoute.primaryRoute.coordinates
  if (routeCoords.length === 0) return 0

  // Determine which progress bucket this ping belongs to
  const progressPct = ping.cumulativeDm / (plannedRoute.plannedDistanceKm * 1000)
  const bucketIdx = Math.min(9, Math.floor(progressPct * 10))

  // Find the expected position at this progress bucket
  const expectedCoordIdx = Math.min(
    routeCoords.length - 1,
    Math.floor((bucketIdx / 10) * routeCoords.length),
  )
  const expectedCoord = routeCoords[expectedCoordIdx]

  // Distance between actual position and expected position
  const offsetKm = haversineKm(
    ping.snappedLat, ping.snappedLon,
    expectedCoord[1], expectedCoord[0],
  )

  // Normalize:
  // < 5km → 0.0 (normal variance)
  // 5–20km → 0.1–0.4
  // 20–50km → 0.4–0.7
  // 50–100km → 0.7–0.9
  // > 100km → 0.9–1.0
  if (offsetKm <= 5) return 0.0
  if (offsetKm <= 20) return 0.1 + ((offsetKm - 5) / 15) * 0.3
  if (offsetKm <= 50) return 0.4 + ((offsetKm - 20) / 30) * 0.3
  if (offsetKm <= 100) return 0.7 + ((offsetKm - 50) / 50) * 0.2
  return Math.min(1.0, 0.9 + ((offsetKm - 100) / 100) * 0.1)
}

// ═══════════════════════════════════════════════════════════════════════════
// Component 4 — Velocity Anomaly Score
// ═══════════════════════════════════════════════════════════════════════════

function scoreVelocityAnomaly(
  ping: ProcessedPing,
  pingIndex: number,
  allPings: ProcessedPing[],
  laneBaseline: LaneBaseline | null,
): number {
  let score = 0

  // 1. Speed too low for being outside corridor
  //    If outside corridor AND speed < 15 km/h for 3+ consecutive pings
  //    → navigating unfamiliar roads or approaching unplanned stop
  if (!ping.insideCorridor && ping.speed < 15) {
    const lookback = Math.min(3, pingIndex)
    let consecutiveSlow = 0
    for (let j = pingIndex; j >= pingIndex - lookback; j--) {
      if (allPings[j].speed < 15 && !allPings[j].insideCorridor) {
        consecutiveSlow++
      } else {
        break
      }
    }
    if (consecutiveSlow >= 3) score = Math.max(score, 0.6)
    else if (consecutiveSlow >= 2) score = Math.max(score, 0.3)
  }

  // 2. Sudden speed drop from highway speed (80+) to slow (< 20) outside corridor
  //    = approaching an unplanned location
  if (pingIndex > 0 && !ping.insideCorridor) {
    const prevSpeed = allPings[pingIndex - 1].speed
    if (prevSpeed > 80 && ping.speed < 20) {
      score = Math.max(score, 0.7)
    } else if (prevSpeed > 60 && ping.speed < 15) {
      score = Math.max(score, 0.5)
    }
  }

  // 3. Compare speed to lane baseline if available
  if (laneBaseline) {
    const totalLaneDistKm = haversineKm(
      laneBaseline.medianPathCoordinates[0][1],
      laneBaseline.medianPathCoordinates[0][0],
      laneBaseline.medianPathCoordinates[laneBaseline.medianPathCoordinates.length - 1][1],
      laneBaseline.medianPathCoordinates[laneBaseline.medianPathCoordinates.length - 1][0],
    ) * 1.3

    if (totalLaneDistKm > 0) {
      // Historical average highway speed for this lane: ~55 km/h
      const historicalAvgSpeed = 55
      const deviation = Math.abs(ping.speed - historicalAvgSpeed) / historicalAvgSpeed
      // Only flag if significantly different AND outside corridor
      if (!ping.insideCorridor && deviation > 0.5) {
        score = Math.max(score, Math.min(0.5, deviation * 0.4))
      }
    }
  }

  // 4. Rolling window speed inconsistency (general check)
  const windowSize = 5
  const start = Math.max(0, pingIndex - windowSize)
  const end = Math.min(allPings.length - 1, pingIndex + windowSize)
  const windowSpeeds: number[] = []
  for (let i = start; i <= end; i++) {
    if (allPings[i].speed > 0) windowSpeeds.push(allPings[i].speed)
  }
  if (windowSpeeds.length > 2) {
    const avg = windowSpeeds.reduce((s, v) => s + v, 0) / windowSpeeds.length
    if (avg > 0) {
      const stddev = Math.sqrt(
        windowSpeeds.reduce((s, v) => s + (v - avg) ** 2, 0) / windowSpeeds.length,
      )
      const cv = stddev / avg // coefficient of variation
      if (cv > 0.8) score = Math.max(score, 0.4)
      else if (cv > 0.5) score = Math.max(score, 0.2)
    }
  }

  return Math.min(1, score)
}

// ═══════════════════════════════════════════════════════════════════════════
// Trip-level Aggregation
// ═══════════════════════════════════════════════════════════════════════════

function aggregateTripDeviationScore(
  signals: DeviationSignals[],
  pings: ProcessedPing[],
): number {
  if (signals.length === 0) return 0

  // 1. Compute rolling 10-ping window composite scores
  const windowSize = 10
  const windowAvgs: number[] = []

  for (let i = 0; i <= signals.length - windowSize; i++) {
    let sum = 0
    for (let j = i; j < i + windowSize; j++) {
      sum += signals[j].compositeDeviationScore
    }
    windowAvgs.push(sum / windowSize)
  }

  // Handle case where we have fewer pings than window size
  if (windowAvgs.length === 0) {
    const avg = signals.reduce((s, d) => s + d.compositeDeviationScore, 0) / signals.length
    return Math.min(1, avg)
  }

  // 2. Maximum sustained deviation (highest window average)
  const maxSustainedDeviation = Math.max(...windowAvgs)

  // 3. Fraction of pings outside corridor
  const outsideCorridor = pings.filter((p) => !p.insideCorridor).length
  const fractionOutside = outsideCorridor / pings.length

  // 4. Maximum single ping score (peak deviation)
  const maxSinglePing = Math.max(...signals.map((s) => s.compositeDeviationScore))

  // 5. Latest ping score (recency matters for active trips)
  const latestPingScore = signals[signals.length - 1].compositeDeviationScore

  // Weighted aggregation:
  // Sustained deviation >> momentary spikes
  const tripScore =
    0.40 * maxSustainedDeviation +
    0.30 * fractionOutside +
    0.20 * maxSinglePing +
    0.10 * latestPingScore

  return Math.min(1, tripScore)
}
