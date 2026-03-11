import type { ActiveTrip, RawPing } from './types'

const NOW = Date.now()
const MIN = 60_000
const HOUR = 3_600_000

// ── Helpers ────────────────────────────────────────────────────────────────

/** Compute bearing in degrees from point A to point B */
function bearing(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180
  const toDeg = (r: number) => (r * 180) / Math.PI
  const dLon = toRad(lon2 - lon1)
  const y = Math.sin(dLon) * Math.cos(toRad(lat2))
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(dLon)
  return (toDeg(Math.atan2(y, x)) + 360) % 360
}

/** Deterministic noise from a seed counter — stable across renders */
function noise(seed: number, range: number): number {
  const x = Math.sin(seed * 9301 + 49297) * 233280
  return ((x - Math.floor(x)) - 0.5) * 2 * range
}

interface Waypoint {
  lat: number
  lon: number
  /** minutes to travel FROM previous waypoint TO this one */
  transitMin: number
  /** minutes stopped at this waypoint (0 = drive-through) */
  stopMin: number
}

/**
 * Generate RawPing[] by interpolating between waypoints at a fixed interval.
 * Transit segments produce moving pings; stop segments produce clustered pings.
 */
function generatePings(
  tripId: string,
  startTime: number,
  waypoints: Waypoint[],
  intervalMin: number,
): RawPing[] {
  const pings: RawPing[] = []
  let clock = startTime
  let seed = 0

  for (let w = 1; w < waypoints.length; w++) {
    const prev = waypoints[w - 1]
    const cur = waypoints[w]
    const steps = Math.max(1, Math.round(cur.transitMin / intervalMin))
    const dtMs = (cur.transitMin * MIN) / steps

    // Transit pings (interpolate lat/lon linearly between waypoints)
    for (let s = 0; s < steps; s++) {
      const frac = s / steps
      const lat = prev.lat + (cur.lat - prev.lat) * frac + noise(seed++, 0.001)
      const lon = prev.lon + (cur.lon - prev.lon) * frac + noise(seed++, 0.001)
      const nxtFrac = Math.min(1, (s + 1) / steps)
      const nxtLat = prev.lat + (cur.lat - prev.lat) * nxtFrac
      const nxtLon = prev.lon + (cur.lon - prev.lon) * nxtFrac
      const hdg = bearing(lat, lon, nxtLat, nxtLon)
      const spd = 55 + noise(seed++, 25)
      pings.push({
        tripId,
        timestamp: Math.round(clock),
        lat: Math.round(lat * 1e6) / 1e6,
        lon: Math.round(lon * 1e6) / 1e6,
        speed: Math.round(Math.max(40, Math.min(80, spd))),
        heading: Math.round(((hdg % 360) + 360) % 360),
        accuracy: Math.round(8 + Math.abs(noise(seed++, 12))),
        source: 'gps',
      })
      clock += dtMs
    }

    // Stop pings — clustered at this waypoint
    if (cur.stopMin > 0) {
      const stopCount = Math.max(2, Math.round(cur.stopMin / intervalMin))
      const stopDt = (cur.stopMin * MIN) / stopCount
      for (let sp = 0; sp < stopCount; sp++) {
        pings.push({
          tripId,
          timestamp: Math.round(clock),
          lat: Math.round((cur.lat + noise(seed++, 0.0003)) * 1e6) / 1e6,
          lon: Math.round((cur.lon + noise(seed++, 0.0003)) * 1e6) / 1e6,
          speed: Math.round(Math.max(0, noise(seed++, 3))),
          heading: Math.round(((bearing(prev.lat, prev.lon, cur.lat, cur.lon) + noise(seed++, 15)) % 360 + 360) % 360),
          accuracy: Math.round(6 + Math.abs(noise(seed++, 8))),
          source: 'gps',
        })
        clock += stopDt
      }
    }
  }

  return pings
}

// ═══════════════════════════════════════════════════════════════════════════
// TRIP 1 — CLEAN: Pune Plant → Bangalore East Dealer (~840 km, NH48)
// ~23 hours total trip, ~140 pings at 10 min intervals
// ═══════════════════════════════════════════════════════════════════════════

