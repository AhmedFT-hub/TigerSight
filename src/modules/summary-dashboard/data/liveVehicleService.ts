import { ftTmsFetch } from './ftTmsClient'

export interface LiveVehicleLocation {
  journeyId: string
  vehicleNo: string
  latitude: number
  longitude: number
  speed: number
  lastUpdated: string
  journeyStatus: string
  milestone: string
  driverName?: string
  driverPhone?: string
  transporterName?: string
  origin?: string
  destination?: string
  /** SLA status from live-lite API: "OT" (on-time) or "DELAYED" */
  slaStatus?: string
  alerts?: Array<{ alert_name: string; alert_type: string; alert_id: string }>
  /** Destination coordinates for bearing calculation */
  destLat?: number
  destLng?: number
  /** Bearing in degrees (0 = north, 90 = east) toward destination */
  bearing?: number
}

/** Shape returned by /api/journey-snapshot/v1/journeys/live-lite */
interface LiveLiteItem {
  jrn: string
  fuid: string
  lcu: string
  lat: number
  lng: number
  status: string
  eta: string
  sla: string
  alerts?: Array<{ alert_name: string; alert_type: string; alert_id: string }>
}

const INDIA_POLY: [number, number][] = [
  [68.5, 35.5], [73.0, 34.0], [77.5, 35.2], [80.2, 33.0], [84.0, 28.2],
  [88.0, 27.5], [92.0, 28.0], [97.3, 27.5], [97.3, 24.0], [93.5, 22.0],
  [89.0, 22.0], [88.8, 21.7], [87.0, 21.5], [85.0, 20.8], [82.5, 17.5],
  [80.3, 15.5], [80.2, 13.5], [80.0, 9.5], [77.5, 8.0], [76.0, 8.5],
  [75.0, 10.0], [74.0, 11.5], [73.5, 13.0], [73.0, 15.5], [72.7, 18.0],
  [72.6, 20.5], [70.0, 21.0], [68.5, 23.2], [68.8, 24.5], [70.5, 26.0],
  [71.0, 28.5], [74.0, 32.5], [68.5, 35.5],
]

function isInsideIndia(lat: number, lng: number): boolean {
  let inside = false
  for (let i = 0, j = INDIA_POLY.length - 1; i < INDIA_POLY.length; j = i++) {
    const [xi, yi] = INDIA_POLY[i], [xj, yj] = INDIA_POLY[j]
    if ((yi > lat) !== (yj > lat) && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) {
      inside = !inside
    }
  }
  return inside
}

function transformLiveLiteItem(item: LiveLiteItem): LiveVehicleLocation | null {
  const lat = item.lat
  const lng = item.lng
  if (!lat || !lng || isNaN(lat) || isNaN(lng)) return null
  if (!isInsideIndia(lat, lng)) return null

  return {
    journeyId: item.jrn || '',
    vehicleNo: item.lcu || '',
    latitude: lat,
    longitude: lng,
    speed: 0,
    lastUpdated: '',
    journeyStatus: item.status || '',
    milestone: '',
    alerts: item.alerts,
    origin: '',
    destination: '',
    slaStatus: item.sla || '',
  }
}

/** Sample positions across India for mock vehicles when API returns empty */
const MOCK_POSITIONS: [number, number][] = [
  [77.59, 12.97], [77.10, 28.70], [72.88, 18.95], [80.27, 13.08], [78.49, 17.38],
  [73.86, 18.52], [88.36, 22.57], [72.57, 23.02], [75.79, 26.91], [80.95, 26.85],
  [79.09, 21.15], [75.86, 22.72], [72.83, 21.17], [76.96, 11.02], [83.22, 17.69],
  [77.41, 23.26], [76.27, 9.93], [76.78, 30.73], [73.18, 22.31], [70.80, 22.30],
  [91.75, 26.14], [85.14, 25.59], [85.33, 23.34], [74.87, 31.63], [75.91, 17.66],
]

