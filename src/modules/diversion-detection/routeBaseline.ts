import type { PlannedRoute, ProcessedPing } from './types'
import { haversineKm } from './pingPreprocessor'

// ── OSRM configuration ─────────────────────────────────────────────────
const OSRM_BASE = 'https://router.project-osrm.org'

// ── Corridor buffer radius (km) ────────────────────────────────────────
const CORRIDOR_BUFFER_KM = 5

// ── Public API ──────────────────────────────────────────────────────────

export async function generatePlannedRoute(
  tripId: string,
  originLat: number,
  originLon: number,
  destLat: number,
  destLon: number,
  waypoints?: [number, number][],
): Promise<PlannedRoute> {
  // Build coordinate string: origin ; waypoints ; destination
  let coords = `${originLon},${originLat}`
  const waypointList: [number, number][] = []

  if (waypoints && waypoints.length > 0) {
    for (const wp of waypoints) {
      coords += `;${wp[0]},${wp[1]}`
      waypointList.push(wp)
    }
  }
  coords += `;${destLon},${destLat}`

  const url = `${OSRM_BASE}/route/v1/driving/${coords}?alternatives=3&geometries=geojson&overview=full&steps=true`

  console.log('[routeBaseline] OSRM route request:', url)

  try {
    const resp = await fetch(url)
    const data = await resp.json()

    if (data.code !== 'Ok' || !data.routes?.length) {
      console.error('[routeBaseline] OSRM route failed:', data)
      return createFallbackRoute(tripId, originLat, originLon, destLat, destLon, waypointList)
    }

    console.log(`[routeBaseline] Trip ${tripId}: OSRM returned ${data.routes.length} route(s)`)

    const primary = data.routes[0]
    const primaryGeom = {
      coordinates: primary.geometry.coordinates as [number, number][],
      distanceKm: primary.distance / 1000,
      durationHrs: primary.duration / 3600,
    }

    const alternatives = data.routes.slice(1, 3).map((r: { geometry: { coordinates: [number, number][] }; distance: number; duration: number }) => ({
      coordinates: r.geometry.coordinates as [number, number][],
      distanceKm: r.distance / 1000,
      durationHrs: r.duration / 3600,
    }))

    // Generate corridor polygon from all routes
    const allRouteCoords = [primaryGeom.coordinates, ...alternatives.map((a: { coordinates: [number, number][] }) => a.coordinates)]
    const corridorPolygon = generateCorridorPolygon(allRouteCoords, CORRIDOR_BUFFER_KM)

    const planned: PlannedRoute = {
      tripId,
      originLat,
      originLon,
      destLat,
      destLon,
      primaryRoute: primaryGeom,
      alternativeRoutes: alternatives,
      corridorPolygon,
      plannedDistanceKm: primaryGeom.distanceKm,
      plannedDurationHrs: primaryGeom.durationHrs,
      waypoints: waypointList,
    }

    console.log(`[routeBaseline] Trip ${tripId}: primary route ${primaryGeom.distanceKm.toFixed(1)} km, ${primaryGeom.durationHrs.toFixed(1)} hrs`)
    return planned
  } catch (err) {
    console.error('[routeBaseline] OSRM route error:', err)
    return createFallbackRoute(tripId, originLat, originLon, destLat, destLon, waypointList)
  }
}

export function isInsideCorridor(ping: ProcessedPing, corridor: number[][]): boolean {
  return pointInPolygon(ping.snappedLat, ping.snappedLon, corridor)
}

export async function getNetworkDistanceToDestination(
  currentLat: number,
  currentLon: number,
  destLat: number,
  destLon: number,
): Promise<{ distanceKm: number; durationHrs: number }> {
  const url = `${OSRM_BASE}/route/v1/driving/${currentLon},${currentLat};${destLon},${destLat}?overview=false`

  try {
    const resp = await fetch(url)
    const data = await resp.json()

    if (data.code === 'Ok' && data.routes?.length) {
      return {
        distanceKm: data.routes[0].distance / 1000,
        durationHrs: data.routes[0].duration / 3600,
      }
    }
  } catch (err) {
    console.error('[routeBaseline] getNetworkDistance error:', err)
  }

  // Fallback: straight-line distance * 1.4 (road factor)
  const straightLine = haversineKm(currentLat, currentLon, destLat, destLon)
  return {
    distanceKm: straightLine * 1.4,
    durationHrs: (straightLine * 1.4) / 50, // assume 50 km/h avg
  }
}