const trip1Waypoints: Waypoint[] = [
  { lat: 18.5204, lon: 73.8567, transitMin: 0, stopMin: 0 },     // Pune Plant
  { lat: 18.4600, lon: 73.8700, transitMin: 30, stopMin: 0 },    // south Pune
  { lat: 18.3400, lon: 73.8950, transitMin: 30, stopMin: 0 },    // Katraj
  { lat: 18.1800, lon: 73.9300, transitMin: 50, stopMin: 0 },    // Shirwal
  { lat: 17.9500, lon: 73.9600, transitMin: 50, stopMin: 0 },    // Wai approach
  { lat: 17.6900, lon: 74.0000, transitMin: 60, stopMin: 0 },    // Satara
  { lat: 17.4500, lon: 74.1200, transitMin: 50, stopMin: 0 },    // Karad
  { lat: 17.2000, lon: 74.2000, transitMin: 50, stopMin: 0 },    // south of Karad
  { lat: 16.8500, lon: 74.2700, transitMin: 60, stopMin: 0 },    // Sangli bypass
  { lat: 16.6900, lon: 74.2300, transitMin: 40, stopMin: 0 },    // Kolhapur
  { lat: 16.4000, lon: 74.2800, transitMin: 50, stopMin: 0 },    // Nipani
  { lat: 16.1000, lon: 74.4000, transitMin: 50, stopMin: 0 },    // Khanapur
  { lat: 15.8497, lon: 74.4977, transitMin: 50, stopMin: 0 },    // Belgaum
  { lat: 15.6500, lon: 74.6500, transitMin: 40, stopMin: 0 },    // Kittur
  { lat: 15.4500, lon: 75.0000, transitMin: 50, stopMin: 0 },    // Dharwad approach
  { lat: 15.3647, lon: 75.1240, transitMin: 30, stopMin: 25 },   // Hubli — 25 min fuel stop
  { lat: 15.1500, lon: 75.4000, transitMin: 50, stopMin: 0 },    // Ranebennur
  { lat: 14.9000, lon: 75.6000, transitMin: 50, stopMin: 0 },    // Harihar
  { lat: 14.6500, lon: 75.8500, transitMin: 60, stopMin: 0 },    // Haveri
  { lat: 14.4700, lon: 75.9200, transitMin: 40, stopMin: 0 },    // Davangere
  { lat: 14.2000, lon: 76.0500, transitMin: 50, stopMin: 0 },    // Chitradurga approach
  { lat: 13.9500, lon: 76.2000, transitMin: 50, stopMin: 0 },    // Hiriyur
  { lat: 13.7000, lon: 76.3500, transitMin: 50, stopMin: 0 },    // Sira
  { lat: 13.5000, lon: 76.5000, transitMin: 40, stopMin: 0 },    // Madhugiri
  { lat: 13.3400, lon: 76.6400, transitMin: 40, stopMin: 0 },    // Tumkur
  { lat: 13.1800, lon: 76.8500, transitMin: 40, stopMin: 0 },    // Nelamangala
  { lat: 13.0500, lon: 77.1500, transitMin: 50, stopMin: 0 },    // Bangalore outskirts
  { lat: 12.9900, lon: 77.3500, transitMin: 40, stopMin: 0 },    // Bangalore inner ring
  { lat: 12.9716, lon: 77.5946, transitMin: 40, stopMin: 0 },    // Bangalore East Dealer
]

const trip1Start = NOW - 23 * HOUR
const trip1Pings = generatePings('TRIP-001', trip1Start, trip1Waypoints, 10)

const trip1: ActiveTrip = {
  id: 'TRIP-001',
  vehicleNumber: 'MH12AB1234',
  driverName: 'Ramesh Kumar',
  plantId: 'P1',
  plantName: 'Pune Plant',
  consigneeId: 'C1',
  consigneeName: 'Bangalore East Dealer',
  originLat: 18.5204,
  originLon: 73.8567,
  destLat: 12.9716,
  destLon: 77.5946,
  startTime: trip1Start,
  expectedArrival: trip1Start + 22 * HOUR,
  currentLat: trip1Pings[trip1Pings.length - 1].lat,
  currentLon: trip1Pings[trip1Pings.length - 1].lon,
  currentSpeed: trip1Pings[trip1Pings.length - 1].speed,
  progressPct: 95,
  materialType: 'Auto Parts',
  weightTons: 18,
  transporterId: 'T1',
  transporterName: 'Shree Transport',
  rawPings: trip1Pings,
  processedPings: [],
  plannedRoute: null,
  stopEvents: [],
  verdict: null,
}

// ═══════════════════════════════════════════════════════════════════════════
// TRIP 2 — SUSPECTED DIVERSION: Delhi → Jaipur (~270 km planned, diverts via Alwar)
// ~18 hours elapsed (should be ~6h), ~180 pings
// First 100 pings follow NH48, then diverges to Alwar, long stop, resumes
// ═══════════════════════════════════════════════════════════════════════════

