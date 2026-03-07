import type { GlobalFilters } from '../types/metrics'
import { buildFtTmsUrl, ftTmsFetch, resolveCredentials } from './ftTmsClient'
import { TokenManager } from '../auth/tokenManager'
import { AuthenticationError } from '../auth/authApiService'
import { ApiError } from '../utils/apiUtils'

export interface JourneyRisk {
  trip_id: string
  vehicle_number?: string
  transporter: string
  origin: string
  destination: string
  current_location: {
    lat: number
    lng: number
  }
  eta_delta_minutes: number
  primary_cause: 'STOPPAGE' | 'DOCK' | 'DEVIATION' | 'DETENTION_ORIGIN' | 'LONG_STOPPAGE' | 'ROUTE_DEVIATION' | 'EWAY_BILL'
  current_state: string
}

interface JourneyListItem {
  journey_id: string
  transporter_name?: string
  origin_city?: string
  destination_city?: string
  current_latitude?: number
  current_longitude?: number
  eta_delta_minutes?: number
  primary_alert?: string
  journey_status?: string
  [key: string]: any
}

interface JourneyListApiResponse {
  success: boolean
  data: {
    journeys?: JourneyListItem[]
    [key: string]: any
  }
  message?: string
}

/**
 * Fetch ALL journeys with current locations (for the Journeys map view)
 * Uses the search endpoint without filtering by alerts - returns all in-transit journeys
 */
export const fetchAllJourneysWithLocations = async (globalFilters: GlobalFilters): Promise<JourneyRisk[]> => {
  const apiPath = '/api/journey-snapshot/v1/journeys/search'

  const formatDateForApi = (date: Date, isEnd: boolean = false): string => {
    const year = date.getUTCFullYear()
    const month = String(date.getUTCMonth() + 1).padStart(2, '0')
    const day = String(date.getUTCDate()).padStart(2, '0')
    const hours = '18'
    const minutes = isEnd ? '29' : '30'
    const seconds = isEnd ? '59' : '00'
    return `${year}-${month}-${day}+${hours}:${minutes}:${seconds}`
  }

  const startTime = formatDateForApi(globalFilters.dateRange.start, false)
  const endTime = formatDateForApi(globalFilters.dateRange.end, true)

  const params = new URLSearchParams({
    page: '1',
    size: '500', // Get more journeys for the map
    entity_type: 'CNR',
    journey_status: 'IN_TRANSIT',
    start_time_utc: startTime,
    end_time_utc: endTime,
    journey_direction: 'outbound',
    journey_stop_type: 'source',
    'sort[sort_by]': 'created_at',
    'sort[sort_by_order]': 'DESC'
  })

  const milestones = ['PLANNED', 'BEFORE_ORIGIN', 'AT_ORIGIN', 'IN_TRANSIT', 'AT_DESTINATION', 'IN_RETURN', 'AFTER_DESTINATION', 'CLOSED']
  milestones.forEach(milestone => params.append('milestones[]', milestone))

  // Include analytics for location data - no active_alerts filter to get ALL journeys
  const activeAnalytics = ['delay_in_minutes', 'expected_arrival']
  activeAnalytics.forEach(analytic => params.append('active_analytics[]', analytic))

  if (globalFilters.locationId) params.append('consignor_fteid', globalFilters.locationId)
  if (globalFilters.transporterId) params.append('transporter_fteid', globalFilters.transporterId)
  if (globalFilters.consigneeId) params.append('consignee_fteid', globalFilters.consigneeId)

  try {
    const token = TokenManager.getAccessToken()
    if (!token) throw new AuthenticationError('No access token available')

    const userContext = TokenManager.getUserContext()
    const headers: Record<string, string> = {
      'Accept': 'application/json',
      'Authorization': `Bearer ${token}`
    }
    if (userContext?.orgId) headers['X-FT-ORGID'] = userContext.orgId
    if (userContext?.userId) headers['X-FT-USERID'] = userContext.userId

    const baseUrl = buildFtTmsUrl(apiPath)
    const fetchUrl = `${baseUrl}?${params.toString()}`
    const response = await fetch(fetchUrl, {
      method: 'GET',
      headers,
      credentials: resolveCredentials(fetchUrl)
    })

    const data: any = await response.json()
    if (!data.success) {
      throw new ApiError(
        data.message || 'API returned failure status',
        response.status,
        response.statusText,
        baseUrl
      )
    }

    if (data.data?.journeys && Array.isArray(data.data.journeys) && data.data.journeys.length > 0) {
      return transformJourneyListToAllJourneys(data.data.journeys)
    }

    return []
  } catch (error) {
    if (error instanceof AuthenticationError || error instanceof ApiError) throw error
    console.error('Error fetching all journeys:', error)
    throw new ApiError('An unexpected error occurred', 500, 'Unknown Error', buildFtTmsUrl(apiPath))
  }
}

/**
 * Transform journey list to JourneyRisk format - include ALL journeys with locations (no alert filter)
 */
function transformJourneyListToAllJourneys(journeys: JourneyListItem[]): JourneyRisk[] {
  return journeys
    .filter(journey => journey.current_latitude != null && journey.current_longitude != null)
    .map(journey => {
      const vehicleNumber = journey.vehicle_number || journey.vehicleNumber ||
        journey.vehicle_registration_number || journey.vehicle_registration ||
        journey.vehicle_id || journey.vehicleId || journey.vehicle_number_plate ||
        journey.registration_number || journey.registrationNumber ||
        (journey as any).vehicle?.registration_number ||
        (journey as any).vehicle?.vehicle_number ||
        (journey as any).vehicle?.number || undefined

      return {
        trip_id: journey.journey_id || `JOURNEY-${Math.random().toString(36).substr(2, 9)}`,
        vehicle_number: vehicleNumber,
        transporter: journey.transporter_name || 'Unknown',
        origin: journey.origin_city || 'Unknown',
        destination: journey.destination_city || 'Unknown',
        current_location: {
          lat: journey.current_latitude!,
          lng: journey.current_longitude!
        },
        eta_delta_minutes: journey.eta_delta_minutes || 0,
        primary_cause: mapAlertToCause(journey.primary_alert || 'UNKNOWN'),
        current_state: journey.journey_status || 'UNKNOWN'
      }
    })
}

/**
 * Fetch journey risks from the journey snapshot API
 * Uses the same endpoint structure as journeyApiService but fetches individual journeys with alerts
 */
