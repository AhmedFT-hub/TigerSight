import { GeoJsonLayer } from '@deck.gl/layers'

const GEOJSON_URL = `${import.meta.env.BASE_URL}india-osm.geojson`

export function createIndiaBoundaryLayer(id = 'india-boundary') {
  return new GeoJsonLayer({
    id,
    data: GEOJSON_URL,
    filled: false,
    stroked: true,
    getLineColor: [74, 74, 74, 180],
    getLineWidth: 1,
    lineWidthMinPixels: 0.5,
    lineWidthMaxPixels: 1.5,
    pickable: false,
  })
}