const trip2Waypoints: Waypoint[] = [
  // ── Delhi to Behror (correct NH48 route, ~100 transit pings) ──
  { lat: 28.7041, lon: 77.1025, transitMin: 0, stopMin: 0 },     // Delhi Plant
  { lat: 28.6700, lon: 77.0600, transitMin: 30, stopMin: 0 },     // Delhi Ring Road
  { lat: 28.6300, lon: 77.0100, transitMin: 30, stopMin: 0 },     // Dhaula Kuan
  { lat: 28.5900, lon: 76.9500, transitMin: 30, stopMin: 0 },     // NH48 merge
  { lat: 28.5400, lon: 76.8800, transitMin: 30, stopMin: 0 },     // Rajouri Garden bypass
  { lat: 28.4800, lon: 76.8300, transitMin: 30, stopMin: 0 },     // Gurgaon
  { lat: 28.4400, lon: 76.7700, transitMin: 30, stopMin: 0 },     // past Gurgaon toll
  { lat: 28.4000, lon: 76.7200, transitMin: 30, stopMin: 0 },     // IFFCO Chowk
  { lat: 28.3600, lon: 76.6600, transitMin: 30, stopMin: 0 },     // Manesar
  { lat: 28.3200, lon: 76.6000, transitMin: 30, stopMin: 0 },     // IMT Manesar
  { lat: 28.2800, lon: 76.5500, transitMin: 30, stopMin: 0 },     // Palhawas
  { lat: 28.2400, lon: 76.5000, transitMin: 30, stopMin: 0 },     // Bilaspur
  { lat: 28.2000, lon: 76.4500, transitMin: 30, stopMin: 0 },     // Dharuhera
  { lat: 28.1600, lon: 76.4000, transitMin: 30, stopMin: 0 },     // south Dharuhera
  { lat: 28.1200, lon: 76.3500, transitMin: 30, stopMin: 0 },     // Rewari approach
  { lat: 28.0800, lon: 76.3000, transitMin: 30, stopMin: 0 },     // Rewari
  { lat: 28.0400, lon: 76.2500, transitMin: 30, stopMin: 0 },     // past Rewari
  { lat: 28.0000, lon: 76.1800, transitMin: 30, stopMin: 0 },     // Narnaul road
  { lat: 27.9700, lon: 76.1200, transitMin: 30, stopMin: 0 },     // Shahjahanpur
  { lat: 27.9400, lon: 76.0600, transitMin: 30, stopMin: 0 },     // Kotputli approach
  { lat: 27.9200, lon: 76.0000, transitMin: 30, stopMin: 0 },     // Kotputli
  { lat: 27.9000, lon: 75.9400, transitMin: 30, stopMin: 0 },     // south Kotputli
  { lat: 27.8900, lon: 76.2800, transitMin: 30, stopMin: 0 },     // Behror — divergence starts

  // ── DIVERSION: Behror → Alwar (45 km off route) ──
  { lat: 27.8700, lon: 76.3100, transitMin: 20, stopMin: 0 },
  { lat: 27.8500, lon: 76.3400, transitMin: 20, stopMin: 0 },
  { lat: 27.8300, lon: 76.3700, transitMin: 20, stopMin: 0 },
  { lat: 27.8100, lon: 76.3900, transitMin: 20, stopMin: 0 },
  { lat: 27.7900, lon: 76.4100, transitMin: 20, stopMin: 0 },
  { lat: 27.7700, lon: 76.4300, transitMin: 20, stopMin: 0 },
  { lat: 27.7500, lon: 76.4500, transitMin: 20, stopMin: 0 },
  { lat: 27.7300, lon: 76.4700, transitMin: 20, stopMin: 0 },
  { lat: 27.7100, lon: 76.4900, transitMin: 20, stopMin: 0 },
  { lat: 27.6900, lon: 76.5100, transitMin: 20, stopMin: 0 },
  { lat: 27.6700, lon: 76.5300, transitMin: 20, stopMin: 0 },
  { lat: 27.6500, lon: 76.5500, transitMin: 20, stopMin: 0 },
  { lat: 27.6300, lon: 76.5700, transitMin: 20, stopMin: 0 },
  { lat: 27.6100, lon: 76.5900, transitMin: 20, stopMin: 0 },
  { lat: 27.5900, lon: 76.6050, transitMin: 20, stopMin: 0 },
  { lat: 27.5610, lon: 76.6250, transitMin: 20, stopMin: 140 },   // Alwar industrial — 140 min stop

  // ── Resume toward Jaipur (Alwar → Jaipur ~150 km) ──
  { lat: 27.5300, lon: 76.5800, transitMin: 30, stopMin: 0 },
  { lat: 27.4900, lon: 76.5200, transitMin: 30, stopMin: 0 },
  { lat: 27.4500, lon: 76.4500, transitMin: 30, stopMin: 0 },
  { lat: 27.4100, lon: 76.3800, transitMin: 30, stopMin: 0 },
  { lat: 27.3700, lon: 76.3100, transitMin: 30, stopMin: 0 },
  { lat: 27.3300, lon: 76.2400, transitMin: 30, stopMin: 0 },
  { lat: 27.2900, lon: 76.1700, transitMin: 30, stopMin: 0 },
  { lat: 27.2500, lon: 76.1000, transitMin: 30, stopMin: 0 },
  { lat: 27.2100, lon: 76.0300, transitMin: 30, stopMin: 0 },
  { lat: 27.1700, lon: 75.9600, transitMin: 30, stopMin: 0 },
  { lat: 27.1300, lon: 75.9000, transitMin: 30, stopMin: 0 },
  { lat: 27.0900, lon: 75.8500, transitMin: 30, stopMin: 0 },
  { lat: 27.0500, lon: 75.8200, transitMin: 30, stopMin: 0 },
  { lat: 27.0100, lon: 75.8000, transitMin: 30, stopMin: 0 },
  { lat: 26.9600, lon: 75.7900, transitMin: 30, stopMin: 0 },
  { lat: 26.9124, lon: 75.7873, transitMin: 30, stopMin: 0 },     // Jaipur (6h late)
]

const trip2Start = NOW - 18 * HOUR
const trip2Pings = generatePings('TRIP-002', trip2Start, trip2Waypoints, 10)

const trip2: ActiveTrip = {
  id: 'TRIP-002',
  vehicleNumber: 'DL01CD5678',
  driverName: 'Suresh Yadav',
  plantId: 'P3',
  plantName: 'Delhi Plant',
  consigneeId: 'C7',
  consigneeName: 'Jaipur Dealer',
  originLat: 28.7041,
  originLon: 77.1025,
  destLat: 26.9124,
  destLon: 75.7873,
  startTime: trip2Start,
  expectedArrival: trip2Start + 8 * HOUR,
  currentLat: trip2Pings[trip2Pings.length - 1].lat,
  currentLon: trip2Pings[trip2Pings.length - 1].lon,
  currentSpeed: trip2Pings[trip2Pings.length - 1].speed,
  progressPct: 100,
  materialType: 'Steel Coils',
  weightTons: 22,
  transporterId: 'T2',
  transporterName: 'Rajasthan Roadways',
  rawPings: trip2Pings,
  processedPings: [],
  plannedRoute: null,
  stopEvents: [],
  verdict: null,
}

