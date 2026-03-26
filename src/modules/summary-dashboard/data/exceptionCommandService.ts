import { buildFtTmsUrl, ftTmsFetch } from './ftTmsClient'
import { fetchBranchChildren } from './branchApiService'
import { apiCache, CacheTTL } from './apiCache'

export type Severity = 'critical' | 'high' | 'medium' | 'low'
export type ExceptionCategory =
  | 'long_stoppages'
  | 'reporting_delays'
  | 'route_deviations'
  | 'diversions'
  | 'detention'

export type ExceptionStatus = 'new' | 'investigating' | 'assigned' | 'resolved'

export interface AgentAction {
  id: string
  icon: 'alert' | 'message' | 'priority' | 'escalate' | 'call' | 'check' | 'assign'
  label: string
  detail?: string
  timestamp: string
  expandable?: boolean
}

export interface VehicleDetails {
  vehicleNo: string
  journeyId: string
  driverPhone: string
  lastKnownLocation: string
  truckType: string
}

export interface ExceptionItem {
  id: string
  title: string
  category: ExceptionCategory
  severity: Severity
  status: ExceptionStatus
  location: string
  position: [number, number]
  originName: string
  originPosition: [number, number]
  destinationName: string
  destinationPosition: [number, number]
  transporterName: string
  affectedJourneys: number
  durationMins: number
  delayRiskMins: number
  slaBreach: boolean
  responsibleDimension: 'transporter' | 'destination' | 'route'
  responsibleValue: string
  rootCause: string
  startedAt: string
  updatedAt: string
  vehicle: VehicleDetails
  agentActions: AgentAction[]
  aiAssigned: boolean
}

export interface SeveritySummary {
  critical: number
  high: number
  medium: number
  low: number
}

export interface CategorySummary {
  category: ExceptionCategory
  label: string
  count: number
}

export interface TrendItem {
  label: string
  direction: 'up' | 'down' | 'stable'
  detail: string
}

export interface MilestoneBreakdown {
  milestone: string
  count: number
  /** Total delayed journeys (analytics.count) */
  totalDelayed: number
  alerts: { long_stoppage: number; route_deviation: number; transit_delay: number; eway_bill: number }
  delayBuckets: DelayBuckets
}

export interface DelayBuckets {
  /** Delayed 0-6 hours */
  '0-6h': number
  /** Delayed 6-12 hours */
  '6-12h': number
  /** Delayed 12+ hours */
  '12h+': number
}

export interface DimensionCount {
  name: string
  count: number
  /** API fteid for server-side filtering (BRH-xxx for branch, COM-xxx for transporter) */
  fteid?: string
  /** Optional per-delay-bucket counts used by stacked exception drilldown charts. */
  buckets?: Partial<DelayBuckets>
}

/** Result from exception count API (journey-snapshot count with alerts). */
export interface ExceptionCountResult {
  total: number
  /** Total delayed journeys from analytics.count (across all milestones) */
  totalDelayed: number
  categorySummary: CategorySummary[]
  severitySummary: SeveritySummary | null
  milestoneBreakdown: MilestoneBreakdown[]
  delayBuckets: DelayBuckets
  transporterBreakdown: DimensionCount[]
  branchBreakdown: DimensionCount[]
  consigneeBreakdown: DimensionCount[]
  routeBreakdown: DimensionCount[]
}

// --- Constants ---

const CATEGORY_LABELS: Record<ExceptionCategory, string> = {
  long_stoppages: 'Long Stoppages',
  reporting_delays: 'Reporting Delay',
  route_deviations: 'Route Deviations',
  diversions: 'Diversions',
  detention: 'Detention',
}