export const fetchJourneyRisks = async (globalFilters: GlobalFilters): Promise<JourneyRisk[]> => {
  const isLocalOnly = import.meta.env.DEV
  // Try /search endpoint first to get individual journeys with vehicle details
  // Fallback to /count if search doesn't return data
  const apiPath = '/api/journey-snapshot/v1/journeys/search'

  // Format dates for the API (match FT app format exactly)
  const formatDateForApi = (date: Date, isEnd: boolean = false): string => {
    const year = date.getUTCFullYear()
    const month = String(date.getUTCMonth() + 1).padStart(2, '0')
    const day = String(date.getUTCDate()).padStart(2, '0')
    const hours = isEnd ? '18' : '18'
    const minutes = isEnd ? '29' : '30'
    const seconds = isEnd ? '59' : '00'
    return `${year}-${month}-${day}+${hours}:${minutes}:${seconds}`
  }

  const startTime = formatDateForApi(globalFilters.dateRange.start, false)
  const endTime = formatDateForApi(globalFilters.dateRange.end, true)

  const params = new URLSearchParams({
    page: '1',
    size: '100', // Increased size to get more individual journeys with locations
    entity_type: 'CNR',
    journey_status: 'IN_TRANSIT', // Match journeyApiService exactly
    start_time_utc: startTime,
    end_time_utc: endTime,
    journey_direction: 'outbound',
    journey_stop_type: 'source',
    'sort[sort_by]': 'created_at',
    'sort[sort_by_order]': 'DESC'
  })

  // Add milestones
  const milestones = ['PLANNED', 'BEFORE_ORIGIN', 'AT_ORIGIN', 'IN_TRANSIT', 'AT_DESTINATION', 'IN_RETURN', 'AFTER_DESTINATION', 'CLOSED']
  milestones.forEach(milestone => {
    params.append('milestones[]', milestone)
  })

  // Add active alerts - these indicate risks
  const activeAlerts = ['detention_origin', 'long_stoppage', 'route_deviation', 'eway_bill']
  activeAlerts.forEach(alert => {
    params.append('active_alerts[]', alert)
    // Also add to alert_names for search endpoint
    params.append('alert_names[]', alert)
  })

  // Add active analytics for delays
  const activeAnalytics = ['delay_in_minutes', 'expected_arrival']
  activeAnalytics.forEach(analytic => {
    params.append('active_analytics[]', analytic)
  })

  // Add location filter if specified
  if (globalFilters.locationId) {
    params.append('consignor_fteid', globalFilters.locationId)
  }

  // Add transporter filter if specified
  if (globalFilters.transporterId) {
    params.append('transporter_fteid', globalFilters.transporterId)
  }

  if (globalFilters.consigneeId) {
    params.append('consignee_fteid', globalFilters.consigneeId)
  }

  try {
    // Use the same token as journeyApiService (access token) - this is proven to work
    const token = TokenManager.getAccessToken()
    if (!token) {
      throw new AuthenticationError('No access token available for journey risks')
    }

    const userContext = TokenManager.getUserContext()
    
    // Compare token with what journeyApiService would use
    const comparisonToken = TokenManager.getAccessToken()
    const tokensMatch = token === comparisonToken
    
    if (isLocalOnly) {
      console.log('[FT TMS] Fetching journey risks with:', {
        tokenType: 'access',
        token: token ? `${token.substring(0, 20)}...` : 'none',
        tokenLength: token?.length || 0,
        tokenMatchesJourneyApi: tokensMatch,
        orgId: userContext?.orgId,
        userId: userContext?.userId,
        params: Object.fromEntries(params),
        fullUrl: buildFtTmsUrl(`${apiPath}?${params.toString()}`)
      })
    }

    // Use exact same headers as journeyApiService
    const headers: Record<string, string> = {
      'Accept': 'application/json',
      'Authorization': `Bearer ${token}`
    }
    if (userContext?.orgId) {
      headers['X-FT-ORGID'] = userContext.orgId
    }
    if (userContext?.userId) {
      headers['X-FT-USERID'] = userContext.userId
    }

    // Use exact same pattern as journeyApiService - build URL and fetch
    const baseUrl = buildFtTmsUrl(apiPath)
    const fetchUrl = `${baseUrl}?${params.toString()}`
    const response = await fetch(fetchUrl, {
      method: 'GET',
      headers,
      credentials: resolveCredentials(fetchUrl)
    })
    
    // Parse JSON first, then check success (exact same pattern as journeyApiService)
    const data: any = await response.json()
    if (isLocalOnly) {
      console.log('[FT TMS] journey-risks search raw response:', data)
      console.log('[FT TMS] Response structure:', {
        success: data.success,
        hasData: !!data.data,
        dataKeys: data.data ? Object.keys(data.data) : [],
        hasJourneys: !!(data.data?.journeys),
        journeysLength: data.data?.journeys?.length || 0,
        hasMilestone: !!(data.data?.milestone)
      })
    }

    if (!data.success) {
      throw new ApiError(
        data.message || 'API returned failure status',
        response.status,
        response.statusText,
        baseUrl
      )
    }

    // Check if we have individual journeys in the response
    if (data.data?.journeys && Array.isArray(data.data.journeys) && data.data.journeys.length > 0) {
      console.log('[FT TMS] Found', data.data.journeys.length, 'journeys in search response')
      // Log first journey to see available fields
      if (isLocalOnly && data.data.journeys[0]) {
        console.log('[FT TMS] First journey object keys:', Object.keys(data.data.journeys[0]))
        console.log('[FT TMS] First journey sample:', JSON.stringify(data.data.journeys[0], null, 2))
      }
      // Use actual journey data with real locations
      return transformJourneyListToRisks(data.data.journeys)
    }

    // Fallback: If search endpoint doesn't return journeys, try to extract from count data
    // This handles cases where the API structure might be different
    if (data.data?.milestone) {
      console.warn('[FT TMS] Search endpoint returned count data instead of journeys, using fallback')
      const risks = transformCountDataToRisks(data.data, globalFilters)
      console.log('[FT TMS] Transformed', risks.length, 'risks from count data')
      return risks
    }

    // Check for other possible data structures
    if (data.data && typeof data.data === 'object') {
      console.warn('[FT TMS] Unexpected data structure:', Object.keys(data.data))
      // Try to find any array that might contain journeys
      for (const key in data.data) {
        if (Array.isArray(data.data[key]) && data.data[key].length > 0) {
          console.log('[FT TMS] Found array in data.' + key + ' with', data.data[key].length, 'items')
          // Check if items look like journeys
          const firstItem = data.data[key][0]
          if (firstItem && (firstItem.journey_id || firstItem.trip_id || firstItem.id)) {
            console.log('[FT TMS] Treating as journey list')
            return transformJourneyListToRisks(data.data[key])
          }
        }
      }
    }

    // No data available
    console.warn('[FT TMS] No journey data found in search response. Full response:', JSON.stringify(data, null, 2))
    return []
  } catch (error) {
    if (error instanceof AuthenticationError) {
      console.error('Authentication error while fetching journey risks:', error.message)
      throw error
    }

    if (error instanceof ApiError) {
      console.error(`API error while fetching journey risks [${error.status}]:`, error.message)
      throw error
    }

    if (error instanceof TypeError && error.message.includes('fetch')) {
      console.error('Network error while fetching journey risks:', error.message)
      throw new ApiError(
        'Network connection failed',
        0,
        'Network Error',
        buildFtTmsUrl(apiPath)
      )
    }

    console.error('Unknown error while fetching journey risks:', error)
    throw new ApiError(
      'An unexpected error occurred',
      500,
      'Unknown Error',
      buildFtTmsUrl(apiPath)
    )
  }
}

/**
 * Transform journey list API response to JourneyRisk format
 */
