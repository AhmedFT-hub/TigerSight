import type { ProcessedPing, StopEvent, PlannedRoute, ActiveTrip } from './types'
import { haversineKm } from './pingPreprocessor'
import { distanceFromRoute } from './routeBaseline'

// ── Module 4: Stop Event Detection & Classification ─────────────────────

const STOP_SPEED_THRESHOLD = 5    // km/h — below this = stopped
const BRIEF_MOVEMENT_MIN = 5      // brief movement inside a stop = still same stop

// ── Internal types ──────────────────────────────────────────────────────

interface StopSegment {
  startIdx: number
  endIdx: number
  startTime: number
  endTime: number
  pings: ProcessedPing[]
  centroid: { lat: number; lon: number }
}

interface GeocodeResult {
  display_name: string
  type: string
  category: string
  address: Record<string, string>
}

// ── Geocode cache (avoid duplicate requests) ────────────────────────────
const geocodeCache = new Map<string, GeocodeResult | null>()
let lastGeocodeTime = 0

// ── Known legitimate stop locations on Indian highways ──────────────────

export const KNOWN_LEGITIMATE_STOPS = [
  // NH48 Pune-Bangalore corridor
  { lat: 17.6868, lon: 74.0183, name: 'Karad Rest Area', type: 'rest' },
  { lat: 16.8310, lon: 74.5745, name: 'Kolhapur Fuel Station', type: 'fuel' },
  { lat: 15.8497, lon: 74.4977, name: 'Belgaum Toll Plaza', type: 'toll' },
  { lat: 15.3647, lon: 75.1240, name: 'Hubli Fuel Station', type: 'fuel' },
  { lat: 14.4426, lon: 75.9237, name: 'Davangere Dhaba', type: 'rest' },
  { lat: 13.3400, lon: 76.6400, name: 'Tumkur Toll Plaza', type: 'toll' },

  // NH48 Delhi-Jaipur corridor
  { lat: 28.4200, lon: 76.7500, name: 'Gurgaon Toll Plaza', type: 'toll' },
  { lat: 28.2000, lon: 76.4500, name: 'Dharuhera Rest Area', type: 'rest' },
  { lat: 28.0500, lon: 76.2500, name: 'Rewari Fuel Station', type: 'fuel' },
  { lat: 27.8900, lon: 76.2800, name: 'Behror Highway Dhaba', type: 'rest' },
  { lat: 27.5500, lon: 76.1000, name: 'Shahpura Rest Stop', type: 'rest' },
  { lat: 27.2000, lon: 75.8000, name: 'Ajmer Road Toll', type: 'toll' },

  // Pune-Hyderabad (NH65)
  { lat: 17.6599, lon: 75.9064, name: 'Solapur Fuel Station', type: 'fuel' },
  { lat: 17.9200, lon: 75.3000, name: 'Pandharpur Rest Area', type: 'rest' },

  // Chennai-Coimbatore (NH544)
  { lat: 12.9200, lon: 79.9500, name: 'Vellore Toll', type: 'toll' },
  { lat: 12.5266, lon: 78.2141, name: 'Krishnagiri Rest Area', type: 'rest' },
  { lat: 12.0400, lon: 77.5100, name: 'Hosur Fuel Station', type: 'fuel' },
  { lat: 11.4300, lon: 77.7200, name: 'Erode Bypass Toll', type: 'toll' },

  // Chennai-Mysore/Bangalore
  { lat: 12.9716, lon: 77.5946, name: 'Bangalore Toll Gate', type: 'toll' },
  { lat: 12.6200, lon: 77.0300, name: 'Mandya Rest Stop', type: 'rest' },

  // Delhi-Lucknow (NH2/NH19)
  { lat: 28.4000, lon: 77.3100, name: 'Noida Toll', type: 'toll' },
  { lat: 27.8800, lon: 78.0800, name: 'Aligarh Bypass Fuel', type: 'fuel' },
  { lat: 27.1800, lon: 79.0200, name: 'Agra Rest Area', type: 'rest' },
  { lat: 26.8500, lon: 80.9100, name: 'Lucknow Approach Toll', type: 'toll' },

  // General toll plazas / fuel stops
  { lat: 23.1765, lon: 75.7885, name: 'Ujjain Bypass Rest', type: 'rest' },
  { lat: 25.4358, lon: 77.6621, name: 'Gwalior Fuel Stop', type: 'fuel' },
  { lat: 19.8760, lon: 75.3430, name: 'Aurangabad Rest Area', type: 'rest' },
  { lat: 20.9320, lon: 77.7523, name: 'Amravati Toll', type: 'toll' },
  { lat: 21.1458, lon: 79.0882, name: 'Nagpur Fuel Station', type: 'fuel' },
  { lat: 18.6298, lon: 73.7997, name: 'Pune West Toll', type: 'toll' },
]