function getMockLiveVehicles(): LiveVehicleLocation[] {
  const statuses: Array<{ journeyStatus: string; milestone: string; speed: number; slaStatus: string }> = [
    { journeyStatus: 'IN_TRANSIT', milestone: 'in_transit', speed: 45, slaStatus: 'OT' },
    { journeyStatus: 'IN_TRANSIT', milestone: 'in_transit', speed: 0, slaStatus: 'DELAYED' },
    { journeyStatus: 'PLANNED', milestone: 'planned', speed: 0, slaStatus: 'OT' },
    { journeyStatus: 'AT_LOAD', milestone: 'at_loading', speed: 0, slaStatus: 'OT' },
    { journeyStatus: 'DELAYED', milestone: 'in_transit', speed: 20, slaStatus: 'DELAYED' },
  ]
  return MOCK_POSITIONS.map(([lng, lat], i) => {
    const s = statuses[i % statuses.length]
    return {
      journeyId: `mock-journey-${i + 1}`,
      vehicleNo: `MH${String(i + 1).padStart(2, '0')}AB${1000 + i}`,
      longitude: lng,
      latitude: lat,
      speed: s.speed,
      lastUpdated: new Date().toISOString(),
      journeyStatus: s.journeyStatus,
      milestone: s.milestone,
      transporterName: 'Mock Transporter',
      origin: 'Mumbai',
      destination: 'Delhi',
      slaStatus: s.slaStatus,
    }
  })
}

export async function fetchLiveVehicleLocations(): Promise<LiveVehicleLocation[]> {
  try {
    const params = new URLSearchParams({
      entity_type: 'CNR',
      journey_direction: 'outbound',
      journey_stop_type: 'source',
      journey_status: 'IN_TRANSIT, BEFORE_ORIGIN, AT_ORIGIN, AT_DESTINATION',
    })

    const url = `/api/journey-snapshot/v1/journeys/live-lite?${params.toString()}`

    console.log('[liveVehicleService] Fetching live vehicles via live-lite API')
    const response = await ftTmsFetch(url)
    const json = await response.json()

    // Extract items array from response
    let items: LiveLiteItem[] = []
    if (json?.data?.data && Array.isArray(json.data.data)) {
      items = json.data.data
    } else if (json?.data && Array.isArray(json.data)) {
      items = json.data
    } else if (Array.isArray(json)) {
      items = json
    }

    console.log(`[liveVehicleService] Received ${items.length} items from live-lite API`)

    const vehicles = items
      .map(transformLiveLiteItem)
      .filter((v): v is LiveVehicleLocation => v !== null)

    console.log(`[liveVehicleService] ${vehicles.length} vehicles with valid locations`)
    if (vehicles.length === 0) {
      console.warn('[liveVehicleService] API returned no vehicles — using mock data')
      return getMockLiveVehicles()
    }
    return vehicles
  } catch (err) {
    console.warn('[liveVehicleService] Failed to fetch live data — using mock vehicles:', err)
    return getMockLiveVehicles()
  }
}

// ── Bearing calculation ──

/** Compute bearing in degrees from point A to point B (0 = north, 90 = east) */
function computeBearing(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180
  const toDeg = (r: number) => (r * 180) / Math.PI
  const dLng = toRad(lng2 - lng1)
  const φ1 = toRad(lat1)
  const φ2 = toRad(lat2)
  const x = Math.sin(dLng) * Math.cos(φ2)
  const y = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(dLng)
  return (toDeg(Math.atan2(x, y)) + 360) % 360
}

/**
 * Enrich live vehicles with destination lat/lng and bearing from the search API.
 * Fetches journey search data to get `from`/`to` coordinates, then joins by journey_id.
 */
export async function enrichVehiclesWithBearing(vehicles: LiveVehicleLocation[]): Promise<LiveVehicleLocation[]> {
  try {
    const end = new Date()
    const start = new Date()
    start.setDate(start.getDate() - 32)
    const format = (d: Date, isEnd: boolean) =>
      `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}+18:${isEnd ? '29:59' : '30:00'}`

    const params = new URLSearchParams({
      page: '1',
      size: '500',
      entity_type: 'CNR',
      journey_status: 'IN_TRANSIT',
      start_time_utc: format(start, false),
      end_time_utc: format(end, true),
      journey_direction: 'outbound',
      journey_stop_type: 'source',
      'sort[sort_by]': 'created_at',
      'sort[sort_by_order]': 'DESC',
    })
    ;['PLANNED', 'BEFORE_ORIGIN', 'AT_ORIGIN', 'IN_TRANSIT', 'AT_DESTINATION', 'IN_RETURN', 'AFTER_DESTINATION', 'CLOSED'].forEach((m) =>
      params.append('milestones[]', m)
    )

    const url = `/api/journey-snapshot/v1/journeys/search?${params.toString()}`
    const res = await ftTmsFetch(url, { method: 'GET' })
    const data = await res.json()
    if (!data?.success || !data?.data?.journeys) return vehicles

    // Build a map of journey_id → { destLat, destLng }
    const destMap = new Map<string, { destLat: number; destLng: number }>()
    for (const j of data.data.journeys) {
      const jid = j.journey_id || j.jrn || ''
      const to = j.to
      if (jid && to && typeof to.lat === 'number' && typeof to.lng === 'number') {
        destMap.set(jid, { destLat: to.lat, destLng: to.lng })
      }
    }

    console.log(`[liveVehicleService] Enriched ${destMap.size} journeys with destination coords`)

    return vehicles.map(v => {
      const dest = destMap.get(v.journeyId)
      if (dest) {
        const bearing = computeBearing(v.latitude, v.longitude, dest.destLat, dest.destLng)
        return { ...v, destLat: dest.destLat, destLng: dest.destLng, bearing }
      }
      return v
    })
  } catch (e) {
    console.warn('[liveVehicleService] Failed to enrich vehicles with bearing:', e)
    return vehicles
  }
}

