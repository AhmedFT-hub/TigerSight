/**
 * Network tab: facility types, zones, and data for the geospatial network view.
 */

/** India bounding box — keep all map points strictly inside (no sea/outside). */
const INDIA_BOUNDS = { minLat: 8.1, maxLat: 35.3, minLng: 68.2, maxLng: 97.2 }

/** Clamp longitude and latitude to India boundary. Use for any coordinate shown on the map. */
export function clampLngLatToIndia(lng: number, lat: number): [number, number] {
  return [
    Math.max(INDIA_BOUNDS.minLng, Math.min(INDIA_BOUNDS.maxLng, lng)),
    Math.max(INDIA_BOUNDS.minLat, Math.min(INDIA_BOUNDS.maxLat, lat)),
  ]
}

export type FacilityType = 'plant' | 'warehouse' | 'dc' | 'consignee' | 'port' | 'branch'
export type ZoneFilter = 'all' | 'north' | 'south' | 'east' | 'west'
export type NetworkFacilityTypeFilter = 'plant' | 'warehouse' | 'dc' | 'consignee' | 'branch'
export type ModeFilter = 'ftl' | 'ptl' | 'courier' | 'multimodal'

export interface NetworkFacility {
  id: string
  name: string
  type: FacilityType
  longitude: number
  latitude: number
  zone?: ZoneFilter
  status?: 'active' | 'inactive'
  health?: 'green' | 'yellow' | 'red' | 'critical'
  /** Optional label key (e.g. from EQS place API) shown on map label */
  labelKey?: string
  /** Trip volume / throughput for node size encoding */
  throughput?: number
  /** Place FTEID (PLC-xxx) — used for inbound journey queries on branches */
  placeFteid?: string
}

export interface NetworkConsignee {
  id: string
  name: string
  city: string
  longitude: number
  latitude: number
  facilityId: string
  activeShipments: number
  delayRisk: 'low' | 'medium' | 'high'
  avgTransitTimeHours: number
  /** Geofence radius in meters (from place API); optional for map circle. */
  geofence?: number
}

export interface LanePerformance {
  healthy: number
  moderate: number
  high_delay: number
}

export type LanePerformanceKey = keyof LanePerformance

export interface NetworkLane {
  id: string
  name: string
  facilityId: string
  consigneeId: string
  from: [number, number]
  to: [number, number]
  volume: number
  otifPct: number
  avgTransitTimeHours: number
  delayHotspots: number
  costPerKmTrend: 'up' | 'down' | 'stable'
  performance: LanePerformanceKey
}

export type TripStatus = 'on_time' | 'delayed' | 'at_risk'

export interface NetworkTrip {
  id: string
  facilityId: string
  laneId: string
  vehicleNo: string
  longitude: number
  latitude: number
  path: [number, number][]
  status: TripStatus
  progressPct: number
}

export const FACILITY_COLORS: Record<FacilityType, [number, number, number]> = {
  plant: [209, 26, 26],
  warehouse: [0, 109, 211],
  dc: [0, 153, 77],
  consignee: [245, 124, 0],
  port: [100, 106, 119],
  branch: [139, 92, 246],
}

export function getFacilityColor(type: FacilityType): [number, number, number] {
  return FACILITY_COLORS[type] ?? [100, 106, 119]
}

let _facilities: NetworkFacility[] | null = null
let _consignees: NetworkConsignee[] | null = null
let _lanes: NetworkLane[] | null = null
let _trips: NetworkTrip[] | null = null

function mockFacilities(): NetworkFacility[] {
  const base = [
    { id: 'br-1', name: 'Mumbai Branch', type: 'branch' as FacilityType, longitude: 72.8777, latitude: 19.0760, zone: 'west' as ZoneFilter, status: 'active' as const, health: 'green' as const, throughput: 420 },
    { id: 'br-2', name: 'Delhi Branch', type: 'branch' as FacilityType, longitude: 77.2090, latitude: 28.6139, zone: 'north' as ZoneFilter, status: 'active' as const, health: 'green' as const, throughput: 380 },
    { id: 'br-3', name: 'Bangalore Branch', type: 'branch' as FacilityType, longitude: 77.5946, latitude: 12.9716, zone: 'south' as ZoneFilter, status: 'active' as const, health: 'yellow' as const, throughput: 510 },
    { id: 'wh-1', name: 'Mumbai WH', type: 'warehouse' as FacilityType, longitude: 72.88, latitude: 19.08, zone: 'west' as ZoneFilter, status: 'active' as const, health: 'green' as const, throughput: 280 },
    { id: 'dc-1', name: 'Pune DC', type: 'dc' as FacilityType, longitude: 73.8567, latitude: 18.5204, zone: 'west' as ZoneFilter, status: 'active' as const, health: 'green' as const, throughput: 195 },
    { id: 'plant-1', name: 'Pune Plant', type: 'plant' as FacilityType, longitude: 73.85, latitude: 18.53, zone: 'west' as ZoneFilter, status: 'active' as const, health: 'green' as const, throughput: 340 },
  ]
  return base.map(f => ({ ...f, labelKey: f.id }))
}

