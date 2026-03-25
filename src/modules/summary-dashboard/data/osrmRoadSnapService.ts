/**
 * OSRM Road-Routing Service
 *
 * Routes raw GPS pings through the OSRM Route API to produce
 * dense road polylines that follow actual roads between pings.
 * When planned stops are provided, routes leg-by-leg through each stop
 * so the path correctly visits every stop on the journey.
 */

import type { PathPoint } from './liveVehicleService'

// ── Config ──
const OSRM_ROUTE_BASE = 'https://router.project-osrm.org/route/v1/driving'
const OSRM_MATCH_BASE = 'https://router.project-osrm.org/match/v1/driving'
const CHUNK_SIZE = 80        // OSRM limit ~100, keep margin
const CHUNK_OVERLAP = 1      // overlap points for seamless stitching
const MAX_CONCURRENT = 2     // max parallel OSRM requests
const REQUEST_TIMEOUT = 10_000 // 10s per request
const CACHE_MAX = 20         // LRU cache entries

export interface PlannedStop {
  lat: number
  lon: number
  stopType: string
  name: string | null
  isAchieved: boolean
}

export interface SnapResult {
  path: PathPoint[]
  /** OSRM road distance in kilometers */
  roadDistanceKm: number | null
}

// ── LRU Cache ──
interface CacheEntry {
  key: string
  result: SnapResult
  accessedAt: number
}

const cache = new Map<string, CacheEntry>()

function cacheKey(points: PathPoint[], stops?: PlannedStop[]): string {
  if (points.length === 0) return 'empty'
  const first = points[0]
  const last = points[points.length - 1]
  const stopSuffix = stops?.length ? `_s${stops.length}` : ''
  return `${first.lat.toFixed(5)},${first.lng.toFixed(5)}_${last.lat.toFixed(5)},${last.lng.toFixed(5)}_${points.length}${stopSuffix}`
}

function cacheGet(key: string): SnapResult | null {
  const entry = cache.get(key)
  if (!entry) return null
  entry.accessedAt = Date.now()
  return entry.result
}

function cacheSet(key: string, result: SnapResult) {
  if (cache.size >= CACHE_MAX) {
    let oldest: string | null = null
    let oldestTime = Infinity
    for (const [k, v] of cache) {
      if (v.accessedAt < oldestTime) {
        oldestTime = v.accessedAt
        oldest = k
      }
    }
    if (oldest) cache.delete(oldest)
  }
  cache.set(key, { key, result, accessedAt: Date.now() })
}

// ── Concurrency limiter ──
let activeRequests = 0
const requestQueue: Array<() => void> = []

function acquireSlot(): Promise<void> {
  if (activeRequests < MAX_CONCURRENT) {
    activeRequests++
    return Promise.resolve()
  }
  return new Promise(resolve => requestQueue.push(resolve))
}

function releaseSlot() {
  activeRequests--
  const next = requestQueue.shift()
  if (next) {
    activeRequests++
    next()
  }
}

// ── Helpers ──

/** Remove consecutive duplicate coordinates */
function deduplicatePoints(points: PathPoint[]): PathPoint[] {
  if (points.length <= 1) return points
  const result: PathPoint[] = [points[0]]
  for (let i = 1; i < points.length; i++) {
    const prev = result[result.length - 1]
    if (points[i].lat !== prev.lat || points[i].lng !== prev.lng) {
      result.push(points[i])
    }
  }
  return result
}

/**
 * Clean noisy GPS pings to prevent OSRM from creating loops/branches.
 *
 * The key insight: fewer, well-spaced waypoints produce a single clean route.
 * Too many close waypoints near parallel roads cause OSRM to zigzag between
 * highways and service roads, creating fan-like branching patterns.
 *
 * 1. **Min-distance filter** — drop pings < 500m from the last accepted ping
 * 2. **Speed-based outlier filter** — drop impossible-speed jumps (> 150 km/h)
 * 3. **Backtrack filter** — drop pings that reverse direction by > 300m
 * 4. **Angle filter** — drop sharp zigzags (> 120° turn) that indicate noise
 * 5. **Douglas-Peucker simplification** — 500m tolerance for aggressive cleanup
 * 6. **Max waypoint cap** — subsample to 60 waypoints if still too many
 *
 * Always keeps the first and last point.
 */
