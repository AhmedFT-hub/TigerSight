import { ColumnLayer } from '@deck.gl/layers'
import { HexagonLayer } from '@deck.gl/aggregation-layers'
import { HEATMAP_RANGES, ZOOM_THRESHOLD, ALERT_COLORS } from '../constants/ftDsColors'

export interface DetentionEvent {
  locationLng: number
  locationLat: number
  detentionHours?: number
  detentionType?: 'origin' | 'destination'
}

export interface DetentionBin {
  position: [number, number]
  count: number
  totalHours?: number
}

const ELEVATION_SCALE_M = 220000

function getDetentionColorRange(detentionType: 'origin' | 'destination') {
  return detentionType === 'origin'
    ? (HEATMAP_RANGES.ORIGIN_DETENTION as unknown as number[][])
    : (HEATMAP_RANGES.DEST_DETENTION as unknown as number[][])
}

/** No zoom — flat hexagons (EP.md TASK 5) */
export function buildDetentionHexFlatLayer(
  detentionType: 'origin' | 'destination',
  detentionEvents: DetentionEvent[],
  currentZoom: number
): HexagonLayer<DetentionEvent> {
  return new HexagonLayer<DetentionEvent>({
    id: `${detentionType}-hex-flat`,
    data: detentionEvents,
    getPosition: (d) => [d.locationLng, d.locationLat],
    getColorWeight: (d) => d.detentionHours ?? 1,
    colorRange: getDetentionColorRange(detentionType),
    radius: 50000,
    extruded: false,
    pickable: true,
    visible: currentZoom < ZOOM_THRESHOLD,
  })
}

/** Zoom — 3D hexagon towers (EP.md TASK 5) */
export function buildDetentionHex3DLayer(
  detentionType: 'origin' | 'destination',
  detentionEvents: DetentionEvent[],
  currentZoom: number
): HexagonLayer<DetentionEvent> {
  return new HexagonLayer<DetentionEvent>({
    id: `${detentionType}-hex-3d`,
    data: detentionEvents,
    getPosition: (d) => [d.locationLng, d.locationLat],
    getColorWeight: (d) => d.detentionHours ?? 1,
    getElevationWeight: (d) => d.detentionHours ?? 1,
    colorRange: getDetentionColorRange(detentionType),
    radius: 5000,
    extruded: true,
    elevationScale: 200,
    pickable: true,
    visible: currentZoom >= ZOOM_THRESHOLD,
  })
}

/** Pre-aggregated detention bins → ColumnLayer (same as War Room "Destinations Under Pressure") */
export function buildDetentionColumnLayer(
  detentionBins: DetentionBin[],
  detentionType: 'origin' | 'destination',
  options?: { onHover?: (info: unknown) => void; loadProgress?: number }
): ColumnLayer<DetentionBin> {
  const maxCount = Math.max(1, ...detentionBins.map((d) => d.count))
  const colorRange = getDetentionColorRange(detentionType)
  const p = Math.min(1, Math.max(0, options?.loadProgress ?? 1))
  return new ColumnLayer<DetentionBin>({
    id: `detention-${detentionType}-columns`,
    data: detentionBins,
    diskResolution: 6,
    radius: 28000,
    extruded: true,
    filled: true,
    wireframe: false,
    flatShading: true,
    elevationScale: 1,
    getPosition: (d) => d.position,
    getFillColor: (d) => {
      const i = d.count / maxCount
      const cr = colorRange
      const idx = Math.min(cr.length - 1, Math.floor(i * cr.length))
      const c = cr[idx] as number[]
      return [c[0], c[1], c[2], 255] as [number, number, number, number]
    },
    getElevation: (d) => (d.count / maxCount) * ELEVATION_SCALE_M * p,
    material: false,
    pickable: true,
    onHover: options?.onHover,
    transitions: { getElevation: { duration: 500, easing: (t: number) => 1 - Math.pow(1 - t, 3) } },
  })
}

export { ALERT_COLORS }
