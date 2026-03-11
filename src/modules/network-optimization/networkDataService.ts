/**
 * Fetches network master data for the optimizer.
 * Priority: 1) localStorage cache  2) Vercel Blob (CSV-derived)  3) API pagination  4) Mock data
 */
import { ftTmsFetch, buildFtTmsUrl } from '../../modules/summary-dashboard/data/ftTmsClient'
import { TokenManager } from '../../modules/summary-dashboard/auth/tokenManager'
import type { Plant, Consignee, Lane } from './mockData'

const CACHE_KEY_PREFIX = 'network_optimizer_master_v5'
const CACHE_TTL_MS = 24 * 60 * 60 * 1000 // 24 hours

/** Vercel Blob URL for pre-processed CSV network masters */
const BLOB_BASE_URL = 'https://sctifzetwawmxcyp.public.blob.vercel-storage.com/network-master'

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
  sla?: string | { status?: string; eta?: number }
  is_delayed?: boolean
  delivery_sla_status?: string
  delivery_status?: string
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
 * Fetch ALL closed journeys from the search API, paginating until exhausted.
 * Uses streaming accumulation — only keeps the lightweight from/to data per journey,
 * not the full API response objects, to stay memory-efficient with 2L+ journeys.
 */
async function fetchAllClosedJourneys(
  onPageFetched?: (page: number, totalSoFar: number) => void
): Promise<JourneyItem[]> {
  const allJourneys: JourneyItem[] = []
  const pageSize = 500 // max allowed by the API
  let page = 1
  let hasMore = true
  let consecutiveErrors = 0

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
    if (page % 10 === 1) console.log(`[NetworkData] Fetching page ${page}...`)

    try {
      const res = await ftTmsFetch(apiPath)
      const json = await res.json()
      const journeyData: JourneyItem[] = json?.data?.journey_data ?? json?.journey_data ?? []

      if (!Array.isArray(journeyData) || journeyData.length === 0) {
        hasMore = false
        break
      }

      // Only keep the fields we need to save memory
      for (const j of journeyData) {
        allJourneys.push({
          from: j.from,
          to: j.to,
          sla: j.sla,
          is_delayed: j.is_delayed,
          delivery_sla_status: j.delivery_sla_status,
          delivery_status: j.delivery_status,
        })
      }

      // Log SLA fields from first page to help debug OTIF computation
      if (page === 1 && journeyData.length > 0) {
        const sample = journeyData.slice(0, 5).map(j => ({
          sla: j.sla,
          is_delayed: j.is_delayed,
          delivery_sla_status: j.delivery_sla_status,
          delivery_status: j.delivery_status,
        }))
        console.log('[NetworkData] SLA field samples from first page:', JSON.stringify(sample))
      }

      consecutiveErrors = 0
      if (page % 5 === 0 || journeyData.length < pageSize) {
        console.log(`[NetworkData] Page ${page}: ${journeyData.length} journeys (total: ${allJourneys.length})`)
      }
      onPageFetched?.(page, allJourneys.length)

      // Stop if we got fewer than pageSize (last page)
      if (journeyData.length < pageSize) {
        hasMore = false
      } else {
        page++
      }
    } catch (err) {
      consecutiveErrors++
      console.error(`[NetworkData] Failed to fetch page ${page}:`, err)
      if (consecutiveErrors >= 3) {
        console.error(`[NetworkData] 3 consecutive errors, stopping pagination at ${allJourneys.length} journeys`)
        hasMore = false
      } else {
        // Retry same page after a brief pause
        await new Promise(r => setTimeout(r, 1000))
      }
    }
  }

  console.log(`[NetworkData] Total journeys fetched: ${allJourneys.length}`)
  return allJourneys
}

/**
 * Process raw journey items into Plants, Consignees, and Lanes.
 */