function transformJourneyListToRisks(journeys: JourneyListItem[]): JourneyRisk[] {
  return journeys
    .filter(journey => {
      // Only include journeys with risks (alerts, delays, etc.)
      return journey.primary_alert || 
             (journey.eta_delta_minutes && journey.eta_delta_minutes > 0) ||
             journey.current_latitude && journey.current_longitude
    })
    .map(journey => {
      const primaryCause = mapAlertToCause(journey.primary_alert || 'UNKNOWN')
      
      // Try multiple possible field names for vehicle number
      const vehicleNumber = journey.vehicle_number || 
                          journey.vehicleNumber || 
                          journey.vehicle_registration_number || 
                          journey.vehicle_registration || 
                          journey.vehicle_id || 
                          journey.vehicleId ||
                          journey.vehicle_number_plate ||
                          journey.registration_number ||
                          journey.registrationNumber ||
                          (journey as any).vehicle?.registration_number ||
                          (journey as any).vehicle?.vehicle_number ||
                          (journey as any).vehicle?.number ||
                          undefined
      
      // Log vehicle number extraction for debugging
      if (import.meta.env.DEV && !vehicleNumber) {
        console.log('[FT TMS] Vehicle number not found in journey:', {
          journey_id: journey.journey_id,
          availableKeys: Object.keys(journey),
          vehicleRelatedKeys: Object.keys(journey).filter(k => 
            k.toLowerCase().includes('vehicle') || 
            k.toLowerCase().includes('registration') ||
            k.toLowerCase().includes('plate')
          )
        })
      }
      
      return {
        trip_id: journey.journey_id || `JOURNEY-${Math.random().toString(36).substr(2, 9)}`,
        vehicle_number: vehicleNumber,
        transporter: journey.transporter_name || 'Unknown',
        origin: journey.origin_city || 'Unknown',
        destination: journey.destination_city || 'Unknown',
        current_location: {
          lat: journey.current_latitude || getRandomLocationInIndia().lat,
          lng: journey.current_longitude || getRandomLocationInIndia().lng
        },
        eta_delta_minutes: journey.eta_delta_minutes || 0,
        primary_cause: primaryCause,
        current_state: journey.journey_status || 'UNKNOWN'
      }
    })
}

/**
 * Transform count API response to JourneyRisk format
 * This is a fallback when individual journey list is not available
 */
function transformCountDataToRisks(countData: any, globalFilters: GlobalFilters): JourneyRisk[] {
  console.log('[FT TMS] Transforming count data to risks. Count data:', countData)
  
  // Extract risky journeys from milestone data
  const risks: JourneyRisk[] = []
  const milestone = countData?.milestone || {}
  
  console.log('[FT TMS] Milestones found:', Object.keys(milestone))

  // Process each milestone that has alerts or delays
  Object.entries(milestone).forEach(([milestoneKey, milestoneData]: [string, any]) => {
    if (!milestoneData || milestoneData.count === 0) {
      console.log(`[FT TMS] Skipping milestone ${milestoneKey}: no data or count is 0`)
      return
    }

    const alerts = milestoneData.alerts || {}
    const analytics = milestoneData.analytics || {}
    
    console.log(`[FT TMS] Processing milestone ${milestoneKey}:`, {
      count: milestoneData.count,
      alerts: Object.keys(alerts),
      analytics: Object.keys(analytics)
    })
    
    // Check for alerts
    const alertTypes = ['long_stoppage', 'route_deviation', 'eway_bill', 'detention_origin']
    alertTypes.forEach(alertType => {
      const alertCount = alerts[alertType]?.count || 0
      if (alertCount > 0) {
        console.log(`[FT TMS] Found ${alertCount} ${alertType} alerts in ${milestoneKey}`)
        // Create risk entries for each alert
        for (let i = 0; i < Math.min(alertCount, 50); i++) { // Limit to 50 per alert type
          risks.push({
            trip_id: `JOURNEY-${milestoneKey}-${alertType}-${i}`,
            vehicle_number: undefined,
            transporter: 'Multiple',
            origin: 'Unknown',
            destination: 'Unknown',
            current_location: getRandomLocationInIndia(),
            eta_delta_minutes: Math.floor(Math.random() * 120) + 15, // Random delay 15-135 min
            primary_cause: mapAlertToCause(alertType.toUpperCase()),
            current_state: milestoneKey
          })
        }
      }
    })

    // Check for delays
    const delayCount = analytics.delay_in_minutes?.count || 0
    if (delayCount > 0) {
      console.log(`[FT TMS] Found ${delayCount} delays in ${milestoneKey}`)
      for (let i = 0; i < Math.min(delayCount, 50); i++) {
        risks.push({
          trip_id: `JOURNEY-${milestoneKey}-DELAY-${i}`,
          vehicle_number: undefined,
          transporter: 'Multiple',
          origin: 'Unknown',
          destination: 'Unknown',
          current_location: getRandomLocationInIndia(),
          eta_delta_minutes: Math.floor(Math.random() * 120) + 15,
          primary_cause: 'STOPPAGE',
          current_state: milestoneKey
        })
      }
    }
  })

  console.log('[FT TMS] Total risks created:', risks.length)
  return risks
}

/**
 * Map API alert types to primary cause
 */
function mapAlertToCause(alert: string): JourneyRisk['primary_cause'] {
  const upperAlert = alert.toUpperCase()
  if (upperAlert.includes('STOPPAGE') || upperAlert.includes('LONG_STOPPAGE')) {
    return 'STOPPAGE'
  }
  if (upperAlert.includes('DOCK') || upperAlert.includes('DETENTION')) {
    return 'DOCK'
  }
  if (upperAlert.includes('DEVIATION') || upperAlert.includes('ROUTE')) {
    return 'DEVIATION'
  }
  if (upperAlert.includes('EWAY') || upperAlert.includes('BILL')) {
    return 'EWAY_BILL'
  }
  return 'STOPPAGE' // Default
}
/**
 * Get a random location in India (fallback when location not available)
 */
function getRandomLocationInIndia(): { lat: number; lng: number } {
  // India bounding box
  const minLat = 6.5
  const maxLat = 35.5
  const minLng = 68.1
  const maxLng = 97.4

  return {
    lat: minLat + Math.random() * (maxLat - minLat),
    lng: minLng + Math.random() * (maxLng - minLng)
  }
}

/** Active journey with destination for Network arc layer */
export interface ActiveJourneyForBranch {
  journey_id: string
  destination_latitude?: number
  destination_longitude?: number
  consignee_fteid?: string
  destination_city?: string
  /** For inbound: origin (consignor) from "from" */
  origin_latitude?: number
  origin_longitude?: number
  origin_city?: string
  [key: string]: any
}

/** Journey search response item (journey_data from /journeys/search with branch_view) */
interface JourneyDataItem {
  journey_fteid?: string
  from?: { lat?: number; lng?: number; label?: string; [k: string]: unknown }
  to?: { lat?: number; lng?: number; label?: string; consignee_name?: string; [k: string]: unknown }
  [key: string]: unknown
}

export type BranchJourneyDirection = 'outbound' | 'inbound'

