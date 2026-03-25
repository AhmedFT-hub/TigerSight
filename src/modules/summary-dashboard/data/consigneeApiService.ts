import { buildFtTmsUrl, ftTmsFetch } from './ftTmsClient'
import { getCompanyInfo } from './companyApiService'
import { getPlaceById, getLatLngFromPlace } from './placeApiService'
import { clampLngLatToIndia, type NetworkConsignee } from './networkData'
import { persistentCache, CacheTTL } from './apiCache'

export interface ConsigneeOption {
  value: string
  label: string
}

export interface ConsigneeApiResponse {
  success: boolean
  data: Array<{
    fteid: string
    name: string
    partner_type: string
    place_fteid?: string | null
    status?: string | null
    is_active?: boolean
  }>
  total: number
  page: number
  size: number
}

/** Concurrency-limited Promise.all — runs at most `limit` promises at a time. */
async function parallelLimit<T>(tasks: (() => Promise<T>)[], limit: number): Promise<T[]> {
  const results: T[] = []
  let idx = 0
  const run = async () => {
    while (idx < tasks.length) {
      const i = idx++
      results[i] = await tasks[i]()
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, () => run()))
  return results
}

/** Fetch raw consignee partners from API (cached 2hr in localStorage). */
const fetchConsigneePartnersRaw = async (): Promise<ConsigneeApiResponse['data']> => {
  return persistentCache.dedup<ConsigneeApiResponse['data']>(
    'consignee:partners:raw',
    CacheTTL.MASTER_CONSIGNEES,
    async () => {
      const companyInfo = await getCompanyInfo()
      if (!companyInfo) {
        // Throw instead of returning [] so empty results don't get cached
        throw new Error('Company info not available for consignee fetch')
      }

      const baseUrl = buildFtTmsUrl('/api/eqs/v1/company/partners')
      const params = new URLSearchParams({
        parent_fteid: companyInfo.fteid,
        filter: JSON.stringify({ partner_type: 'CEE' }),
        sort: '-updated_at',
        page: '1',
        size: '100',
        q: ''
      })

      const response = await ftTmsFetch(`${baseUrl}?${params}`)
      const result: ConsigneeApiResponse = await response.json()
      if (!result.success || !result.data || result.data.length === 0) {
        // Throw so empty results don't get cached for 2 hours
        throw new Error('Consignee API returned no data')
      }
      return result.data
    }
  )
}

/**
 * Fetch consignee partners (CEE) with locations from the place API for the Network map.
 * Resolves place coordinates in parallel (6 concurrent). Cached in localStorage (2hr).
 */
export const fetchConsigneesWithLocations = async (
  onConsignee?: (consignee: NetworkConsignee) => void
): Promise<NetworkConsignee[]> => {
  // Check persistent cache for resolved locations
  const cached = persistentCache.get<NetworkConsignee[]>('consignee:locations')
  if (cached && cached.length > 0) {
    cached.forEach(c => onConsignee?.(c))
    return cached
  }

  try {
    const rawConsignees = await fetchConsigneePartnersRaw()
    if (rawConsignees.length === 0) return []

    const filteredConsignees = rawConsignees.filter((consignee) => {
      if (consignee.is_active === true) return true
      const status = String(consignee.status || '').toLowerCase()
      if (status === 'active') return true
      return !consignee.status && typeof consignee.is_active !== 'boolean'
    })
    const list = filteredConsignees.length > 0 ? filteredConsignees : rawConsignees

    // Resolve coordinates in parallel (6 concurrent to avoid overwhelming API)
    const withLocations: NetworkConsignee[] = []
    const tasks = list
      .filter(p => p.place_fteid)
      .map(p => async () => {
        const place = await getPlaceById(p.place_fteid!)
        const coords = getLatLngFromPlace(place ?? null)
        if (!coords) return null
        const [lng, lat] = clampLngLatToIndia(coords.lng, coords.lat)
        const geofence = place && typeof place.geofence === 'number' ? place.geofence : undefined
        const consignee: NetworkConsignee = {
          id: p.fteid,
          name: p.name || p.fteid,
          city: p.name || p.fteid,
          longitude: lng,
          latitude: lat,
          facilityId: p.fteid,
          activeShipments: 0,
          delayRisk: 'low',
          avgTransitTimeHours: 0,
          ...(geofence != null && { geofence }),
        }
        withLocations.push(consignee)
        onConsignee?.(consignee)
        return consignee
      })

    await parallelLimit(tasks, 6)

    // Persist resolved locations
    if (withLocations.length > 0) {
      persistentCache.set('consignee:locations', withLocations, CacheTTL.MASTER_CONSIGNEES)
    }
    return withLocations
  } catch (error) {
    console.error('Error fetching consignees with locations:', error)
    return []
  }
}

export const fetchConsignees = async (): Promise<ConsigneeOption[]> => {
  const rawConsignees = await fetchConsigneePartnersRaw()
  if (rawConsignees.length === 0) {
    throw new Error('API returned empty consignee data')
  }

  const filteredConsignees = rawConsignees.filter((consignee) => {
    if (consignee.is_active === true) return true
    const status = String(consignee.status || '').toLowerCase()
    if (status === 'active') return true
    return !consignee.status && typeof consignee.is_active !== 'boolean'
  })

  const finalConsignees = filteredConsignees.length > 0 ? filteredConsignees : rawConsignees

  return finalConsignees.map((consignee) => ({
    value: consignee.fteid,
    label: consignee.name
  }))
}
