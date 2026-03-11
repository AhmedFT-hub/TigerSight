import { GeoJsonLayer } from '@deck.gl/layers'

let cachedData: GeoJSON.FeatureCollection | null = null
let loadPromise: Promise<GeoJSON.FeatureCollection> | null = null

function loadBoundary(): Promise<GeoJSON.FeatureCollection> {
  if (cachedData) return Promise.resolve(cachedData)
  if (!loadPromise) {
    loadPromise = fetch('/india-osm.geojson')
      .then((r) => r.json())
      .then((data) => {
        cachedData = data
        return data
      })
  }
  return loadPromise
}

// Kick off load immediately on import
loadBoundary()

export function createIndiaBoundaryLayer(id = 'india-boundary') {
  return new GeoJsonLayer({
    id,
    data: cachedData ?? { type: 'FeatureCollection', features: [] },
    filled: false,
    stroked: true,
    getLineColor: [255, 255, 255, 60],
    getLineWidth: 1,
    lineWidthMinPixels: 1,
    lineWidthMaxPixels: 2,
    pickable: false,
  })
}
