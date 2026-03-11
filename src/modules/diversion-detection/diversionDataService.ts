import type { ActiveTrip, RawPing } from './types'
import { ftTmsFetch } from '../summary-dashboard/data/ftTmsClient'
import { fetchJourneyPath, fetchJourneyTrackingDetails } from '../summary-dashboard/data/liveVehicleService'
import type { PathPoint } from '../summary-dashboard/data/liveVehicleService'

// ── Search API types ─────────────────────────────────────────────────────

interface SearchJourney {
  journey_id?: string
  journey_fteid?: string
  vehicle_number?: string
  vehicle_registration_number?: string
  vehicle_info?: { vehicle_number?: string; registration_number?: string }
  origin_city?: string
  destination_city?: string
  from?: { label?: string; fteid?: string; lat?: number; lng?: number }
  to?: { label?: string; lat?: number; lng?: number }
  current_latitude?: number
  current_longitude?: number
  origin_latitude?: number
  origin_longitude?: number
  destination_latitude?: number
  destination_longitude?: number
  journey_status?: string
  transporter_name?: string
  transporter_info?: { transporter_name?: string; transporter_fteid?: string }
  primary_alert?: string
  delay_in_minutes?: number | string
  analytics?: { delay_in_minutes?: { value?: number | string } }
  [key: string]: unknown
}

// ── Fetch active IN_TRANSIT journeys from search API ─────────────────────

async function fetchActiveJourneys(): Promise<SearchJourney[]> {
  const end = new Date()
  const start = new Date()
  start.setDate(start.getDate() - 32)

  const fmt = (d: Date, isEnd: boolean) => {
    const y = d.getFullYear()
    const m = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    return `${y}-${m}-${day}+18:${isEnd ? '29:59' : '30:00'}`
  }

  const params = new URLSearchParams({
    page: '1',
    size: '500',
    entity_type: 'CNR',
    journey_status: 'IN_TRANSIT',
    start_time_utc: fmt(start, false),
    end_time_utc: fmt(end, true),
    journey_direction: 'outbound',
    journey_stop_type: 'source',
    'sort[sort_by]': 'created_at',
    'sort[sort_by_order]': 'DESC',
  })

  const milestones = ['PLANNED', 'BEFORE_ORIGIN', 'AT_ORIGIN', 'IN_TRANSIT', 'AT_DESTINATION', 'IN_RETURN', 'AFTER_DESTINATION', 'CLOSED']
  for (const m of milestones) params.append('milestones[]', m)
  for (const a of ['long_stoppage', 'route_deviation', 'transit_delay', 'eway_bill']) params.append('active_alerts[]', a)
  params.append('active_analytics[]', 'delay_in_minutes')
  params.append('active_analytics[]', 'expected_arrival')

  const url = `/api/journey-snapshot/v1/journeys/search?${params.toString()}`
  console.log('[diversionData] Fetching active journeys from search API...')

  const res = await ftTmsFetch(url)
  const json = await res.json()

  const journeys: SearchJourney[] = json?.data?.journeys || json?.data?.journey_data || []
  console.log(`[diversionData] Got ${journeys.length} journeys from search API`)
  return journeys
}

// ── Convert PathPoints → RawPings ────────────────────────────────────────

function pathPointsToRawPings(points: PathPoint[], tripId: string): RawPing[] {
  return points.map((p) => ({
    tripId,
    timestamp: p.timestamp,
    lat: p.lat,
    lon: p.lng,
    speed: p.speed >= 0 ? p.speed : -1,
    heading: -1,          // will be computed by preprocessor
    accuracy: 15,         // API pings are generally GPS — assume decent accuracy
    source: 'gps' as const,
  }))
}

// ── Build ActiveTrip from API data ───────────────────────────────────────