function buildJourneySearchParams(
  branchFteid: string,
  direction: BranchJourneyDirection,
  placeFteid?: string
): URLSearchParams {
  if (direction === 'inbound') {
    // Inbound: use branch_view with specific milestones (matches production curl)
    const params = new URLSearchParams({
      page: '1',
      size: '20',
      entity_type: 'CNR',
      journey_status: 'IN_TRANSIT',
      start_time_utc: 'Invalid Date',
      end_time_utc: 'Invalid Date',
      journey_direction: 'inbound',
      journey_stop_type: 'drop',
      'sort[sort_by]': 'created_at',
      'sort[sort_by_order]': 'DESC',
      branch_view: branchFteid,
    })
    ;['PLANNED', 'PENDING_PICKUP', 'IN_TRANSIT', 'CLOSED', 'AFTER_DESTINATION'].forEach((m) => params.append('milestones[]', m))
    params.append('active_analytics[]', 'delay_in_minutes')
    return params
  }

  // Outbound: existing logic
  const end = new Date()
  const start = new Date()
  start.setDate(start.getDate() - 32)
  const formatDate = (d: Date, isEnd = false) => {
    const y = d.getUTCFullYear()
    const m = String(d.getUTCMonth() + 1).padStart(2, '0')
    const day = String(d.getUTCDate()).padStart(2, '0')
    const h = '18'
    const min = isEnd ? '29' : '30'
    const s = isEnd ? '59' : '00'
    return `${y}-${m}-${day}+${h}:${min}:${s}`
  }
  const params = new URLSearchParams({
    page: '1',
    size: '200',
    entity_type: 'CNR',
    journey_status: 'IN_TRANSIT',
    start_time_utc: formatDate(start),
    end_time_utc: formatDate(end, true),
    journey_direction: 'outbound',
    journey_stop_type: 'source',
    'sort[sort_by]': 'created_at',
    'sort[sort_by_order]': 'DESC',
    branch_view: branchFteid,
  })
  const milestones = ['PLANNED', 'BEFORE_ORIGIN', 'AT_ORIGIN', 'IN_TRANSIT', 'AT_DESTINATION', 'IN_RETURN', 'AFTER_DESTINATION', 'CLOSED']
  milestones.forEach((m) => params.append('milestones[]', m))
  ;['long_stoppage', 'route_deviation', 'eway_bill'].forEach((a) => params.append('active_alerts[]', a))
  ;['delay_in_minutes', 'expected_arrival'].forEach((a) => params.append('active_analytics[]', a))
  return params
}

/** Build journey search params for a place (warehouse/DC) using destination_place_fteid / source_place_fteid */
function buildJourneySearchParamsForPlace(
  placeFteid: string,
  direction: BranchJourneyDirection
): URLSearchParams {
  const end = new Date()
  const start = new Date()
  start.setDate(start.getDate() - 32)
  const formatDate = (d: Date, isEnd = false) => {
    const y = d.getUTCFullYear()
    const m = String(d.getUTCMonth() + 1).padStart(2, '0')
    const day = String(d.getUTCDate()).padStart(2, '0')
    const h = '18'
    const min = isEnd ? '29' : '30'
    const s = isEnd ? '59' : '00'
    return `${y}-${m}-${day}+${h}:${min}:${s}`
  }
  const params = new URLSearchParams({
    page: '1',
    size: '200',
    entity_type: 'CNR',
    journey_status: 'IN_TRANSIT',
    start_time_utc: formatDate(start),
    end_time_utc: formatDate(end, true),
    journey_direction: direction,
    journey_stop_type: direction === 'outbound' ? 'source' : 'drop',
    'sort[sort_by]': 'created_at',
    'sort[sort_by_order]': 'DESC',
  })
  params.append('destination_place_fteid', placeFteid)
  const milestones = ['PLANNED', 'BEFORE_ORIGIN', 'AT_ORIGIN', 'IN_TRANSIT', 'AT_DESTINATION', 'IN_RETURN', 'AFTER_DESTINATION', 'CLOSED']
  milestones.forEach((m) => params.append('milestones[]', m))
  ;['long_stoppage', 'route_deviation', 'eway_bill'].forEach((a) => params.append('active_alerts[]', a))
  ;['delay_in_minutes', 'expected_arrival'].forEach((a) => params.append('active_analytics[]', a))
  return params
}

/** Build journey search params for a consignee using consignee_fteid (same structure as sample curl). */
function buildJourneySearchParamsForConsignee(
  consigneeFteid: string,
  direction: BranchJourneyDirection
): URLSearchParams {
  const end = new Date()
  const start = new Date()
  start.setDate(start.getDate() - 32)
  const formatDate = (d: Date, isEnd = false) => {
    const y = d.getUTCFullYear()
    const m = String(d.getUTCMonth() + 1).padStart(2, '0')
    const day = String(d.getUTCDate()).padStart(2, '0')
    const h = '18'
    const min = isEnd ? '29' : '30'
    const s = isEnd ? '59' : '00'
    return `${y}-${m}-${day}+${h}:${min}:${s}`
  }
  const params = new URLSearchParams({
    page: '1',
    size: '200',
    entity_type: 'CNR',
    journey_status: 'IN_TRANSIT',
    start_time_utc: formatDate(start),
    end_time_utc: formatDate(end, true),
    journey_direction: direction,
    journey_stop_type: direction === 'outbound' ? 'source' : 'drop',
    consignee_fteid: consigneeFteid,
    'sort[sort_by]': 'created_at',
    'sort[sort_by_order]': 'DESC',
  })
  const milestones = ['PLANNED', 'BEFORE_ORIGIN', 'AT_ORIGIN', 'IN_TRANSIT', 'AT_DESTINATION', 'IN_RETURN', 'AFTER_DESTINATION', 'CLOSED']
  milestones.forEach((m) => params.append('milestones[]', m))
  ;['long_stoppage', 'route_deviation', 'eway_bill'].forEach((a) => params.append('active_alerts[]', a))
  ;['delay_in_minutes', 'expected_arrival'].forEach((a) => params.append('active_analytics[]', a))
  return params
}

async function fetchJourneysForBranchDirection(
  branchFteid: string,
  direction: BranchJourneyDirection,
  placeFteid?: string
): Promise<ActiveJourneyForBranch[]> {
  const apiPath = '/api/journey-snapshot/v1/journeys/search'
  const params = buildJourneySearchParams(branchFteid, direction, placeFteid)
  try {
    const token = TokenManager.getAccessToken()
    if (!token) return []
    const userContext = TokenManager.getUserContext()
    const headers: Record<string, string> = { Accept: 'application/json', Authorization: `Bearer ${token}` }
    if (userContext?.orgId) headers['X-FT-ORGID'] = userContext.orgId
    if (userContext?.userId) headers['X-FT-USERID'] = userContext.userId
    const url = buildFtTmsUrl(`${apiPath}?${params}`)
    console.log(`[JourneySearch] ${direction} URL:`, url)
    const res = await fetch(url, { method: 'GET', headers, credentials: resolveCredentials(url) })
    const data = (await res.json()) as { success?: boolean; data?: { journey_data?: JourneyDataItem[] }; journey_data?: JourneyDataItem[] }
    console.log(`[JourneySearch] ${direction} response:`, JSON.stringify(data).slice(0, 500))
    const list = data?.data?.journey_data ?? data?.journey_data
    console.log(`[JourneySearch] ${direction} journey_data count:`, list?.length ?? 'none/not-array')
    if (!Array.isArray(list)) return []
    return list.map((j: JourneyDataItem) => {
      const from = j.from ?? {}
      const to = j.to ?? {}
      const fromLat = typeof from.lat === 'number' ? from.lat : undefined
      const fromLng = typeof from.lng === 'number' ? from.lng : undefined
      const toLat = typeof to.lat === 'number' ? to.lat : undefined
      const toLng = typeof to.lng === 'number' ? to.lng : undefined
      const fromLabel = typeof from.label === 'string' ? from.label : 'Origin'
      const toLabel = typeof to.label === 'string' ? to.label : (to as any).consignee_name ?? 'Destination'
      if (direction === 'outbound') {
        return {
          journey_id: j.journey_fteid ?? (j as any).journey_id ?? `j-${Math.random().toString(36).slice(2, 11)}`,
          destination_latitude: toLat,
          destination_longitude: toLng,
          destination_city: toLabel,
          consignee_fteid: (to as any).fteid ?? (to as any).consignee_fteid,
          ...j,
        }
      }
      // inbound: facility is "to", consignor is "from"
      return {
        journey_id: j.journey_fteid ?? (j as any).journey_id ?? `j-${Math.random().toString(36).slice(2, 11)}`,
        origin_latitude: fromLat,
        origin_longitude: fromLng,
        origin_city: fromLabel,
        destination_latitude: toLat,
        destination_longitude: toLng,
        destination_city: toLabel,
        ...j,
      }
    })
  } catch {
    return []
  }
}

