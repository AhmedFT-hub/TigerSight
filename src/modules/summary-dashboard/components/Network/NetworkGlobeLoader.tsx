import { useRef, useEffect, useState, useMemo } from 'react'
import DeckGL from '@deck.gl/react'
import { _GlobeView } from '@deck.gl/core'
import MapLibreMap from 'react-map-gl/maplibre'
import 'maplibre-gl/dist/maplibre-gl.css'

const DARK_MAP_STYLE = {
  version: 8 as const,
  projection: { type: 'globe' as const },
  sources: {
    'raster-tiles': {
      type: 'raster' as const,
      tiles: [
        'https://a.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
        'https://b.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
        'https://c.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
      ],
      tileSize: 256,
      attribution: '',
    },
  },
  layers: [
    { id: 'base-tiles', type: 'raster' as const, source: 'raster-tiles', minzoom: 0, maxzoom: 22 },
  ],
}

const TOTAL_DURATION_MS = 2000
const SPIN_DURATION_MS = 1000
const FLY_TO_INDIA_MS = 700
const FADE_OUT_MS = 300

const INDIA = { longitude: 77.5946, latitude: 18.2, zoom: 5 }
const SPIN_SPEED_DEG_PER_MS = 0.12
const SPIN_END_LNG = (SPIN_DURATION_MS * SPIN_SPEED_DEG_PER_MS) % 360
const SPIN_END_LAT = 20
const SPIN_END_ZOOM = 1.4

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3)
}

interface NetworkGlobeLoaderProps {
  /** When true, starts the 5s sequence: spin → stop on India → zoom in → fade to map. */
  visible: boolean
  /** Called when the 5s sequence finishes (globe faded, map revealed). */
  onComplete?: () => void
}

export default function NetworkGlobeLoader({ visible, onComplete }: NetworkGlobeLoaderProps) {
  const [longitude, setLongitude] = useState(0)
  const [latitude, setLatitude] = useState(20)
  const [zoom, setZoom] = useState(1.4)
  const [opacity, setOpacity] = useState(1)
  const startTimeRef = useRef<number>(0)
  const rafRef = useRef<number>(0)
  const completedRef = useRef(false)
  const onCompleteRef = useRef(onComplete)
  onCompleteRef.current = onComplete

  useEffect(() => {
    if (!visible) return
    completedRef.current = false
    startTimeRef.current = performance.now()
    setLongitude(0)
    setLatitude(20)
    setZoom(1.4)
    setOpacity(1)

    const tick = (now: number) => {
      const elapsed = now - startTimeRef.current
      if (elapsed >= TOTAL_DURATION_MS) {
        setLongitude(INDIA.longitude)
        setLatitude(INDIA.latitude)
        setZoom(INDIA.zoom)
        setOpacity(0)
        if (!completedRef.current) {
          completedRef.current = true
          onCompleteRef.current?.()
        }
        return
      }

      if (elapsed < SPIN_DURATION_MS) {
        setLongitude((elapsed * SPIN_SPEED_DEG_PER_MS) % 360)
        setLatitude(SPIN_END_LAT)
        setZoom(SPIN_END_ZOOM)
      } else if (elapsed < SPIN_DURATION_MS + FLY_TO_INDIA_MS) {
        const t = easeOutCubic((elapsed - SPIN_DURATION_MS) / FLY_TO_INDIA_MS)
        setLongitude(INDIA.longitude * t + SPIN_END_LNG * (1 - t))
        setLatitude(INDIA.latitude * t + SPIN_END_LAT * (1 - t))
        setZoom(INDIA.zoom * t + SPIN_END_ZOOM * (1 - t))
      } else {
        const fadeStart = SPIN_DURATION_MS + FLY_TO_INDIA_MS
        const fadeT = Math.min((elapsed - fadeStart) / FADE_OUT_MS, 1)
        setLongitude(INDIA.longitude)
        setLatitude(INDIA.latitude)
        setZoom(INDIA.zoom)
        setOpacity(1 - fadeT)
      }
      rafRef.current = requestAnimationFrame(tick)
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
        background: '#000000',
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
          layers={[]}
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
            mapStyle={DARK_MAP_STYLE as any}
            attributionControl={false}
            projection="globe"
          />
        </DeckGL>
      </div>
    </div>
  )
}