// ═══════════════════════════════════════════════════════════════════════════
// TRIP 3 — CONFIRMED DIVERSION: Pune → Hyderabad North
// Follows Pune → Solapur correctly, diverts to Gulbarga,
// 3.5 hr stop, then RETURNS toward Pune (return-to-origin)
// ~160 pings
// ═══════════════════════════════════════════════════════════════════════════

const trip3Waypoints: Waypoint[] = [
  // ── Pune → Solapur (correct route ~6 hours, ~36 transit pings) ──
  { lat: 18.5204, lon: 73.8567, transitMin: 0, stopMin: 0 },     // Pune Plant
  { lat: 18.4500, lon: 73.9500, transitMin: 30, stopMin: 0 },     // Hadapsar
  { lat: 18.3500, lon: 74.0500, transitMin: 30, stopMin: 0 },     // Saswad
  { lat: 18.2500, lon: 74.1800, transitMin: 30, stopMin: 0 },     // Jejuri
  { lat: 18.1200, lon: 74.3500, transitMin: 40, stopMin: 0 },     // Malshiras approach
  { lat: 18.0000, lon: 74.5500, transitMin: 40, stopMin: 0 },     // Akluj
  { lat: 17.9000, lon: 74.7200, transitMin: 40, stopMin: 0 },     // Barshi road
  { lat: 17.8000, lon: 74.9000, transitMin: 40, stopMin: 0 },     // Barshi
  { lat: 17.7200, lon: 75.0800, transitMin: 40, stopMin: 0 },     // Tuljapur approach
  { lat: 17.6900, lon: 75.2000, transitMin: 30, stopMin: 0 },     // en route
  { lat: 17.6599, lon: 75.3000, transitMin: 30, stopMin: 0 },     // en route Solapur
  { lat: 17.6599, lon: 75.4500, transitMin: 30, stopMin: 0 },
  { lat: 17.6599, lon: 75.5500, transitMin: 30, stopMin: 0 },     // approaching Solapur
  { lat: 17.6599, lon: 75.7000, transitMin: 30, stopMin: 0 },
  { lat: 17.6599, lon: 75.8000, transitMin: 30, stopMin: 0 },     // Solapur outskirts
  { lat: 17.6599, lon: 75.9064, transitMin: 30, stopMin: 0 },     // Solapur

  // ── DIVERSION: Solapur → Gulbarga (~3 hours, ~18 pings) ──
  { lat: 17.6300, lon: 75.9600, transitMin: 20, stopMin: 0 },
  { lat: 17.6000, lon: 76.0200, transitMin: 20, stopMin: 0 },
  { lat: 17.5800, lon: 76.1000, transitMin: 20, stopMin: 0 },
  { lat: 17.5500, lon: 76.1800, transitMin: 20, stopMin: 0 },
  { lat: 17.5200, lon: 76.2600, transitMin: 20, stopMin: 0 },
  { lat: 17.5000, lon: 76.3400, transitMin: 20, stopMin: 0 },
  { lat: 17.4800, lon: 76.4200, transitMin: 20, stopMin: 0 },
  { lat: 17.4600, lon: 76.5000, transitMin: 20, stopMin: 0 },
  { lat: 17.4400, lon: 76.5600, transitMin: 20, stopMin: 0 },
  { lat: 17.4200, lon: 76.6200, transitMin: 20, stopMin: 0 },
  { lat: 17.4000, lon: 76.6800, transitMin: 20, stopMin: 0 },
  { lat: 17.3800, lon: 76.7200, transitMin: 20, stopMin: 0 },
  { lat: 17.3600, lon: 76.7700, transitMin: 20, stopMin: 0 },
  { lat: 17.3297, lon: 76.8343, transitMin: 20, stopMin: 210 },   // Gulbarga warehouse — 210 min stop

  // ── RETURN toward Pune (return-to-origin signal, ~5 hours) ──
  { lat: 17.3400, lon: 76.7800, transitMin: 20, stopMin: 0 },
  { lat: 17.3500, lon: 76.7000, transitMin: 20, stopMin: 0 },
  { lat: 17.3700, lon: 76.6200, transitMin: 20, stopMin: 0 },
  { lat: 17.3900, lon: 76.5400, transitMin: 20, stopMin: 0 },
  { lat: 17.4100, lon: 76.4600, transitMin: 20, stopMin: 0 },
  { lat: 17.4300, lon: 76.3800, transitMin: 20, stopMin: 0 },
  { lat: 17.4600, lon: 76.3000, transitMin: 20, stopMin: 0 },
  { lat: 17.4800, lon: 76.2200, transitMin: 20, stopMin: 0 },
  { lat: 17.5000, lon: 76.1400, transitMin: 20, stopMin: 0 },
  { lat: 17.5300, lon: 76.0600, transitMin: 20, stopMin: 0 },
  { lat: 17.5600, lon: 75.9800, transitMin: 20, stopMin: 0 },
  { lat: 17.5900, lon: 75.9000, transitMin: 20, stopMin: 0 },     // back near Solapur
  { lat: 17.6300, lon: 75.8000, transitMin: 30, stopMin: 0 },
  { lat: 17.6599, lon: 75.7000, transitMin: 30, stopMin: 0 },
  { lat: 17.6800, lon: 75.5500, transitMin: 30, stopMin: 0 },
  { lat: 17.7200, lon: 75.4000, transitMin: 30, stopMin: 0 },
  { lat: 17.7600, lon: 75.2500, transitMin: 30, stopMin: 0 },
  { lat: 17.8000, lon: 75.1000, transitMin: 30, stopMin: 0 },
  { lat: 17.8500, lon: 74.9500, transitMin: 30, stopMin: 0 },
  { lat: 17.9000, lon: 74.8000, transitMin: 30, stopMin: 0 },
  { lat: 17.9500, lon: 74.6500, transitMin: 30, stopMin: 0 },
  { lat: 18.0200, lon: 74.5000, transitMin: 30, stopMin: 0 },
  { lat: 18.1000, lon: 74.3500, transitMin: 30, stopMin: 0 },
  { lat: 18.1800, lon: 74.2200, transitMin: 30, stopMin: 0 },
  { lat: 18.2600, lon: 74.1000, transitMin: 30, stopMin: 0 },
  { lat: 18.3400, lon: 74.0000, transitMin: 30, stopMin: 0 },
  { lat: 18.4200, lon: 73.9300, transitMin: 30, stopMin: 0 },     // approaching Pune
  { lat: 18.4800, lon: 73.8900, transitMin: 30, stopMin: 0 },
  { lat: 18.5100, lon: 73.8700, transitMin: 20, stopMin: 0 },     // near Pune Plant
]