/**
 * Fetch both outbound (source) and inbound (drop) active journeys for a branch.
 * Outbound: facility is source → arcs facility → consignee (to).
 * Inbound: facility is drop → arcs consignor (from) → facility.
 */
export async function fetchBranchJourneysOutboundAndInbound(
  branchFteid: string
): Promise<{ outbound: ActiveJourneyForBranch[]; inbound: ActiveJourneyForBranch[] }> {
  const [outbound, inbound] = await Promise.all([
    fetchJourneysForBranchDirection(branchFteid, 'outbound'),
    fetchJourneysForBranchDirection(branchFteid, 'inbound'),
  ])
  return { outbound, inbound }
}

/** Fetch journeys for a place (warehouse/DC) using destination_place_fteid in journey snapshot search */
async function fetchJourneysForPlaceDirection(
  placeFteid: string,
  direction: BranchJourneyDirection
): Promise<ActiveJourneyForBranch[]> {
  const apiPath = '/api/journey-snapshot/v1/journeys/search'
  const params = buildJourneySearchParamsForPlace(placeFteid, direction)
  try {
    const token = TokenManager.getAccessToken()
    if (!token) return []
    const userContext = TokenManager.getUserContext()
    const headers: Record<string, string> = { Accept: 'application/json', Authorization: `Bearer ${token}` }
    if (userContext?.orgId) headers['X-FT-ORGID'] = userContext.orgId
    if (userContext?.userId) headers['X-FT-USERID'] = userContext.userId
    const url = buildFtTmsUrl(`${apiPath}?${params}`)
    const res = await fetch(url, { method: 'GET', headers, credentials: resolveCredentials(url) })
    const data = (await res.json()) as { success?: boolean; data?: { journey_data?: JourneyDataItem[] }; journey_data?: JourneyDataItem[] }
    const list = data?.data?.journey_data ?? data?.journey_data
    if (!Array.isArray(list)) return []
    return list.map((j: JourneyDataItem) => {
      const from = j.from ?? {}
      const to = j.to ?? {}
      const fromLat = typeof from.lat === 'number' ? from.lat : undefined
      const fromLng = typeof from.lng === 'number' ? from.lng : undefined
      const toLat = typeof to.lat === 'number' ? to.lat : undefined
      const toLng = typeof to.lng === 'number' ? to.lng : undefined
      const fromLabel = typeof from.label === 'string' ? from.label : 'Origin'
      const toLabel = typeof to.label === 'string' ? to.label : (to as any).consignee_name ?? 'Destination'
      if (direction === 'outbound') {
        return {
          journey_id: j.journey_fteid ?? (j as any).journey_id ?? `j-${Math.random().toString(36).slice(2, 11)}`,
          destination_latitude: toLat,
          destination_longitude: toLng,
          destination_city: toLabel,
          consignee_fteid: (to as any).fteid ?? (to as any).consignee_fteid,
          ...j,
        }
      }
      return {
        journey_id: j.journey_fteid ?? (j as any).journey_id ?? `j-${Math.random().toString(36).slice(2, 11)}`,
        origin_latitude: fromLat,
        origin_longitude: fromLng,
        origin_city: fromLabel,
        destination_latitude: toLat,
        destination_longitude: toLng,
        destination_city: toLabel,
        ...j,
      }
    })
  } catch {
    return []
  }
}

/**
 * Fetch both outbound and inbound active journeys for a place (same shape as branch).
 */
export async function fetchPlaceJourneysOutboundAndInbound(
  placeFteid: string
): Promise<{ outbound: ActiveJourneyForBranch[]; inbound: ActiveJourneyForBranch[] }> {
  const [outbound, inbound] = await Promise.all([
    fetchJourneysForPlaceDirection(placeFteid, 'outbound'),
    fetchJourneysForPlaceDirection(placeFteid, 'inbound'),
  ])
  return { outbound, inbound }
}

/** Fetch journeys for a consignee using consignee_fteid in journey snapshot search */
async function fetchJourneysForConsigneeDirection(
  consigneeFteid: string,
  direction: BranchJourneyDirection
): Promise<ActiveJourneyForBranch[]> {
  const apiPath = '/api/journey-snapshot/v1/journeys/search'
  const params = buildJourneySearchParamsForConsignee(consigneeFteid, direction)
  try {
    const token = TokenManager.getAccessToken()
    if (!token) return []
    const userContext = TokenManager.getUserContext()
    const headers: Record<string, string> = { Accept: 'application/json', Authorization: `Bearer ${token}` }
    if (userContext?.orgId) headers['X-FT-ORGID'] = userContext.orgId
    if (userContext?.userId) headers['X-FT-USERID'] = userContext.userId
    const url = buildFtTmsUrl(`${apiPath}?${params}`)
    const res = await fetch(url, { method: 'GET', headers, credentials: resolveCredentials(url) })
    const data = (await res.json()) as { success?: boolean; data?: { journey_data?: JourneyDataItem[] }; journey_data?: JourneyDataItem[] }
    const list = data?.data?.journey_data ?? data?.journey_data
    if (!Array.isArray(list)) return []
    return list.map((j: JourneyDataItem) => {
      const from = j.from ?? {}
      const to = j.to ?? {}
      const fromLat = typeof from.lat === 'number' ? from.lat : undefined
      const fromLng = typeof from.lng === 'number' ? from.lng : undefined
      const toLat = typeof to.lat === 'number' ? to.lat : undefined
      const toLng = typeof to.lng === 'number' ? to.lng : undefined
      const fromLabel = typeof from.label === 'string' ? from.label : 'Origin'
      const toLabel = typeof to.label === 'string' ? to.label : (to as any).consignee_name ?? 'Destination'
      if (direction === 'outbound') {
        return {
          journey_id: j.journey_fteid ?? (j as any).journey_id ?? `j-${Math.random().toString(36).slice(2, 11)}`,
          destination_latitude: toLat,
          destination_longitude: toLng,
          destination_city: toLabel,
          consignee_fteid: (to as any).fteid ?? (to as any).consignee_fteid,
          ...j,
        }
      }
      return {
        journey_id: j.journey_fteid ?? (j as any).journey_id ?? `j-${Math.random().toString(36).slice(2, 11)}`,
        origin_latitude: fromLat,
        origin_longitude: fromLng,
        origin_city: fromLabel,
        destination_latitude: toLat,
        destination_longitude: toLng,
        destination_city: toLabel,
        ...j,
      }
    })
  } catch {
    return []
  }
}

