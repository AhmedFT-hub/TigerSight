import { buildFtTmsUrl, ftTmsFetch } from './ftTmsClient'
import { fetchBranchChildren } from './branchApiService'
import { getCompanyInfo } from './companyApiService'
import { getPlaceById } from './placeApiService'
import type { NetworkConsignee } from './networkData'
import { persistentCache, CacheTTL } from './apiCache'

export interface ConsignorOption {
  value: string
  label: string
}

interface ConsignorPartner {
  fteid?: string
  name?: string
  branch_fteid?: string | null
  branch_name?: string | null
}

/** Concurrency-limited Promise.all */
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

/** Fetch raw consignor partners from API (cached 2hr in localStorage). */
const fetchConsignorPartnersRaw = async (): Promise<ConsignorPartner[]> => {
  return persistentCache.dedup<ConsignorPartner[]>(
    'consignor:partners:raw',
    CacheTTL.MASTER_CONSIGNORS,
    async () => {
      const companyInfo = await getCompanyInfo()
      if (!companyInfo) {
        throw new Error('Company info not available for consignor fetch')
      }

      const baseUrl = buildFtTmsUrl('/api/eqs/v1/company/partners')
      const params = new URLSearchParams({
        parent_fteid: companyInfo.fteid,
        filter: JSON.stringify({ partner_type: 'CNR' }),
        sort: '-updated_at',
        page: '1',
        size: '100',
        q: ''
      })

      const response = await ftTmsFetch(`${baseUrl}?${params}`)
      const result = await response.json() as {
        success: boolean
        data: ConsignorPartner[]
      }
      if (!result.success || !result.data || result.data.length === 0) {
        throw new Error('Consignor API returned no data')
      }
      return result.data
    }
  )
}

/**
 * Fetch consignor partners (CNR) with locations for the Network map.
 * Resolves coordinates in parallel (6 concurrent). Cached in localStorage (2hr).
 */
export const fetchConsignorsWithLocations = async (): Promise<NetworkConsignee[]> => {
  const cached = persistentCache.get<NetworkConsignee[]>('consignor:locations')
  if (cached && cached.length > 0) return cached

  try {
    const partners = await fetchConsignorPartnersRaw()
    if (partners.length === 0) return []

    const withLocations: NetworkConsignee[] = []
    const tasks = partners
      .filter(p => p.branch_fteid || p.fteid)
      .map(p => async () => {
        const placeFteid = p.branch_fteid || p.fteid
        const place = await getPlaceById(placeFteid!)
        const lat = place?.latitude
        const lng = place?.longitude
        if (lat == null || lng == null || typeof lat !== 'number' || typeof lng !== 'number') return null
        const id = p.fteid || placeFteid!
        const name = p.branch_name || p.name || id
        const consignor: NetworkConsignee = {
          id,
          name,
          city: name,
          longitude: lng,
          latitude: lat,
          facilityId: placeFteid!,
          activeShipments: 0,
          delayRisk: 'low',
          avgTransitTimeHours: 0,
        }
        withLocations.push(consignor)
        return consignor
      })

    await parallelLimit(tasks, 6)

    if (withLocations.length > 0) {
      persistentCache.set('consignor:locations', withLocations, CacheTTL.MASTER_CONSIGNORS)
    }
    return withLocations
  } catch (error) {
    console.error('Error fetching consignors with locations:', error)
    return []
  }
}

export const fetchConsignors = async (): Promise<ConsignorOption[]> => {
  const partners = await fetchConsignorPartnersRaw()

  if (partners.length === 0) {
    const fallbackBranches = await fetchBranchChildren()
    if (fallbackBranches.length > 0) {
      return fallbackBranches.map(branch => ({ value: branch.value, label: branch.label }))
    }
    throw new Error('API returned empty consignor data')
  }

  const branches = new Map<string, string>()
  partners.forEach((consignor) => {
    const value = consignor.branch_fteid || consignor.fteid
    if (!value) return
    const label = consignor.branch_name || consignor.name || value
    branches.set(value, label)
  })

  const consignorOptions = Array.from(branches.entries()).map(([value, label]) => ({
    value,
    label
  }))

  if (consignorOptions.length === 0) {
    const fallbackBranches = await fetchBranchChildren()
    if (fallbackBranches.length > 0) {
      return fallbackBranches.map(branch => ({ value: branch.value, label: branch.label }))
    }
    throw new Error('No branches returned from consignor partners')
  }

  return consignorOptions
}