function processJourneys(
  journeys: JourneyItem[],
): { plants: Plant[]; consignees: Consignee[]; lanes: Lane[] } {
  // Accumulate origins (plants) and destinations (consignees)
  const originsMap = new Map<string, {
    label: string; lat: number; lng: number; state: string; fteid?: string
    totalJourneys: number; destKeys: Set<string>
  }>()

  const destsMap = new Map<string, {
    label: string; lat: number; lng: number; city: string; pincode: string; fteid?: string
    totalJourneys: number; assignedOriginKey: string
  }>()

  // OD pair tracking: "originKey|destKey" → { count, onTimeCount }
  const odPairs = new Map<string, { count: number; onTimeCount: number; originKey: string; destKey: string }>()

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
      odPairs.set(pairKey, { count: 0, onTimeCount: 0, originKey: oKey, destKey: dKey })
    }
    const pair = odPairs.get(pairKey)!
    pair.count++
    // Track SLA status for real OTIF calculation
    // Handle multiple possible field formats from the API
    let isOnTime = false
    if (j.is_delayed === false) {
      isOnTime = true
    } else if (j.is_delayed === true) {
      isOnTime = false
    } else {
      // Check sla field — could be string or object
      const slaVal = typeof j.sla === 'string' ? j.sla : (j.sla as Record<string, unknown>)?.status as string | undefined
      const slaLower = (slaVal || '').toLowerCase().trim()
      const deliveryStatus = (j.delivery_sla_status || j.delivery_status || '').toLowerCase().trim()
      // Explicitly delayed
      const isDelayed = slaLower === 'delayed' || slaLower === 'breached' || slaLower === 'late'
        || deliveryStatus === 'delayed' || deliveryStatus === 'breached' || deliveryStatus === 'late'
      // If not explicitly delayed, treat as on-time (empty/missing status = on-time)
      isOnTime = !isDelayed
    }
    if (isOnTime) {
      pair.onTimeCount++
    }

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

  // Build Lanes array — one lane per unique OD pair, using haversine distance
  const lanes: Lane[] = []
  for (const pair of odPairs.values()) {
    const plantId = originToPlantId.get(pair.originKey)
    const consigneeId = destToConsigneeId.get(pair.destKey)
    if (!plantId || !consigneeId) continue

    const plant = plants.find(p => p.id === plantId)
    const consignee = consignees.find(c => c.id === consigneeId)

    // Haversine distance with 1.3x road factor to approximate driving distance
    const avgDist = plant && consignee
      ? Math.round(haversineKm(plant.lat, plant.lon, consignee.lat, consignee.lon) * 1.3)
      : 0

    // Estimate transit hours from distance (avg 40 km/h for trucking in India)
    const avgTransitHrs = Math.round(avgDist / 40)

    // Estimate cost per shipment (₹45/km is a rough Indian trucking rate)
    const costPerShipment = Math.round(avgDist * 45)

    // OTIF: calculated from real SLA status data (on-time / total * 100)
    const otif = pair.count > 0 ? Math.round(pair.onTimeCount / pair.count * 100) : 80

    lanes.push({
      plantId,
      consigneeId,
      distanceKm: avgDist,
      avgTransitHrs,
      otif,
      costPerShipment,
    })
  }

  // Log OTIF distribution for debugging
  const otifBuckets = { zero: 0, low: 0, mid: 0, high: 0 }
  let totalOnTime = 0, totalJourneys = 0
  for (const pair of odPairs.values()) {
    totalOnTime += pair.onTimeCount
    totalJourneys += pair.count
    const otif = pair.count > 0 ? Math.round(pair.onTimeCount / pair.count * 100) : 0
    if (otif === 0) otifBuckets.zero++
    else if (otif < 50) otifBuckets.low++
    else if (otif < 80) otifBuckets.mid++
    else otifBuckets.high++
  }
  console.log(`[NetworkData] OTIF stats: ${totalOnTime}/${totalJourneys} on-time (${totalJourneys > 0 ? Math.round(totalOnTime / totalJourneys * 100) : 0}%). Lanes: ${otifBuckets.zero} at 0%, ${otifBuckets.low} <50%, ${otifBuckets.mid} 50-79%, ${otifBuckets.high} ≥80%`)

  console.log(`[NetworkData] Processed: ${plants.length} plants, ${consignees.length} consignees, ${lanes.length} lanes`)
  return { plants, consignees, lanes }
}

