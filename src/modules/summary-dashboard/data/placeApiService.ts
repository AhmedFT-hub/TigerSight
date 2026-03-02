/**
 * Place / EQS API for fetching place details and geofence geometry.
 * Used by Network map (facility geofence) and Journeys at-risk (location geofence).
 */
import { buildFtTmsUrl, ftTmsFetch } from './ftTmsClient'
import { clampLngLatToIndia } from './networkData'

export interface PlaceResponse {
  fteid?: string
  name?: string
  /** EQS place API uses lat/lng */
  lat?: number
  lng?: number
  /** Alternative naming */
  latitude?: number
  longitude?: number
  geofence?: number
  boundary?: string
  geometry?: { type: string; coordinates?: number[][] | number[][][] }
  polygon_geofence?: unknown
  [key: string]: unknown
}

/** Get latitude/longitude from place (supports both lat/lng and latitude/longitude). */
export function getLatLngFromPlace(place: PlaceResponse | null): { lat: number; lng: number } | null {
  if (!place) return null
  const lat = place.lat ?? place.latitude
  const lng = place.lng ?? place.longitude
  if (lat == null || lng == null || typeof lat !== 'number' || typeof lng !== 'number') return null
  return { lat, lng }
}

/**
 * Fetch a single place by FTEID (branch/location/consignee).
 * Handles response where data is either a single object or an array of one.
 */
export async function getPlaceById(fteid: string): Promise<PlaceResponse | null> {
  if (!fteid) return null
  try {
    const url = buildFtTmsUrl(`/api/eqs/v1/place/${encodeURIComponent(fteid)}`)
    const res = await ftTmsFetch(url)
    const data = await res.json()
    if (!data?.success || data?.data == null) return null
    const raw = data.data
    const place = Array.isArray(raw) ? raw[0] : raw
    return place as PlaceResponse
  } catch {
    return null
  }
}

/** Cache for placeId → coordinates to avoid repeated Place API calls */
const placeCoordinatesCache = new Map<string, { lat: number; lng: number }>()

/**
 * Get coordinates from Place API by place ID (FTEID).
 * Uses existing getPlaceById + getLatLngFromPlace. Results are cached.
 */
export async function getCoordinatesFromPlaceAPI(placeId: string): Promise<{ lat: number; lng: number } | null> {
  if (!placeId) return null
  const cached = placeCoordinatesCache.get(placeId)
  if (cached) return cached
  const place = await getPlaceById(placeId)
  const coords = getLatLngFromPlace(place)
  if (coords) placeCoordinatesCache.set(placeId, coords)
  return coords
}

/** Clear place coordinates cache (e.g. for tests or refresh). */
export function clearPlaceCoordinatesCache(): void {
  placeCoordinatesCache.clear()
}

/** Close a GeoJSON ring (first point === last point). */
export function closePolygonRing(ring: number[][]): number[][] {
  if (ring.length < 3) return ring
  const [x0, y0] = ring[0]
  const last = ring[ring.length - 1]
  if (last[0] === x0 && last[1] === y0) return ring
  return [...ring, [x0, y0]]
}

/** Build a polygon ring approximating a circle (for radius-in-meters geofence). Returns ring as [lng, lat][] for Deck GL. */
function circleToRing(lng: number, lat: number, radiusMeters: number, segments = 32): number[][] {
  const ring: number[][] = []
  const latDegPerM = 1 / 111320
  const lngDegPerM = 1 / (111320 * Math.cos((lat * Math.PI) / 180))
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2
    ring.push([
      lng + radiusMeters * lngDegPerM * Math.cos(a),
      lat + radiusMeters * latDegPerM * Math.sin(a),
    ])
  }
  return closePolygonRing(ring)
}

/**
 * Parse place boundary/geometry into flat coordinates for Deck GL PolygonLayer.
 * Returns array of rings (each ring is [lng, lat, lng, lat, ...] or [[lng,lat],[lng,lat],...] depending on deck.gl version).
 * Deck GL PolygonLayer expects polygon(s) as array of array of [lng, lat].
 */