const LOCATIONS: { name: string; position: [number, number] }[] = [
  { name: 'Solapur Yard', position: [75.91, 17.66] },
  { name: 'Mumbai Port', position: [72.88, 18.95] },
  { name: 'Delhi Hub', position: [77.10, 28.70] },
  { name: 'Bangalore DC', position: [77.59, 12.97] },
  { name: 'Chennai Port', position: [80.27, 13.08] },
  { name: 'Hyderabad Yard', position: [78.49, 17.38] },
  { name: 'Pune Warehouse', position: [73.86, 18.52] },
  { name: 'Kolkata Dock', position: [88.36, 22.57] },
  { name: 'Ahmedabad Hub', position: [72.57, 23.02] },
  { name: 'Jaipur DC', position: [75.79, 26.91] },
  { name: 'Lucknow Yard', position: [80.95, 26.85] },
  { name: 'Nagpur Hub', position: [79.09, 21.15] },
  { name: 'Indore DC', position: [75.86, 22.72] },
  { name: 'Surat Port', position: [72.83, 21.17] },
  { name: 'Coimbatore Yard', position: [76.96, 11.02] },
  { name: 'Visakhapatnam Dock', position: [83.22, 17.69] },
  { name: 'Bhopal Hub', position: [77.41, 23.26] },
  { name: 'Kochi Port', position: [76.27, 9.93] },
  { name: 'Chandigarh DC', position: [76.78, 30.73] },
  { name: 'Vadodara Yard', position: [73.18, 22.31] },
  { name: 'Rajkot Hub', position: [70.80, 22.30] },
  { name: 'Guwahati DC', position: [91.75, 26.14] },
  { name: 'Patna Yard', position: [85.14, 25.59] },
  { name: 'Ranchi Hub', position: [85.33, 23.34] },
  { name: 'Amritsar Yard', position: [74.87, 31.63] },
]

const TRANSPORTERS = [
  'ABC Logistics', 'FastTrack Express', 'Metro Freight', 'National Carriers',
  'Prime Movers', 'SafeHaul Transport', 'SpeedLine Cargo', 'TruckNation',
  'BlueDart Logistics', 'Gati Express', 'Rivigo Freight', 'Delhivery Transport',
]

const ROOT_CAUSES = [
  'Transit stoppage', 'Dock congestion', 'Route deviation detected',
  'Dispatch delay', 'Weather disruption', 'Unloading congestion',
  'Documentation pending', 'Driver unavailability', 'Vehicle breakdown',
  'Traffic congestion', 'Compliance hold', 'Capacity overflow',
]

// Simplified India landmass polygon [lng, lat] — used for point-in-polygon checks
const INDIA_POLY: [number, number][] = [
  [68.5, 35.5], [73.0, 34.0], [77.5, 35.2], [80.2, 33.0], [84.0, 28.2],
  [88.0, 27.5], [92.0, 28.0], [97.3, 27.5], [97.3, 24.0], [93.5, 22.0],
  [89.0, 22.0], [88.8, 21.7], [87.0, 21.5], [85.0, 20.8], [82.5, 17.5],
  [80.3, 15.5], [80.2, 13.5], [80.0, 9.5], [77.5, 8.0], [76.0, 8.5],
  [75.0, 10.0], [74.0, 11.5], [73.5, 13.0], [73.0, 15.5], [72.7, 18.0],
  [72.6, 20.5], [70.0, 21.0], [68.5, 23.2], [68.8, 24.5], [70.5, 26.0],
  [71.0, 28.5], [74.0, 32.5], [68.5, 35.5],
]

function pointInIndia(lng: number, lat: number): boolean {
  let inside = false
  for (let i = 0, j = INDIA_POLY.length - 1; i < INDIA_POLY.length; j = i++) {
    const [xi, yi] = INDIA_POLY[i], [xj, yj] = INDIA_POLY[j]
    if ((yi > lat) !== (yj > lat) && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) {
      inside = !inside
    }
  }
  return inside
}

const VEHICLE_PREFIXES = ['PB', 'MH', 'DL', 'KA', 'TN', 'GJ', 'RJ', 'UP', 'HR', 'AP']
const TRUCK_TYPES = ['XL Container', '20ft Open', '32ft MXL', 'Trailer', '14ft Closed', '24ft Container', '17ft Open']

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]
}

function rand(min: number, max: number): number {
  return Math.round(min + Math.random() * (max - min))
}

function randPhone(): string {
  return `${rand(70, 99)}${rand(10000000, 99999999)}`
}