/**
 * Fetch both outbound and inbound active journeys for a consignee (same shape as branch).
 */
export async function fetchConsigneeJourneysOutboundAndInbound(
  consigneeFteid: string
): Promise<{ outbound: ActiveJourneyForBranch[]; inbound: ActiveJourneyForBranch[] }> {
  const [outbound, inbound] = await Promise.all([
    fetchJourneysForConsigneeDirection(consigneeFteid, 'outbound'),
    fetchJourneysForConsigneeDirection(consigneeFteid, 'inbound'),
  ])
  return { outbound, inbound }
}

/**
 * Fetch active (in-transit) journeys for a branch for the Network map arcs (outbound only).
 * Uses journey-snapshot/v1/journeys/search with branch_view to get journey_data;
 * destination (consignee) lat/lng come from the "to" key.
 */
export const fetchActiveJourneysForBranch = async (branchFteid: string): Promise<ActiveJourneyForBranch[]> => {
  return fetchJourneysForBranchDirection(branchFteid, 'outbound')
}

/** Trip for map: current position, destination, and path. Only active (IN_TRANSIT) journeys. */
export interface TripForMap {
  journey_id: string
  current_lat: number
  current_lng: number
  dest_lat: number
  dest_lng: number
  /** Path from API (array of [lng, lat]); if present, use for path layer instead of current→dest line. */
  path?: [number, number][]
  origin_lat?: number
  origin_lng?: number
  vehicle_number?: string
  destination_city?: string
  origin_city?: string
}

/**
 * Fetch current vehicle location for a journey from the tracking details API.
 * GET /api/journey-snapshot/v1/journeys/{journeyId}/details/tracking
 */
export async function fetchJourneyTrackingDetails(
  journeyId: string,
  direction: BranchJourneyDirection = 'outbound'
): Promise<{ current_lat: number; current_lng: number } | null> {
  if (!journeyId) return null
  const apiPath = `/api/journey-snapshot/v1/journeys/${encodeURIComponent(journeyId)}/details/tracking`
  const params = new URLSearchParams({
    entity_type: 'CNR',
    journey_stop_type: direction === 'outbound' ? 'source' : 'drop',
    journey_direction: direction,
  })
  try {
    const token = TokenManager.getAccessToken()
    if (!token) return null
    const userContext = TokenManager.getUserContext()
    const headers: Record<string, string> = { Accept: 'application/json', Authorization: `Bearer ${token}` }
    if (userContext?.orgId) headers['X-FT-ORGID'] = userContext.orgId
    if (userContext?.userId) headers['X-FT-USERID'] = userContext.userId
    const url = buildFtTmsUrl(`${apiPath}?${params}`)
    const res = await fetch(url, { method: 'GET', headers, credentials: resolveCredentials(url) })
    const data = (await res.json()) as {
      success?: boolean
      data?: {
        current_latitude?: number
        current_longitude?: number
        latitude?: number
        longitude?: number
        location?: { latitude?: number; longitude?: number; lat?: number; lng?: number }
        [k: string]: unknown
      }
      [k: string]: unknown
    }
    if (!data?.success && data?.data == null) return null
    const d = data.data ?? data
    const lat =
      (d as any).current_latitude ??
      (d as any).latitude ??
      (d as any).location?.latitude ??
      (d as any).location?.lat
    const lng =
      (d as any).current_longitude ??
      (d as any).longitude ??
      (d as any).location?.longitude ??
      (d as any).location?.lng
    if (typeof lat === 'number' && typeof lng === 'number') return { current_lat: lat, current_lng: lng }
    return null
  } catch {
    return null
  }
}

/**
 * Fetch journey path (tracking path) for drawing the route on the map.
 * GET /api/journey-snapshot/v1/journeys/{journeyId}/details/tracking/path
 */
export async function fetchJourneyTrackingPath(
  journeyId: string,
  direction: BranchJourneyDirection = 'outbound'
): Promise<[number, number][] | null> {
  if (!journeyId) return null
  const apiPath = `/api/journey-snapshot/v1/journeys/${encodeURIComponent(journeyId)}/details/tracking/path`
  const params = new URLSearchParams({
    entity_type: 'CNR',
    journey_stop_type: direction === 'outbound' ? 'source' : 'drop',
    journey_direction: direction,
  })
  try {
    const token = TokenManager.getAccessToken()
    if (!token) return null
    const userContext = TokenManager.getUserContext()
    const headers: Record<string, string> = { Accept: 'application/json', Authorization: `Bearer ${token}` }
    if (userContext?.orgId) headers['X-FT-ORGID'] = userContext.orgId
    if (userContext?.userId) headers['X-FT-USERID'] = userContext.userId
    const url = buildFtTmsUrl(`${apiPath}?${params}`)
    const res = await fetch(url, { method: 'GET', headers, credentials: resolveCredentials(url) })
    const data = (await res.json()) as {
      success?: boolean
      data?: unknown
      path?: [number, number][] | Array<{ lat?: number; lng?: number; latitude?: number; longitude?: number }>
      coordinates?: [number, number][]
      [k: string]: unknown
    }
    if (!data?.success && data?.data == null && !data?.path && !data?.coordinates) return null
    const raw = (data as any).data ?? data.path ?? data.coordinates ?? (data as any).points
    if (!raw || !Array.isArray(raw) || raw.length < 2) return null
    const path: [number, number][] = raw.map((p: any) => {
      if (Array.isArray(p) && p.length >= 2) return [Number(p[0]), Number(p[1])] as [number, number]
      const lng = p.longitude ?? p.lng ?? p[0]
      const lat = p.latitude ?? p.lat ?? p[1]
      return [Number(lng), Number(lat)] as [number, number]
    }).filter((pt: [number, number]) => Number.isFinite(pt[0]) && Number.isFinite(pt[1]))
    return path.length >= 2 ? path : null
  } catch {
    return null
  }
}

const TRIP_MILESTONES_ACTIVE = ['PLANNED', 'BEFORE_ORIGIN', 'AT_ORIGIN', 'IN_TRANSIT', 'AT_DESTINATION', 'IN_RETURN', 'AFTER_DESTINATION']

function buildActiveTripsSearchParams(
  facilityType: 'branch' | 'warehouse' | 'consignee',
  facilityFteid: string,
  direction: BranchJourneyDirection
): URLSearchParams {
  const end = new Date()
  const start = new Date()
  start.setDate(start.getDate() - 32)
  const formatDate = (d: Date, isEnd = false) => {
    const y = d.getUTCFullYear()
    const m = String(d.getUTCMonth() + 1).padStart(2, '0')
    const day = String(d.getUTCDate()).padStart(2, '0')
    const h = '18'
    const min = isEnd ? '29' : '30'
    const s = isEnd ? '59' : '00'
    return `${y}-${m}-${day}+${h}:${min}:${s}`
  }
  const params = new URLSearchParams({
    page: '1',
    size: '500',
    entity_type: 'CNR',
    journey_status: 'IN_TRANSIT',
    start_time_utc: formatDate(start),
    end_time_utc: formatDate(end, true),
    journey_direction: direction,
    journey_stop_type: direction === 'outbound' ? 'source' : 'drop',
    'sort[sort_by]': 'created_at',
    'sort[sort_by_order]': 'DESC',
  })
  if (facilityType === 'branch') params.set('branch_view', facilityFteid)
  else if (facilityType === 'warehouse') params.set('destination_place_fteid', facilityFteid)
  else params.set('consignee_fteid', facilityFteid)
  TRIP_MILESTONES_ACTIVE.forEach((m) => params.append('milestones[]', m))
  ;['delay_in_minutes', 'expected_arrival'].forEach((a) => params.append('active_analytics[]', a))
  return params
}

