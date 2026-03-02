/**
 * War Room API Service
 * Provides data for the War Room view: live journeys, operations criticality, and exceptions.
 * Uses mock data by default; designed to be swapped with real API calls.
 */

export type CriticalityLevel = 'HIGH' | 'MEDIUM' | 'WATCH' | 'STABLE'

export type ExceptionType = 'delays' | 'long_stoppages' | 'dock_delays' | 'diversions'

export type SliceDimension = 'transporter' | 'destination' | 'origin' | 'route'

export interface OperationsCriticality {
  level: CriticalityLevel
  primaryIssue: string
  primaryIssueType: ExceptionType
  primaryIssueCount: number
  impactPercentage: number
}

export interface LiveVehicle {
  id: string
  vehicleNumber: string
  position: [number, number] // [lng, lat]
  status: 'on_time' | 'delayed' | 'stopped' | 'at_risk'
  transporterName: string
  origin: string
  destination: string
  route: string
  currentSpeed: number
  lastUpdated: string
  exceptions: ExceptionType[]
  journeyId: string
}

export interface ExceptionSlice {
  dimension: string
  journeyCount: number
  avgImpact: string
}

export interface RootCause {
  cause: string
  count: number
  percentage: number
}

export interface ExceptionDetail {
  type: ExceptionType
  label: string
  count: number
  slices: Record<SliceDimension, ExceptionSlice[]>
  rootCauses: RootCause[]
  affectedVehicleIds: string[]
}

// --- Mock Data Generators ---

const TRANSPORTERS = [
  'ABC Logistics', 'FastTrack Express', 'Metro Freight', 'National Carriers',
  'Prime Movers', 'SafeHaul Transport', 'SpeedLine Cargo', 'TruckNation',
  'BlueDart Logistics', 'Gati Express', 'Rivigo Freight', 'Delhivery Transport'
]

const CITIES = [
  'Mumbai', 'Delhi', 'Bangalore', 'Chennai', 'Hyderabad', 'Pune', 'Kolkata',
  'Ahmedabad', 'Jaipur', 'Lucknow', 'Nagpur', 'Indore', 'Surat', 'Coimbatore',
  'Visakhapatnam', 'Bhopal', 'Kochi', 'Chandigarh', 'Vadodara', 'Rajkot'
]

const ROUTES = [
  'Mumbai-Delhi NH48', 'Delhi-Jaipur NH48', 'Bangalore-Chennai NH48',
  'Mumbai-Pune Expressway', 'Delhi-Lucknow NH27', 'Hyderabad-Bangalore NH44',
  'Kolkata-Delhi NH19', 'Ahmedabad-Mumbai NH48', 'Chennai-Hyderabad NH65',
  'Pune-Nagpur NH65', 'Surat-Mumbai NH48', 'Indore-Bhopal NH46'
]

// India bounding box (lng/lat) — keep all mock points strictly inside land (conservative inland bounds)
const INDIA_BOUNDS = { minLat: 8.5, maxLat: 35.0, minLng: 69.0, maxLng: 96.5 }

/** Clamp [longitude, latitude] to India boundary. Exported for use in slides. */
export function clampPositionToIndia([lng, lat]: [number, number]): [number, number] {
  return [
    Math.max(INDIA_BOUNDS.minLng, Math.min(INDIA_BOUNDS.maxLng, lng)),
    Math.max(INDIA_BOUNDS.minLat, Math.min(INDIA_BOUNDS.maxLat, lat)),
  ]
}

export const CITY_COORDS: Record<string, [number, number]> = {
  'Mumbai': [72.8777, 19.0760],
  'Delhi': [77.1025, 28.7041],
  'Bangalore': [77.5946, 12.9716],
  'Chennai': [80.2707, 13.0827],
  'Hyderabad': [78.4867, 17.3850],
  'Pune': [73.8567, 18.5204],
  'Kolkata': [88.3639, 22.5726],
  'Ahmedabad': [72.5714, 23.0225],
  'Jaipur': [75.7873, 26.9124],
  'Lucknow': [80.9462, 26.8467],
  'Nagpur': [79.0882, 21.1458],
  'Indore': [75.8577, 22.7196],
  'Surat': [72.8311, 21.1702],
  'Coimbatore': [76.9558, 11.0168],
  'Visakhapatnam': [83.2185, 17.6868],
  'Bhopal': [77.4126, 23.2599],
  'Kochi': [76.2673, 9.9312],
  'Chandigarh': [76.7794, 30.7333],
  'Vadodara': [73.1812, 22.3072],
  'Rajkot': [70.8022, 22.3039],
}