function generateVehicleNo(): string {
  const prefix = pick(VEHICLE_PREFIXES)
  return `${prefix}${String(rand(1, 99)).padStart(2, '0')}${String.fromCharCode(65 + rand(0, 7))}${String.fromCharCode(65 + rand(0, 7))}${rand(1000, 9999)}`
}

function generateAgentActions(startedAt: Date, severity: Severity, category: ExceptionCategory): AgentAction[] {
  const actions: AgentAction[] = []
  let t = startedAt.getTime()

  const excLabel =
    category === 'long_stoppages' ? 'Stoppage duration exceed 30 min' :
    category === 'reporting_delays' ? 'Vehicle reporting delayed beyond threshold' :
    category === 'route_deviations' ? 'Route deviation detected' :
    category === 'detention' ? 'Detention at origin/destination' :
    'Vehicle diverted from planned route'

  actions.push({ id: `a${actions.length}`, icon: 'alert', label: excLabel, timestamp: new Date(t).toISOString() })
  t += rand(1, 3) * 60000

  const driverPhone = randPhone()
  const transporterPhone = randPhone()

  actions.push({ id: `a${actions.length}`, icon: 'message', label: 'Sent whatsapp message', detail: `Sent to ${driverPhone}`, timestamp: new Date(t).toISOString(), expandable: true })
  t += rand(2, 5) * 60000

  if (severity === 'critical' || severity === 'high') {
    actions.push({ id: `a${actions.length}`, icon: 'priority', label: `Priority upgraded to ${severity === 'critical' ? 'high(p1)' : 'medium(p2)'}`, timestamp: new Date(t).toISOString() })
    t += rand(1, 3) * 60000

    if (category === 'long_stoppages') {
      actions.push({ id: `a${actions.length}`, icon: 'assign', label: 'Stoppage changed to L2', timestamp: new Date(t).toISOString() })
      t += rand(2, 4) * 60000
    }
  }

  actions.push({ id: `a${actions.length}`, icon: 'escalate', label: 'Escalating to transporter', timestamp: new Date(t).toISOString() })
  t += rand(1, 3) * 60000

  actions.push({ id: `a${actions.length}`, icon: 'call', label: 'Calling transporter', detail: `Calling ${transporterPhone}`, timestamp: new Date(t).toISOString(), expandable: true })
  t += rand(2, 5) * 60000

  actions.push({ id: `a${actions.length}`, icon: 'call', label: 'Calling driver', detail: `Calling ${driverPhone}`, timestamp: new Date(t).toISOString(), expandable: true })
  t += rand(2, 4) * 60000

  actions.push({ id: `a${actions.length}`, icon: 'check', label: 'Checking breakdown conditions', timestamp: new Date(t).toISOString() })

  return actions
}

let _cached: ExceptionItem[] | null = null // v4: polygon-based India boundary