/**
 * Fetch active (IN_TRANSIT only) trips for a facility for the "View trips" map.
 * Returns journeys with current position and destination for path drawing.
 * Uses journey-snapshot/v1/journeys/search; prefers data.journeys (current_latitude/longitude), falls back to journey_data (from/to).
 */
export async function fetchActiveTripJourneysForFacility(
  facilityType: 'branch' | 'warehouse' | 'consignee',
  facilityFteid: string,
  direction: BranchJourneyDirection = 'outbound'
): Promise<TripForMap[]> {
  const apiPath = '/api/journey-snapshot/v1/journeys/search'
  const params = buildActiveTripsSearchParams(facilityType, facilityFteid, direction)
  try {
    const token = TokenManager.getAccessToken()
    if (!token) return []
    const userContext = TokenManager.getUserContext()
    const headers: Record<string, string> = { Accept: 'application/json', Authorization: `Bearer ${token}` }
    if (userContext?.orgId) headers['X-FT-ORGID'] = userContext.orgId
    if (userContext?.userId) headers['X-FT-USERID'] = userContext.userId
    const url = buildFtTmsUrl(`${apiPath}?${params}`)
    const res = await fetch(url, { method: 'GET', headers, credentials: resolveCredentials(url) })
    const data = (await res.json()) as {
      success?: boolean
      data?: {
        journeys?: Array<{
          journey_id?: string
          current_latitude?: number
          current_longitude?: number
          destination_latitude?: number
          destination_longitude?: number
          origin_latitude?: number
          origin_longitude?: number
          vehicle_number?: string
          destination_city?: string
          origin_city?: string
          [k: string]: unknown
        }>
        journey_data?: Array<{
          journey_fteid?: string
          from?: { lat?: number; lng?: number; label?: string }
          to?: { lat?: number; lng?: number; label?: string; consignee_name?: string }
        }>
      }
    }
    if (!data?.success || !data?.data) return []

    const journeys = data.data.journeys
    if (Array.isArray(journeys) && journeys.length > 0) {
      const out: TripForMap[] = []
      for (const j of journeys) {
        const curLat = j.current_latitude ?? (j as any).current_lat
        const curLng = j.current_longitude ?? (j as any).current_lng
        const destLat = j.destination_latitude ?? (j as any).destination_lat
        const destLng = j.destination_longitude ?? (j as any).destination_lng
        if (destLat == null || destLng == null) continue
        const jid = j.journey_id ?? (j as any).journey_fteid ?? `j-${Math.random().toString(36).slice(2, 11)}`
        out.push({
          journey_id: jid,
          current_lat: curLat ?? 0,
          current_lng: curLng ?? 0,
          dest_lat: destLat,
          dest_lng: destLng,
          origin_lat: j.origin_latitude ?? (j as any).origin_lat,
          origin_lng: j.origin_longitude ?? (j as any).origin_lng,
          vehicle_number: j.vehicle_number,
          destination_city: j.destination_city,
          origin_city: j.origin_city,
        })
      }
      const enriched = await enrichTripsWithTracking(out, direction)
      return enriched.filter(
        (t) =>
          t.dest_lat != null &&
          t.dest_lng != null &&
          typeof t.current_lat === 'number' &&
          typeof t.current_lng === 'number' &&
          (t.current_lat !== 0 || t.current_lng !== 0)
      )
    }

    const journeyData = data.data.journey_data
    if (Array.isArray(journeyData) && journeyData.length > 0) {
      const out: TripForMap[] = []
      for (const j of journeyData) {
        const from = j.from ?? {}
        const to = j.to ?? {}
        const fromLat = typeof from.lat === 'number' ? from.lat : undefined
        const fromLng = typeof from.lng === 'number' ? from.lng : undefined
        const toLat = typeof to.lat === 'number' ? to.lat : undefined
        const toLng = typeof to.lng === 'number' ? to.lng : undefined
        if (toLat == null || toLng == null) continue
        const curLat = fromLat
        const curLng = fromLng
        const jid = (j as any).journey_fteid ?? (j as any).journey_id ?? `j-${Math.random().toString(36).slice(2, 11)}`
        out.push({
          journey_id: jid,
          current_lat: curLat ?? 0,
          current_lng: curLng ?? 0,
          dest_lat: toLat,
          dest_lng: toLng,
          origin_lat: fromLat ?? undefined,
          origin_lng: fromLng ?? undefined,
          destination_city: (to as any).label ?? (to as any).consignee_name,
          origin_city: (from as any).label,
        })
      }
      const enriched = await enrichTripsWithTracking(out, direction)
      return enriched.filter(
        (t) =>
          t.dest_lat != null &&
          t.dest_lng != null &&
          typeof t.current_lat === 'number' &&
          typeof t.current_lng === 'number' &&
          (t.current_lat !== 0 || t.current_lng !== 0)
      )
    }
    return []
  } catch {
    return []
  }
}

/** Enrich trip list with current position and path from tracking APIs (by journey id). */
async function enrichTripsWithTracking(
  trips: TripForMap[],
  direction: BranchJourneyDirection
): Promise<TripForMap[]> {
  const results = await Promise.all(
    trips.map(async (t) => {
      const [loc, path] = await Promise.all([
        fetchJourneyTrackingDetails(t.journey_id, direction),
        fetchJourneyTrackingPath(t.journey_id, direction),
      ])
      const out = { ...t }
      if (loc) {
        out.current_lat = loc.current_lat
        out.current_lng = loc.current_lng
      }
      if (path && path.length >= 2) out.path = path
      return out
    })
  )
  return results
}

/** Response shape from journey-snapshot/v1/journeys/count */
export interface JourneyCountMilestone {
  count: number
  alerts: Record<string, { count?: number; [k: string]: unknown }>
  analytics: Record<string, { count?: number; time_bucket?: Record<string, number>; [k: string]: unknown }>
}

export interface JourneyCountResponse {
  success: boolean
  data: {
    milestone: Record<string, JourneyCountMilestone>
  }
}

/** Sum of journey counts across AT_ORIGIN, IN_TRANSIT, AT_DESTINATION (or all milestones) for display. */
export function getTotalCountFromJourneyCountResponse(data: JourneyCountResponse | null): number {
  if (!data?.data?.milestone) return 0
  const m = data.data.milestone
  const keys = ['AT_ORIGIN', 'IN_TRANSIT', 'AT_DESTINATION'] as const
  return keys.reduce((sum, k) => sum + (m[k]?.count ?? 0), 0)
}

const MILESTONES_ORDER = [
  'PLANNED',
  'BEFORE_ORIGIN',
  'AT_ORIGIN',
  'IN_TRANSIT',
  'AT_DESTINATION',
  'IN_RETURN',
  'AFTER_DESTINATION',
  'CLOSED',
]