// ── Journey Alerts API ──

export interface JourneyAlert {
  alert_id: string
  alert_name: string
  alert_status: string
  alert_start_location: string | null
  alert_start_position: { lon: number; lat: number } | null
  alert_current_location: string | null
  alert_duration: number // minutes
  alert_display_text: string | null
  alert_start_time: string | null
  alert_visualization_type: string | null
}

export async function fetchJourneyAlerts(journeyId: string): Promise<JourneyAlert[]> {
  try {
    const params = new URLSearchParams({
      entity_type: 'CNR',
      journey_stop_type: 'source',
      journey_direction: 'outbound',
    })
    const url = `/api/journey-snapshot/v1/journeys/${journeyId}/details/alerts?${params.toString()}`

    console.log(`[JourneyAlerts] Fetching alerts for ${journeyId}`)
    const response = await ftTmsFetch(url)
    const json = await response.json()

    if (!json.success || !json.data) {
      console.warn('[JourneyAlerts] API returned unsuccessful response')
      return []
    }

    const rawAlerts: any[] = json.data.alerts || []
    const alerts: JourneyAlert[] = rawAlerts.map((a: any) => ({
      alert_id: a.alert_id || '',
      alert_name: a.alert_name || '',
      alert_status: a.alert_status || '',
      alert_start_location: a.alert_start_location || null,
      alert_start_position: a.alert_start_position || null,
      alert_current_location: a.alert_current_location || null,
      alert_duration: a.alert_duration ?? 0,
      alert_display_text: a.alert_display_text || null,
      alert_start_time: a.alert_start_time || null,
      alert_visualization_type: a.alert_visualization_type || null,
    }))

    console.log(`[JourneyAlerts] Got ${alerts.length} alerts for ${journeyId}`)
    return alerts
  } catch (err) {
    console.warn(`[JourneyAlerts] Failed to fetch alerts for ${journeyId}:`, err)
    return []
  }
}

// ── Journey Path (Traveled) API ──

export interface PathPoint {
  lat: number
  lng: number
  timestamp: number
  speed: number
}

export async function fetchJourneyPath(journeyId: string): Promise<PathPoint[]> {
  try {
    const params = new URLSearchParams({
      entity_type: 'CNR',
      journey_stop_type: 'source',
      journey_direction: 'outbound',
    })
    const url = `/api/journey-snapshot/v1/journeys/${journeyId}/details/tracking/path?${params.toString()}`

    console.log(`[JourneyPath] Fetching path for ${journeyId}`)
    const response = await ftTmsFetch(url)
    const json = await response.json()

    if (!json.success && !Array.isArray(json.data)) {
      console.warn('[JourneyPath] API returned unsuccessful response')
      return []
    }

    const rawPoints: any[] = json.data || []
    const points: PathPoint[] = rawPoints
      .map((p: any) => ({
        lat: parseFloat(p.lat),
        lng: parseFloat(p.lng),
        timestamp: p.device_time || 0,
        speed: parseFloat(p.speed) || 0,
      }))
      .filter((p: PathPoint) => !isNaN(p.lat) && !isNaN(p.lng) && p.lat !== 0 && p.lng !== 0)
      // Sort by timestamp ascending (oldest first) so the path is chronological
      .sort((a: PathPoint, b: PathPoint) => a.timestamp - b.timestamp)

    console.log(`[JourneyPath] Got ${points.length} path points for ${journeyId}`)
    return points
  } catch (err) {
    console.warn(`[JourneyPath] Failed to fetch path for ${journeyId}:`, err)
    return []
  }
}

// ── Journey Tracking Details API ──

