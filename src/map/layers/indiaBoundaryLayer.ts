import { GeoJsonLayer } from '@deck.gl/layers'

const GEOJSON_URL = `${import.meta.env.BASE_URL}india-osm.geojson`

export function createIndiaBoundaryLayer(id = 'india-boundary') {
  return new GeoJsonLayer({
    id,
    data: GEOJSON_URL,
    filled: false,
    stroked: true,
    getLineColor: [255, 255, 255, 60],
    getLineWidth: 1,
    lineWidthMinPixels: 1,
    lineWidthMaxPixels: 2,
    pickable: false,
  })
}
