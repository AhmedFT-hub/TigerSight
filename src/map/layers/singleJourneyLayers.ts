import { ScatterplotLayer, PathLayer } from '@deck.gl/layers'
import { PathStyleExtension } from '@deck.gl/extensions'
import {
  ROUTE_COLORS,
  STOP_COLORS,
  ALERT_COLORS,
  PING_COLORS,
} from '../constants/ftDsColors'
import { getTruckColor } from '../utils/getTruckColor'
import type { Journey } from '../utils/getTruckColor'

export interface RouteSegment {
  coordinates: [number, number][]
  direction: 'forward' | 'return'
  type: 'planned' | 'actual'
  status: 'completed' | 'not_started' | 'active'
}

export interface Ping {
  lng: number
  lat: number
  source: keyof typeof PING_COLORS
}

export interface Stop {
  lng: number
  lat: number
  type: 'origin' | 'pickup' | 'drop' | 'destination' | 'vehicle_change'
  departed?: boolean
}

export interface AlertOnRoute {
  lng: number
  lat: number
  alertType: string
  hasGeofence?: boolean
  geofenceRadius?: number
}

export interface CurrentVehicle extends Journey {
  currentLng: number
  currentLat: number
  stage?: string
}

const pathExtension = new PathStyleExtension({ dash: true })

export function buildJourneyRouteLayer(
  routeSegments: RouteSegment[]
): PathLayer<RouteSegment> {
  return new PathLayer<RouteSegment>({
    id: 'journey-route',
    data: routeSegments,
    getPath: (d) => d.coordinates,
    getColor: (d) => {
      if (d.status === 'completed') return [...ROUTE_COLORS.COMPLETED]
      if (d.status === 'not_started') return [...ROUTE_COLORS.NOT_STARTED]
      if (d.direction === 'forward' && d.type === 'planned') return [...ROUTE_COLORS.FORWARD_PLANNED]
      if (d.direction === 'forward' && d.type === 'actual') return [...ROUTE_COLORS.FORWARD_ACTUAL]
      if (d.direction === 'return' && d.type === 'planned') return [...ROUTE_COLORS.RETURN_PLANNED]
      if (d.direction === 'return' && d.type === 'actual') return [...ROUTE_COLORS.RETURN_ACTUAL]
      return [...ROUTE_COLORS.NOT_STARTED]
    },
    getWidth: 4,
    widthMinPixels: 2,
    getDashArray: (d) => {
      if (d.type === 'planned') return [8, 4]
      if (d.status === 'not_started') return [2, 2]
      return [0, 0]
    },
    dashJustified: true,
    extensions: [pathExtension],
  })
}

export function buildJourneyPingsLayer(pings: Ping[]): ScatterplotLayer<Ping> {
  return new ScatterplotLayer<Ping>({
    id: 'journey-pings',
    data: pings,
    getPosition: (d) => [d.lng, d.lat],
    getFillColor: (d) => [...PING_COLORS[d.source]],
    getRadius: 3,
    radiusMinPixels: 2,
    radiusMaxPixels: 6,
    opacity: 0.8,
  })
}

export function buildJourneyStopsLayer(
  stops: Stop[],
  getStopIcon: (type: Stop['type']) => string
): unknown {
  // IconLayer would require iconAtlas; return a ScatterplotLayer for stops as fallback
  return new ScatterplotLayer<Stop>({
    id: 'journey-stops',
    data: stops,
    getPosition: (d) => [d.lng, d.lat],
    getFillColor: (d) => {
      if (d.type === 'origin') return [...STOP_COLORS.ORIGIN]
      if (d.type === 'pickup') return [...STOP_COLORS.PICKUP]
      if (d.type === 'drop') return [...STOP_COLORS.DROP]
      if (d.type === 'destination') return [...STOP_COLORS.DESTINATION]
      if (d.type === 'vehicle_change') return [...STOP_COLORS.VEH_CHANGE]
      if (d.departed) return [...STOP_COLORS.COMPLETED]
      return [...STOP_COLORS.COMPLETED]
    },
    getRadius: 14,
    radiusMinPixels: 6,
    radiusMaxPixels: 14,
    pickable: true,
  })
}

export function buildJourneyAlertGeofencesLayer(
  alerts: AlertOnRoute[]
): ScatterplotLayer<AlertOnRoute> {
  const withGeofence = alerts.filter((a) => a.hasGeofence && a.geofenceRadius)
  return new ScatterplotLayer<AlertOnRoute>({
    id: 'journey-alert-geofences',
    data: withGeofence,
    getPosition: (d) => [d.lng, d.lat],
    getFillColor: [0, 0, 0, 0],
    getLineColor: [...ALERT_COLORS.GEOFENCE],
    stroked: true,
    lineWidthMinPixels: 1,
    getRadius: (d) => d.geofenceRadius ?? 100,
  })
}

export function buildJourneyVehicleLayer(
  currentVehicle: CurrentVehicle
): ScatterplotLayer<CurrentVehicle> {
  return new ScatterplotLayer<CurrentVehicle>({
    id: 'journey-vehicle',
    data: [currentVehicle],
    getPosition: (d) => [d.currentLng, d.currentLat],
    getFillColor: (d) => getTruckColor(d),
    getRadius: 12,
    radiusMinPixels: 8,
  })
}
