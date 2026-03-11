import type { LaneBaseline, ProcessedPing, StopEvent } from './types'
import { haversineKm } from './pingPreprocessor'

// ── Module 6: Historical Baseline & Anomaly Detection ───────────────────

// Mock historical baselines for known lanes
export const LANE_BASELINES: LaneBaseline[] = [
  {
    plantId: 'P1',
    consigneeId: 'C1', // Pune → Bangalore (NH48)
    medianPathCoordinates: [
      [73.8567, 18.5204], [73.89, 18.34], [73.96, 17.95], [74.00, 17.69],
      [74.12, 17.45], [74.27, 16.85], [74.23, 16.69], [74.50, 15.85],
      [75.12, 15.36], [75.40, 15.15], [75.85, 14.65], [75.92, 14.47],
      [76.05, 14.20], [76.35, 13.70], [76.64, 13.34], [76.85, 13.18],
      [77.15, 13.05], [77.5946, 12.9716],
    ],
    pathVarianceKm: 8.5,
    typicalStopLocations: [
      { lat: 17.6868, lon: 74.0183, frequencyPct: 0.78 }, // Karad rest area
      { lat: 15.3647, lon: 75.1240, frequencyPct: 0.72 }, // Hubli fuel
      { lat: 14.4426, lon: 75.9246, frequencyPct: 0.45 }, // Davangere rest
      { lat: 13.3400, lon: 76.6400, frequencyPct: 0.38 }, // Tumkur toll
    ],
    historicalDiversionRate: 0.03, // 3% — low risk lane
    knownAlternateCorridors: [],
  },
  {
    plantId: 'P3',
    consigneeId: 'C7', // Delhi → Jaipur (NH48)
    medianPathCoordinates: [
      [77.1025, 28.7041], [76.93, 28.57], [76.83, 28.48], [76.75, 28.42],
      [76.55, 28.28], [76.45, 28.20], [76.35, 28.12], [76.25, 28.05],
      [76.15, 27.95], [76.28, 27.89], [76.10, 27.55], [75.80, 27.20],
      [75.7873, 26.9124],
    ],
    pathVarianceKm: 12,
    typicalStopLocations: [
      { lat: 28.42, lon: 76.75, frequencyPct: 0.65 },  // Gurgaon toll
      { lat: 27.89, lon: 76.28, frequencyPct: 0.55 },  // Behror rest
    ],
    historicalDiversionRate: 0.12, // 12% — HIGH risk lane!
    knownAlternateCorridors: [],
  },
  {
    plantId: 'P1',
    consigneeId: 'C4', // Pune → Hyderabad (NH65)
    medianPathCoordinates: [
      [73.8567, 18.5204], [74.50, 18.10], [75.00, 17.80], [75.50, 17.70],
      [75.9064, 17.6599], [76.50, 17.50], [77.00, 17.40], [77.50, 17.40],
      [78.00, 17.39], [78.4867, 17.3850],
    ],
    pathVarianceKm: 10,
    typicalStopLocations: [
      { lat: 17.6599, lon: 75.9064, frequencyPct: 0.60 }, // Solapur fuel
    ],
    historicalDiversionRate: 0.12, // 12% — HIGH risk lane
    knownAlternateCorridors: [],
  },
  {
    plantId: 'P2',
    consigneeId: 'C6', // Chennai → Coimbatore (NH544)
    medianPathCoordinates: [
      [80.2707, 13.0827], [79.95, 12.92], [79.50, 12.70], [78.80, 12.55],
      [78.2141, 12.5266], [77.80, 12.30], [77.50, 12.00], [77.20, 11.50],
      [76.9558, 11.0168],
    ],
    pathVarianceKm: 6,
    typicalStopLocations: [
      { lat: 12.92, lon: 79.95, frequencyPct: 0.50 },  // Vellore toll
      { lat: 12.5266, lon: 78.2141, frequencyPct: 0.40 }, // Krishnagiri rest
    ],
    historicalDiversionRate: 0.04, // 4% — low risk
    knownAlternateCorridors: [],
  },
  {
    plantId: 'P2',
    consigneeId: 'C3', // Chennai → Mysore
    medianPathCoordinates: [
      [80.2707, 13.0827], [79.50, 12.85], [78.50, 12.65], [77.60, 12.60],
      [77.00, 12.40], [76.6394, 12.2958],
    ],
    pathVarianceKm: 7,
    typicalStopLocations: [],
    historicalDiversionRate: 0.05,
    knownAlternateCorridors: [],
  },
  {
    plantId: 'P3',
    consigneeId: 'C8', // Delhi → Lucknow
    medianPathCoordinates: [
      [77.1025, 28.7041], [77.31, 28.40], [78.08, 27.88], [79.02, 27.18],
      [80.35, 26.85], [80.9462, 26.8467],
    ],
    pathVarianceKm: 10,
    typicalStopLocations: [
      { lat: 28.40, lon: 77.31, frequencyPct: 0.60 },  // Noida toll
      { lat: 27.18, lon: 79.02, frequencyPct: 0.45 },  // Agra rest
    ],
    historicalDiversionRate: 0.06,
    knownAlternateCorridors: [],
  },
]

