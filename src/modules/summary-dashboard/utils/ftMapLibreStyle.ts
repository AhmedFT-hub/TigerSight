import type { FtMapTheme } from './mapTheme'
import { FIGMA_DARK_MAP } from '../components/ExceptionConsole/figmaDarkMapTokens'
import { FT_NIGHT_MAP } from '../components/ExceptionConsole/ftNightMapTokens'

type MapPalette = {
  background: string
  landcover: string
  park: string
  residential: string
  landuse: string
  water: string
  waterway: string
  boundaryState: string
  boundaryCountry: string
  roadMinor: string
  roadSecondary: string
  roadPrimary: string
  roadMajor: string
  building: string
  building3dLow: string
  building3dMid: string
  building3dHigh: string
  labelPrimary: string
  labelSecondary: string
  labelTertiary: string
  labelWater: string
  halo: string
}

const CARTO_VECTOR_SOURCE = {
  type: 'vector',
  url: 'https://tiles.basemaps.cartocdn.com/vector/carto.streets/v1/tiles.json',
} as const

const CARTO_GLYPHS = 'https://tiles.basemaps.cartocdn.com/fonts/{fontstack}/{range}.pbf'
const OPENFREEMAP_SOURCE = 'https://tiles.openfreemap.org/planet'
const PLACE_TEXT_FIELD = ['coalesce', ['get', 'name_en'], ['get', 'name']] as const
const LABEL_FONTS = [
  'Montserrat Medium',
  'Open Sans Bold',
  'Noto Sans Regular',
  'HanWangHeiLight Regular',
  'NanumBarunGothic Regular',
] as const
const LABEL_FONTS_REGULAR = [
  'Montserrat Regular',
  'Open Sans Regular',
  'Noto Sans Regular',
  'HanWangHeiLight Regular',
  'NanumBarunGothic Regular',
] as const
const POI_NAME_FIELD = ['coalesce', ['get', 'name_en'], ['get', 'name']] as const

type FtMapStyleOptions = {
  showRoads?: boolean
  showPois?: boolean
}

const FT_LIGHT_MAP = {
  background: '#FFFFFF',
  surfacePrimary: '#FAFAFA',
  surfaceSecondary: '#F4F4F5',
  borderPrimary: '#E4E4E7',
  borderSecondary: '#D4D4D8',
  textPrimary: '#0A0A0A',
  textSecondary: '#71717A',
  textTertiary: '#A1A1AA',
} as const

const LIGHT_MAP: MapPalette = {
  background: FT_LIGHT_MAP.background,
  landcover: FT_LIGHT_MAP.surfacePrimary,
  park: FT_LIGHT_MAP.surfaceSecondary,
  residential: FT_LIGHT_MAP.surfacePrimary,
  landuse: FT_LIGHT_MAP.surfaceSecondary,
  water: FT_LIGHT_MAP.surfacePrimary,
  waterway: FT_LIGHT_MAP.borderSecondary,
  boundaryState: FT_LIGHT_MAP.borderPrimary,
  boundaryCountry: FT_LIGHT_MAP.borderSecondary,
  roadMinor: FT_LIGHT_MAP.background,
  roadSecondary: FT_LIGHT_MAP.surfacePrimary,
  roadPrimary: FT_LIGHT_MAP.borderPrimary,
  roadMajor: FT_LIGHT_MAP.borderSecondary,
  building: FT_LIGHT_MAP.surfacePrimary,
  building3dLow: FT_LIGHT_MAP.background,
  building3dMid: FT_LIGHT_MAP.surfaceSecondary,
  building3dHigh: FT_LIGHT_MAP.borderSecondary,
  labelPrimary: FT_LIGHT_MAP.textPrimary,
  labelSecondary: FT_LIGHT_MAP.textSecondary,
  labelTertiary: FT_LIGHT_MAP.textTertiary,
  labelWater: FT_LIGHT_MAP.textSecondary,
  halo: 'rgba(255, 255, 255, 0.92)',
}

