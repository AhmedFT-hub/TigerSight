import type { RawPing, ProcessedPing } from './types'

// ── OSRM configuration ─────────────────────────────────────────────────
const OSRM_BASE = 'https://router.project-osrm.org'

// ── Kalman filter state ─────────────────────────────────────────────────
interface KalmanState {
  estimate: number
  variance: number
}

// ── Public API ──────────────────────────────────────────────────────────

export async function preprocessPings(rawPings: RawPing[]): Promise<ProcessedPing[]> {
  if (rawPings.length === 0) return []

  // Step 1: Sort by timestamp
  const sorted = [...rawPings].sort((a, b) => a.timestamp - b.timestamp)

  // Step 2: Remove duplicate timestamps
  const deduped = removeDuplicateTimestamps(sorted)

  // Step 3: Remove pings with accuracy > 100m (unreliable)
  const reliable = deduped.filter((p) => p.accuracy <= 100)

  // Step 4: Apply Kalman filter to smooth lat/lon noise
  const smoothed = kalmanFilter(reliable)

  // Step 5: Fill gaps — if gap between pings > 30min, interpolate
  const filled = fillGaps(smoothed, 30)

  // Step 6: Compute heading for pings where heading = -1
  const withHeadings = computeHeadings(filled)

  // Step 7: Compute smoothed speed using rolling 3-ping window
  const withSpeed = smoothSpeeds(withHeadings)

  // Step 8 & 9: OSRM map matching — snap to roads
  const snapped = await osrmMapMatch(withSpeed)

  // Step 10: Compute cumulative distance along matched path
  const processed: ProcessedPing[] = []
  let cumulativeDm = 0

  for (let i = 0; i < withSpeed.length; i++) {
    const p = withSpeed[i]
    const snap = snapped[i]

    if (i > 0) {
      cumulativeDm += haversineKm(
        snapped[i - 1].snappedLat, snapped[i - 1].snappedLon,
        snap.snappedLat, snap.snappedLon,
      ) * 1000
    }

    processed.push({
      tripId: p.tripId,
      timestamp: p.timestamp,
      lat: p.lat,
      lon: p.lon,
      snappedLat: snap.snappedLat,
      snappedLon: snap.snappedLon,
      speed: p.speed,
      heading: p.heading,
      distanceFromPlanned: 0,  // filled later by route baseline
      insideCorridor: true,    // filled later by route baseline
      cumulativeDm,
    })
  }

  return processed
}

// ── Helpers ─────────────────────────────────────────────────────────────

function removeDuplicateTimestamps(pings: RawPing[]): RawPing[] {
  const seen = new Set<number>()
  return pings.filter((p) => {
    if (seen.has(p.timestamp)) return false
    seen.add(p.timestamp)
    return true
  })
}

function kalmanFilter(pings: RawPing[]): RawPing[] {
  if (pings.length === 0) return []

  const Q = 0.00001 // process noise variance for GPS
  const result: RawPing[] = []

  let latState: KalmanState = {
    estimate: pings[0].lat,
    variance: pings[0].accuracy * 0.00001,
  }
  let lonState: KalmanState = {
    estimate: pings[0].lon,
    variance: pings[0].accuracy * 0.00001,
  }

  for (const p of pings) {
    // Measurement noise based on accuracy field
    const R = p.accuracy * 0.00001

    // Predict
    latState.variance += Q
    lonState.variance += Q

    // Update
    const latK = latState.variance / (latState.variance + R)
    const lonK = lonState.variance / (lonState.variance + R)

    latState.estimate += latK * (p.lat - latState.estimate)
    lonState.estimate += lonK * (p.lon - lonState.estimate)
    latState.variance *= (1 - latK)
    lonState.variance *= (1 - lonK)

    result.push({
      ...p,
      lat: latState.estimate,
      lon: lonState.estimate,
    })
  }

  return result
}

function fillGaps(pings: RawPing[], maxGapMinutes: number): RawPing[] {
  if (pings.length < 2) return pings

  const maxGapMs = maxGapMinutes * 60 * 1000
  const INTERVAL_MS = 10 * 60 * 1000 // 10-minute intervals for fills
  const result: RawPing[] = [pings[0]]

  for (let i = 1; i < pings.length; i++) {
    const gap = pings[i].timestamp - pings[i - 1].timestamp

    if (gap > maxGapMs) {
      const prev = pings[i - 1]
      const bearing = prev.heading >= 0 ? prev.heading : computeBearing(prev.lat, prev.lon, pings[i].lat, pings[i].lon)
      const speed = prev.speed >= 0 ? prev.speed : 40 // default 40 km/h

      let t = prev.timestamp + INTERVAL_MS
      while (t < pings[i].timestamp) {
        const elapsedHrs = (t - prev.timestamp) / 3600000
        const distKm = speed * elapsedHrs
        const dLat = (distKm / 111.32) * Math.cos(bearing * Math.PI / 180)
        const dLon = (distKm / (111.32 * Math.cos(prev.lat * Math.PI / 180))) * Math.sin(bearing * Math.PI / 180)

        result.push({
          tripId: prev.tripId,
          timestamp: t,
          lat: prev.lat + dLat,
          lon: prev.lon + dLon,
          speed,
          heading: bearing,
          accuracy: 50, // estimated accuracy
          source: 'estimated',
        })
        t += INTERVAL_MS
      }
    }

    result.push(pings[i])
  }

  return result
}

