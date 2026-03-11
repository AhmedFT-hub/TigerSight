import { GeoJsonLayer } from '@deck.gl/layers'

export function createIndiaBoundaryLayer(id = 'india-boundary') {
  return new GeoJsonLayer({
    id,
    data: '/india-osm.geojson',
    filled: false,
    stroked: true,
    getLineColor: [255, 255, 255, 60],
    getLineWidth: 1,
    lineWidthMinPixels: 1,
    lineWidthMaxPixels: 2,
    pickable: false,
  })
}
