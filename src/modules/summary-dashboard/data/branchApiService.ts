import { buildFtTmsUrl, ftTmsFetch } from './ftTmsClient'
import { getCompanyInfo } from './companyApiService'
import { getCoordinatesFromPlaceAPI } from './placeApiService'
import { clampLngLatToIndia } from './networkData'
import { apiCache, persistentCache, CacheTTL } from './apiCache'

/** Place on branch: city lat/lng, or place fteid for Place API lookup */
export interface BranchPlace {
  /** Top-level coords (legacy) */
  latitude?: number
  longitude?: number
  /** Place FTEID for Place API when city coords missing */
  fteid?: string
  /** City object has lat/lng in API response */
  city?: { lat?: number; lng?: number } | null
  /** Legacy place_id for Place API */
  place_id?: string
  [key: string]: unknown
}

/** Branch shape that may include place (and company) for coordinate resolution */
export interface BranchWithPlace {
  fteid: string
  name: string
  short_code?: string | null
  branch_code?: string
  status?: string
  place?: BranchPlace | null
  company?: { name?: string } | null
  [key: string]: unknown
}

export interface BranchOption {
  value: string
  label: string
}

export interface BranchApiResponse {
  success: boolean
  data: Array<{
    fteid: string
    name: string
    branch_code: string
    status: string
    created_at: number
    updated_at: number
  }>
}

export interface BranchChildApiResponse {
  success: boolean
  data: Array<{
    fteid: string
    name: string
    short_code?: string | null
    old_branch_id?: number | null
  }>
}

const MOCK_BRANCHES: BranchOption[] = [
  { value: '', label: 'All Branches' },
  { value: 'BRN-001', label: 'Main Branch, Mumbai' },
  { value: 'BRN-002', label: 'Delhi Branch' },
  { value: 'BRN-003', label: 'Bangalore Branch' },
  { value: 'BRN-004', label: 'Chennai Branch' },
]

const PAGE_SIZE = 100

/** Clear the branch network cache (e.g. after logout or manual refresh). */
export function clearBranchNetworkCache(): void {
  // Handled by persistentCache.clearAll() on logout
}

/** Build EQS branch list URL with filter and pagination */
function buildBranchListUrl(companyFteid: string, page: number, size: number): string {
  const baseUrl = buildFtTmsUrl('/api/eqs/v1/branch')
  const filterStr = JSON.stringify({ company: { fteid: companyFteid } })
  const params = new URLSearchParams({
    filter: filterStr,
    page: String(page),
    size: String(size),
    sort: 'created_at', // oldest first (first created)
  })
  return `${baseUrl}?${params}`
}

/**
 * Fetch branches from the API for the current user's company.
 * Cached with 5min TTL + in-flight dedup to prevent duplicate calls on mount.
 */
export const fetchBranchChildren = async (query: string = ''): Promise<BranchOption[]> => {
  const cacheKey = `branch:children:${query}`
  // Use persistent cache for default (empty) query, memory cache for search queries
  const cache = query === '' ? persistentCache : apiCache
  const ttl = query === '' ? CacheTTL.MASTER_BRANCHES : CacheTTL.BRANCH_DATA
  return cache.dedup<BranchOption[]>(cacheKey, ttl, async () => {
    const childUrl = buildFtTmsUrl('/api/eqs/v1/company/get_child')
    const childParams = new URLSearchParams({
      page: '1',
      size: '300',
      q: query
    })
    const childResponse = await ftTmsFetch(`${childUrl}?${childParams}`)
    const childResult: BranchChildApiResponse = await childResponse.json()

    if (childResult.success && childResult.data && childResult.data.length > 0) {
      return childResult.data.map(branch => ({
        value: branch.fteid,
        label: branch.name
      }))
    }

    return []
  })
}

export const fetchBranches = async (): Promise<BranchOption[]> => {
  try {
    // Prefer EQS child branches (desk-token) for complete branch list
    const childBranches = await fetchBranchChildren()
    if (childBranches.length > 0) {
      return childBranches
    }

    // Fallback to filter-based branch listing (paginated)
    const companyInfo = await getCompanyInfo()
    if (!companyInfo) {
      console.warn('No company info available, using mock data')
      return MOCK_BRANCHES
    }

    const allBranches: BranchOption[] = []
    let page = 1
    let hasMore = true
    while (hasMore) {
      const url = buildBranchListUrl(companyInfo.fteid, page, PAGE_SIZE)
      const response = await ftTmsFetch(url)
      const result: BranchApiResponse = await response.json()

      if (!result.success || !result.data) break
      const active = result.data
        .filter(branch => branch.status === 'active' || branch.status === 'ACTIVE')
        .map(branch => ({ value: branch.fteid, label: branch.name }))
      allBranches.push(...active)
      hasMore = result.data.length >= PAGE_SIZE
      page += 1
    }

    if (allBranches.length > 0) {
      return [{ value: '', label: 'All Branches' }, ...allBranches]
    }

    console.warn('API returned empty branch data, using mock data')
    return MOCK_BRANCHES
  } catch (error) {
    console.error('Error fetching branches:', error)
    return MOCK_BRANCHES
  }
}