function generateExceptions(count: number = 125): ExceptionItem[] {
  if (_cached) return _cached

  const categoriesNoDetention: ExceptionCategory[] = [
    'long_stoppages', 'reporting_delays',
    'route_deviations', 'diversions',
  ]
  const severities: Severity[] = ['critical', 'high', 'medium', 'low']
  const statuses: ExceptionStatus[] = ['new', 'investigating', 'assigned', 'resolved']
  const dims: ExceptionItem['responsibleDimension'][] = ['transporter', 'destination', 'route']

  const items: ExceptionItem[] = []
  for (let i = 0; i < count; i++) {
    const loc = pick(LOCATIONS)
    const cat = pick(categoriesNoDetention)
    const sev = severities[Math.random() < 0.1 ? 0 : Math.random() < 0.3 ? 1 : Math.random() < 0.65 ? 2 : 3]
    const transporter = pick(TRANSPORTERS)
    const dim = pick(dims)

    const started = new Date(Date.now() - rand(5, 300) * 60000)

    const originLoc = pick(LOCATIONS)
    let destLoc = pick(LOCATIONS)
    while (destLoc.name === originLoc.name) destLoc = pick(LOCATIONS)

    const progress = 0.2 + Math.random() * 0.6
    let vehiclePos: [number, number] = [
      originLoc.position[0] + (destLoc.position[0] - originLoc.position[0]) * progress,
      originLoc.position[1] + (destLoc.position[1] - originLoc.position[1]) * progress,
    ]
    // Try adding jitter, retry up to 5 times to stay on land, fallback to no-jitter interpolation
    for (let attempt = 0; attempt < 5; attempt++) {
      const jitterScale = 0.4 / (attempt + 1)
      const candidate: [number, number] = [
        vehiclePos[0] + (Math.random() - 0.5) * jitterScale,
        vehiclePos[1] + (Math.random() - 0.5) * jitterScale,
      ]
      if (pointInIndia(candidate[0], candidate[1])) { vehiclePos = candidate; break }
    }
    if (!pointInIndia(vehiclePos[0], vehiclePos[1])) {
      vehiclePos = originLoc.position
    }

    items.push({
      id: `EXC-${String(i + 1).padStart(4, '0')}`,
      title: `${CATEGORY_LABELS[cat]} — ${loc.name}`,
      category: cat,
      severity: sev,
      status: sev === 'critical' ? pick(['new', 'investigating']) : pick(statuses),
      location: loc.name,
      position: vehiclePos,
      originName: originLoc.name,
      originPosition: originLoc.position,
      destinationName: destLoc.name,
      destinationPosition: destLoc.position,
      transporterName: transporter,
      affectedJourneys: rand(1, 12),
      durationMins: rand(10, 240),
      delayRiskMins: rand(0, 180),
      slaBreach: Math.random() < 0.2,
      responsibleDimension: dim,
      responsibleValue: dim === 'transporter' ? transporter : dim === 'destination' ? loc.name : `Route-${rand(1, 20)}`,
      rootCause: pick(ROOT_CAUSES),
      startedAt: started.toISOString(),
      updatedAt: new Date(Date.now() - rand(0, 30) * 60000).toISOString(),
      vehicle: {
        vehicleNo: generateVehicleNo(),
        journeyId: `JRN-${rand(10000, 99999)}`,
        driverPhone: randPhone(),
        lastKnownLocation: `${originLoc.name}`,
        truckType: pick(TRUCK_TYPES),
      },
      agentActions: generateAgentActions(started, sev, cat),
      aiAssigned: sev === 'critical' || (sev === 'high' && Math.random() < 0.5),
    })
  }

  // Detention sample data: different number of vehicles per origin so hexbin heights vary
  const detentionOriginCounts: { originIndex: number; vehicles: number }[] = [
    { originIndex: 0, vehicles: 3 },   // Solapur Yard
    { originIndex: 1, vehicles: 12 },  // Mumbai Port
    { originIndex: 2, vehicles: 5 },    // Delhi Hub
    { originIndex: 3, vehicles: 8 },    // Bangalore DC
    { originIndex: 4, vehicles: 15 },  // Chennai Port
    { originIndex: 5, vehicles: 6 },    // Hyderabad Yard
    { originIndex: 6, vehicles: 2 },   // Pune Warehouse
    { originIndex: 7, vehicles: 9 },   // Kolkata Dock
    { originIndex: 8, vehicles: 4 },   // Ahmedabad Hub
    { originIndex: 9, vehicles: 11 },  // Jaipur DC
  ]
  let excId = count + 1
  for (const { originIndex, vehicles } of detentionOriginCounts) {
    const originLoc = LOCATIONS[originIndex]
    const destLoc = LOCATIONS[(originIndex + 5) % LOCATIONS.length]
    for (let v = 0; v < vehicles; v++) {
      const started = new Date(Date.now() - rand(5, 300) * 60000)
      const jitter = 0.002
      const position: [number, number] = [
        originLoc.position[0] + (Math.random() - 0.5) * jitter,
        originLoc.position[1] + (Math.random() - 0.5) * jitter,
      ]
      items.push({
        id: `EXC-${String(excId++).padStart(4, '0')}`,
        title: `Detention — ${originLoc.name}`,
        category: 'detention',
        severity: rand(1, 10) <= 3 ? 'critical' : rand(1, 10) <= 6 ? 'high' : 'medium',
        status: pick(statuses),
        location: originLoc.name,
        position,
        originName: originLoc.name,
        originPosition: originLoc.position,
        destinationName: destLoc.name,
        destinationPosition: destLoc.position,
        transporterName: pick(TRANSPORTERS),
        affectedJourneys: rand(1, 8),
        durationMins: rand(30, 360),
        delayRiskMins: rand(0, 120),
        slaBreach: Math.random() < 0.25,
        responsibleDimension: pick(dims),
        responsibleValue: originLoc.name,
        rootCause: 'Detention at origin/destination',
        startedAt: started.toISOString(),
        updatedAt: new Date(Date.now() - rand(0, 30) * 60000).toISOString(),
        vehicle: {
          vehicleNo: generateVehicleNo(),
          journeyId: `JRN-${rand(10000, 99999)}`,
          driverPhone: randPhone(),
          lastKnownLocation: `${originLoc.name}`,
          truckType: pick(TRUCK_TYPES),
        },
        agentActions: generateAgentActions(started, 'high', 'detention'),
        aiAssigned: Math.random() < 0.5,
      })
    }
  }

  items.sort((a, b) => {
    const sOrder: Record<Severity, number> = { critical: 0, high: 1, medium: 2, low: 3 }
    return sOrder[a.severity] - sOrder[b.severity]
  })

  _cached = items
  return items
}