function randomElement<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]
}

function randomBetween(min: number, max: number): number {
  return min + Math.random() * (max - min)
}

function generateVehicleNumber(): string {
  const states = ['MH', 'DL', 'KA', 'TN', 'AP', 'GJ', 'RJ', 'UP', 'WB', 'HR']
  const state = randomElement(states)
  const dist = String(Math.floor(Math.random() * 50) + 1).padStart(2, '0')
  const alpha = String.fromCharCode(65 + Math.floor(Math.random() * 26)) +
    String.fromCharCode(65 + Math.floor(Math.random() * 26))
  const num = String(Math.floor(Math.random() * 9000) + 1000)
  return `${state}${dist}${alpha}${num}`
}

function generatePosition(near?: [number, number]): [number, number] {
  if (near) {
    const jitter = 0.4
    return clampPositionToIndia([
      near[0] + randomBetween(-jitter, jitter),
      near[1] + randomBetween(-jitter, jitter),
    ])
  }
  return [
    randomBetween(INDIA_BOUNDS.minLng, INDIA_BOUNDS.maxLng),
    randomBetween(INDIA_BOUNDS.minLat, INDIA_BOUNDS.maxLat),
  ]
}

function generateMockVehicles(count: number = 850): LiveVehicle[] {
  const vehicles: LiveVehicle[] = []
  const exceptionTypes: ExceptionType[] = ['delays', 'long_stoppages', 'dock_delays', 'diversions']

  for (let i = 0; i < count; i++) {
    const origin = randomElement(CITIES)
    const destination = randomElement(CITIES.filter(c => c !== origin))
    const originCoord = CITY_COORDS[origin] || generatePosition()
    const destCoord = CITY_COORDS[destination] || generatePosition()

    const progress = Math.random()
    const position: [number, number] = clampPositionToIndia([
      originCoord[0] + (destCoord[0] - originCoord[0]) * progress + randomBetween(-0.3, 0.3),
      originCoord[1] + (destCoord[1] - originCoord[1]) * progress + randomBetween(-0.3, 0.3),
    ])

    const hasException = Math.random() < 0.15
    const exceptions: ExceptionType[] = hasException
      ? [randomElement(exceptionTypes)]
      : []

    let status: LiveVehicle['status'] = 'on_time'
    if (hasException) {
      const excType = exceptions[0]
      if (excType === 'long_stoppages') status = 'stopped'
      else if (excType === 'delays' || excType === 'dock_delays') status = 'delayed'
      else status = 'at_risk'
    }

    vehicles.push({
      id: `VEH-${String(i + 1).padStart(4, '0')}`,
      vehicleNumber: generateVehicleNumber(),
      position,
      status,
      transporterName: randomElement(TRANSPORTERS),
      origin,
      destination,
      route: randomElement(ROUTES),
      currentSpeed: status === 'stopped' ? 0 : Math.round(randomBetween(20, 85)),
      lastUpdated: new Date(Date.now() - Math.floor(Math.random() * 600000)).toISOString(),
      exceptions,
      journeyId: `JRN-${String(i + 1).padStart(6, '0')}`
    })
  }

  return vehicles
}