const trip3Start = NOW - 20 * HOUR
const trip3Pings = generatePings('TRIP-003', trip3Start, trip3Waypoints, 10)

const trip3: ActiveTrip = {
  id: 'TRIP-003',
  vehicleNumber: 'MH14EF9012',
  driverName: 'Anil Patil',
  plantId: 'P1',
  plantName: 'Pune Plant',
  consigneeId: 'C4',
  consigneeName: 'Hyderabad North Dealer',
  originLat: 18.5204,
  originLon: 73.8567,
  destLat: 17.3850,
  destLon: 78.4867,
  startTime: trip3Start,
  expectedArrival: trip3Start + 14 * HOUR,
  currentLat: trip3Pings[trip3Pings.length - 1].lat,
  currentLon: trip3Pings[trip3Pings.length - 1].lon,
  currentSpeed: trip3Pings[trip3Pings.length - 1].speed,
  progressPct: 30,
  materialType: 'Engine Components',
  weightTons: 15,
  transporterId: 'T3',
  transporterName: 'Deccan Logistics',
  rawPings: trip3Pings,
  processedPings: [],
  plannedRoute: null,
  stopEvents: [],
  verdict: null,
}

// ═══════════════════════════════════════════════════════════════════════════
// TRIP 4 — WATCH: Chennai → Coimbatore (~500 km, ~10-11 hours)
// Small deviation near Krishnagiri (8km off), 35 min stop, ~90 pings
// ═══════════════════════════════════════════════════════════════════════════

const trip4Waypoints: Waypoint[] = [
  { lat: 13.0827, lon: 80.2707, transitMin: 0, stopMin: 0 },      // Chennai Plant
  { lat: 13.0400, lon: 80.1600, transitMin: 30, stopMin: 0 },      // Tambaram approach
  { lat: 12.9800, lon: 80.0500, transitMin: 30, stopMin: 0 },      // Chengalpattu
  { lat: 12.9000, lon: 79.9200, transitMin: 30, stopMin: 0 },      // Sriperumbudur
  { lat: 12.8200, lon: 79.8000, transitMin: 30, stopMin: 0 },      // Kanchipuram
  { lat: 12.7500, lon: 79.6500, transitMin: 30, stopMin: 0 },      // Ranipet
  { lat: 12.7000, lon: 79.5000, transitMin: 30, stopMin: 0 },      // Arcot
  { lat: 12.6500, lon: 79.3500, transitMin: 30, stopMin: 0 },      // Vellore
  { lat: 12.6000, lon: 79.2000, transitMin: 30, stopMin: 0 },      // Ambur
  { lat: 12.5700, lon: 79.0500, transitMin: 30, stopMin: 0 },      // Vaniyambadi
  { lat: 12.5400, lon: 78.9200, transitMin: 30, stopMin: 0 },      // Tirupattur
  { lat: 12.5266, lon: 78.8000, transitMin: 20, stopMin: 0 },      // Krishnagiri approach

  // ── Small deviation: parallel road 8km north ──
  { lat: 12.5600, lon: 78.7200, transitMin: 30, stopMin: 0 },      // drifts north of planned
  { lat: 12.5900, lon: 78.6200, transitMin: 30, stopMin: 0 },      // 8km off main route
  { lat: 12.5800, lon: 78.5200, transitMin: 30, stopMin: 35 },     // 35 min rest stop
  { lat: 12.5500, lon: 78.4200, transitMin: 20, stopMin: 0 },      // rejoining

  // ── Resumes correct route ──
  { lat: 12.5000, lon: 78.3000, transitMin: 30, stopMin: 0 },      // Dharmapuri
  { lat: 12.4300, lon: 78.1500, transitMin: 30, stopMin: 0 },      // Harur
  { lat: 12.3500, lon: 78.0000, transitMin: 30, stopMin: 0 },      // Namakkal approach
  { lat: 12.2500, lon: 77.8500, transitMin: 30, stopMin: 0 },      // Salem outskirts
  { lat: 12.1500, lon: 77.7000, transitMin: 30, stopMin: 0 },      // Salem
  { lat: 12.0500, lon: 77.5500, transitMin: 30, stopMin: 0 },      // Sankagiri
  { lat: 11.9500, lon: 77.4000, transitMin: 30, stopMin: 0 },      // Tiruchengode
  { lat: 11.8000, lon: 77.3000, transitMin: 30, stopMin: 0 },      // Erode approach
  { lat: 11.6500, lon: 77.2000, transitMin: 30, stopMin: 0 },      // Erode
  { lat: 11.5000, lon: 77.1200, transitMin: 30, stopMin: 0 },      // Perundurai
  { lat: 11.3500, lon: 77.0500, transitMin: 30, stopMin: 0 },      // Tirupur approach
  { lat: 11.2000, lon: 77.0000, transitMin: 30, stopMin: 0 },      // Tirupur
  { lat: 11.1000, lon: 76.9800, transitMin: 30, stopMin: 0 },      // Sulur approach
  { lat: 11.0168, lon: 76.9558, transitMin: 30, stopMin: 0 },      // Coimbatore Dealer
]

