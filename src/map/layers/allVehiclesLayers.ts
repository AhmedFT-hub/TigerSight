import { ScatterplotLayer } from '@deck.gl/layers'
import { ScreenGridLayer, HexagonLayer } from '@deck.gl/aggregation-layers'
import { HEATMAP_RANGES, ZOOM_THRESHOLD } from '../constants/ftDsColors'
import { getTruckColor } from '../utils/getTruckColor'
import type { Journey } from '../utils/getTruckColor'
import type { getSliceColor } from '../utils/getSliceColor'

export interface JourneyWithPosition extends Journey {
  currentLng: number
  currentLat: number
  branchLng?: number
  branchLat?: number
  [key: string]: unknown
}

export function buildAllVehiclesScatterLayer(
  journeys: JourneyWithPosition[],
  currentZoom: number
): ScatterplotLayer<JourneyWithPosition> {
  const isZoomed = currentZoom >= ZOOM_THRESHOLD
  return new ScatterplotLayer<JourneyWithPosition>({
    id: 'all-vehicles-scatter',
    data: journeys,
    getPosition: (d) => [d.currentLng, d.currentLat],
    getFillColor: (d) => getTruckColor(d),
    getRadius: isZoomed ? 8 : 6,
    radiusMinPixels: isZoomed ? 4 : 2,
    radiusMaxPixels: isZoomed ? 16 : 12,
    radiusScale: isZoomed ? 100 : 1000,
    pickable: true,
    visible: true,
  })
}

export function buildAllVehiclesHeatmapLayer(
  journeys: JourneyWithPosition[],
  currentZoom: number
): ScreenGridLayer<JourneyWithPosition> {
  return new ScreenGridLayer<JourneyWithPosition>({
    id: 'all-vehicles-heat',
    data: journeys,
    getPosition: (d) => [d.currentLng, d.currentLat],
    getWeight: 1,
    cellSizePixels: 40,
    colorRange: HEATMAP_RANGES.VEHICLES as unknown as [number, number, number][],
    visible: currentZoom < ZOOM_THRESHOLD,
    opacity: 0.8,
    gpuAggregation: true,
  })
}

export function buildAllVehiclesScatterSlicedLayer(
  journeys: JourneyWithPosition[],
  getSliceColorFn: typeof getSliceColor,
  activeSlice: { dimension: 'transporter' | 'consignee' | 'route'; value: string },
  currentZoom: number
): ScatterplotLayer<JourneyWithPosition> {
  return new ScatterplotLayer<JourneyWithPosition>({
    id: 'all-vehicles-scatter-sliced',
    data: journeys,
    getPosition: (d) => [d.currentLng, d.currentLat],
    getFillColor: (d) => getSliceColorFn(d, activeSlice.dimension) as [number, number, number, number],
    getRadius: 6,
    radiusMinPixels: 3,
    pickable: true,
    visible: currentZoom < ZOOM_THRESHOLD,
  })
}

export function buildBranchHexagonLayer(
  journeys: JourneyWithPosition[]
): HexagonLayer<JourneyWithPosition> {
  const withBranch = journeys.filter((d) => d.branchLng != null && d.branchLat != null)
  return new HexagonLayer<JourneyWithPosition>({
    id: 'branch-hexagons',
    data: withBranch.length ? withBranch : journeys,
    getPosition: (d) => (d.branchLng != null ? [d.branchLng, d.branchLat!] : [d.currentLng, d.currentLat]),
    radius: 20000,
    extruded: true,
    elevationScale: 100,
    colorRange: HEATMAP_RANGES.VEHICLES as unknown as number[][],
    pickable: true,
  })
}