async function buildActiveTrip(journey: SearchJourney): Promise<ActiveTrip | null> {
  const journeyId = journey.journey_id || journey.journey_fteid || ''
  if (!journeyId) return null

  // Get vehicle number
  const vehicleNumber = journey.vehicle_number
    || journey.vehicle_info?.vehicle_number
    || journey.vehicle_registration_number
    || journey.vehicle_info?.registration_number
    || 'Unknown'

  // Get origin/destination coordinates from search data
  let originLat = journey.origin_latitude ?? (journey as any).origin_lat ?? journey.from?.lat ?? 0
  let originLon = journey.origin_longitude ?? (journey as any).origin_lng ?? journey.from?.lng ?? 0
  let destLat = journey.destination_latitude ?? (journey as any).destination_lat ?? journey.to?.lat ?? 0
  let destLon = journey.destination_longitude ?? (journey as any).destination_lng ?? journey.to?.lng ?? 0

  const currentLat = journey.current_latitude ?? (journey as any).current_lat ?? 0
  const currentLon = journey.current_longitude ?? (journey as any).current_lng ?? 0

  // Get names
  const originName = journey.origin_city || journey.from?.label || 'Origin'
  const destName = journey.destination_city || journey.to?.label || 'Destination'
  const transporterName = journey.transporter_name || journey.transporter_info?.transporter_name || 'Unknown'

  // Skip journeys without destination coordinates — can't compute route baseline
  if (!destLat || !destLon) {
    console.log(`[diversionData] Skipping ${journeyId} — no destination coordinates`)
    return null
  }

  // Fetch tracking details to get planned route stops and driver info
  let driverName = 'Unknown'
  let startTime = Date.now() - 24 * 3600000 // fallback: 24h ago

  try {
    const details = await fetchJourneyTrackingDetails(journeyId)
    if (details) {
      driverName = details.driverName || 'Unknown'

      // Use planned route stops for origin/dest if search didn't have coords
      if (details.stops.length > 0) {
        const originStop = details.stops.find((s) => s.journey_stop_type === 'origin')
        const destStop = details.stops.find((s) => s.journey_stop_type === 'destination')
        if (originStop?.point && (!originLat || !originLon)) {
          originLat = originStop.point.lat
          originLon = originStop.point.lon
        }
        if (destStop?.point && (!destLat || !destLon)) {
          destLat = destStop.point.lat
          destLon = destStop.point.lon
        }
      }
    }
  } catch (err) {
    console.warn(`[diversionData] Failed to fetch tracking details for ${journeyId}:`, err)
  }

  // Fetch GPS path
  let rawPings: RawPing[] = []
  try {
    const pathPoints = await fetchJourneyPath(journeyId)
    rawPings = pathPointsToRawPings(pathPoints, journeyId)

    // Derive startTime from first ping
    if (rawPings.length > 0) {
      startTime = rawPings[0].timestamp
    }
  } catch (err) {
    console.warn(`[diversionData] Failed to fetch path for ${journeyId}:`, err)
  }

  // Skip journeys with too few pings (< 10) — not enough data for analysis
  if (rawPings.length < 10) {
    console.log(`[diversionData] Skipping ${journeyId} — only ${rawPings.length} pings`)
    return null
  }

  // Estimate expected arrival: assume 50 km/h avg, use haversine distance
  const distKm = haversineKm(originLat, originLon, destLat, destLon)
  const estimatedHours = (distKm * 1.3) / 50 // 1.3× factor for road distance
  const expectedArrival = startTime + estimatedHours * 3600000

  // Compute current speed from last few pings
  let currentSpeed = 0
  if (rawPings.length >= 2) {
    const last = rawPings[rawPings.length - 1]
    const prev = rawPings[rawPings.length - 2]
    if (last.speed > 0) {
      currentSpeed = last.speed
    } else {
      const dt = (last.timestamp - prev.timestamp) / 3600000
      const d = haversineKm(prev.lat, prev.lon, last.lat, last.lon)
      currentSpeed = dt > 0 ? d / dt : 0
    }
  }

  return {
    id: journeyId,
    vehicleNumber,
    driverName,
    plantId: journey.from?.fteid || originName,
    plantName: originName,
    consigneeId: journey.to?.label || destName,
    consigneeName: destName,
    originLat,
    originLon,
    destLat,
    destLon,
    startTime,
    expectedArrival,
    currentLat: currentLat || rawPings[rawPings.length - 1]?.lat || originLat,
    currentLon: currentLon || rawPings[rawPings.length - 1]?.lon || originLon,
    currentSpeed,
    progressPct: 0,  // will be computed by analysis
    materialType: 'General',
    weightTons: 0,
    transporterId: journey.transporter_info?.transporter_fteid || '',
    transporterName,
    rawPings,
    processedPings: [],
    plannedRoute: null,
    stopEvents: [],
    verdict: null,
  }
}

// ── Haversine distance ──────────────────────────────────────────────────

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371
  const toRad = (d: number) => (d * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLon = toRad(lon2 - lon1)
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

// ── Main export: fetch and build all active trips ────────────────────────

export async function fetchActiveTripsForAnalysis(
  onProgress?: (loaded: number, total: number) => void,
): Promise<ActiveTrip[]> {
  const journeys = await fetchActiveJourneys()

  // Filter to IN_TRANSIT only and those with vehicle numbers
  const inTransit = journeys.filter((j) => {
    const status = (j.journey_status || '').toUpperCase()
    return (status === 'IN_TRANSIT' || status === 'INTRANSIT' || status === 'TRANSIT')
      && (j.vehicle_number || j.vehicle_info?.vehicle_number)
  })

  console.log(`[diversionData] ${inTransit.length} IN_TRANSIT journeys with vehicles`)

  // Limit to first 20 to avoid overwhelming OSRM
  const batch = inTransit.slice(0, 20)

  const trips: ActiveTrip[] = []
  const CONCURRENCY = 3

  for (let i = 0; i < batch.length; i += CONCURRENCY) {
    const chunk = batch.slice(i, i + CONCURRENCY)
    const results = await Promise.all(
      chunk.map((j) => buildActiveTrip(j).catch((err) => {
        console.warn(`[diversionData] Failed to build trip for ${j.journey_id}:`, err)
        return null
      })),
    )
    for (const trip of results) {
      if (trip) trips.push(trip)
    }
    onProgress?.(Math.min(i + CONCURRENCY, batch.length), batch.length)
  }

  console.log(`[diversionData] Built ${trips.length} active trips for analysis`)
  return trips
}
