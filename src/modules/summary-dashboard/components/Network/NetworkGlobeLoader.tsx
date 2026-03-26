import { useRef, useEffect, useState, useMemo } from 'react'
import { useFTTheme } from 'ft-design-system'
import { getCartoTileUrlsForTheme, resolveFtMapTheme } from '../../utils/mapTheme'
import MapBasemapVeil from '../ExceptionConsole/shared/MapBasemapVeil'
import DeckGL from '@deck.gl/react'
import { _GlobeView } from '@deck.gl/core'
import MapLibreMap from 'react-map-gl/maplibre'
import 'maplibre-gl/dist/maplibre-gl.css'
import { createIndiaBoundaryLayer } from '../../../../map/layers/indiaBoundaryLayer'

const buildDarkMapStyle = (tiles: string[]) => ({
  version: 8 as const,
  projection: { type: 'globe' as const },
  sources: {
    'raster-tiles': {
      type: 'raster' as const,
      tiles,
      tileSize: 256,
      attribution: '',
    },
  },
  layers: [
    { id: 'base-tiles', type: 'raster' as const, source: 'raster-tiles', minzoom: 0, maxzoom: 22 },
  ],
})

const FLY_TO_INDIA_MS = 900
const FADE_OUT_MS = 400

const INDIA = { longitude: 77.5946, latitude: 18.2, zoom: 5 }
const SPIN_SPEED_DEG_PER_MS = 0.08 // gentle continuous spin
const SPIN_LAT = 20
const SPIN_ZOOM = 1.4

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3)
}

interface NetworkGlobeLoaderProps {
  /** When true, starts the animation sequence. */
  visible: boolean
  /** When true, allows the globe to fade out and call onComplete. Until true, globe holds at India view. */
  canComplete?: boolean
  /** Called when the globe has faded out and the map is revealed. */
  onComplete?: () => void
}

export default function NetworkGlobeLoader({ visible, canComplete = true, onComplete }: NetworkGlobeLoaderProps) {
  const { isDark, isNight } = useFTTheme()
  const mapTheme = useMemo(() => resolveFtMapTheme(isDark, isNight), [isDark, isNight])
  const darkMapStyle = useMemo(() => buildDarkMapStyle(getCartoTileUrlsForTheme(mapTheme)), [mapTheme])

  const [longitude, setLongitude] = useState(0)
  const [latitude, setLatitude] = useState(SPIN_LAT)
  const [zoom, setZoom] = useState(SPIN_ZOOM)
  const [opacity, setOpacity] = useState(1)
  const rafRef = useRef<number>(0)
  const completedRef = useRef(false)
  const onCompleteRef = useRef(onComplete)
  const canCompleteRef = useRef(canComplete)
  // 'spinning' | 'flyToIndia' | 'fadeOut'
  const phaseRef = useRef<'spinning' | 'flyToIndia' | 'fadeOut'>('spinning')
  const phaseStartRef = useRef<number>(0)
  // Snapshot the longitude at transition so fly-to-India starts from current position
  const spinSnapshotLngRef = useRef(0)
  onCompleteRef.current = onComplete
  canCompleteRef.current = canComplete

  useEffect(() => {
    if (!visible) return
    completedRef.current = false
    phaseRef.current = 'spinning'
    phaseStartRef.current = performance.now()
    setLongitude(0)
    setLatitude(SPIN_LAT)
    setZoom(SPIN_ZOOM)
    setOpacity(1)

    const tick = (now: number) => {
      const phase = phaseRef.current

      if (phase === 'spinning') {
        // Continuous spin until data ready
        const elapsed = now - phaseStartRef.current
        const lng = (elapsed * SPIN_SPEED_DEG_PER_MS) % 360
        setLongitude(lng)
        setLatitude(SPIN_LAT)
        setZoom(SPIN_ZOOM)

        if (canCompleteRef.current) {
          // Data is ready — transition to fly-to-India
          spinSnapshotLngRef.current = lng
          phaseRef.current = 'flyToIndia'
          phaseStartRef.current = now
        }
        rafRef.current = requestAnimationFrame(tick)
      } else if (phase === 'flyToIndia') {
        const elapsed = now - phaseStartRef.current
        const t = easeOutCubic(Math.min(elapsed / FLY_TO_INDIA_MS, 1))
        const fromLng = spinSnapshotLngRef.current
        setLongitude(INDIA.longitude * t + fromLng * (1 - t))
        setLatitude(INDIA.latitude * t + SPIN_LAT * (1 - t))
        setZoom(INDIA.zoom * t + SPIN_ZOOM * (1 - t))

        if (elapsed >= FLY_TO_INDIA_MS) {
          phaseRef.current = 'fadeOut'
          phaseStartRef.current = now
        }
        rafRef.current = requestAnimationFrame(tick)
      } else {
        // fadeOut
        const elapsed = now - phaseStartRef.current
        const fadeT = Math.min(elapsed / FADE_OUT_MS, 1)
        setLongitude(INDIA.longitude)
        setLatitude(INDIA.latitude)
        setZoom(INDIA.zoom)
        setOpacity(1 - fadeT)

        if (fadeT >= 1) {
          if (!completedRef.current) {
            completedRef.current = true
            onCompleteRef.current?.()
          }
          return
        }
        rafRef.current = requestAnimationFrame(tick)
      }
    }
    rafRef.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafRef.current)
  }, [visible])

  const viewState = useMemo(
    () => ({ globe: { longitude, latitude, zoom } }),
    [longitude, latitude, zoom]
  )
  const views = useMemo(() => [new _GlobeView({ id: 'globe' })], [])

  if (!visible) return null

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 15,
        pointerEvents: 'none',
        opacity,
        background: 'var(--bg-primary)',
      }}
    >
      <style>{`
        .network-globe-loader .maplibregl-ctrl-attrib, .network-globe-loader .maplibregl-ctrl-logo,
        .network-globe-loader .maplibregl-ctrl-bottom-left, .network-globe-loader .maplibregl-ctrl-bottom-right { display: none !important; }
      `}</style>
      <div className="network-globe-loader" style={{ position: 'absolute', inset: 0 }}>
        <DeckGL
          viewState={viewState}
          views={views}
          controller={false}
          layers={[createIndiaBoundaryLayer()]}
          width="100%"
          height="100%"
          style={{ position: 'absolute', inset: 0 }}
          glOptions={{
            preserveDrawingBuffer: false,
            antialias: false,
            powerPreference: 'default',
          }}
        >
          <MapLibreMap
            mapStyle={darkMapStyle as any}
            attributionControl={false}
            projection="globe"
          />
        </DeckGL>
        <MapBasemapVeil theme={mapTheme} />
      </div>
    </div>
  )
}