const trip4Start = NOW - 12 * HOUR
const trip4Pings = generatePings('TRIP-004', trip4Start, trip4Waypoints, 10)

const trip4: ActiveTrip = {
  id: 'TRIP-004',
  vehicleNumber: 'TN09GH3456',
  driverName: 'Venkatesh Raman',
  plantId: 'P2',
  plantName: 'Chennai Plant',
  consigneeId: 'C6',
  consigneeName: 'Coimbatore Dealer',
  originLat: 13.0827,
  originLon: 80.2707,
  destLat: 11.0168,
  destLon: 76.9558,
  startTime: trip4Start,
  expectedArrival: trip4Start + 11 * HOUR,
  currentLat: trip4Pings[trip4Pings.length - 1].lat,
  currentLon: trip4Pings[trip4Pings.length - 1].lon,
  currentSpeed: trip4Pings[trip4Pings.length - 1].speed,
  progressPct: 88,
  materialType: 'Transmission Parts',
  weightTons: 12,
  transporterId: 'T4',
  transporterName: 'Southern Express',
  rawPings: trip4Pings,
  processedPings: [],
  plannedRoute: null,
  stopEvents: [],
  verdict: null,
}

// ═══════════════════════════════════════════════════════════════════════════
// TRIP 5 — CLEAN multi-stop: Delhi → Jaipur (stop 2h) → Lucknow
// ~28 hours total, ~200 pings
// ═══════════════════════════════════════════════════════════════════════════