// --- Public API ---

/** Journey snapshot count API response shape (alerts + analytics per milestone). */
interface JourneyCountMilestone {
  count?: number
  alerts?: Record<string, { count?: number }>
  analytics?: {
    /** Total delayed journeys in this milestone */
    count?: number
    delay_in_minutes?: { count?: number; time_bucket?: Record<string, number> }
    expected_arrival?: { count?: number; time_bucket?: Record<string, number> }
    [k: string]: unknown
  }
}
interface JourneyCountApiResponse {
  success?: boolean
  data?: { milestone?: Record<string, JourneyCountMilestone> }
}

/**
 * Fetch exception counts from journey-snapshot count API (alerts aggregated across milestones).
 * Use this for the exceptions tab summary/doughnut so the tab loads fast without fetching full list.
 */
export async function fetchExceptionCountFromApi(): Promise<ExceptionCountResult | null> {
  return apiCache.dedupNullable<ExceptionCountResult | null>('exception:count', CacheTTL.DIMENSION_DATA, async () => {
  try {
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
      size: '20',
      entity_type: 'CNR',
      journey_status: 'IN_TRANSIT',
      start_time_utc: fmt(start, false),
      end_time_utc: fmt(end, true),
      journey_direction: 'outbound',
      journey_stop_type: 'source',
      'sort[sort_by]': 'created_at',
      'sort[sort_by_order]': 'DESC',
    })
    ;['PLANNED', 'BEFORE_ORIGIN', 'AT_ORIGIN', 'IN_TRANSIT', 'AT_DESTINATION', 'IN_RETURN', 'AFTER_DESTINATION', 'CLOSED'].forEach((m) =>
      params.append('milestones[]', m)
    )
    ;['long_stoppage', 'route_deviation', 'transit_delay', 'eway_bill'].forEach((a) => params.append('active_alerts[]', a))
    ;['delay_in_minutes', 'expected_arrival'].forEach((a) => params.append('active_analytics[]', a))
    params.append('analytics_names[]', 'delay_in_minutes')

    const url = `${buildFtTmsUrl('/api/journey-snapshot/v1/journeys/count')}?${params}`
    const res = await ftTmsFetch(url, { method: 'GET' })
    const data: JourneyCountApiResponse = await res.json()
    if (!data?.success || !data?.data?.milestone) return null

    const milestoneMap = data.data.milestone
    let longStoppage = 0
    let routeDeviation = 0
    let transitDelay = 0
    let totalDelayed = 0
    const milestoneBreakdown: MilestoneBreakdown[] = []
    const delayBuckets: DelayBuckets = { '0-6h': 0, '6-12h': 0, '12h+': 0 }

    for (const [mName, m] of Object.entries(milestoneMap)) {
      const alerts = m?.alerts ?? {}
      const ls = alerts.long_stoppage?.count ?? 0
      const rd = alerts.route_deviation?.count ?? 0
      const td = alerts.transit_delay?.count ?? 0
      longStoppage += ls
      routeDeviation += rd
      transitDelay += td

      // analytics.count = total delayed journeys in this milestone
      const milestoneDelayed = m?.analytics?.count ?? 0
      totalDelayed += milestoneDelayed

      // delay_in_minutes.time_bucket = breakdown of delays by duration
      const delayAnalytics = m?.analytics?.delay_in_minutes
      const mDelayBuckets: DelayBuckets = { '0-6h': 0, '6-12h': 0, '12h+': 0 }
      if (delayAnalytics?.time_bucket) {
        const tb = delayAnalytics.time_bucket
        mDelayBuckets['0-6h'] = tb['0-6h'] ?? 0
        mDelayBuckets['6-12h'] = tb['6-12h'] ?? 0
        mDelayBuckets['12h+'] = tb['12h'] ?? tb['12h+'] ?? 0
      }

      milestoneBreakdown.push({
        milestone: mName,
        count: m?.count ?? 0,
        totalDelayed: milestoneDelayed,
        alerts: { long_stoppage: ls, route_deviation: rd, transit_delay: td, eway_bill: 0 },
        delayBuckets: mDelayBuckets,
      })

      // Aggregate delay buckets across all milestones
      delayBuckets['0-6h'] += mDelayBuckets['0-6h']
      delayBuckets['6-12h'] += mDelayBuckets['6-12h']
      delayBuckets['12h+'] += mDelayBuckets['12h+']
    }

    const total = longStoppage + routeDeviation + transitDelay
    console.log(`[ExceptionCount] Alerts: ${total} (LS=${longStoppage} RD=${routeDeviation} TD=${transitDelay}) | Delayed analytics: ${totalDelayed} | Delay buckets: 0-6h=${delayBuckets['0-6h']} 6-12h=${delayBuckets['6-12h']} 12h+=${delayBuckets['12h+']}`)
    const categorySummary: CategorySummary[] = [
      { category: 'long_stoppages', label: CATEGORY_LABELS.long_stoppages, count: longStoppage },
      { category: 'reporting_delays', label: CATEGORY_LABELS.reporting_delays, count: transitDelay },
      { category: 'route_deviations', label: CATEGORY_LABELS.route_deviations, count: routeDeviation },
      { category: 'diversions', label: CATEGORY_LABELS.diversions, count: 0 },
      { category: 'detention', label: CATEGORY_LABELS.detention, count: 0 },
    ]
    return {
      total,
      totalDelayed,
      categorySummary,
      severitySummary: null,
      milestoneBreakdown,
      delayBuckets,
      transporterBreakdown: [],
      branchBreakdown: [],
      consigneeBreakdown: [],
      routeBreakdown: [],
    }
  } catch (e) {
    if (import.meta.env.DEV) console.warn('[ExceptionCount] Count API failed, using fallback:', e)
    return null
  }
  })
}