export function getLaneBaseline(plantId: string, consigneeId: string): LaneBaseline | null {
  return LANE_BASELINES.find((b) => b.plantId === plantId && b.consigneeId === consigneeId) ?? null
}

export function computeHistoricalAnomalyScore(
  processedPings: ProcessedPing[],
  stopEvents: StopEvent[],
  baseline: LaneBaseline | null,
): number {
  if (!baseline) return 0.3 // no history = moderate prior uncertainty

  // 1. Path deviation from historical median
  const pathAnomalyScore = computePathAnomaly(processedPings, baseline)

  // 2. Stop location anomaly
  const stopAnomalyScore = computeStopAnomaly(stopEvents, baseline)

  // 3. Historical diversion rate prior
  const historicalPrior = baseline.historicalDiversionRate

  // Combined score
  const score =
    0.50 * pathAnomalyScore +
    0.35 * stopAnomalyScore +
    0.15 * historicalPrior

  return Math.min(1, score)
}

function computePathAnomaly(
  pings: ProcessedPing[],
  baseline: LaneBaseline,
): number {
  if (pings.length === 0 || baseline.medianPathCoordinates.length === 0) return 0

  // Sample every 10th ping and compute average distance from median path
  let totalDist = 0
  let count = 0

  for (let i = 0; i < pings.length; i += 10) {
    const ping = pings[i]
    let minDist = Infinity
    for (const coord of baseline.medianPathCoordinates) {
      const d = haversineKm(ping.snappedLat, ping.snappedLon, coord[1], coord[0])
      if (d < minDist) minDist = d
    }
    totalDist += minDist
    count++
  }

  const meanDeviation = count > 0 ? totalDist / count : 0

  // Compare to baseline variance: if > 2× historical variance → anomalous
  if (meanDeviation > baseline.pathVarianceKm * 2) return 1.0
  if (meanDeviation > baseline.pathVarianceKm * 1.5) return 0.7
  if (meanDeviation > baseline.pathVarianceKm) return 0.4
  if (meanDeviation > baseline.pathVarianceKm * 0.5) return 0.15
  return 0.0
}

function computeStopAnomaly(
  stops: StopEvent[],
  baseline: LaneBaseline,
): number {
  if (stops.length === 0) return 0

  let novelStops = 0
  for (const stop of stops) {
    // Check if stop is within 2km of any typical stop location
    const isTypical = baseline.typicalStopLocations.some(
      (loc) => haversineKm(stop.lat, stop.lon, loc.lat, loc.lon) < 2,
    )
    if (!isTypical) novelStops++
  }

  const noveltyRatio = novelStops / stops.length

  // Weight by stop severity: novel stops that are also suspicious score higher
  const worstNovelStop = stops
    .filter((s) => !baseline.typicalStopLocations.some(
      (loc) => haversineKm(s.lat, s.lon, loc.lat, loc.lon) < 2,
    ))
    .reduce((max, s) => Math.max(max, s.unloadingScore), 0)

  return Math.min(1, noveltyRatio * 0.6 + worstNovelStop * 0.4)
}