export function computeRouteProgress(
  currentLat: number,
  currentLon: number,
  plannedRoute: PlannedRoute,
): number {
  const coords = plannedRoute.primaryRoute.coordinates
  if (coords.length === 0) return 0

  // Find nearest point on planned route
  let minDist = Infinity
  let nearestIdx = 0

  for (let i = 0; i < coords.length; i++) {
    const d = haversineKm(currentLat, currentLon, coords[i][1], coords[i][0])
    if (d < minDist) {
      minDist = d
      nearestIdx = i
    }
  }

  // Progress = index position / total points
  return Math.min(100, Math.round((nearestIdx / (coords.length - 1)) * 100))
}

export function distanceFromRoute(
  lat: number,
  lon: number,
  routeCoords: [number, number][],
): number {
  let minDistKm = Infinity
  for (const c of routeCoords) {
    const d = haversineKm(lat, lon, c[1], c[0])
    if (d < minDistKm) minDistKm = d
  }
  return minDistKm
}

// ── Corridor polygon generation ─────────────────────────────────────────

function generateCorridorPolygon(
  allRoutes: [number, number][][],
  bufferKm: number,
): number[][] {
  // Sample points from all routes at ~2km intervals
  const sampledPoints: [number, number][] = []

  for (const route of allRoutes) {
    let accumulated = 0
    sampledPoints.push(route[0])

    for (let i = 1; i < route.length; i++) {
      const segDist = haversineKm(route[i - 1][1], route[i - 1][0], route[i][1], route[i][0])
      accumulated += segDist
      if (accumulated >= 2) {
        sampledPoints.push(route[i])
        accumulated = 0
      }
    }
    // Always include last point
    sampledPoints.push(route[route.length - 1])
  }

  // Create a convex hull-like polygon with buffer
  // For each sampled point, create offset points in cardinal directions
  const bufferDeg = bufferKm / 111.32

  const allBuffered: [number, number][] = []
  for (const pt of sampledPoints) {
    // 8 offset points around each sampled point
    for (let angle = 0; angle < 360; angle += 45) {
      const rad = (angle * Math.PI) / 180
      const offsetLon = pt[0] + bufferDeg * Math.sin(rad) / Math.cos((pt[1] * Math.PI) / 180)
      const offsetLat = pt[1] + bufferDeg * Math.cos(rad)
      allBuffered.push([offsetLon, offsetLat])
    }
  }

  // Compute convex hull of all buffered points
  return convexHull(allBuffered)
}

function convexHull(points: [number, number][]): number[][] {
  if (points.length < 3) return points.map((p) => [p[0], p[1]])

  // Sort by x, then y
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1])

  const cross = (O: [number, number], A: [number, number], B: [number, number]) =>
    (A[0] - O[0]) * (B[1] - O[1]) - (A[1] - O[1]) * (B[0] - O[0])

  // Lower hull
  const lower: [number, number][] = []
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop()
    }
    lower.push(p)
  }

  // Upper hull
  const upper: [number, number][] = []
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i]
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop()
    }
    upper.push(p)
  }

  // Remove last point of each half because it's repeated
  lower.pop()
  upper.pop()

  const hull = [...lower, ...upper]
  // Close the polygon
  if (hull.length > 0) hull.push(hull[0])

  return hull.map((p) => [p[0], p[1]])
}

// ── Point-in-polygon (ray casting) ──────────────────────────────────────

function pointInPolygon(lat: number, lon: number, polygon: number[][]): boolean {
  let inside = false
  const n = polygon.length

  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = polygon[i][0]
    const yi = polygon[i][1]
    const xj = polygon[j][0]
    const yj = polygon[j][1]

    const intersect =
      yi > lat !== yj > lat &&
      lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi

    if (intersect) inside = !inside
  }

  return inside
}

// ── Fallback route (straight line) ──────────────────────────────────────

function createFallbackRoute(
  tripId: string,
  originLat: number,
  originLon: number,
  destLat: number,
  destLon: number,
  waypoints: [number, number][],
): PlannedRoute {
  const distKm = haversineKm(originLat, originLon, destLat, destLon)
  const coords: [number, number][] = [[originLon, originLat], [destLon, destLat]]
  const bufferDeg = CORRIDOR_BUFFER_KM / 111.32

  return {
    tripId,
    originLat,
    originLon,
    destLat,
    destLon,
    primaryRoute: {
      coordinates: coords,
      distanceKm: distKm * 1.3,
      durationHrs: (distKm * 1.3) / 50,
    },
    alternativeRoutes: [],
    corridorPolygon: [
      [originLon - bufferDeg, originLat - bufferDeg],
      [destLon + bufferDeg, originLat - bufferDeg],
      [destLon + bufferDeg, destLat + bufferDeg],
      [originLon - bufferDeg, destLat + bufferDeg],
      [originLon - bufferDeg, originLat - bufferDeg],
    ],
    plannedDistanceKm: distKm * 1.3,
    plannedDurationHrs: (distKm * 1.3) / 50,
    waypoints,
  }
}