/** Search API response shape for dimension breakdowns. */
export interface ExceptionSearchJourney {
  journey_id?: string
  transporter_name?: string
  origin_city?: string
  destination_city?: string
  primary_alert?: string
  journey_status?: string
  [key: string]: unknown
}
interface ExceptionSearchApiResponse {
  success?: boolean
  data?: { journeys?: ExceptionSearchJourney[]; journey_data?: ExceptionSearchJourney[] }
}

/**
 * Shared search API call used by both dimension breakdowns and vehicle bearing enrichment.
 * Cached with 5min TTL + in-flight dedup to prevent duplicate requests.
 */
export function fetchSearchJourneys(): Promise<ExceptionSearchJourney[]> {
  return apiCache.dedup<ExceptionSearchJourney[]>('search:journeys', CacheTTL.SEARCH_DATA, async () => {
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
    ;['PLANNED', 'BEFORE_ORIGIN', 'AT_ORIGIN', 'IN_TRANSIT', 'AT_DESTINATION', 'IN_RETURN', 'AFTER_DESTINATION', 'CLOSED'].forEach((m) =>
      params.append('milestones[]', m)
    )
    ;['long_stoppage', 'route_deviation', 'transit_delay', 'eway_bill'].forEach((a) => params.append('active_alerts[]', a))
    params.append('active_analytics[]', 'delay_in_minutes')
    params.append('active_analytics[]', 'expected_arrival')
    params.append('analytics_names[]', 'delay_in_minutes')

    const url = `${buildFtTmsUrl('/api/journey-snapshot/v1/journeys/search')}?${params}`
    const res = await ftTmsFetch(url, { method: 'GET' })
    const data: ExceptionSearchApiResponse = await res.json()
    const journeys = data?.data?.journeys || data?.data?.journey_data || []
    if (!data?.success || journeys.length === 0) return []
    console.log(`[fetchSearchJourneys] Got ${journeys.length} journeys from search API`)
    return journeys
  })
}

