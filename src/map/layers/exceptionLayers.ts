import { ScatterplotLayer, ColumnLayer } from '@deck.gl/layers'
import { ScreenGridLayer } from '@deck.gl/aggregation-layers'
import { HEATMAP_RANGES, ZOOM_THRESHOLD, ALERT_COLORS } from '../constants/ftDsColors'
import type { getSliceColor } from '../utils/getSliceColor'

export interface AlertJourney {
  alertLng: number
  alertLat: number
  alertDurationMinutes?: number
  alertType: string
  isMoving?: boolean
  [key: string]: unknown
}

export interface BranchAggregation {
  branchLng: number
  branchLat: number
  alertCount: number
}

function getColorFromRange(
  value: number,
  maxCount: number,
  colorRange: readonly (readonly number[])[]
): [number, number, number, number] {
  if (maxCount <= 0) return [209, 26, 26, 255]
  const t = Math.min(1, value / maxCount)
  const i = Math.min(
    colorRange.length - 2,
    Math.floor(t * (colorRange.length - 1))
  )
  const c0 = colorRange[i] as number[]
  const c1 = colorRange[i + 1] as number[]
  const s = (t * (colorRange.length - 1)) % 1
  return [
    Math.round(c0[0] + (c1[0] - c0[0]) * s),
    Math.round(c0[1] + (c1[1] - c0[1]) * s),
    Math.round(c0[2] + (c1[2] - c0[2]) * s),
    255,
  ]
}

export function buildExceptionHeatmapLayer(
  alertType: string,
  alertJourneys: AlertJourney[],
  currentZoom: number
): ScreenGridLayer<AlertJourney> {
  return new ScreenGridLayer<AlertJourney>({
    id: `${alertType}-heatmap`,
    data: alertJourneys,
    getPosition: (d) => [d.alertLng, d.alertLat],
    getWeight: (d) => d.alertDurationMinutes ?? 1,
    cellSizePixels: 45,
    colorRange: HEATMAP_RANGES.EXCEPTIONS as unknown as [number, number, number][],
    visible: currentZoom < ZOOM_THRESHOLD,
    opacity: 0.8,
    gpuAggregation: true,
  })
}

export function buildExceptionScatterLayer(
  alertType: string,
  alertJourneys: AlertJourney[],
  currentZoom: number
): ScatterplotLayer<AlertJourney> {
  return new ScatterplotLayer<AlertJourney>({
    id: `${alertType}-scatter`,
    data: alertJourneys,
    getPosition: (d) => [d.alertLng, d.alertLat],
    getFillColor: (d) =>
      d.isMoving ? [...ALERT_COLORS.ICON] : [255, 204, 204, 255],
    getRadius: 8,
    radiusMinPixels: 4,
    pickable: true,
    visible: currentZoom >= ZOOM_THRESHOLD,
  })
}

export function buildExceptionScatterSlicedLayer(
  alertType: string,
  alertJourneys: AlertJourney[],
  getSliceColorFn: typeof getSliceColor,
  activeSlice: { dimension: 'transporter' | 'consignee' | 'route'; value: string }
): ScatterplotLayer<AlertJourney> {
  return new ScatterplotLayer<AlertJourney>({
    id: `${alertType}-scatter-sliced`,
    data: alertJourneys,
    getPosition: (d) => [d.alertLng, d.alertLat],
    getFillColor: (d) => getSliceColorFn(d, activeSlice.dimension) as [number, number, number, number],
    getRadius: 8,
    radiusMinPixels: 4,
    pickable: true,
  })
}

export function buildExceptionBranchColumnLayer(
  alertType: string,
  branchAggregation: BranchAggregation[]
): ColumnLayer<BranchAggregation> {
  const maxCount = Math.max(1, ...branchAggregation.map((d) => d.alertCount))
  return new ColumnLayer<BranchAggregation>({
    id: `${alertType}-branch-columns`,
    data: branchAggregation,
    getPosition: (d) => [d.branchLng, d.branchLat],
    getElevation: (d) => d.alertCount,
    getFillColor: (d) =>
      getColorFromRange(d.alertCount, maxCount, HEATMAP_RANGES.EXCEPTIONS),
    diskResolution: 12,
    radius: 15000,
    extruded: true,
    elevationScale: 500,
    pickable: true,
  })
}