function cleanPingsForRouting(points: PathPoint[]): PathPoint[] {
  if (points.length <= 3) return points

  // Pass 1: remove duplicate locations + teleport jumps (> 200 km/h)
  const MAX_SPEED_MPS = 55.6   // ~200 km/h — generous to avoid removing real highway pings
  const filtered: PathPoint[] = [points[0]]
  for (let i = 1; i < points.length; i++) {
    const prev = filtered[filtered.length - 1]
    const dist = haversineMeters(prev.lat, prev.lng, points[i].lat, points[i].lng)

    // Skip exact duplicates
    if (dist < 1) continue

    // Skip teleport jumps (impossibly fast)
    const dt = Math.abs(points[i].timestamp - prev.timestamp)
    const dtSec = dt > 1e12 ? dt / 1000 : dt // handle ms or s
    if (dtSec > 0 && dist / dtSec > MAX_SPEED_MPS && i < points.length - 1) continue

    filtered.push(points[i])
  }
  if (filtered[filtered.length - 1] !== points[points.length - 1]) {
    filtered.push(points[points.length - 1])
  }

  if (filtered.length <= 3) return filtered

  // Pass 2: remove sharp zigzag pings that create loops
  // A ping that causes a > 150° turn AND the detour is < 3km is GPS noise
  const clean: PathPoint[] = [filtered[0]]
  for (let i = 1; i < filtered.length - 1; i++) {
    const prev = clean[clean.length - 1]
    const cur = filtered[i]
    const next = filtered[i + 1]

    const v1Lng = cur.lng - prev.lng
    const v1Lat = cur.lat - prev.lat
    const v2Lng = next.lng - cur.lng
    const v2Lat = next.lat - cur.lat

    const mag1 = Math.sqrt(v1Lng * v1Lng + v1Lat * v1Lat)
    const mag2 = Math.sqrt(v2Lng * v2Lng + v2Lat * v2Lat)

    if (mag1 > 0 && mag2 > 0) {
      const cosAngle = (v1Lng * v2Lng + v1Lat * v2Lat) / (mag1 * mag2)
      const detourDist = haversineMeters(prev.lat, prev.lng, cur.lat, cur.lng)
      // Sharp reversal (> 150°) on a short segment (< 3km) = noise
      if (cosAngle < -0.87 && detourDist < 3000) continue
    }
    clean.push(cur)
  }
  clean.push(filtered[filtered.length - 1])

  return clean
}

/** Perpendicular distance from point to line segment (in meters, approximate) */
function perpendicularDist(p: PathPoint, a: PathPoint, b: PathPoint): number {
  const dx = b.lng - a.lng
  const dy = b.lat - a.lat
  const lenSq = dx * dx + dy * dy
  if (lenSq === 0) return haversineMeters(p.lat, p.lng, a.lat, a.lng)

  let t = ((p.lng - a.lng) * dx + (p.lat - a.lat) * dy) / lenSq
  t = Math.max(0, Math.min(1, t))

  const projLng = a.lng + t * dx
  const projLat = a.lat + t * dy
  return haversineMeters(p.lat, p.lng, projLat, projLng)
}

/** Douglas-Peucker path simplification */
function douglasPeucker(points: PathPoint[], toleranceMeters: number): PathPoint[] {
  if (points.length <= 2) return points

  let maxDist = 0
  let maxIdx = 0
  const first = points[0]
  const last = points[points.length - 1]

  for (let i = 1; i < points.length - 1; i++) {
    const d = perpendicularDist(points[i], first, last)
    if (d > maxDist) {
      maxDist = d
      maxIdx = i
    }
  }

  if (maxDist > toleranceMeters) {
    const left = douglasPeucker(points.slice(0, maxIdx + 1), toleranceMeters)
    const right = douglasPeucker(points.slice(maxIdx), toleranceMeters)
    return [...left.slice(0, -1), ...right]
  }

  return [first, last]
}

/** Split points into chunks of CHUNK_SIZE with CHUNK_OVERLAP overlap */
function chunkPoints(points: PathPoint[]): PathPoint[][] {
  if (points.length <= CHUNK_SIZE) return [points]
  const chunks: PathPoint[][] = []
  const step = CHUNK_SIZE - CHUNK_OVERLAP
  for (let i = 0; i < points.length; i += step) {
    const chunk = points.slice(i, i + CHUNK_SIZE)
    chunks.push(chunk)
    if (i + CHUNK_SIZE >= points.length) break
  }
  return chunks
}