// ── Public API ──────────────────────────────────────────────────────────

export async function classifyStops(
  processedPings: ProcessedPing[],
  plannedRoute: PlannedRoute,
  trip: ActiveTrip,
): Promise<StopEvent[]> {
  // Step 1: Segment pings into movement and stop phases
  const stopSegments = detectStopSegments(processedPings)

  console.log(`[stopClassifier] Trip ${trip.id}: detected ${stopSegments.length} raw stop segment(s)`)

  // Step 2: For each stop segment, build a StopEvent
  const stopEvents = await Promise.all(
    stopSegments.map((seg) => analyzeStopEvent(seg, processedPings, plannedRoute, trip)),
  )

  // Step 3: Filter out trivial stops (< 8 minutes AND on planned route)
  const filtered = stopEvents.filter((s) => !(s.durationMinutes < 8 && s.isOnPlannedRoute))

  // Log full stop event details
  for (const stop of filtered) {
    console.log(`[stopClassifier] Trip ${trip.id} stop:`, {
      duration: `${stop.durationMinutes.toFixed(0)} min`,
      classification: stop.classification,
      location: `(${stop.lat.toFixed(4)}, ${stop.lon.toFixed(4)})`,
      locationName: stop.locationName,
      locationType: stop.locationType,
      distFromRoute: `${stop.distanceFromPlannedRouteKm.toFixed(1)} km`,
      isOnPlannedRoute: stop.isOnPlannedRoute,
      unloadingScore: stop.unloadingScore.toFixed(3),
    })
  }

  return filtered
}

// ── Stop Segmentation ───────────────────────────────────────────────────

function detectStopSegments(pings: ProcessedPing[]): StopSegment[] {
  if (pings.length < 2) return []

  const segments: StopSegment[] = []
  let inStop = false
  let stopStartIdx = 0
  let stopPings: ProcessedPing[] = []
  let consecutiveFast = 0

  for (let i = 0; i < pings.length; i++) {
    const isStopped = pings[i].speed < STOP_SPEED_THRESHOLD

    if (!inStop) {
      // Looking for stop start: need 2+ consecutive slow pings
      if (isStopped) {
        if (stopPings.length === 0) {
          stopStartIdx = i
        }
        stopPings.push(pings[i])
        if (stopPings.length >= 2) {
          inStop = true
          consecutiveFast = 0
        }
      } else {
        // Reset — not enough consecutive slow pings
        stopPings = []
      }
    } else {
      // Inside a stop — looking for stop end
      if (isStopped) {
        stopPings.push(pings[i])
        consecutiveFast = 0
      } else {
        consecutiveFast++

        if (consecutiveFast >= 2) {
          // Check if this is brief movement (< 5 min) — if so, keep same stop
          const movementStart = i - consecutiveFast
          const movementDuration = (pings[i].timestamp - pings[movementStart].timestamp) / 60000

          if (movementDuration < BRIEF_MOVEMENT_MIN && i < pings.length - 2 && pings[i + 1].speed < STOP_SPEED_THRESHOLD) {
            // Brief movement — fold back into stop
            for (let j = movementStart + 1; j <= i; j++) {
              stopPings.push(pings[j])
            }
            consecutiveFast = 0
          } else {
            // Genuine resume — finalize stop
            const segment = buildSegment(stopStartIdx, i - consecutiveFast, stopPings)
            if (segment) segments.push(segment)
            inStop = false
            stopPings = []
            consecutiveFast = 0
          }
        } else {
          // Only 1 fast ping — could be noise, keep going
          stopPings.push(pings[i])
        }
      }
    }
  }

  // Handle trailing stop (vehicle still stopped at end)
  if (inStop && stopPings.length >= 2) {
    const segment = buildSegment(stopStartIdx, pings.length - 1, stopPings)
    if (segment) segments.push(segment)
  }

  return segments
}