function computeHeadings(pings: RawPing[]): RawPing[] {
  return pings.map((p, i) => {
    if (p.heading >= 0) return p
    if (i === pings.length - 1) {
      // Last ping — use previous ping's bearing
      return i > 0
        ? { ...p, heading: computeBearing(pings[i - 1].lat, pings[i - 1].lon, p.lat, p.lon) }
        : { ...p, heading: 0 }
    }
    return {
      ...p,
      heading: computeBearing(p.lat, p.lon, pings[i + 1].lat, pings[i + 1].lon),
    }
  })
}

function smoothSpeeds(pings: RawPing[]): RawPing[] {
  if (pings.length < 3) return pings

  return pings.map((p, i) => {
    if (p.speed < 0) {
      // Compute from distance/time to next ping
      if (i < pings.length - 1) {
        const distKm = haversineKm(p.lat, p.lon, pings[i + 1].lat, pings[i + 1].lon)
        const hrs = (pings[i + 1].timestamp - p.timestamp) / 3600000
        return { ...p, speed: hrs > 0 ? distKm / hrs : 0 }
      }
      return { ...p, speed: 0 }
    }

    // Rolling 3-ping average for available speeds
    const start = Math.max(0, i - 1)
    const end = Math.min(pings.length - 1, i + 1)
    let sum = 0
    let count = 0
    for (let j = start; j <= end; j++) {
      if (pings[j].speed >= 0) {
        sum += pings[j].speed
        count++
      }
    }
    return { ...p, speed: count > 0 ? sum / count : p.speed }
  })
}

async function osrmMapMatch(pings: RawPing[]): Promise<{ snappedLat: number; snappedLon: number }[]> {
  if (pings.length === 0) return []

  const CHUNK_SIZE = 100
  const results: { snappedLat: number; snappedLon: number }[] = []

  for (let start = 0; start < pings.length; start += CHUNK_SIZE) {
    const chunk = pings.slice(start, start + CHUNK_SIZE)
    const coords = chunk.map((p) => `${p.lon},${p.lat}`).join(';')
    const timestamps = chunk.map((p) => Math.floor(p.timestamp / 1000)).join(';')
    const radiuses = chunk.map((p) => Math.min(p.accuracy, 50)).join(';')

    const url = `${OSRM_BASE}/match/v1/driving/${coords}?timestamps=${timestamps}&radiuses=${radiuses}&geometries=geojson&overview=full`

    try {
      const resp = await fetch(url)
      const data = await resp.json()

      if (data.code === 'Ok' && data.matchings?.length > 0) {
        // Extract tracepoints (one per input point, may be null for unmatched)
        const tracepoints = data.tracepoints || []
        for (let i = 0; i < chunk.length; i++) {
          const tp = tracepoints[i]
          if (tp && tp.location) {
            results.push({ snappedLat: tp.location[1], snappedLon: tp.location[0] })
          } else {
            // Fallback to raw position if OSRM couldn't match
            results.push({ snappedLat: chunk[i].lat, snappedLon: chunk[i].lon })
          }
        }
      } else {
        // NoMatch — fall back to raw positions
        console.warn('[pingPreprocessor] OSRM match failed for chunk, using raw positions')
        for (const p of chunk) {
          results.push({ snappedLat: p.lat, snappedLon: p.lon })
        }
      }
    } catch (err) {
      console.error('[pingPreprocessor] OSRM match error:', err)
      for (const p of chunk) {
        results.push({ snappedLat: p.lat, snappedLon: p.lon })
      }
    }
  }

  return results
}

// ── Geo utilities ───────────────────────────────────────────────────────

export function computeBearing(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = Math.PI / 180
  const dLon = (lon2 - lon1) * toRad
  const y = Math.sin(dLon) * Math.cos(lat2 * toRad)
  const x =
    Math.cos(lat1 * toRad) * Math.sin(lat2 * toRad) -
    Math.sin(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.cos(dLon)
  let brng = Math.atan2(y, x) * (180 / Math.PI)
  return (brng + 360) % 360
}

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = Math.PI / 180
  const R = 6371 // Earth radius in km
  const dLat = (lat2 - lat1) * toRad
  const dLon = (lon2 - lon1) * toRad
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLon / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}