/**
 * Fetch dimension breakdowns (transporter, branch, consignee, route) from journey search API.
 * Uses shared fetchSearchJourneys() to avoid duplicate network calls.
 */
export async function fetchExceptionDimensionBreakdowns(): Promise<{
  transporterBreakdown: DimensionCount[]
  branchBreakdown: DimensionCount[]
  consigneeBreakdown: DimensionCount[]
  routeBreakdown: DimensionCount[]
} | null> {
  try {
    const journeys = await fetchSearchJourneys()
    if (journeys.length === 0) return null
    console.log(`[ExceptionDimensions] Got ${journeys.length} journeys from search API`)

    // Debug: log the first journey's keys and branch-related fields to understand the shape
    if (journeys.length > 0) {
      const first = journeys[0] as Record<string, unknown>
      console.log('[ExceptionDimensions] First journey keys:', Object.keys(first))
      console.log('[ExceptionDimensions] First journey branch-related:', {
        branch_fteid: first.branch_fteid,
        branch_id: first.branch_id,
        branch_view: first.branch_view,
        created_by: first.created_by,
        from: first.from,
        from_label: (first.from as any)?.label,
        from_fteid: (first.from as any)?.fteid,
        from_branch_fteid: (first.from as any)?.branch_fteid,
      })
    }

    // Fetch branch children to map branch names → fteids (BRH-xxx)
    const branchNameToFteid = new Map<string, string>()
    try {
      const branchChildren = await fetchBranchChildren()
      branchChildren.forEach(b => {
        if (b.value && b.label) branchNameToFteid.set(b.label, b.value)
      })
      console.log(`[ExceptionDimensions] Branch name→fteid map: ${branchNameToFteid.size} entries`, Array.from(branchNameToFteid.entries()).slice(0, 5))
    } catch (e) {
      console.warn('[ExceptionDimensions] Failed to fetch branch children for fteid mapping:', e)
    }

    // Aggregate with fteid support: collects first matching fteid per group
    const aggregate = (
      keyFn: (j: ExceptionSearchJourney) => string,
      fteidFn?: (j: ExceptionSearchJourney) => string | undefined,
    ): DimensionCount[] => {
      const map = new Map<string, { count: number; fteid?: string }>()
      journeys.forEach((j) => {
        const key = keyFn(j)
        if (!key) return
        const existing = map.get(key)
        if (existing) {
          existing.count++
          // If we didn't get an fteid on the first entry, try again
          if (!existing.fteid && fteidFn) existing.fteid = fteidFn(j)
        } else {
          map.set(key, { count: 1, fteid: fteidFn?.(j) })
        }
      })
      return Array.from(map.entries())
        .sort((a, b) => b[1].count - a[1].count)
        .slice(0, 10)
        .map(([name, { count, fteid }]) => ({ name, count, fteid }))
    }

    // Handle both flat (journeys) and nested (journey_data) response shapes
    const getTransporter = (j: ExceptionSearchJourney) =>
      j.transporter_name || (j as any).transporter_info?.transporter_name || 'Others'
    const getTransporterFteid = (j: ExceptionSearchJourney) =>
      (j as any).transporter_info?.transporter_fteid as string | undefined
    const getOrigin = (j: ExceptionSearchJourney) =>
      j.origin_city || (j as any).from?.label || 'Unknown'
    const getOriginFteid = (j: ExceptionSearchJourney) => {
      // 1. Try direct branch fteid from journey data
      const direct = (j as any).branch_fteid
        || (j as any).branch_id
        || (j as any).branch_view
        || (j as any).created_by?.branch_fteid
        || (j as any).created_by?.branch_id
        || (j as any).from?.branch_fteid
        || (j as any).from?.fteid
      if (direct && typeof direct === 'string' && direct.startsWith('BRH-')) return direct

      // 2. Try exact name match from branch children
      const name = getOrigin(j)
      const byName = branchNameToFteid.get(name)
      if (byName) return byName

      // 3. Try partial match (branch name might be substring of from.label or vice versa)
      for (const [bName, bFteid] of branchNameToFteid) {
        if (name.includes(bName) || bName.includes(name)) return bFteid
      }

      // 4. Try case-insensitive partial match
      const nameLower = name.toLowerCase()
      for (const [bName, bFteid] of branchNameToFteid) {
        if (nameLower.includes(bName.toLowerCase()) || bName.toLowerCase().includes(nameLower)) return bFteid
      }

      return undefined
    }
    const getDestination = (j: ExceptionSearchJourney) =>
      j.destination_city || (j as any).to?.label || 'Unknown'

    const branchBreakdown = aggregate(getOrigin, getOriginFteid)
    console.log(`[ExceptionDimensions] Branch breakdown:`, branchBreakdown.map(b => `${b.name}: ${b.count} (fteid: ${b.fteid || 'NONE'})`).join(', '))

    return {
      transporterBreakdown: aggregate(getTransporter, getTransporterFteid),
      branchBreakdown,
      consigneeBreakdown: aggregate(getDestination),
      routeBreakdown: aggregate((j) => `${getOrigin(j)} → ${getDestination(j)}`),
    }
  } catch (e) {
    if (import.meta.env.DEV) console.warn('[ExceptionDimensions] Search API failed:', e)
    return null
  }
}

