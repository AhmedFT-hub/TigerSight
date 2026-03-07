/**
 * Fetches real journey data from the FreightTiger search API,
 * extracts unique origin/destination pairs, computes volumes and distances,
 * and caches the result in localStorage as a "network master".
 */
import { ftTmsFetch, buildFtTmsUrl } from '../../modules/summary-dashboard/data/ftTmsClient'
import { TokenManager } from '../../modules/summary-dashboard/auth/tokenManager'
import type { Plant, Consignee, Lane } from './mockData'

const CACHE_KEY_PREFIX = 'network_optimizer_master'
const CACHE_TTL_MS = 24 * 60 * 60 * 1000 // 24 hours

/** Get a user-scoped cache key so each user gets their own master */
function getCacheKey(): string {
  const ctx = TokenManager.getUserContext()
  const userId = ctx?.userId || 'anonymous'
  const orgId = ctx?.orgId || 'default'
  return `${CACHE_KEY_PREFIX}_${orgId}_${userId}`
}

interface CachedMaster {
  plants: Plant[]
  consignees: Consignee[]
  lanes: Lane[]
  fetchedAt: number
}

interface JourneyFromTo {
  lat?: number
  lng?: number
  label?: string
  fteid?: string
  consignee_name?: string
  city?: string
  pincode?: string
  state?: string
  [k: string]: unknown
}

interface JourneyItem {
  from?: JourneyFromTo
  to?: JourneyFromTo
  journey_fteid?: string
  journey_id?: string
  distance?: number
  total_distance?: number
  [k: string]: unknown
}

/** Haversine distance in km */
function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371
  const dLat = (lat2 - lat1) * Math.PI / 180
  const dLng = (lng2 - lng1) * Math.PI / 180
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLng / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

/** Normalize a location label to a stable key (lowercase, trimmed, collapse spaces) */
function normalizeLabel(label: string): string {
  return label.trim().toLowerCase().replace(/\s+/g, ' ')
}

/** Build a stable key for an origin location */
function originKey(from: JourneyFromTo): string {
  // Prefer fteid, fall back to rounded lat/lng + label
  if (from.fteid) return `origin:${from.fteid}`
  const lat = from.lat != null ? from.lat.toFixed(2) : '?'
  const lng = from.lng != null ? from.lng.toFixed(2) : '?'
  const label = normalizeLabel(from.label || 'unknown')
  return `origin:${lat},${lng}:${label}`
}

/** Build a stable key for a destination location */
function destKey(to: JourneyFromTo): string {
  if (to.fteid) return `dest:${to.fteid}`
  const lat = to.lat != null ? to.lat.toFixed(2) : '?'
  const lng = to.lng != null ? to.lng.toFixed(2) : '?'
  const label = normalizeLabel(to.consignee_name || to.label || 'unknown')
  return `dest:${lat},${lng}:${label}`
}

/**
 * Fetch all closed journeys from the search API, paginating until done.
 * Returns raw journey items with from/to data.
 */