const trip5Waypoints: Waypoint[] = [
  // ── Leg 1: Delhi → Jaipur (~6 hours, ~36 transit pings) ──
  { lat: 28.7041, lon: 77.1025, transitMin: 0, stopMin: 0 },      // Delhi Plant
  { lat: 28.6700, lon: 77.0500, transitMin: 30, stopMin: 0 },      // Delhi ring
  { lat: 28.6300, lon: 77.0000, transitMin: 20, stopMin: 0 },
  { lat: 28.5800, lon: 76.9300, transitMin: 30, stopMin: 0 },
  { lat: 28.5200, lon: 76.8500, transitMin: 30, stopMin: 0 },      // Gurgaon
  { lat: 28.4500, lon: 76.7500, transitMin: 30, stopMin: 0 },
  { lat: 28.3800, lon: 76.6500, transitMin: 30, stopMin: 0 },      // Manesar
  { lat: 28.3000, lon: 76.5600, transitMin: 30, stopMin: 0 },
  { lat: 28.2200, lon: 76.4600, transitMin: 30, stopMin: 0 },
  { lat: 28.1400, lon: 76.3400, transitMin: 30, stopMin: 0 },      // Dharuhera
  { lat: 28.0600, lon: 76.2200, transitMin: 30, stopMin: 0 },      // Rewari
  { lat: 27.9800, lon: 76.1000, transitMin: 30, stopMin: 0 },
  { lat: 27.9000, lon: 75.9800, transitMin: 30, stopMin: 0 },      // Behror
  { lat: 27.8200, lon: 75.8600, transitMin: 30, stopMin: 0 },
  { lat: 27.7300, lon: 75.8200, transitMin: 30, stopMin: 0 },
  { lat: 27.6300, lon: 75.7900, transitMin: 30, stopMin: 0 },
  { lat: 27.5300, lon: 75.7700, transitMin: 30, stopMin: 0 },
  { lat: 27.4300, lon: 75.7600, transitMin: 30, stopMin: 0 },
  { lat: 27.3300, lon: 75.7500, transitMin: 30, stopMin: 0 },
  { lat: 27.2300, lon: 75.7500, transitMin: 30, stopMin: 0 },
  { lat: 27.1300, lon: 75.7600, transitMin: 30, stopMin: 0 },
  { lat: 27.0200, lon: 75.7800, transitMin: 30, stopMin: 0 },
  { lat: 26.9124, lon: 75.7873, transitMin: 30, stopMin: 120 },    // Jaipur — planned 2 hr stop

  // ── Leg 2: Jaipur → Lucknow (~14 hours, ~84 transit pings) ──
  { lat: 26.9500, lon: 75.9000, transitMin: 30, stopMin: 0 },
  { lat: 26.9700, lon: 76.0000, transitMin: 30, stopMin: 0 },
  { lat: 26.9900, lon: 76.1200, transitMin: 30, stopMin: 0 },
  { lat: 27.0100, lon: 76.2400, transitMin: 30, stopMin: 0 },      // Dausa
  { lat: 27.0300, lon: 76.3600, transitMin: 30, stopMin: 0 },
  { lat: 27.0500, lon: 76.4800, transitMin: 30, stopMin: 0 },      // Lalsot
  { lat: 27.0700, lon: 76.5800, transitMin: 30, stopMin: 0 },
  { lat: 27.0900, lon: 76.6800, transitMin: 30, stopMin: 0 },
  { lat: 27.1100, lon: 76.7800, transitMin: 30, stopMin: 0 },
  { lat: 27.1200, lon: 76.8800, transitMin: 30, stopMin: 0 },      // Bharatpur approach
  { lat: 27.1400, lon: 76.9800, transitMin: 30, stopMin: 0 },
  { lat: 27.1500, lon: 77.0800, transitMin: 30, stopMin: 0 },
  { lat: 27.1600, lon: 77.1800, transitMin: 30, stopMin: 0 },
  { lat: 27.1700, lon: 77.2800, transitMin: 30, stopMin: 0 },
  { lat: 27.1768, lon: 77.4000, transitMin: 30, stopMin: 0 },      // Agra approach
  { lat: 27.1800, lon: 77.5000, transitMin: 30, stopMin: 0 },      // Agra
  { lat: 27.1700, lon: 77.6200, transitMin: 30, stopMin: 0 },
  { lat: 27.1600, lon: 77.7400, transitMin: 30, stopMin: 0 },
  { lat: 27.1500, lon: 77.8600, transitMin: 30, stopMin: 0 },      // Firozabad
  { lat: 27.1400, lon: 77.9800, transitMin: 30, stopMin: 0 },
  { lat: 27.1300, lon: 78.1000, transitMin: 30, stopMin: 0 },
  { lat: 27.1200, lon: 78.2200, transitMin: 30, stopMin: 0 },      // Etawah approach
  { lat: 27.1100, lon: 78.3400, transitMin: 30, stopMin: 0 },
  { lat: 27.1000, lon: 78.4600, transitMin: 30, stopMin: 0 },
  { lat: 27.0900, lon: 78.5800, transitMin: 30, stopMin: 0 },
  { lat: 27.0700, lon: 78.7000, transitMin: 30, stopMin: 0 },      // Kannauj
  { lat: 27.0500, lon: 78.8200, transitMin: 30, stopMin: 0 },
  { lat: 27.0300, lon: 78.9400, transitMin: 30, stopMin: 0 },
  { lat: 27.0100, lon: 79.0600, transitMin: 30, stopMin: 0 },
  { lat: 26.9900, lon: 79.1800, transitMin: 30, stopMin: 0 },
  { lat: 26.9800, lon: 79.3000, transitMin: 30, stopMin: 0 },      // Kanpur approach
  { lat: 26.9700, lon: 79.4200, transitMin: 30, stopMin: 0 },
  { lat: 26.9600, lon: 79.5400, transitMin: 30, stopMin: 0 },
  { lat: 26.9500, lon: 79.6600, transitMin: 30, stopMin: 0 },
  { lat: 26.9400, lon: 79.7800, transitMin: 30, stopMin: 0 },      // Kanpur
  { lat: 26.9300, lon: 79.9000, transitMin: 30, stopMin: 0 },
  { lat: 26.9200, lon: 80.0000, transitMin: 30, stopMin: 0 },
  { lat: 26.9100, lon: 80.1000, transitMin: 30, stopMin: 0 },      // Unnao
  { lat: 26.9000, lon: 80.2000, transitMin: 30, stopMin: 0 },
  { lat: 26.8900, lon: 80.3000, transitMin: 30, stopMin: 0 },
  { lat: 26.8800, lon: 80.4000, transitMin: 30, stopMin: 0 },
  { lat: 26.8700, lon: 80.5000, transitMin: 30, stopMin: 0 },
  { lat: 26.8650, lon: 80.6000, transitMin: 30, stopMin: 0 },      // Lucknow approach
  { lat: 26.8600, lon: 80.7000, transitMin: 30, stopMin: 0 },
  { lat: 26.8550, lon: 80.7800, transitMin: 30, stopMin: 0 },
  { lat: 26.8500, lon: 80.8500, transitMin: 30, stopMin: 0 },
  { lat: 26.8467, lon: 80.9462, transitMin: 30, stopMin: 0 },      // Lucknow
]

const trip5Start = NOW - 28 * HOUR
const trip5Pings = generatePings('TRIP-005', trip5Start, trip5Waypoints, 10)

const trip5: ActiveTrip = {
  id: 'TRIP-005',
  vehicleNumber: 'UP32JK7890',
  driverName: 'Mohammad Ismail',
  plantId: 'P3',
  plantName: 'Delhi Plant',
  consigneeId: 'C8',
  consigneeName: 'Jaipur + Lucknow Multi-Stop',
  originLat: 28.7041,
  originLon: 77.1025,
  destLat: 26.8467,
  destLon: 80.9462,
  startTime: trip5Start,
  expectedArrival: trip5Start + 26 * HOUR,
  currentLat: trip5Pings[trip5Pings.length - 1].lat,
  currentLon: trip5Pings[trip5Pings.length - 1].lon,
  currentSpeed: trip5Pings[trip5Pings.length - 1].speed,
  progressPct: 92,
  materialType: 'Spare Parts Kit',
  weightTons: 8,
  transporterId: 'T5',
  transporterName: 'National Carriers',
  rawPings: trip5Pings,
  processedPings: [],
  plannedRoute: null,
  stopEvents: [],
  verdict: null,
}