export async function fetchExceptionItems(): Promise<ExceptionItem[]> {
  await new Promise(r => setTimeout(r, 0))
  return generateExceptions()
}

export async function fetchSeveritySummary(): Promise<SeveritySummary> {
  await new Promise(r => setTimeout(r, 0))
  const items = generateExceptions()
  return {
    critical: items.filter(e => e.severity === 'critical').length,
    high: items.filter(e => e.severity === 'high').length,
    medium: items.filter(e => e.severity === 'medium').length,
    low: items.filter(e => e.severity === 'low').length,
  }
}

export async function fetchCategorySummary(): Promise<CategorySummary[]> {
  await new Promise(r => setTimeout(r, 0))
  const items = generateExceptions()
  const cats: ExceptionCategory[] = [
    'long_stoppages', 'reporting_delays',
    'route_deviations', 'diversions', 'detention',
  ]
  return cats.map(cat => ({
    category: cat,
    label: CATEGORY_LABELS[cat],
    count: items.filter(e => e.category === cat).length,
  }))
}

export async function fetchTrends(): Promise<TrendItem[]> {
  await new Promise(r => setTimeout(r, 0))
  return [
    { label: 'Stoppages', direction: 'stable', detail: 'No change' },
    { label: 'Reporting Delays', direction: 'down', detail: '-8% vs yesterday' },
    { label: 'Route Deviations', direction: 'up', detail: '+5% vs yesterday' },
    { label: 'Diversions', direction: 'stable', detail: 'No change' },
    { label: 'Detention', direction: 'stable', detail: 'No change' },
  ]
}

export { CATEGORY_LABELS }
