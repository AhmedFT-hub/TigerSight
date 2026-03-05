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

// ── LRU Cache ──
interface CacheEntry {
  key: string
  result: PathPoint[]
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

function cacheGet(key: string): PathPoint[] | null {
  const entry = cache.get(key)
  if (!entry) return null
  entry.accessedAt = Date.now()
  return entry.result
}

function cacheSet(key: string, result: PathPoint[]) {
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

/** Call OSRM Route API for a set of coordinates — returns full road geometry */
async function routeCoords(coordPairs: [number, number][]): Promise<[number, number][] | null> {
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
    const allCoords: [number, number][] = []

    if (route.legs) {
      for (const leg of route.legs) {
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
      return overview.length > 0 ? overview : null
    }

    return allCoords
  } catch {
    clearTimeout(timer)
    return null
  } finally {
    releaseSlot()
  }
}

/** Route a chunk of PathPoints */
async function routeChunk(chunk: PathPoint[]): Promise<[number, number][] | null> {
  return routeCoords(chunk.map(p => [p.lng, p.lat]))
}

/** Stitch multiple chunk geometries, removing overlap duplicates */
function stitchGeometries(chunks: ([number, number][] | null)[]): [number, number][] | null {
  const result: [number, number][] = []
  for (const chunk of chunks) {
    if (!chunk || chunk.length === 0) return null
    if (result.length > 0) {
      const last = result[result.length - 1]
      const first = chunk[0]
      const dist = haversineMeters(last[1], last[0], first[1], first[0])
      const startIdx = dist < 50 ? 1 : 0
      for (let i = startIdx; i < chunk.length; i++) {
        result.push(chunk[i])
      }
    } else {
      result.push(...chunk)
    }
  }
  return result.length > 0 ? result : null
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
 * Returns dense road-following PathPoint[] with interpolated timestamps.
 * On any failure, returns the original raw path (graceful fallback).
 */
export async function snapPathToRoads(rawPath: PathPoint[]): Promise<PathPoint[]> {
  if (rawPath.length < 2) return rawPath

  const key = cacheKey(rawPath)
  const cached = cacheGet(key)
  if (cached) {
    console.log('[OSRM] Cache hit for routed path')
    return cached
  }

  try {
    const deduped = deduplicatePoints(rawPath)
    if (deduped.length < 2) return rawPath

    const chunks = chunkPoints(deduped)
    console.log(`[OSRM] Routing ${deduped.length} traveled pings in ${chunks.length} chunk(s)`)
    const chunkResults = await Promise.all(chunks.map(routeChunk))
    const roadGeometry = stitchGeometries(chunkResults)

    if (!roadGeometry) {
      console.warn('[OSRM] Routing failed (no geometry), using raw path')
      return rawPath
    }

    const snappedPath = interpolateTimestamps(rawPath, roadGeometry)
    console.log(`[OSRM] Routed: ${rawPath.length} pings → ${snappedPath.length} road points`)

    cacheSet(key, snappedPath)
    return snappedPath
  } catch (err) {
    console.warn('[OSRM] Routing error, falling back to raw path:', err)
    return rawPath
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
      return await routeCoords(waypoints)
    }

    // Otherwise chunk (unlikely for planned stops, but safe)
    const pathPoints: PathPoint[] = waypoints.map(([lng, lat]) => ({
      lat, lng, timestamp: 0, speed: 0,
    }))
    const chunks = chunkPoints(pathPoints)
    console.log(`[OSRM] Routing planned path through ${waypoints.length} stops in ${chunks.length} chunk(s)`)
    const chunkResults = await Promise.all(chunks.map(routeChunk))
    return stitchGeometries(chunkResults)
  } catch (err) {
    console.warn('[OSRM] Planned path routing error:', err)
    return null
  }
}