function formatDateForCountApi(d: Date, isEnd: boolean): string {
  const y = d.getUTCFullYear()
  const m = String(d.getUTCMonth() + 1).padStart(2, '0')
  const day = String(d.getUTCDate()).padStart(2, '0')
  const h = '18'
  const min = isEnd ? '29' : '30'
  const s = isEnd ? '59' : '00'
  return `${y}-${m}-${day}+${h}:${min}:${s}`
}

/**
 * Fetch journey count by milestone for a branch (Network detail overlay).
 * Uses journey-snapshot/v1/journeys/count with branch_view = branchFteid.
 * @param direction - 'outbound' (source) or 'inbound' (drop)
 */
export const fetchJourneyCountForBranch = async (
  branchFteid: string,
  direction: BranchJourneyDirection = 'outbound',
  _placeFteid?: string
): Promise<JourneyCountResponse | null> => {
  const apiPath = '/api/journey-snapshot/v1/journeys/count'

  let params: URLSearchParams
  if (direction === 'inbound') {
    // Inbound: use branch_view with specific milestones (matches production curl)
    params = new URLSearchParams({
      page: '1',
      size: '20',
      entity_type: 'CNR',
      journey_status: 'IN_TRANSIT',
      start_time_utc: 'Invalid Date',
      end_time_utc: 'Invalid Date',
      journey_direction: 'inbound',
      journey_stop_type: 'drop',
      'sort[sort_by]': 'created_at',
      'sort[sort_by_order]': 'DESC',
      branch_view: branchFteid,
    })
    ;['PLANNED', 'PENDING_PICKUP', 'IN_TRANSIT', 'CLOSED', 'AFTER_DESTINATION'].forEach((m) => params.append('milestones[]', m))
    params.append('active_analytics[]', 'delay_in_minutes')
  } else {
    const end = new Date()
    const start = new Date()
    start.setDate(start.getDate() - 32)
    params = new URLSearchParams({
      page: '1',
      size: '20',
      entity_type: 'CNR',
      journey_status: 'IN_TRANSIT',
      start_time_utc: formatDateForCountApi(start, false),
      end_time_utc: formatDateForCountApi(end, true),
      journey_direction: 'outbound',
      journey_stop_type: 'source',
      'sort[sort_by]': 'created_at',
      'sort[sort_by_order]': 'DESC',
      branch_view: branchFteid,
    })
    MILESTONES_ORDER.forEach((m) => params.append('milestones[]', m))
    ;['long_stoppage', 'route_deviation', 'eway_bill'].forEach((a) =>
      params.append('active_alerts[]', a)
    )
    ;['delay_in_minutes', 'expected_arrival'].forEach((a) =>
      params.append('active_analytics[]', a)
    )
  }

  try {
    const token = TokenManager.getAccessToken()
    if (!token) return null
    const userContext = TokenManager.getUserContext()
    const headers: Record<string, string> = {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    }
    if (userContext?.orgId) headers['X-FT-ORGID'] = userContext.orgId
    if (userContext?.userId) headers['X-FT-USERID'] = userContext.userId
    const url = buildFtTmsUrl(`${apiPath}?${params}`)
    const res = await fetch(url, { method: 'GET', headers, credentials: resolveCredentials(url) })
    const data: JourneyCountResponse = await res.json()
    return data?.success && data?.data?.milestone ? data : null
  } catch {
    return null
  }
}

/**
 * Fetch journey count by milestone for a place (warehouse/DC).
 * Uses journey-snapshot/v1/journeys/count with destination_place_fteid.
 */
export const fetchJourneyCountForPlace = async (
  placeFteid: string,
  direction: BranchJourneyDirection = 'outbound'
): Promise<JourneyCountResponse | null> => {
  const apiPath = '/api/journey-snapshot/v1/journeys/count'
  const end = new Date()
  const start = new Date()
  start.setDate(start.getDate() - 32)
  const params = new URLSearchParams({
    page: '1',
    size: '20',
    entity_type: 'CNR',
    journey_status: 'IN_TRANSIT',
    start_time_utc: formatDateForCountApi(start, false),
    end_time_utc: formatDateForCountApi(end, true),
    journey_direction: direction,
    journey_stop_type: direction === 'outbound' ? 'source' : 'drop',
    destination_place_fteid: placeFteid,
    'sort[sort_by]': 'created_at',
    'sort[sort_by_order]': 'DESC',
  })
  MILESTONES_ORDER.forEach((m) => params.append('milestones[]', m))
  ;['long_stoppage', 'route_deviation', 'eway_bill'].forEach((a) =>
    params.append('active_alerts[]', a)
  )
  ;['delay_in_minutes', 'expected_arrival'].forEach((a) =>
    params.append('active_analytics[]', a)
  )

  try {
    const token = TokenManager.getAccessToken()
    if (!token) return null
    const userContext = TokenManager.getUserContext()
    const headers: Record<string, string> = {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    }
    if (userContext?.orgId) headers['X-FT-ORGID'] = userContext.orgId
    if (userContext?.userId) headers['X-FT-USERID'] = userContext.userId
    const url = buildFtTmsUrl(`${apiPath}?${params}`)
    const res = await fetch(url, { method: 'GET', headers, credentials: resolveCredentials(url) })
    const data: JourneyCountResponse = await res.json()
    return data?.success && data?.data?.milestone ? data : null
  } catch {
    return null
  }
}

/**
 * Fetch journey count by milestone for a consignee.
 * Uses journey-snapshot/v1/journeys/count with consignee_fteid.
 */
export const fetchJourneyCountForConsignee = async (
  consigneeFteid: string,
  direction: BranchJourneyDirection = 'outbound'
): Promise<JourneyCountResponse | null> => {
  const apiPath = '/api/journey-snapshot/v1/journeys/count'
  const end = new Date()
  const start = new Date()
  start.setDate(start.getDate() - 32)
  const params = new URLSearchParams({
    page: '1',
    size: '20',
    entity_type: 'CNR',
    journey_status: 'IN_TRANSIT',
    start_time_utc: formatDateForCountApi(start, false),
    end_time_utc: formatDateForCountApi(end, true),
    journey_direction: direction,
    journey_stop_type: direction === 'outbound' ? 'source' : 'drop',
    consignee_fteid: consigneeFteid,
    'sort[sort_by]': 'created_at',
    'sort[sort_by_order]': 'DESC',
  })
  MILESTONES_ORDER.forEach((m) => params.append('milestones[]', m))
  ;['long_stoppage', 'route_deviation', 'eway_bill'].forEach((a) =>
    params.append('active_alerts[]', a)
  )
  ;['delay_in_minutes', 'expected_arrival'].forEach((a) =>
    params.append('active_analytics[]', a)
  )

  try {
    const token = TokenManager.getAccessToken()
    if (!token) return null
    const userContext = TokenManager.getUserContext()
    const headers: Record<string, string> = {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    }
    if (userContext?.orgId) headers['X-FT-ORGID'] = userContext.orgId
    if (userContext?.userId) headers['X-FT-USERID'] = userContext.userId
    const url = buildFtTmsUrl(`${apiPath}?${params}`)
    const res = await fetch(url, { method: 'GET', headers, credentials: resolveCredentials(url) })
    const data: JourneyCountResponse = await res.json()
    return data?.success && data?.data?.milestone ? data : null
  } catch {
    return null
  }
}