const FT_DARK_MAP: MapPalette = {
  background: FIGMA_DARK_MAP.bgPrimary,
  landcover: FIGMA_DARK_MAP.bgPrimary,
  park: FIGMA_DARK_MAP.bgSecondary,
  residential: FIGMA_DARK_MAP.bgSecondary,
  landuse: FIGMA_DARK_MAP.bgSecondary,
  water: FIGMA_DARK_MAP.bgSecondary,
  waterway: FIGMA_DARK_MAP.borderPrimary,
  boundaryState: FIGMA_DARK_MAP.borderSecondary,
  boundaryCountry: FIGMA_DARK_MAP.borderPrimary,
  roadMinor: FIGMA_DARK_MAP.borderSecondary,
  roadSecondary: FIGMA_DARK_MAP.borderSecondary,
  roadPrimary: FIGMA_DARK_MAP.borderPrimary,
  roadMajor: FIGMA_DARK_MAP.tertiary,
  building: FIGMA_DARK_MAP.bgSecondary,
  building3dLow: FIGMA_DARK_MAP.bgPrimary,
  building3dMid: FIGMA_DARK_MAP.bgSecondary,
  building3dHigh: FIGMA_DARK_MAP.borderPrimary,
  labelPrimary: '#E4E7EC',
  labelSecondary: '#A7AFB9',
  labelTertiary: '#838C9D',
  labelWater: '#B3DAFF',
  halo: 'rgba(26, 35, 48, 0.88)',
}

const NIGHT_MAP: MapPalette = {
  background: FT_NIGHT_MAP.bgPrimary,
  landcover: FT_NIGHT_MAP.bgPrimary,
  park: FT_NIGHT_MAP.accentSurface,
  residential: FT_NIGHT_MAP.bgSecondary,
  landuse: FT_NIGHT_MAP.accentSurface,
  water: FT_NIGHT_MAP.bgSecondary,
  waterway: FT_NIGHT_MAP.borderPrimary,
  boundaryState: FT_NIGHT_MAP.borderPrimary,
  boundaryCountry: FT_NIGHT_MAP.borderPrimary,
  roadMinor: FT_NIGHT_MAP.accentSurface,
  roadSecondary: FT_NIGHT_MAP.bgSecondary,
  roadPrimary: FT_NIGHT_MAP.borderPrimary,
  roadMajor: FT_NIGHT_MAP.borderPrimary,
  building: FT_NIGHT_MAP.accentSurface,
  building3dLow: FT_NIGHT_MAP.bgPrimary,
  building3dMid: FT_NIGHT_MAP.bgSecondary,
  building3dHigh: FT_NIGHT_MAP.borderPrimary,
  labelPrimary: '#E2E8F0',
  labelSecondary: '#94A3B8',
  labelTertiary: '#94A3B8',
  labelWater: '#94A3B8',
  halo: 'rgba(5, 5, 16, 0.9)',
}

function getPalette(theme: FtMapTheme): MapPalette {
  switch (theme) {
    case 'light':
      return LIGHT_MAP
    case 'dark':
      return FT_DARK_MAP
    case 'night':
      return NIGHT_MAP
  }
}

function createLineLayer(
  id: string,
  filter: unknown[],
  color: string,
  widthStops: number[][],
  minzoom = 0
) {
  return {
    id,
    type: 'line',
    source: 'carto',
    'source-layer': 'transportation',
    minzoom,
    filter,
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': color,
      'line-width': { stops: widthStops },
      'line-opacity': 1,
    },
  }
}

function createPlaceLabelLayer(
  id: string,
  filter: unknown[],
  minzoom: number,
  maxzoom: number,
  textSizeStops: number[][],
  textColor: string,
  halo: string,
  transform: 'none' | 'uppercase' = 'none'
) {
  return {
    id,
    type: 'symbol',
    source: 'carto',
    'source-layer': 'place',
    minzoom,
    maxzoom,
    filter,
    layout: {
      'text-field': PLACE_TEXT_FIELD,
      'text-font': LABEL_FONTS,
      'text-size': { stops: textSizeStops },
      'text-transform': transform,
      'text-max-width': 10,
      'text-letter-spacing': transform === 'uppercase' ? 0.08 : 0.01,
      'text-anchor': 'center',
      'text-keep-upright': true,
    },
    paint: {
      'text-color': textColor,
      'text-halo-color': halo,
      'text-halo-width': 1,
      'text-halo-blur': 0.5,
    },
  }
}