/** Branch with coordinates for network map */
export interface BranchForNetwork {
  id: string
  name: string
  longitude: number
  latitude: number
  fteid: string
  /** Place FTEID (PLC-xxx) from the branch's place object — used for inbound journey queries */
  placeFteid?: string
  /** For tooltip: "Location: Exact" | "Location: Derived from Place" */
  metadata?: {
    shortCode?: string | null
    companyName?: string | null
    coordinateSource: 'direct' | 'place_api'
  }
}

/** Known coordinates for common branches (fallback when place API has no coords) */
const BRANCH_COORDS: Record<string, [number, number]> = {
  'BRN-001': [72.8777, 19.076],   // Mumbai
  'BRN-002': [77.209, 28.6139],   // Delhi
  'BRN-003': [77.5946, 12.9716],  // Bangalore
  'BRN-004': [80.2707, 13.0827],   // Chennai
}

/**
 * Resolve branch coordinates from place (API response shape).
 * 1. place.city.lat / place.city.lng → use directly (source: 'direct').
 * 2. place.latitude / place.longitude → use directly (legacy).
 * 3. place.fteid or place.place_id → fetch via Place API (source: 'place_api').
 * 4. Otherwise → do not plot (return null).
 */
export async function resolveBranchCoordinates(
  branch: BranchWithPlace
): Promise<{ lat: number; lng: number; source: 'direct' | 'place_api' } | null> {
  const place = branch?.place
  if (!place || typeof place !== 'object') return null

  // 1) place.city has lat/lng (API response: place.city.lat, place.city.lng)
  const city = place.city
  if (city && typeof city === 'object') {
    const lat = city.lat
    const lng = city.lng
    if (lat != null && lng != null && typeof lat === 'number' && typeof lng === 'number') {
      return { lat, lng, source: 'direct' }
    }
  }

  // 2) Top-level latitude/longitude (legacy)
  const lat = place.latitude
  const lng = place.longitude
  if (lat != null && lng != null && typeof lat === 'number' && typeof lng === 'number') {
    return { lat, lng, source: 'direct' }
  }

  // 3) Fetch by place.fteid (e.g. PLC-xxx) or place.place_id
  const placeId = place.fteid ?? place.place_id
  if (placeId && typeof placeId === 'string') {
    try {
      const coords = await getCoordinatesFromPlaceAPI(placeId)
      if (coords) return { ...coords, source: 'place_api' }
    } catch {
      // ignore
    }
  }

  return null
}

/**
 * Stream branches to the map as they resolve. Fetches pages one-by-one and calls
 * onBatch with each batch of resolved branches so the map can show them immediately.
 * Merges in any branches from get_child that are missing from the main branch API
 * so that multiple branches with the same name (e.g. two "Jaipur DC") all appear.
 * Uses an in-memory cache (5 min TTL) to avoid refetching on every tab/filter switch.
 */