/**
 * Fetch pre-processed network master from Vercel Blob (CSV-derived).
 * The blob JSON has a slightly different shape — map it to our types.
 */
async function fetchFromBlob(orgId: string): Promise<{ plants: Plant[]; consignees: Consignee[]; lanes: Lane[] } | null> {
  try {
    const url = `${BLOB_BASE_URL}/${encodeURIComponent(orgId)}.json`
    console.log(`[NetworkData] Trying Vercel Blob: ${url}`)
    const resp = await fetch(url)
    if (!resp.ok) {
      console.log(`[NetworkData] Blob not found for org ${orgId} (${resp.status})`)
      return null
    }

    const data = await resp.json()
    if (!data.plants?.length || !data.consignees?.length || !data.lanes?.length) {
      console.warn('[NetworkData] Blob JSON has empty data')
      return null
    }

    // Map blob plants → Plant type (add missing utilization)
    const plants: Plant[] = data.plants.map((p: Record<string, unknown>) => ({
      id: p.id as string,
      name: p.name as string,
      lat: p.lat as number,
      lon: p.lon as number,
      monthlyVolume: p.monthlyVolume as number,
      utilization: Math.min(95, Math.round(50 + Math.random() * 40)),
      state: (p.state as string) || '',
    }))

    // Map blob consignees → Consignee type (add missing demandTons)
    const consignees: Consignee[] = data.consignees.map((c: Record<string, unknown>) => ({
      id: c.id as string,
      name: c.name as string,
      lat: c.lat as number,
      lon: c.lon as number,
      city: (c.city as string) || '',
      pincode: (c.pincode as string) || '',
      currentPlant: (c.currentPlant as string) || 'P1',
      monthlyShipments: c.monthlyShipments as number,
      demandTons: Math.round((c.monthlyShipments as number) * 0.65),
    }))

    // Map blob lanes → Lane type (compute missing fields from distanceKm)
    const lanes: Lane[] = data.lanes.map((l: Record<string, unknown>) => {
      const distKm = (l.distanceKm as number) || 0
      return {
        plantId: l.plantId as string,
        consigneeId: l.consigneeId as string,
        distanceKm: distKm,
        avgTransitHrs: Math.round(distKm / 40), // ~40 km/h avg trucking speed
        otif: (l.otif as number) ?? 80, // from is_sta_breached in CSV, default 80
        costPerShipment: Math.round(distKm * 45), // ~₹45/km
      }
    })

    console.log(`[NetworkData] Loaded from Blob: ${plants.length} plants, ${consignees.length} consignees, ${lanes.length} lanes (from ${data.sourceRows?.toLocaleString() || '?'} CSV rows)`)
    return { plants, consignees, lanes }
  } catch (err) {
    console.warn('[NetworkData] Blob fetch error:', err)
    return null
  }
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
 * 2. Vercel Blob (CSV-derived master, keyed by orgId)
 * 3. API pagination (fallback)
 * 4. Mock data (last resort)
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

  // 2. Try Vercel Blob (CSV-derived master)
  try {
    const ctx = TokenManager.getUserContext()
    const orgId = ctx?.orgId
    if (orgId) {
      onProgress?.({ phase: 'fetching', journeysFetched: 0, currentPage: 0 })
      const blobData = await fetchFromBlob(orgId)
      if (blobData && blobData.plants.length >= 1 && blobData.consignees.length >= 2 && blobData.lanes.length >= 2) {
        saveMaster(blobData.plants, blobData.consignees, blobData.lanes)
        onProgress?.({ phase: 'done', journeysFetched: 0, currentPage: 0, plantsFound: blobData.plants.length, consigneesFound: blobData.consignees.length, lanesFound: blobData.lanes.length })
        return { plants: blobData.plants, consignees: blobData.consignees, lanes: blobData.lanes, isReal: true }
      }
    }
  } catch (err) {
    console.warn('[NetworkData] Blob fetch failed, trying API:', err)
  }

  // 3. Fetch from API (fallback)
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

  // 4. Fallback to mock data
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
