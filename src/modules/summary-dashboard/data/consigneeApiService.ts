import { buildFtTmsUrl, ftTmsFetch } from './ftTmsClient'
import { getCompanyInfo } from './companyApiService'
import { getPlaceById, getLatLngFromPlace } from './placeApiService'
import { clampLngLatToIndia, type NetworkConsignee } from './networkData'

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

/**
 * Fetch consignee partners (CEE) with locations from the place API for the Network map.
 * Resolves each partner's place_fteid via getPlaceById; uses place lat, lng, geofence.
 * Calls onConsignee(consignee) as soon as each location is resolved so the map can plot incrementally.
 */
export const fetchConsigneesWithLocations = async (
  onConsignee?: (consignee: NetworkConsignee) => void
): Promise<NetworkConsignee[]> => {
  try {
    const companyInfo = await getCompanyInfo()
    if (!companyInfo) {
      return []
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
      return []
    }

    const rawConsignees = result.data
    const filteredConsignees = rawConsignees.filter((consignee) => {
      if (consignee.is_active === true) return true
      const status = String(consignee.status || '').toLowerCase()
      if (status === 'active') return true
      return !consignee.status && typeof consignee.is_active !== 'boolean'
    })
    const list = filteredConsignees.length > 0 ? filteredConsignees : rawConsignees

    const withLocations: NetworkConsignee[] = []
    for (const p of list) {
      const placeFteid = p.place_fteid || null
      if (!placeFteid) continue
      const place = await getPlaceById(placeFteid)
      const coords = getLatLngFromPlace(place ?? null)
      if (!coords) continue
      const [lng, lat] = clampLngLatToIndia(coords.lng, coords.lat)
      const geofence = place && typeof place.geofence === 'number' ? place.geofence : undefined
      const id = p.fteid
      const consignee: NetworkConsignee = {
        id,
        name: p.name || id,
        city: p.name || id,
        longitude: lng,
        latitude: lat,
        facilityId: id,
        activeShipments: 0,
        delayRisk: 'low',
        avgTransitTimeHours: 0,
        ...(geofence != null && { geofence }),
      }
      withLocations.push(consignee)
      onConsignee?.(consignee)
    }
    return withLocations
  } catch (error) {
    console.error('Error fetching consignees with locations:', error)
    return []
  }
}

export const fetchConsignees = async (): Promise<ConsigneeOption[]> => {
  try {
    const companyInfo = await getCompanyInfo()
    if (!companyInfo) {
      throw new Error('No company info available for consignee fetch')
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

    if (!result.success || !result.data) {
      throw new Error('API returned empty consignee data')
    }

    const rawConsignees = result.data
    const filteredConsignees = rawConsignees.filter((consignee) => {
      if (consignee.is_active === true) return true
      const status = String(consignee.status || '').toLowerCase()
      if (status === 'active') return true
      // If the API doesn't provide status fields, keep the record.
      return !consignee.status && typeof consignee.is_active !== 'boolean'
    })

    const finalConsignees = filteredConsignees.length > 0 ? filteredConsignees : rawConsignees
    if (import.meta.env.DEV && filteredConsignees.length === 0 && rawConsignees.length > 0) {
      console.warn('[fetchConsignees] No active status found; falling back to all consignees')
    }

    return finalConsignees.map((consignee) => ({
      value: consignee.fteid,
      label: consignee.name
    }))
  } catch (error) {
    console.error('Error fetching consignees:', error)
    throw error
  }
}