export const fetchBranchesForNetworkStreaming = async (
  onBatch: (batch: BranchForNetwork[]) => void
): Promise<void> => {
  const cached = persistentCache.get<BranchForNetwork[]>('branch:network')
  if (cached && cached.length > 0) {
    onBatch(cached)
    return
  }

  const accumulated: BranchForNetwork[] = []
  const seenFteids = new Set<string>()
  const onBatchWithCache = (batch: BranchForNetwork[]) => {
    batch.forEach((b) => {
      if (!seenFteids.has(b.fteid)) {
        seenFteids.add(b.fteid)
        accumulated.push(b)
      }
    })
    if (batch.length > 0) onBatch(batch)
  }

  let companyInfo: Awaited<ReturnType<typeof getCompanyInfo>> = null
  try {
    companyInfo = await getCompanyInfo()
  } catch {
    companyInfo = null
  }

  if (!companyInfo) {
    const list = await fetchBranches()
    const branches = list.filter((b) => b.value && b.value !== '')
    const mapped = branches.map((b) => {
      const coords = BRANCH_COORDS[b.value] ?? [77.5946, 12.9716]
      const [lng, lat] = clampLngLatToIndia(coords[0], coords[1])
      return { id: b.value, fteid: b.value, name: b.label, longitude: lng, latitude: lat }
    })
    if (mapped.length > 0) onBatchWithCache(mapped)
    persistentCache.set('branch:network', [...accumulated], CacheTTL.MASTER_BRANCHES)
    return
  }

  const defaultLng = 77.5946
  const defaultLat = 12.9716

  try {
    let page = 1
    let hasMore = true
    while (hasMore) {
      const url = buildBranchListUrl(companyInfo.fteid, page, PAGE_SIZE)
      const response = await ftTmsFetch(url)
      const result = await response.json() as {
        success?: boolean
        data?: Array<{
          fteid: string
          name: string
          branch_code?: string
          short_code?: string | null
          status?: string
          place?: BranchPlace | null
          company?: { name?: string } | null
          [key: string]: unknown
        }>
      }

      if (!result.success || !result.data || result.data.length === 0) break

      const pageBranches = result.data as BranchWithPlace[]
      const activeBranches = pageBranches.filter(
        (b) =>
          b.status === 'active' ||
          b.status === 'ACTIVE' ||
          (b as { is_active?: boolean }).is_active === true
      )
      const toResolve = activeBranches.length > 0 ? activeBranches : pageBranches
      const resolved = await Promise.all(
        toResolve.map(async (branch, i) => {
          const coords = await resolveBranchCoordinates(branch)
          const branchPlaceFteid = branch.place?.fteid ?? branch.place?.place_id
          if (coords) {
            const [lng, lat] = clampLngLatToIndia(coords.lng, coords.lat)
            return {
              id: branch.fteid,
              fteid: branch.fteid,
              name: branch.name,
              longitude: lng,
              latitude: lat,
              placeFteid: branchPlaceFteid ?? undefined,
              metadata: {
                shortCode: branch.short_code ?? undefined,
                companyName: branch.company?.name ?? undefined,
                coordinateSource: coords.source,
              },
            } as BranchForNetwork
          }
          const [lng, lat] = clampLngLatToIndia(
            BRANCH_COORDS[branch.fteid]?.[0] ?? defaultLng + (i * 0.01),
            BRANCH_COORDS[branch.fteid]?.[1] ?? defaultLat + (i * 0.01),
          )
          return {
            id: branch.fteid,
            fteid: branch.fteid,
            name: branch.name,
            longitude: lng,
            latitude: lat,
            placeFteid: branchPlaceFteid ?? undefined,
            metadata: {
              shortCode: branch.short_code ?? undefined,
              companyName: branch.company?.name ?? undefined,
              coordinateSource: 'place_api' as const,
            },
          } as BranchForNetwork
        })
      )
      if (resolved.length > 0) onBatchWithCache(resolved)
      hasMore = result.data.length >= PAGE_SIZE
      page += 1
    }

    // Merge in branches from get_child that are missing from the main API so that
    // multiple branches with the same name (e.g. two "Jaipur DC") all appear.
    try {
      const childList = await fetchBranchChildren()
      const missing = childList.filter((b) => b.value && b.value !== '' && !seenFteids.has(b.value))
      if (missing.length > 0) {
        const defaultLng = 77.5946
        const defaultLat = 12.9716
        const offset = 0.02 // ~2km so multiple branches with same name don't overlap
        const missingBranches: BranchForNetwork[] = missing.map((b, i) => {
          const [lng, lat] = clampLngLatToIndia(
            defaultLng + (i % 5) * offset,
            defaultLat + Math.floor(i / 5) * offset,
          )
          return {
          id: b.value,
          fteid: b.value,
          name: b.label,
          longitude: lng,
          latitude: lat,
          metadata: {
            shortCode: undefined,
            companyName: undefined,
            coordinateSource: 'place_api',
          },
        }
        })
        onBatchWithCache(missingBranches)
      }
    } catch {
      // Non-fatal: main API list is still used
    }

    persistentCache.set('branch:network', [...accumulated], CacheTTL.MASTER_BRANCHES)
  } catch (e) {
    console.warn('[fetchBranchesForNetworkStreaming] Failed, using fallback:', e)
    const list = await fetchBranches()
    const branches = list.filter((b) => b.value && b.value !== '')
    const mapped = branches.map((b) => {
      const coords = BRANCH_COORDS[b.value] ?? [77.5946, 12.9716]
      const [lng, lat] = clampLngLatToIndia(coords[0], coords[1])
      return { id: b.value, fteid: b.value, name: b.label, longitude: lng, latitude: lat }
    })
    if (mapped.length > 0) onBatchWithCache(mapped)
    persistentCache.set('branch:network', [...accumulated], CacheTTL.MASTER_BRANCHES)
  }
}

/**
 * Fetch branches with coordinates for the Network map (all at once).
 * Uses streaming under the hood and collects all batches into one array.
 */
export const fetchBranchesForNetwork = async (): Promise<BranchForNetwork[]> => {
  const batches: BranchForNetwork[] = []
  await fetchBranchesForNetworkStreaming((batch) => { batches.push(...batch) })
  return batches
}