function generateExceptionDetail(
  type: ExceptionType,
  vehicles: LiveVehicle[]
): ExceptionDetail {
  const affected = vehicles.filter(v => v.exceptions.includes(type))
  const affectedIds = affected.map(v => v.id)

  const labelMap: Record<ExceptionType, string> = {
    delays: 'Delays',
    long_stoppages: 'Long Stoppages',
    dock_delays: 'Dock Delays',
    diversions: 'Diversions'
  }

  const generateSlices = (dim: SliceDimension): ExceptionSlice[] => {
    const groups = new Map<string, LiveVehicle[]>()
    affected.forEach(v => {
      const key = dim === 'transporter' ? v.transporterName
        : dim === 'origin' ? v.origin
        : dim === 'destination' ? v.destination
        : v.route
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key)!.push(v)
    })

    return Array.from(groups.entries())
      .map(([name, vhcls]) => ({
        dimension: name,
        journeyCount: vhcls.length,
        avgImpact: type === 'long_stoppages'
          ? `+${Math.round(randomBetween(30, 120))} min`
          : type === 'delays'
          ? `+${Math.round(randomBetween(15, 90))} min`
          : type === 'dock_delays'
          ? `+${Math.round(randomBetween(20, 60))} min`
          : `${Math.round(randomBetween(5, 50))} km`
      }))
      .sort((a, b) => b.journeyCount - a.journeyCount)
      .slice(0, 10)
  }

  const rootCausesMap: Record<ExceptionType, string[]> = {
    delays: ['Transit stoppage', 'Dispatch delay', 'Route congestion', 'Weather disruption'],
    long_stoppages: ['Transit stoppage', 'Dock delay', 'Dispatch delay', 'Unloading congestion'],
    dock_delays: ['Dock congestion', 'Unloading delay', 'Documentation pending', 'Capacity overflow'],
    diversions: ['Route deviation', 'Road closure', 'Traffic reroute', 'Driver error']
  }

  const causes = rootCausesMap[type]
  const totalCauses = affected.length || 1
  let remaining = totalCauses
  const rootCauses: RootCause[] = causes.map((cause, idx) => {
    const isLast = idx === causes.length - 1
    const count = isLast ? remaining : Math.max(1, Math.round(remaining * randomBetween(0.2, 0.5)))
    remaining -= count
    if (remaining < 0) remaining = 0
    return {
      cause,
      count: Math.max(1, count),
      percentage: Math.round((Math.max(1, count) / totalCauses) * 100)
    }
  })

  return {
    type,
    label: labelMap[type],
    count: affected.length,
    slices: {
      transporter: generateSlices('transporter'),
      destination: generateSlices('destination'),
      origin: generateSlices('origin'),
      route: generateSlices('route')
    },
    rootCauses,
    affectedVehicleIds: affectedIds
  }
}

// --- Public API ---

export async function fetchLiveJourneys(): Promise<LiveVehicle[]> {
  await new Promise(r => setTimeout(r, 300))
  return generateMockVehicles()
}

export async function fetchOperationsCriticality(): Promise<OperationsCriticality> {
  await new Promise(r => setTimeout(r, 200))

  const vehicles = generateMockVehicles()
  const totalVehicles = vehicles.length
  const longStoppages = vehicles.filter(v => v.exceptions.includes('long_stoppages'))
  const delays = vehicles.filter(v => v.exceptions.includes('delays'))
  const allExceptions = vehicles.filter(v => v.exceptions.length > 0)

  const impactPct = Math.round((allExceptions.length / totalVehicles) * 100)

  let level: CriticalityLevel = 'STABLE'
  let primaryIssueType: ExceptionType = 'long_stoppages'
  let primaryIssue = ''
  let primaryIssueCount = 0

  if (impactPct >= 20) {
    level = 'HIGH'
  } else if (impactPct >= 10) {
    level = 'MEDIUM'
  } else if (impactPct >= 5) {
    level = 'WATCH'
  }

  if (longStoppages.length >= delays.length) {
    primaryIssueType = 'long_stoppages'
    primaryIssueCount = longStoppages.length
    primaryIssue = `Long Stoppages impacting ${Math.round((longStoppages.length / totalVehicles) * 100)}% of journeys`
  } else {
    primaryIssueType = 'delays'
    primaryIssueCount = delays.length
    primaryIssue = `Delays impacting ${Math.round((delays.length / totalVehicles) * 100)}% of journeys`
  }

  return {
    level,
    primaryIssue,
    primaryIssueType,
    primaryIssueCount,
    impactPercentage: impactPct
  }
}

export async function fetchExceptions(type?: ExceptionType): Promise<ExceptionDetail[]> {
  await new Promise(r => setTimeout(r, 250))

  const vehicles = generateMockVehicles()
  const types: ExceptionType[] = type ? [type] : ['delays', 'long_stoppages', 'dock_delays', 'diversions']

  return types.map(t => generateExceptionDetail(t, vehicles))
}