function mockConsignees(facilities: NetworkFacility[]): NetworkConsignee[] {
  const branches = facilities.filter(f => f.type === 'branch')
  const out: NetworkConsignee[] = []
  const cities = [
    { name: 'Chennai', city: 'Chennai', lng: 80.2707, lat: 13.0827 },
    { name: 'Hyderabad', city: 'Hyderabad', lng: 78.4867, lat: 17.3850 },
    { name: 'Kolkata', city: 'Kolkata', lng: 88.3639, lat: 22.5726 },
    { name: 'Ahmedabad', city: 'Ahmedabad', lng: 72.5714, lat: 23.0225 },
  ]
  cities.forEach((c, i) => {
    branches.forEach((b, j) => {
      out.push({
        id: `con-${i}-${j}`,
        name: c.name,
        city: c.city,
        longitude: c.lng,
        latitude: c.lat,
        facilityId: b.id,
        activeShipments: 0,
        delayRisk: 'low',
        avgTransitTimeHours: 0,
      })
    })
  })
  return out
}

function mockLanes(facilities: NetworkFacility[], consignees: NetworkConsignee[]): NetworkLane[] {
  const out: NetworkLane[] = []
  const branches = facilities.filter(f => f.type === 'branch')
  consignees.filter(c => branches.some(b => b.id === c.facilityId)).forEach((c, i) => {
    const fac = facilities.find(f => f.id === c.facilityId)
    if (!fac) return
    out.push({
      id: `lane-${i}`,
      name: `${fac.name} → ${c.name}`,
      facilityId: fac.id,
      consigneeId: c.id,
      from: [fac.longitude, fac.latitude],
      to: [c.longitude, c.latitude],
      volume: 100 + i * 10,
      otifPct: 85 + (i % 15),
      avgTransitTimeHours: 24 + i * 4,
      delayHotspots: i % 3,
      costPerKmTrend: 'stable',
      performance: i % 3 === 0 ? 'high_delay' : (i % 3 === 1 ? 'moderate' : 'healthy'),
    })
  })
  return out
}

function mockTrips(facilities: NetworkFacility[], lanes: NetworkLane[]): NetworkTrip[] {
  return lanes.slice(0, 5).map((l, i) => {
    const from = l.from
    const to = l.to
    const t = 0.3 + (i * 0.15)
    const [lng, lat] = clampLngLatToIndia(
      from[0] + (to[0] - from[0]) * t,
      from[1] + (to[1] - from[1]) * t,
    )
    return {
      id: `trip-${i}`,
      facilityId: l.facilityId,
      laneId: l.id,
      vehicleNo: `MH-${12 + i}-AB-${1000 + i}`,
      longitude: lng,
      latitude: lat,
      path: [from, to],
      status: i % 3 === 0 ? 'delayed' : 'on_time',
      progressPct: t * 100,
    }
  })
}

export function getNetworkFacilities(): NetworkFacility[] {
  if (!_facilities) _facilities = mockFacilities()
  return _facilities
}

export function getNetworkConsignees(): NetworkConsignee[] {
  if (!_consignees) _consignees = mockConsignees(getNetworkFacilities())
  return _consignees
}

export function getNetworkLanes(): NetworkLane[] {
  if (!_lanes) _lanes = mockLanes(getNetworkFacilities(), getNetworkConsignees())
  return _lanes
}

export function getNetworkTrips(): NetworkTrip[] {
  if (!_trips) _trips = mockTrips(getNetworkFacilities(), getNetworkLanes())
  return _trips
}