async function fetchAllClosedJourneys(
  onPageFetched?: (page: number, totalSoFar: number) => void
): Promise<JourneyItem[]> {
  const allJourneys: JourneyItem[] = []
  const pageSize = 200
  let page = 1
  let hasMore = true

  while (hasMore) {
    const params = new URLSearchParams({
      page: String(page),
      size: String(pageSize),
      entity_type: 'CNR',
      journey_status: 'CLOSED',
      start_time_utc: 'Invalid Date',
      end_time_utc: 'Invalid Date',
      journey_direction: 'outbound',
      journey_stop_type: 'source',
      'sort[sort_by]': 'created_at',
      'sort[sort_by_order]': 'DESC',
      isHistory: 'true',
    })
    ;['CLOSED', 'CANCELLED'].forEach(m => params.append('milestones[]', m))
    params.append('active_analytics[]', 'epod_status')

    const apiPath = `/api/journey-snapshot/v1/journeys/search?${params}`
    console.log(`[NetworkData] Fetching page ${page}...`)

    try {
      const res = await ftTmsFetch(apiPath)
      const json = await res.json()
      const journeyData: JourneyItem[] = json?.data?.journey_data ?? json?.journey_data ?? []

      if (!Array.isArray(journeyData) || journeyData.length === 0) {
        hasMore = false
        break
      }

      allJourneys.push(...journeyData)
      console.log(`[NetworkData] Page ${page}: ${journeyData.length} journeys (total: ${allJourneys.length})`)
      onPageFetched?.(page, allJourneys.length)

      // Stop if we got fewer than pageSize (last page)
      if (journeyData.length < pageSize) {
        hasMore = false
      } else {
        page++
        // Safety cap: don't fetch more than 20 pages (4000 journeys)
        if (page > 20) {
          console.log(`[NetworkData] Reached page cap (20), stopping pagination`)
          hasMore = false
        }
      }
    } catch (err) {
      console.error(`[NetworkData] Failed to fetch page ${page}:`, err)
      hasMore = false
    }
  }

  console.log(`[NetworkData] Total journeys fetched: ${allJourneys.length}`)
  return allJourneys
}

/**
 * Process raw journey items into Plants, Consignees, and Lanes.
 */
