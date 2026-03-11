// ── Raw GPS ping from tracking API ──────────────────────────────────────
export interface RawPing {
  tripId: string
  timestamp: number        // unix ms
  lat: number
  lon: number
  speed: number            // km/h, -1 if unavailable
  heading: number          // degrees 0-360, -1 if unavailable
  accuracy: number         // GPS accuracy in meters
  source: 'gps' | 'gsm' | 'estimated'
}

// ── Cleaned, map-matched ping ───────────────────────────────────────────
export interface ProcessedPing {
  tripId: string
  timestamp: number
  lat: number
  lon: number
  snappedLat: number       // OSRM map-matched position
  snappedLon: number
  speed: number            // smoothed
  heading: number          // computed from consecutive pings if unavailable
  distanceFromPlanned: number   // meters from nearest planned route point
  insideCorridor: boolean
  cumulativeDm: number    // distance traveled so far (meters)
}

// ── A detected stop event ───────────────────────────────────────────────
export interface StopEvent {
  tripId: string
  startTimestamp: number
  endTimestamp: number
  lat: number
  lon: number
  durationMinutes: number
  distanceFromPlannedRouteKm: number
  locationType: 'warehouse' | 'industrial' | 'commercial' | 'residential' | 'highway' | 'unknown'
  locationName: string | null
  isOnPlannedRoute: boolean
  unloadingScore: number   // 0-1
  classification: 'short' | 'medium' | 'long' | 'anomalous'
}

// ── Planned route from OSRM ─────────────────────────────────────────────
export interface PlannedRoute {
  tripId: string
  originLat: number
  originLon: number
  destLat: number
  destLon: number
  primaryRoute: RouteGeometry
  alternativeRoutes: RouteGeometry[]
  corridorPolygon: number[][]   // GeoJSON polygon coords
  plannedDistanceKm: number
  plannedDurationHrs: number
  waypoints: [number, number][] // [lon, lat] array
}

export interface RouteGeometry {
  coordinates: [number, number][]   // [lon, lat]
  distanceKm: number
  durationHrs: number
}

// ── Per-ping deviation signals ──────────────────────────────────────────
export interface DeviationSignals {
  pingId: string
  timestamp: number
  lat: number
  lon: number
  bearingDivergenceScore: number     // 0-1
  routeAffinityScore: number         // 0-1 (1 = far from any valid route)
  networkDistanceScore: number       // 0-1
  velocityAnomalyScore: number       // 0-1
  compositeDeviationScore: number    // weighted combination
}

// ── Post-stop behavior analysis ─────────────────────────────────────────
export interface PostStopBehavior {
  stopEventId: string
  resumedTowardDestination: boolean
  returnedToOrigin: boolean
  postStopSpeedProfile: 'normal' | 'fast' | 'slow' | 'stationary'
  estimatedLoadState: 'loaded' | 'empty' | 'partial' | 'unknown'
  timeToDestinationAfterStop: number | null  // hours
  implausibleTiming: boolean
}

// ── Historical lane baseline ────────────────────────────────────────────
export interface LaneBaseline {
  plantId: string
  consigneeId: string
  medianPathCoordinates: [number, number][]
  pathVarianceKm: number
  typicalStopLocations: { lat: number; lon: number; frequencyPct: number }[]
  historicalDiversionRate: number   // 0-1, % of past trips that diverted
  knownAlternateCorridors: number[][]
}

// ── Final verdict for a trip ────────────────────────────────────────────
export interface DiversionVerdict {
  tripId: string
  vehicleNumber: string
  origin: string
  destination: string
  startTime: number
  currentStatus: 'in_transit' | 'stopped' | 'completed'

  // Evidence
  deviationSignals: DeviationSignals[]
  stopEvents: StopEvent[]
  postStopBehaviors: PostStopBehavior[]
  suspectedUnloadingStop: StopEvent | null

  // Scores (0-1)
  routeDeviationScore: number
  bearingDivergenceScore: number
  unloadingSignatureScore: number
  postStopBehaviorScore: number
  historicalAnomalyScore: number
  finalDiversionScore: number

  // Verdict
  verdict: 'clean' | 'watch' | 'suspected' | 'confirmed'
  confidence: 'high' | 'medium' | 'low'
  evidenceSummary: string[]   // human readable list of signals

  // Location intelligence
  suspectedUnloadingLocation: string | null
  suspectedUnloadingCoords: [number, number] | null
  suspectedUnloadingLocationType: string | null

  lastUpdated: number
}

// ── Active trip with all processed data ─────────────────────────────────
export interface ActiveTrip {
  id: string
  vehicleNumber: string
  driverName: string
  plantId: string
  plantName: string
  consigneeId: string
  consigneeName: string
  originLat: number
  originLon: number
  destLat: number
  destLon: number
  startTime: number
  expectedArrival: number
  currentLat: number
  currentLon: number
  currentSpeed: number
  progressPct: number          // 0-100
  materialType: string
  weightTons: number
  transporterId: string
  transporterName: string
  rawPings: RawPing[]
  processedPings: ProcessedPing[]
  plannedRoute: PlannedRoute | null
  stopEvents: StopEvent[]
  verdict: DiversionVerdict | null
}