export function getGeofenceFromPlace(place: PlaceResponse | null): number[][][] | null {
  if (!place) return null
  const geom = place.geometry ?? (place as any).boundary_geometry
  if (geom?.type === 'Polygon' && Array.isArray(geom.coordinates)) {
    const rings = geom.coordinates.map((ring: number[][]) => closePolygonRing(ring))
    return rings
  }
  if (geom?.type === 'MultiPolygon' && Array.isArray(geom.coordinates)) {
    const out: number[][][] = []
    geom.coordinates.forEach((poly: number[][][]) => {
      poly.forEach((ring: number[][]) => out.push(closePolygonRing(ring)))
    })
    return out.length ? out : null
  }
  const boundary = (place as any).boundary
  if (typeof boundary === 'string') {
    try {
      const parsed = JSON.parse(boundary) as { type: string; coordinates?: number[][] | number[][][] }
      if (parsed.type === 'Polygon' && parsed.coordinates) {
        return (parsed.coordinates as number[][]).map((ring: number[][]) => closePolygonRing(ring))
      }
      if (parsed.type === 'MultiPolygon' && parsed.coordinates) {
        const out: number[][][] = []
        ;(parsed.coordinates as number[][][]).forEach((poly: number[][][]) => {
          poly.forEach((ring: number[][]) => out.push(closePolygonRing(ring)))
        })
        return out.length ? out : null
      }
    } catch {
      // ignore
    }
  }
  // Fallback: place has geofence radius (meters) but no polygon — draw circle
  const coords = getLatLngFromPlace(place)
  const radius = place.geofence ?? (place as any).geofence_radius
  if (coords && typeof radius === 'number' && radius > 0) {
    const ring = circleToRing(coords.lng, coords.lat, radius)
    return [ring]
  }
  return null
}

/** Place with coordinates for network map (id = fteid so getPlaceById works for geofence). */
export interface PlaceForNetwork {
  id: string
  name: string
  longitude: number
  latitude: number
  fteid: string
}

const PLACE_PAGE_SIZE = 100
const PLACES_LIST_CACHE_TTL_MS = 5 * 60 * 1000 // 5 minutes
let placesListCache: { data: PlaceForNetwork[]; ts: number } | null = null

export function clearPlacesListCache(): void {
  placesListCache = null
}

function buildPlaceListUrl(page: number, size: number): string {
  const baseUrl = buildFtTmsUrl('/api/eqs/v1/place')
  const params = new URLSearchParams({
    page: String(page),
    size: String(size),
    sort: '-updated_at',
  })
  return `${baseUrl}?${params}`
}

/**
 * Fetch all places from the Place API for the Network map (Places filter).
 * Only includes places with valid lat/lng. Uses cache (5 min TTL).
 * When a place is selected, id is place fteid so getPlaceById(id) and getGeofenceFromPlace work.
 */
export async function fetchPlacesForNetworkStreaming(
  onBatch: (batch: PlaceForNetwork[]) => void
): Promise<void> {
  if (
    placesListCache &&
    Date.now() - placesListCache.ts < PLACES_LIST_CACHE_TTL_MS &&
    placesListCache.data.length > 0
  ) {
    onBatch(placesListCache.data)
    return
  }

  const accumulated: PlaceForNetwork[] = []
  const onBatchWithCache = (batch: PlaceForNetwork[]) => {
    accumulated.push(...batch)
    onBatch(batch)
  }

  try {
    let page = 1
    let hasMore = true
    while (hasMore) {
      const url = buildPlaceListUrl(page, PLACE_PAGE_SIZE)
      const res = await ftTmsFetch(url)
      const result = await res.json() as {
        success?: boolean
        data?: PlaceResponse[] | null
      }
      if (!result.success || !result.data || !Array.isArray(result.data)) break

      const batch: PlaceForNetwork[] = []
      for (const p of result.data) {
        const fteid = (p as any).fteid
        const name = (p as any).name ?? (p as any).label ?? ''
        if (!fteid || typeof fteid !== 'string') continue
        const coords = getLatLngFromPlace(p as PlaceResponse)
        if (!coords) continue
        const [lng, lat] = clampLngLatToIndia(coords.lng, coords.lat)
        batch.push({
          id: fteid,
          fteid,
          name,
          longitude: lng,
          latitude: lat,
        })
      }
      if (batch.length > 0) onBatchWithCache(batch)
      hasMore = result.data.length >= PLACE_PAGE_SIZE
      page += 1
    }
    placesListCache = { data: [...accumulated], ts: Date.now() }
  } catch (e) {
    console.warn('[fetchPlacesForNetworkStreaming] Failed:', e)
    placesListCache = { data: [...accumulated], ts: Date.now() }
  }
}