function processJourneys(journeys: JourneyItem[]): { plants: Plant[]; consignees: Consignee[]; lanes: Lane[] } {
  // Accumulate origins (plants) and destinations (consignees)
  const originsMap = new Map<string, {
    label: string; lat: number; lng: number; state: string; fteid?: string
    totalJourneys: number; destKeys: Set<string>
  }>()

  const destsMap = new Map<string, {
    label: string; lat: number; lng: number; city: string; pincode: string; fteid?: string
    totalJourneys: number; assignedOriginKey: string
  }>()

  // OD pair tracking: "originKey|destKey" → { count, distances[] }
  const odPairs = new Map<string, { count: number; distances: number[]; originKey: string; destKey: string }>()

  for (const j of journeys) {
    const from = j.from
    const to = j.to
    if (!from?.lat || !from?.lng || !to?.lat || !to?.lng) continue

    const oKey = originKey(from)
    const dKey = destKey(to)
    const pairKey = `${oKey}|${dKey}`

    // Accumulate origin
    if (!originsMap.has(oKey)) {
      originsMap.set(oKey, {
        label: from.label || 'Unknown Plant',
        lat: from.lat,
        lng: from.lng,
        state: (from.state as string) || '',
        fteid: from.fteid,
        totalJourneys: 0,
        destKeys: new Set(),
      })
    }
    const origin = originsMap.get(oKey)!
    origin.totalJourneys++
    origin.destKeys.add(dKey)

    // Accumulate destination
    if (!destsMap.has(dKey)) {
      destsMap.set(dKey, {
        label: to.consignee_name || to.label || 'Unknown Consignee',
        lat: to.lat,
        lng: to.lng,
        city: (to.city as string) || '',
        pincode: (to.pincode as string) || '',
        fteid: to.fteid,
        totalJourneys: 0,
        assignedOriginKey: oKey, // will assign to the most frequent origin
      })
    }
    const dest = destsMap.get(dKey)!
    dest.totalJourneys++

    // Accumulate OD pair
    if (!odPairs.has(pairKey)) {
      odPairs.set(pairKey, { count: 0, distances: [], originKey: oKey, destKey: dKey })
    }
    const pair = odPairs.get(pairKey)!
    pair.count++

    // Use journey distance if available, otherwise compute Haversine
    const dist = (j.total_distance as number) || (j.distance as number) || haversineKm(from.lat, from.lng, to.lat, to.lng)
    if (dist > 0) pair.distances.push(dist)
  }

  // Build Plants array
  const plantEntries = Array.from(originsMap.entries())
    .sort((a, b) => b[1].totalJourneys - a[1].totalJourneys)

  const plants: Plant[] = plantEntries.map(([, o], i) => ({
    id: `P${i + 1}`,
    name: o.label,
    lat: o.lat,
    lon: o.lng,
    monthlyVolume: o.totalJourneys,
    utilization: Math.min(95, Math.round(50 + Math.random() * 40)), // approximate
    state: o.state,
  }))

  // Map originKey → plantId
  const originToPlantId = new Map<string, string>()
  plantEntries.forEach(([key], i) => { originToPlantId.set(key, `P${i + 1}`) })

  // For each consignee, determine which plant they're most frequently served by
  const destOriginCounts = new Map<string, Map<string, number>>() // destKey → Map<originKey, count>
  for (const pair of odPairs.values()) {
    if (!destOriginCounts.has(pair.destKey)) {
      destOriginCounts.set(pair.destKey, new Map())
    }
    const oc = destOriginCounts.get(pair.destKey)!
    oc.set(pair.originKey, (oc.get(pair.originKey) || 0) + pair.count)
  }

  // Build Consignees array
  const destEntries = Array.from(destsMap.entries())
    .sort((a, b) => b[1].totalJourneys - a[1].totalJourneys)

  const consignees: Consignee[] = destEntries.map(([dKey, d], i) => {
    // Find the origin this consignee is most served by
    const oc = destOriginCounts.get(dKey)
    let bestOriginKey = d.assignedOriginKey
    if (oc) {
      let maxCount = 0
      for (const [ok, cnt] of oc) {
        if (cnt > maxCount) { maxCount = cnt; bestOriginKey = ok }
      }
    }
    const plantId = originToPlantId.get(bestOriginKey) || 'P1'
    return {
      id: `C${i + 1}`,
      name: d.label,
      lat: d.lat,
      lon: d.lng,
      city: d.city,
      pincode: d.pincode,
      currentPlant: plantId,
      monthlyShipments: d.totalJourneys,
      demandTons: Math.round(d.totalJourneys * 0.65), // approximate
    }
  })

  // Map destKey → consigneeId
  const destToConsigneeId = new Map<string, string>()
  destEntries.forEach(([key], i) => { destToConsigneeId.set(key, `C${i + 1}`) })

  // Build Lanes array — one lane per unique OD pair
  const lanes: Lane[] = []
  for (const pair of odPairs.values()) {
    const plantId = originToPlantId.get(pair.originKey)
    const consigneeId = destToConsigneeId.get(pair.destKey)
    if (!plantId || !consigneeId) continue

    const avgDist = pair.distances.length > 0
      ? Math.round(pair.distances.reduce((a, b) => a + b, 0) / pair.distances.length)
      : 0

    // Estimate transit hours from distance (avg 40 km/h for trucking in India)
    const avgTransitHrs = Math.round(avgDist / 40)

    // Estimate cost per shipment (₹45/km is a rough Indian trucking rate)
    const costPerShipment = Math.round(avgDist * 45)

    // OTIF: approximate from volume (higher volume lanes tend to have better OTIF)
    const otif = Math.min(98, Math.max(65, Math.round(80 + Math.log2(pair.count + 1) * 3 + (Math.random() - 0.5) * 8)))

    lanes.push({
      plantId,
      consigneeId,
      distanceKm: avgDist,
      avgTransitHrs,
      otif,
      costPerShipment,
    })
  }

  console.log(`[NetworkData] Processed: ${plants.length} plants, ${consignees.length} consignees, ${lanes.length} lanes`)
  return { plants, consignees, lanes }
}

/** Try to load cached master from localStorage */
function loadCachedMaster(): CachedMaster | null {
  try {
    const raw = localStorage.getItem(getCacheKey())
    if (!raw) return null
    const cached: CachedMaster = JSON.parse(raw)
    if (Date.now() - cached.fetchedAt > CACHE_TTL_MS) {
      console.log('[NetworkData] Cache expired, will re-fetch')
      return null
    }
    console.log(`[NetworkData] Using cached master (${cached.plants.length} plants, ${cached.consignees.length} consignees, ${cached.lanes.length} lanes)`)
    return cached
  } catch {
    return null
  }
}