export function buildFtMapLibreStyle(
  theme: FtMapTheme,
  show3dBuildings: boolean,
  options: FtMapStyleOptions = {}
) {
  const palette = getPalette(theme)
  const { showRoads = true, showPois = false } = options
  const layers: any[] = [
    {
      id: 'background',
      type: 'background',
      paint: { 'background-color': palette.background, 'background-opacity': 1 },
    },
    {
      id: 'landcover',
      type: 'fill',
      source: 'carto',
      'source-layer': 'landcover',
      filter: ['any', ['==', 'class', 'wood'], ['==', 'class', 'grass'], ['==', 'subclass', 'recreation_ground']],
      paint: {
        'fill-color': palette.landcover,
        'fill-opacity': 1,
      },
    },
    {
      id: 'park',
      type: 'fill',
      source: 'carto',
      'source-layer': 'park',
      paint: {
        'fill-color': palette.park,
        'fill-opacity': 0.9,
      },
    },
    {
      id: 'landuse_residential',
      type: 'fill',
      source: 'carto',
      'source-layer': 'landuse',
      minzoom: 6,
      filter: ['any', ['==', 'class', 'residential']],
      paint: {
        'fill-color': palette.residential,
        'fill-opacity': 0.85,
      },
    },
    {
      id: 'landuse',
      type: 'fill',
      source: 'carto',
      'source-layer': 'landuse',
      filter: ['any', ['==', 'class', 'cemetery'], ['==', 'class', 'stadium']],
      paint: {
        'fill-color': palette.landuse,
        'fill-opacity': 0.8,
      },
    },
    {
      id: 'water',
      type: 'fill',
      source: 'carto',
      'source-layer': 'water',
      filter: ['all', ['==', '$type', 'Polygon']],
      paint: {
        'fill-color': palette.water,
        'fill-opacity': 1,
      },
    },
    {
      id: 'waterway',
      type: 'line',
      source: 'carto',
      'source-layer': 'waterway',
      paint: {
        'line-color': palette.waterway,
        'line-width': { stops: [[5, 0.4], [9, 0.8], [15, 2], [16, 3]] },
      },
    },
    {
      id: 'boundary_state',
      type: 'line',
      source: 'carto',
      'source-layer': 'boundary',
      minzoom: 4,
      filter: ['all', ['==', 'admin_level', 4], ['==', 'maritime', 0]],
      paint: {
        'line-color': palette.boundaryState,
        'line-width': { stops: [[4, 0.6], [7, 1], [9, 1.2]] },
        'line-opacity': 0.75,
        'line-dasharray': { stops: [[4, [1, 2]], [7, [2, 2]]] },
      },
    },
    {
      id: 'boundary_country',
      type: 'line',
      source: 'carto',
      'source-layer': 'boundary',
      filter: ['all', ['==', 'admin_level', 2], ['==', 'maritime', 0]],
      paint: {
        'line-color': palette.boundaryCountry,
        'line-width': { stops: [[3, 1], [6, 1.5]] },
        'line-opacity': 0.95,
      },
    },
    ...(showRoads
      ? [
          createLineLayer(
            'road_minor',
            ['all', ['in', 'class', 'minor', 'service'], ['!has', 'brunnel']],
            palette.roadMinor,
            [[11, 0.4], [13, 0.8], [15, 1.5], [17, 3], [18, 5]],
            11
          ),
          createLineLayer(
            'road_secondary',
            ['all', ['in', 'class', 'secondary', 'tertiary'], ['!has', 'brunnel']],
            palette.roadSecondary,
            [[10, 0.5], [12, 1], [14, 2.2], [16, 4], [18, 7]],
            10
          ),
          createLineLayer(
            'road_primary',
            ['all', ['==', 'class', 'primary'], ['!has', 'brunnel']],
            palette.roadPrimary,
            [[8, 0.6], [11, 1.4], [14, 3], [16, 5], [18, 9]],
            8
          ),
          createLineLayer(
            'road_major',
            ['all', ['in', 'class', 'trunk', 'motorway'], ['!has', 'brunnel']],
            palette.roadMajor,
            [[6, 0.8], [9, 1.6], [12, 3], [15, 5], [18, 10]],
            6
          ),
        ]
      : []),
    {
      id: 'building_footprint',
      type: 'fill',
      source: 'carto',
      'source-layer': 'building',
      minzoom: 13,
      paint: {
        'fill-color': palette.building,
        'fill-opacity': { stops: [[13, 0.2], [15, 0.35], [17, 0.5]] },
      },
    },
    {
      id: 'watername_lake',
      type: 'symbol',
      source: 'carto',
      'source-layer': 'water_name',
      minzoom: 4,
      filter: ['all', ['has', 'name'], ['==', '$type', 'Point'], ['in', 'class', 'lake', 'sea', 'ocean']],
      layout: {
        'text-field': PLACE_TEXT_FIELD,
        'text-font': LABEL_FONTS_REGULAR,
        'text-size': { stops: [[4, 10], [8, 12], [14, 13]] },
      },
      paint: {
        'text-color': palette.labelWater,
        'text-halo-color': palette.halo,
        'text-halo-width': 1,
      },
    },
    ...(showPois
      ? [
          {
            id: 'poi_fuel',
            type: 'symbol',
            source: 'carto',
            'source-layer': 'poi',
            minzoom: 10,
            filter: [
              'all',
              ['==', '$type', 'Point'],
              ['any', ['in', 'class', 'fuel'], ['in', 'subclass', 'fuel', 'gas_station']],
            ],
            layout: {
              'text-field': ['format', '⛽ ', {}, POI_NAME_FIELD, {}],
              'text-font': LABEL_FONTS_REGULAR,
              'text-size': { stops: [[10, 10], [12, 11], [14, 12]] },
              'text-offset': [0, 0.9],
              'text-anchor': 'top',
              'text-allow-overlap': false,
            },
            paint: {
              'text-color': palette.labelPrimary,
              'text-halo-color': palette.halo,
              'text-halo-width': 1.2,
              'text-halo-blur': 0.6,
            },
          },
          {
            id: 'poi_food',
            type: 'symbol',
            source: 'carto',
            'source-layer': 'poi',
            minzoom: 11,
            filter: [
              'all',
              ['==', '$type', 'Point'],
              [
                'any',
                ['in', 'class', 'restaurant', 'cafe', 'fast_food', 'food_court'],
                ['in', 'subclass', 'restaurant', 'cafe', 'fast_food', 'food_court'],
              ],
            ],
            layout: {
              'text-field': ['format', '🍽 ', {}, POI_NAME_FIELD, {}],
              'text-font': LABEL_FONTS_REGULAR,
              'text-size': { stops: [[11, 10], [13, 11], [15, 12]] },
              'text-offset': [0, 0.9],
              'text-anchor': 'top',
              'text-allow-overlap': false,
            },
            paint: {
              'text-color': palette.labelSecondary,
              'text-halo-color': palette.halo,
              'text-halo-width': 1.2,
              'text-halo-blur': 0.6,
            },
          },
        ]
      : []),
    createPlaceLabelLayer(
      'place_country',
      ['all', ['==', 'class', 'country']],
      2,
      8,
      [[2, 11], [4, 12], [6, 14]],
      palette.labelSecondary,
      palette.halo,
      'uppercase'
    ),
    createPlaceLabelLayer(
      'place_state',
      ['all', ['==', 'class', 'state'], ['<=', 'rank', 4]],
      5,
      10,
      [[5, 11], [7, 13], [9, 14]],
      palette.labelTertiary,
      palette.halo,
      'uppercase'
    ),
    createPlaceLabelLayer(
      'place_city_major',
      ['all', ['==', 'class', 'city'], ['<=', 'rank', 5]],
      4,
      14,
      [[4, 11], [7, 13], [10, 15], [13, 18]],
      palette.labelPrimary,
      palette.halo,
      'uppercase'
    ),
    createPlaceLabelLayer(
      'place_city_minor',
      ['all', ['==', 'class', 'city'], ['>=', 'rank', 6]],
      6,
      14,
      [[6, 10], [8, 11], [11, 13], [13, 15]],
      palette.labelSecondary,
      palette.halo,
      'uppercase'
    ),
    createPlaceLabelLayer(
      'place_town',
      ['all', ['==', 'class', 'town']],
      8,
      14,
      [[8, 10], [10, 11], [13, 13]],
      palette.labelSecondary,
      palette.halo
    ),
    createPlaceLabelLayer(
      'place_village',
      ['all', ['in', 'class', 'village', 'suburb', 'hamlet', 'neighbourhood']],
      11,
      16,
      [[11, 8], [13, 9], [15, 10]],
      palette.labelTertiary,
      palette.halo
    ),
  ]

  const sources: Record<string, unknown> = {
    carto: CARTO_VECTOR_SOURCE,
  }

  if (show3dBuildings) {
    sources.openfreemap = {
      type: 'vector',
      url: OPENFREEMAP_SOURCE,
    }
    layers.push({
      id: 'building_3d',
      source: 'openfreemap',
      'source-layer': 'building',
      type: 'fill-extrusion',
      minzoom: 15,
      filter: ['!=', ['get', 'hide_3d'], true],
      paint: {
        'fill-extrusion-color': [
          'interpolate',
          ['linear'],
          ['get', 'render_height'],
          0,
          palette.building3dLow,
          200,
          palette.building3dMid,
          400,
          palette.building3dHigh,
        ],
        'fill-extrusion-height': [
          'interpolate',
          ['linear'],
          ['zoom'],
          15,
          0,
          16,
          ['*', ['get', 'render_height'], 3],
        ],
        'fill-extrusion-base': [
          'case',
          ['>=', ['get', 'zoom'], 16],
          ['get', 'render_min_height'],
          0,
        ],
        'fill-extrusion-opacity': theme === 'light' ? 0.42 : 0.72,
      },
    })
  }

  return {
    version: 8 as const,
    glyphs: CARTO_GLYPHS,
    sources,
    layers,
  }
}