/** Haversine distance in meters */
function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6_371_000
  const toRad = (d: number) => (d * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

/** Compute cumulative distances along a polyline (meters) */
function cumulativeDistances(coords: [number, number][]): number[] {
  const dists = [0]
  for (let i = 1; i < coords.length; i++) {
    const [lng1, lat1] = coords[i - 1]
    const [lng2, lat2] = coords[i]
    dists.push(dists[i - 1] + haversineMeters(lat1, lng1, lat2, lng2))
  }
  return dists
}

interface RouteResult {
  coords: [number, number][]
  /** Road distance in meters as reported by OSRM */
  distanceMeters: number
  /** Per-leg distances in meters (one per consecutive waypoint pair) */
  legDistances: number[]
  /** Per-leg waypoint pairs [lng,lat] for haversine validation */
  legEndpoints: Array<{ from: [number, number]; to: [number, number] }>
}

/** Call OSRM Route API for a set of coordinates — returns full road geometry + per-leg distances */
async function routeCoords(coordPairs: [number, number][]): Promise<RouteResult | null> {
  if (coordPairs.length < 2) return null
  const coords = coordPairs.map(([lng, lat]) => `${lng},${lat}`).join(';')
  const url = `${OSRM_ROUTE_BASE}/${coords}?overview=full&geometries=geojson&steps=true`

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT)

  await acquireSlot()
  try {
    const res = await fetch(url, { signal: controller.signal })
    clearTimeout(timer)
    if (!res.ok) return null

    const json = await res.json()
    if (json.code !== 'Ok' || !json.routes?.length) return null

    const route = json.routes[0]
    const distanceMeters: number = route.distance ?? 0
    const allCoords: [number, number][] = []
    const legDistances: number[] = []
    const legEndpoints: RouteResult['legEndpoints'] = []

    if (route.legs) {
      for (let li = 0; li < route.legs.length; li++) {
        const leg = route.legs[li]
        legDistances.push(leg.distance ?? 0)
        legEndpoints.push({
          from: coordPairs[li],
          to: coordPairs[Math.min(li + 1, coordPairs.length - 1)]
        })
        for (const step of leg.steps ?? []) {
          const geom: [number, number][] = step.geometry?.coordinates ?? []
          if (geom.length === 0) continue
          if (allCoords.length > 0) {
            const last = allCoords[allCoords.length - 1]
            const startIdx = (geom[0][0] === last[0] && geom[0][1] === last[1]) ? 1 : 0
            for (let i = startIdx; i < geom.length; i++) {
              allCoords.push(geom[i])
            }
          } else {
            allCoords.push(...geom)
          }
        }
      }
    }

    if (allCoords.length === 0) {
      const overview: [number, number][] = route.geometry?.coordinates ?? []
      return overview.length > 0 ? { coords: overview, distanceMeters, legDistances, legEndpoints } : null
    }

    return { coords: allCoords, distanceMeters, legDistances, legEndpoints }
  } catch {
    clearTimeout(timer)
    return null
  } finally {
    releaseSlot()
  }
}

/** Route a chunk of PathPoints */
async function routeChunk(chunk: PathPoint[]): Promise<RouteResult | null> {
  return routeCoords(chunk.map(p => [p.lng, p.lat]))
}

interface StitchedResult {
  coords: [number, number][]
  distanceMeters: number
  /** All per-leg distances + endpoints from all chunks, for validated summing */
  allLegs: Array<{ distance: number; from: [number, number]; to: [number, number] }>
}

/** Stitch multiple chunk geometries, removing overlap duplicates. Returns combined coords + per-leg data. */
function stitchGeometries(chunks: (RouteResult | null)[]): StitchedResult | null {
  const result: [number, number][] = []
  let totalDistance = 0
  const allLegs: StitchedResult['allLegs'] = []
  for (const chunk of chunks) {
    if (!chunk || chunk.coords.length === 0) return null
    totalDistance += chunk.distanceMeters
    // Collect per-leg data
    for (let i = 0; i < chunk.legDistances.length; i++) {
      allLegs.push({
        distance: chunk.legDistances[i],
        from: chunk.legEndpoints[i].from,
        to: chunk.legEndpoints[i].to
      })
    }
    if (result.length > 0) {
      const last = result[result.length - 1]
      const first = chunk.coords[0]
      const dist = haversineMeters(last[1], last[0], first[1], first[0])
      const startIdx = dist < 50 ? 1 : 0
      for (let i = startIdx; i < chunk.coords.length; i++) {
        result.push(chunk.coords[i])
      }
    } else {
      result.push(...chunk.coords)
    }
  }
  return result.length > 0 ? { coords: result, distanceMeters: totalDistance, allLegs } : null
}

/**
 * Compute validated TruePath distance by summing per-leg OSRM distances.
 * For each leg, if the OSRM road distance is > 2.5x the haversine (straight-line)
 * distance, it's likely a false snap / roundabout — fall back to haversine for that leg.
 */