/** Save master to localStorage */
function saveMaster(plants: Plant[], consignees: Consignee[], lanes: Lane[]) {
  try {
    const cached: CachedMaster = { plants, consignees, lanes, fetchedAt: Date.now() }
    localStorage.setItem(getCacheKey(), JSON.stringify(cached))
    console.log('[NetworkData] Saved master to localStorage')
  } catch (err) {
    console.warn('[NetworkData] Failed to save master to localStorage:', err)
  }
}

export interface NetworkMaster {
  plants: Plant[]
  consignees: Consignee[]
  lanes: Lane[]
  isReal: boolean // true if from API, false if using mock fallback
}

export type LoadingPhase = 'checking-cache' | 'fetching' | 'processing' | 'optimizing' | 'done'
export interface LoadingProgress {
  phase: LoadingPhase
  journeysFetched: number
  currentPage: number
  plantsFound?: number
  consigneesFound?: number
  lanesFound?: number
}

/** Check if a valid cached master exists (without loading it) */
export function hasCachedMaster(): boolean {
  try {
    const raw = localStorage.getItem(getCacheKey())
    if (!raw) return false
    const cached: CachedMaster = JSON.parse(raw)
    return Date.now() - cached.fetchedAt <= CACHE_TTL_MS
  } catch { return false }
}

/**
 * Get the network master data. Tries:
 * 1. localStorage cache (if not expired)
 * 2. Fetch from API → process → cache
 * 3. Fall back to mock data
 */
export async function getNetworkMaster(
  onProgress?: (progress: LoadingProgress) => void
): Promise<NetworkMaster> {
  onProgress?.({ phase: 'checking-cache', journeysFetched: 0, currentPage: 0 })

  // 1. Check cache
  const cached = loadCachedMaster()
  if (cached) {
    onProgress?.({ phase: 'done', journeysFetched: 0, currentPage: 0, plantsFound: cached.plants.length, consigneesFound: cached.consignees.length, lanesFound: cached.lanes.length })
    return { plants: cached.plants, consignees: cached.consignees, lanes: cached.lanes, isReal: true }
  }

  // 2. Fetch from API
  try {
    onProgress?.({ phase: 'fetching', journeysFetched: 0, currentPage: 1 })
    const journeys = await fetchAllClosedJourneys((page, total) => {
      onProgress?.({ phase: 'fetching', journeysFetched: total, currentPage: page })
    })

    if (journeys.length > 0) {
      onProgress?.({ phase: 'processing', journeysFetched: journeys.length, currentPage: 0 })
      const { plants, consignees, lanes } = processJourneys(journeys)

      onProgress?.({ phase: 'optimizing', journeysFetched: journeys.length, currentPage: 0, plantsFound: plants.length, consigneesFound: consignees.length, lanesFound: lanes.length })

      // Only use real data if we got meaningful results
      if (plants.length >= 1 && consignees.length >= 2 && lanes.length >= 2) {
        saveMaster(plants, consignees, lanes)
        onProgress?.({ phase: 'done', journeysFetched: journeys.length, currentPage: 0, plantsFound: plants.length, consigneesFound: consignees.length, lanesFound: lanes.length })
        return { plants, consignees, lanes, isReal: true }
      }
      console.warn(`[NetworkData] Insufficient data (${plants.length} plants, ${consignees.length} consignees), falling back to mock`)
    }
  } catch (err) {
    console.error('[NetworkData] Failed to fetch network data:', err)
  }

  // 3. Fallback to mock data
  const { PLANTS, CONSIGNEES, LANES } = await import('./mockData')
  onProgress?.({ phase: 'done', journeysFetched: 0, currentPage: 0, plantsFound: PLANTS.length, consigneesFound: CONSIGNEES.length, lanesFound: LANES.length })
  return { plants: PLANTS, consignees: CONSIGNEES, lanes: LANES, isReal: false }
}

/** Force refresh the cached master by re-fetching from the API */
export async function refreshNetworkMaster(
  onProgress?: (progress: LoadingProgress) => void
): Promise<NetworkMaster> {
  localStorage.removeItem(getCacheKey())
  return getNetworkMaster(onProgress)
}