// ═══════════════════════════════════════════════════════════════════════════
// TRIP 6 — SUSPECTED (bearing anomaly): Chennai → Mysore
// Heading consistently toward Bangalore instead of Mysore
// Trip in progress, only ~60 pings so far (~4 hours elapsed)
// ═══════════════════════════════════════════════════════════════════════════

const trip6Waypoints: Waypoint[] = [
  { lat: 13.0827, lon: 80.2707, transitMin: 0, stopMin: 0 },      // Chennai Plant
  { lat: 13.0700, lon: 80.2200, transitMin: 20, stopMin: 0 },
  { lat: 13.0600, lon: 80.1600, transitMin: 20, stopMin: 0 },
  { lat: 13.0400, lon: 80.1000, transitMin: 20, stopMin: 0 },      // Tambaram
  { lat: 13.0200, lon: 80.0300, transitMin: 20, stopMin: 0 },      // Poonamallee
  { lat: 13.0000, lon: 79.9600, transitMin: 20, stopMin: 0 },
  { lat: 12.9800, lon: 79.8800, transitMin: 20, stopMin: 0 },      // Sriperumbudur
  { lat: 12.9600, lon: 79.8000, transitMin: 20, stopMin: 0 },
  { lat: 12.9500, lon: 79.7200, transitMin: 20, stopMin: 0 },
  { lat: 12.9400, lon: 79.6400, transitMin: 20, stopMin: 0 },
  { lat: 12.9300, lon: 79.5600, transitMin: 20, stopMin: 0 },      // Vellore corridor
  { lat: 12.9200, lon: 79.4800, transitMin: 20, stopMin: 0 },
  { lat: 12.9100, lon: 79.4000, transitMin: 20, stopMin: 0 },
  { lat: 12.9000, lon: 79.3200, transitMin: 20, stopMin: 0 },
  { lat: 12.8950, lon: 79.2400, transitMin: 20, stopMin: 0 },
  { lat: 12.8900, lon: 79.1600, transitMin: 20, stopMin: 0 },
  { lat: 12.8850, lon: 79.0800, transitMin: 20, stopMin: 0 },
  { lat: 12.8800, lon: 79.0000, transitMin: 20, stopMin: 0 },
  { lat: 12.8800, lon: 78.9200, transitMin: 20, stopMin: 0 },      // Krishnagiri

  // ── Should head SW toward Mysore but bears NW toward Bangalore ──
  { lat: 12.8850, lon: 78.8400, transitMin: 20, stopMin: 0 },      // heading W but lat stays
  { lat: 12.8900, lon: 78.7600, transitMin: 20, stopMin: 0 },      // bearing creeps north
  { lat: 12.8950, lon: 78.6800, transitMin: 20, stopMin: 0 },
  { lat: 12.9000, lon: 78.6000, transitMin: 20, stopMin: 0 },
  { lat: 12.9050, lon: 78.5200, transitMin: 20, stopMin: 0 },
  { lat: 12.9100, lon: 78.4400, transitMin: 20, stopMin: 0 },      // clearly Bangalore-bound
  { lat: 12.9150, lon: 78.3600, transitMin: 20, stopMin: 0 },
  { lat: 12.9200, lon: 78.2800, transitMin: 20, stopMin: 0 },
  { lat: 12.9300, lon: 78.2000, transitMin: 20, stopMin: 0 },
  { lat: 12.9400, lon: 78.1200, transitMin: 20, stopMin: 0 },
  { lat: 12.9500, lon: 78.0400, transitMin: 20, stopMin: 0 },
  { lat: 12.9550, lon: 77.9600, transitMin: 20, stopMin: 0 },
  { lat: 12.9600, lon: 77.8800, transitMin: 20, stopMin: 0 },
  { lat: 12.9650, lon: 77.8000, transitMin: 20, stopMin: 0 },      // latest ping — heading to BLR
]

const trip6Start = NOW - 4 * HOUR
const trip6Pings = generatePings('TRIP-006', trip6Start, trip6Waypoints, 10)

const trip6: ActiveTrip = {
  id: 'TRIP-006',
  vehicleNumber: 'KA05LM2345',
  driverName: 'Rajesh Gowda',
  plantId: 'P2',
  plantName: 'Chennai Plant',
  consigneeId: 'C3',
  consigneeName: 'Mysore Dealer',
  originLat: 13.0827,
  originLon: 80.2707,
  destLat: 12.2958,
  destLon: 76.6394,
  startTime: trip6Start,
  expectedArrival: trip6Start + 9 * HOUR,
  currentLat: trip6Pings[trip6Pings.length - 1].lat,
  currentLon: trip6Pings[trip6Pings.length - 1].lon,
  currentSpeed: trip6Pings[trip6Pings.length - 1].speed,
  progressPct: 45,
  materialType: 'Axle Assembly',
  weightTons: 14,
  transporterId: 'T6',
  transporterName: 'Karnataka Transport',
  rawPings: trip6Pings,
  processedPings: [],
  plannedRoute: null,
  stopEvents: [],
  verdict: null,
}

// ═══════════════════════════════════════════════════════════════════════════
// Export
// ═══════════════════════════════════════════════════════════════════════════

export const MOCK_TRIPS: ActiveTrip[] = [trip1, trip2, trip3, trip4, trip5, trip6]