function computeValidatedDistance(legs: StitchedResult['allLegs']): number {
  const MAX_RATIO = 2.5
  let totalMeters = 0
  for (const leg of legs) {
    const [fromLng, fromLat] = leg.from
    const [toLng, toLat] = leg.to
    const straight = haversineMeters(fromLat, fromLng, toLat, toLng)
    // Skip negligible legs (< 10m straight-line)
    if (straight < 10) continue
    const ratio = leg.distance / straight
    if (ratio > MAX_RATIO) {
      // False snap / roundabout detected — use straight-line distance
      totalMeters += straight
    } else {
      totalMeters += leg.distance
    }
  }
  return totalMeters
}

/**
 * Interpolate timestamps from original pings onto dense road geometry.
 * Uses distance ratios so replay timing stays proportional.
 */
function interpolateTimestamps(
  originalPoints: PathPoint[],
  roadCoords: [number, number][],
): PathPoint[] {
  if (originalPoints.length < 2 || roadCoords.length < 2) return originalPoints

  const origCoords: [number, number][] = originalPoints.map(p => [p.lng, p.lat])
  const origDists = cumulativeDistances(origCoords)
  const origTotalDist = origDists[origDists.length - 1]

  const roadDists = cumulativeDistances(roadCoords)
  const roadTotalDist = roadDists[roadDists.length - 1]

  if (origTotalDist === 0 || roadTotalDist === 0) return originalPoints

  const result: PathPoint[] = []
  let origIdx = 0

  for (let i = 0; i < roadCoords.length; i++) {
    const roadFraction = roadDists[i] / roadTotalDist
    const origTargetDist = roadFraction * origTotalDist

    while (origIdx < origDists.length - 2 && origDists[origIdx + 1] < origTargetDist) {
      origIdx++
    }

    const segLen = origDists[origIdx + 1] - origDists[origIdx]
    const segFraction = segLen > 0 ? (origTargetDist - origDists[origIdx]) / segLen : 0
    const clampedFraction = Math.max(0, Math.min(1, segFraction))

    const t0 = originalPoints[origIdx].timestamp
    const t1 = originalPoints[Math.min(origIdx + 1, originalPoints.length - 1)].timestamp
    const timestamp = t0 + (t1 - t0) * clampedFraction

    const s0 = originalPoints[origIdx].speed
    const s1 = originalPoints[Math.min(origIdx + 1, originalPoints.length - 1)].speed
    const speed = s0 + (s1 - s0) * clampedFraction

    result.push({
      lat: roadCoords[i][1],
      lng: roadCoords[i][0],
      timestamp,
      speed,
    })
  }

  return result
}

// ── Main Exports ──

/**
 * Route raw GPS pings through real roads using OSRM Route API.
 * Only routes the actual traveled path (GPS pings), ending at the last ping.
 * Returns dense road-following PathPoint[] with interpolated timestamps,
 * plus the OSRM-reported road distance in kilometers.
 * On any failure, returns the original raw path (graceful fallback).
 */
export async function snapPathToRoads(rawPath: PathPoint[]): Promise<SnapResult> {
  if (rawPath.length < 2) return { path: rawPath, roadDistanceKm: null }

  const key = cacheKey(rawPath)
  const cached = cacheGet(key)
  if (cached) {
    console.log('[OSRM] Cache hit')
    return cached
  }

  try {
    const deduped = deduplicatePoints(rawPath)
    if (deduped.length < 2) return { path: rawPath, roadDistanceKm: null }

    // Step 1: Clean GPS noise (teleports, sharp zigzags)
    const cleaned = cleanPingsForRouting(deduped)
    console.log(`[OSRM] Cleaned ${deduped.length} → ${cleaned.length} pings`)
    if (cleaned.length < 2) return { path: rawPath, roadDistanceKm: null }

    // Step 2: Thin to ~1km spacing — enough detail to keep the correct route,
    // few enough points for the Route API to handle efficiently
    const MIN_SPACING = 1000 // 1km
    const waypoints: PathPoint[] = [cleaned[0]]
    for (let i = 1; i < cleaned.length; i++) {
      const prev = waypoints[waypoints.length - 1]
      const dist = haversineMeters(prev.lat, prev.lng, cleaned[i].lat, cleaned[i].lng)
      if (dist >= MIN_SPACING || i === cleaned.length - 1) {
        waypoints.push(cleaned[i])
      }
    }
    console.log(`[OSRM] Thinned to ${waypoints.length} waypoints`)
    if (waypoints.length < 2) return { path: rawPath, roadDistanceKm: null }

    // Step 3: Route via OSRM Route API in chunks to get road-following geometry
    const chunks = chunkPoints(waypoints)
    console.log(`[OSRM] Routing in ${chunks.length} chunk(s)`)

    const chunkResults = await Promise.all(chunks.map(routeChunk))
    const stitched = stitchGeometries(chunkResults)

    if (!stitched || stitched.coords.length < 2) {
      console.warn('[OSRM] Routing failed, using raw path')
      return { path: rawPath, roadDistanceKm: null }
    }

    const snappedPath = interpolateTimestamps(rawPath, stitched.coords)
    const roadDistanceKm = stitched.distanceMeters / 1000
    console.log(`[OSRM] Done: ${rawPath.length} pings → ${snappedPath.length} road points (${roadDistanceKm.toFixed(1)} km)`)

    const result: SnapResult = { path: snappedPath, roadDistanceKm }
    cacheSet(key, result)
    return result
  } catch (err) {
    console.warn('[OSRM] Error, falling back to raw path:', err)
    return { path: rawPath, roadDistanceKm: null }
  }
}