function buildSegment(
  startIdx: number,
  endIdx: number,
  pings: ProcessedPing[],
): StopSegment | null {
  if (pings.length < 2) return null

  const startTime = pings[0].timestamp
  const endTime = pings[pings.length - 1].timestamp

  // Compute weighted centroid (weight by GPS accuracy — lower accuracy = less weight)
  let wLat = 0
  let wLon = 0
  let wTotal = 0
  for (const p of pings) {
    // Use snapped position for accuracy
    const weight = 1 // equal weight since pings are already processed
    wLat += p.snappedLat * weight
    wLon += p.snappedLon * weight
    wTotal += weight
  }

  return {
    startIdx,
    endIdx,
    startTime,
    endTime,
    pings,
    centroid: { lat: wLat / wTotal, lon: wLon / wTotal },
  }
}

// ── Stop Event Analysis ─────────────────────────────────────────────────

async function analyzeStopEvent(
  segment: StopSegment,
  _allPings: ProcessedPing[],
  plannedRoute: PlannedRoute,
  trip: ActiveTrip,
): Promise<StopEvent> {
  const durationMinutes = (segment.endTime - segment.startTime) / 60000
  const centroid = segment.centroid

  // 1. Classify duration
  const classification: StopEvent['classification'] =
    durationMinutes < 20 ? 'short' :
    durationMinutes < 90 ? 'medium' :
    durationMinutes < 180 ? 'long' : 'anomalous'

  // 2. Distance from planned route
  const distFromPlannedKm = distanceFromRoute(
    centroid.lat, centroid.lon,
    plannedRoute.primaryRoute.coordinates,
  )
  const isOnPlannedRoute = distFromPlannedKm < 2

  // 3. Reverse geocode the stop location
  const geocodeResult = await reverseGeocode(centroid.lat, centroid.lon)
  const locationType = geocodeResult
    ? classifyLocationType(geocodeResult)
    : estimateLocationFallback(distFromPlannedKm, durationMinutes, isOnPlannedRoute)
  const locationName = geocodeResult?.display_name?.split(',').slice(0, 3).join(',') ?? null

  // 4. Check against known legitimate stops
  const isLegitimateStop = checkKnownStopLocations(centroid)

  // 5. Compute unloading signature score
  const unloadingScore = computeUnloadingScore({
    durationMinutes,
    distFromPlannedKm,
    locationType,
    isLegitimateStop,
    classification,
    trip,
  })

  return {
    tripId: trip.id,
    startTimestamp: segment.startTime,
    endTimestamp: segment.endTime,
    lat: centroid.lat,
    lon: centroid.lon,
    durationMinutes,
    distanceFromPlannedRouteKm: distFromPlannedKm,
    locationType,
    locationName,
    isOnPlannedRoute,
    unloadingScore,
    classification,
  }
}

// ── Reverse Geocoding ───────────────────────────────────────────────────

async function reverseGeocode(lat: number, lon: number): Promise<GeocodeResult | null> {
  const cacheKey = `${lat.toFixed(4)},${lon.toFixed(4)}`
  if (geocodeCache.has(cacheKey)) return geocodeCache.get(cacheKey) ?? null

  // Rate limit: max 1 request/second (Nominatim policy)
  const now = Date.now()
  const elapsed = now - lastGeocodeTime
  if (elapsed < 1100) {
    await new Promise((r) => setTimeout(r, 1100 - elapsed))
  }
  lastGeocodeTime = Date.now()

  try {
    const url = `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lon}&format=json&zoom=18`
    const resp = await fetch(url, {
      headers: { 'User-Agent': 'TigerSight/1.0 (freight-logistics-monitor)' },
    })

    if (!resp.ok) {
      console.warn(`[stopClassifier] Nominatim returned ${resp.status}`)
      geocodeCache.set(cacheKey, null)
      return null
    }

    const data = await resp.json()
    const result: GeocodeResult = {
      display_name: data.display_name || '',
      type: data.type || '',
      category: data.category || '',
      address: data.address || {},
    }

    geocodeCache.set(cacheKey, result)
    console.log(`[stopClassifier] Geocoded (${lat.toFixed(4)}, ${lon.toFixed(4)}):`, {
      name: result.display_name.substring(0, 80),
      type: result.type,
      category: result.category,
    })
    return result
  } catch (err) {
    console.warn('[stopClassifier] Reverse geocode error:', err)
    geocodeCache.set(cacheKey, null)
    return null
  }
}