export interface JourneyStop {
  journey_stop_type: 'origin' | 'via' | 'destination'
  journey_stop_action: string[]
  display_name: string | null
  branch_name: string | null
  branch_address_label: string | null
  company_name?: string | null
  branch_address: string | null
  phone_number: string | null
  point: { lat: number; lon: number }
  ETA: string | null
  sta: string | null
  gate_in: string | null
  gate_out: string | null
  is_achieved: boolean
  is_active_stop: boolean
  leg_state?: string
  is_completed?: boolean
}

export interface JourneyTrackingDetails {
  journeyId: string
  journeyStatus: string
  vehicleNumber: string
  driverName: string | null
  driverPhone: string | null
  transporterName: string | null
  lastKnownLocation: string | null
  totalDistance: number
  distanceCovered: number
  delayMinutes: number | null
  eta: string | null
  sta: string | null
  pingSource: string | null
  trackingStrength: number | null
  dropsCompleted: number
  totalDrops: number
  stops: JourneyStop[]
  plannedRoute: Array<{ lat: number; lon: number; stopType: string; name: string | null; isAchieved: boolean }>
}

export async function fetchJourneyTrackingDetails(journeyId: string): Promise<JourneyTrackingDetails | null> {
  try {
    const params = new URLSearchParams({
      entity_type: 'CNR',
      journey_stop_type: 'source',
      journey_direction: 'outbound',
    })
    const url = `/api/journey-snapshot/v1/journeys/${journeyId}/details/tracking?${params.toString()}`

    console.log(`[JourneyTracking] Fetching tracking details for ${journeyId}`)
    const response = await ftTmsFetch(url)
    const json = await response.json()

    if (!json.success || !json.data) {
      console.warn('[JourneyTracking] API returned unsuccessful response')
      return null
    }

    const d = json.data
    const summary = d.journey_summary || {}
    const forwardLeg: any[] = summary.forward_leg || []

    // Build stops from forward leg
    const stops: JourneyStop[] = forwardLeg.map((s: any) => ({
      journey_stop_type: s.journey_stop_type || 'via',
      journey_stop_action: s.journey_stop_action || [],
      display_name: s.display_name || s.company_name || s.branch_name || null,
      branch_name: s.branch_name || null,
      branch_address_label: s.branch_address_label || null,
      company_name: s.company_name || null,
      branch_address: s.branch_address || null,
      phone_number: s.phone_number || null,
      point: s.point || { lat: 0, lon: 0 },
      ETA: s.ETA || null,
      sta: s.sta || null,
      gate_in: s.gate_in || null,
      gate_out: s.gate_out || null,
      is_achieved: !!s.is_achieved,
      is_active_stop: !!s.is_active_stop,
      leg_state: s.leg_state || undefined,
      is_completed: s.is_completed ?? false,
    }))

    // Build planned route points (deduplicated by lat/lon)
    const plannedRouteRaw: any[] = d.planned_route || []
    const seen = new Set<string>()
    const plannedRoute = plannedRouteRaw
      .filter((r: any) => r.point?.lat && r.point?.lon)
      .filter((r: any) => {
        const key = `${r.point.lat},${r.point.lon}`
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })
      .map((r: any) => ({
        lat: r.point.lat,
        lon: r.point.lon,
        stopType: r.journey_stop_type || 'via',
        name: r.branch_name || r.branch_address_label || null,
        isAchieved: !!r.is_achieved,
      }))

    const driver = d.driver_info?.[0] || {}
    const tracking = d.tracking_data || {}

    const result: JourneyTrackingDetails = {
      journeyId: d.journey_fteid || journeyId,
      journeyStatus: d.journey_status || '',
      vehicleNumber: d.vehicle_info?.vehicle_number || '',
      driverName: driver.name || null,
      driverPhone: driver.number || null,
      transporterName: d.transporter_info?.transporter_name || null,
      lastKnownLocation: d.last_known_location || null,
      totalDistance: d.total_journey_distance || 0,
      distanceCovered: d.distance_covered || 0,
      delayMinutes: d.delay_in_minutes ?? null,
      eta: d.ETA || null,
      sta: d.STA || null,
      pingSource: tracking.ping_source || null,
      trackingStrength: tracking.tracking_strength ?? null,
      dropsCompleted: summary.drops_completed ?? 0,
      totalDrops: summary.total_drops ?? 0,
      stops,
      plannedRoute,
    }

    console.log(`[JourneyTracking] Got ${stops.length} stops, ${plannedRoute.length} route points for ${journeyId}`)
    return result
  } catch (err) {
    console.warn(`[JourneyTracking] Failed to fetch tracking for ${journeyId}:`, err)
    return null
  }
}