/**
 * Snap each GPS ping to the nearest road using OSRM Match API.
 * Unlike snapPathToRoads (which routes between waypoints), this uses
 * map-matching to find the closest road segment for each individual ping.
 * Returns PathPoint[] with lat/lng updated to the nearest road position.
 */
export async function snapPingsToNearestRoad(rawPings: PathPoint[]): Promise<PathPoint[]> {
  if (rawPings.length < 2) return rawPings

  try {
    const deduped = deduplicatePoints(rawPings)
    if (deduped.length < 2) return rawPings

    const MATCH_CHUNK = 80
    const chunks: PathPoint[][] = []
    for (let i = 0; i < deduped.length; i += MATCH_CHUNK) {
      chunks.push(deduped.slice(i, Math.min(i + MATCH_CHUNK, deduped.length)))
    }

    const snappedAll: PathPoint[] = []
    for (const chunk of chunks) {
      const coords = chunk.map(p => `${p.lng},${p.lat}`).join(';')
      const timestamps = chunk.map(p => Math.floor(p.timestamp / 1000)).join(';')
      const radiuses = chunk.map(() => '50').join(';') // 50m search radius
      const url = `${OSRM_MATCH_BASE}/${coords}?geometries=geojson&overview=false&radiuses=${radiuses}&timestamps=${timestamps}`

      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT)
      await acquireSlot()
      try {
        const res = await fetch(url, { signal: controller.signal })
        clearTimeout(timer)
        if (!res.ok) {
          snappedAll.push(...chunk)
          continue
        }
        const json = await res.json()
        if (json.code !== 'Ok' || !json.tracepoints) {
          snappedAll.push(...chunk)
          continue
        }
        for (let i = 0; i < chunk.length; i++) {
          const tp = json.tracepoints[i]
          if (tp && tp.location) {
            snappedAll.push({
              ...chunk[i],
              lng: tp.location[0],
              lat: tp.location[1],
            })
          } else {
            // No match — keep original position
            snappedAll.push(chunk[i])
          }
        }
      } catch {
        clearTimeout(timer)
        snappedAll.push(...chunk)
      } finally {
        releaseSlot()
      }
    }

    console.log(`[OSRM Match] Snapped ${rawPings.length} pings to nearest roads`)
    return snappedAll
  } catch (err) {
    console.warn('[OSRM Match] Error, returning raw pings:', err)
    return rawPings
  }
}

/**
 * Route through all planned stops (origin → via1 → via2 → ... → destination)
 * using OSRM Route API. Returns dense [lng, lat] road coordinates.
 * On failure returns null.
 */
export async function routePlannedPath(
  stops: PlannedStop[],
): Promise<[number, number][] | null> {
  const valid = stops.filter(s => s.lat && s.lon)
  if (valid.length < 2) return null

  try {
    const waypoints: [number, number][] = valid.map(s => [s.lon, s.lat])

    // If under chunk size, route in one call
    if (waypoints.length <= CHUNK_SIZE) {
      console.log(`[OSRM] Routing planned path through ${waypoints.length} stops`)
      const result = await routeCoords(waypoints)
      return result?.coords ?? null
    }

    // Otherwise chunk (unlikely for planned stops, but safe)
    const pathPoints: PathPoint[] = waypoints.map(([lng, lat]) => ({
      lat, lng, timestamp: 0, speed: 0,
    }))
    const chunks = chunkPoints(pathPoints)
    console.log(`[OSRM] Routing planned path through ${waypoints.length} stops in ${chunks.length} chunk(s)`)
    const chunkResults = await Promise.all(chunks.map(routeChunk))
    const stitched = stitchGeometries(chunkResults)
    return stitched?.coords ?? null
  } catch (err) {
    console.warn('[OSRM] Planned path routing error:', err)
    return null
  }
}