function classifyLocationType(geocode: GeocodeResult): StopEvent['locationType'] {
  const tags = [
    geocode.type,
    geocode.category,
    geocode.display_name.toLowerCase(),
    geocode.address.industrial || '',
    geocode.address.amenity || '',
    geocode.address.shop || '',
    geocode.address.highway || '',
  ].join(' ').toLowerCase()

  if (tags.includes('warehouse') || tags.includes('logistics') || tags.includes('godown') || tags.includes('storage')) return 'warehouse'
  if (tags.includes('factory') || tags.includes('industrial') || tags.includes('manufacturing')) return 'industrial'
  if (tags.includes('commercial') || tags.includes('retail') || tags.includes('shop') || tags.includes('market')) return 'commercial'
  if (tags.includes('residential') || tags.includes('suburb') || tags.includes('village') || tags.includes('hamlet')) return 'residential'
  if (tags.includes('motorway') || tags.includes('trunk') || tags.includes('highway') || tags.includes('service') || tags.includes('fuel')) return 'highway'
  return 'unknown'
}

function estimateLocationFallback(
  distFromRouteKm: number,
  durationMin: number,
  isOnRoute: boolean,
): StopEvent['locationType'] {
  if (isOnRoute && durationMin < 30) return 'highway'
  if (distFromRouteKm > 10 && durationMin > 60) return 'industrial'
  if (distFromRouteKm > 5 && durationMin > 30) return 'commercial'
  if (distFromRouteKm > 5) return 'residential'
  if (isOnRoute) return 'highway'
  return 'unknown'
}

// ── Known Stop Locations Check ──────────────────────────────────────────

function checkKnownStopLocations(centroid: { lat: number; lon: number }): boolean {
  const RADIUS_KM = 0.5 // 500m radius
  return KNOWN_LEGITIMATE_STOPS.some(
    (loc) => haversineKm(centroid.lat, centroid.lon, loc.lat, loc.lon) < RADIUS_KM,
  )
}

// ── Unloading Score Computation ─────────────────────────────────────────

interface UnloadingScoreParams {
  durationMinutes: number
  distFromPlannedKm: number
  locationType: StopEvent['locationType']
  isLegitimateStop: boolean
  classification: StopEvent['classification']
  trip: ActiveTrip
}

function computeUnloadingScore(params: UnloadingScoreParams): number {
  let score = 0

  // Duration signal (max contribution: 0.30)
  score += durationScore(params.durationMinutes)

  // Distance from planned route (max contribution: 0.25)
  score += distanceScore(params.distFromPlannedKm)

  // Location type (max contribution: 0.30)
  score += locationTypeScore(params.locationType)

  // Known legitimate stop: SUBTRACT 0.20 (strong negative signal)
  if (params.isLegitimateStop) score -= 0.20

  // Trip context (max contribution: 0.15)
  score += tripContextScore(params.trip)

  return Math.max(0, Math.min(1, score))
}

function durationScore(minutes: number): number {
  // Short: +0.00  Medium: +0.08  Long: +0.20  Anomalous: +0.30
  if (minutes < 20) return 0.00
  if (minutes < 90) return 0.08
  if (minutes < 180) return 0.20
  return 0.30
}

function distanceScore(distKm: number): number {
  // On route (< 2km): +0.00
  // Near route (2–10km): +0.05
  // Off route (10–30km): +0.15
  // Far off route (> 30km): +0.25
  if (distKm < 2) return 0.00
  if (distKm < 10) return 0.05
  if (distKm < 30) return 0.15
  return 0.25
}

function locationTypeScore(locType: StopEvent['locationType']): number {
  // highway rest: +0.00
  // residential: +0.05
  // commercial: +0.15
  // industrial/warehouse: +0.25
  // unknown in remote area: +0.20
  switch (locType) {
    case 'highway': return 0.00
    case 'residential': return 0.05
    case 'commercial': return 0.15
    case 'industrial': return 0.25
    case 'warehouse': return 0.25
    case 'unknown': return 0.20
    default: return 0.10
  }
}

function tripContextScore(trip: ActiveTrip): number {
  let score = 0

  // High-value / high-weight cargo is higher risk
  if (trip.weightTons >= 15) score += 0.05

  // Transporters with known diversion history
  // In production this would check a database — for now use heuristics
  const riskyTransporters = ['T2', 'T3'] // mock: trips 2 and 3 transporters
  if (riskyTransporters.includes(trip.transporterId)) score += 0.10

  return Math.min(0.15, score)
}
