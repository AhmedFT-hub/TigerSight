import { useState, useEffect, useRef, useMemo } from 'react'
import { useFTTheme } from 'ft-design-system'
import { getCartoTileUrlsForTheme, resolveFtMapTheme } from '../../utils/mapTheme'
import MapBasemapVeil from '../ExceptionConsole/shared/MapBasemapVeil'
import DeckGL from '@deck.gl/react'
import MapLibreMap from 'react-map-gl/maplibre'
import 'maplibre-gl/dist/maplibre-gl.css'
import { createIndiaBoundaryLayer } from '../../../../map/layers/indiaBoundaryLayer'
import type { SlideViewState } from './warRoomSlides'

interface WarRoomNetworkMapProps {
  viewState: SlideViewState
  layers: unknown[]
  isLoading: boolean
}

const buildMapStyle = (tiles: string[]) => ({
  version: 8 as const,
  sources: {
    'raster-tiles': {
      type: 'raster' as const,
      tiles,
      tileSize: 256,
      attribution: '',
    },
  },
  layers: [
    {
      id: 'base-tiles',
      type: 'raster' as const,
      source: 'raster-tiles',
      minzoom: 0,
      maxzoom: 22,
    },
  ],
})

export default function WarRoomNetworkMap({
  viewState,
  layers,
  isLoading,
}: WarRoomNetworkMapProps) {
  const { isDark, isNight } = useFTTheme()
  const mapTheme = useMemo(() => resolveFtMapTheme(isDark, isNight), [isDark, isNight])
  const mapStyle = useMemo(() => buildMapStyle(getCartoTileUrlsForTheme(mapTheme)), [mapTheme])

  const [webglReady, setWebglReady] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    try {
      const canvas = document.createElement('canvas')
      const gl = canvas.getContext('webgl2') || canvas.getContext('webgl')
      if (gl) setTimeout(() => setWebglReady(true), 100)
    } catch {
      console.error('[WarRoomNetworkMap] WebGL check failed')
    }
  }, [])

  if (!webglReady) {
    return (
      <div style={{
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
        width: '100%', height: '100%', backgroundColor: '#000000', position: 'relative', overflow: 'hidden',
      }}>
        {[0, 1, 2].map(i => (
          <div key={i} style={{
            position: 'absolute', top: '50%', left: '50%', width: '120px', height: '120px',
            borderRadius: '50%', border: '1.5px solid rgba(99,102,241,0.3)',
            animation: `wr-pulse-ring 2.4s ease-out ${i * 0.8}s infinite`,
          }} />
        ))}
        <div style={{
          width: '10px', height: '10px', borderRadius: '50%', backgroundColor: '#6366F1',
          boxShadow: '0 0 20px rgba(99,102,241,0.5), 0 0 60px rgba(99,102,241,0.2)',
          zIndex: 1, marginBottom: '24px',
        }} />
        <div style={{ zIndex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
          <span style={{ fontSize: '13px', fontWeight: 600, color: '#E2E8F0', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
            Initializing Map
          </span>
          <div style={{ display: 'flex', gap: '6px' }}>
            {[0, 1, 2].map(i => (
              <div key={i} style={{
                width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#6366F1',
                animation: `wr-dot-bounce 1.2s ease-in-out ${i * 0.15}s infinite`,
              }} />
            ))}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div ref={containerRef} style={{ position: 'relative', width: '100%', height: '100%' }}>
      <style>{`
        .maplibregl-ctrl-attrib, .maplibregl-ctrl-logo, .mapboxgl-ctrl-attrib, .mapboxgl-ctrl-logo,
        .maplibregl-ctrl-bottom-left, .maplibregl-ctrl-bottom-right,
        .mapboxgl-ctrl-bottom-left, .mapboxgl-ctrl-bottom-right { display: none !important; }
      `}</style>

      <DeckGL
        initialViewState={viewState}
        controller={false}
        layers={[createIndiaBoundaryLayer(), ...(layers as any[])]}
        style={{ position: 'absolute', top: '0', left: '0', width: '100%', height: '100%' }}
      >
        <MapLibreMap
          mapStyle={mapStyle as any}
          reuseMaps={false}
          attributionControl={false}
        />
      </DeckGL>

      <MapBasemapVeil theme={mapTheme} />

      {/* Subtle edge vignette */}
      <div style={{
        position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 5,
        background: 'radial-gradient(ellipse 90% 85% at 50% 50%, transparent 60%, rgba(15,23,42,0.3) 100%)',
      }} />

      {isLoading && (
        <div style={{
          position: 'absolute', top: 0, left: 0, width: '100%', height: '100%',
          display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
          backgroundColor: 'rgba(15,23,42,0.55)', backdropFilter: 'blur(4px)',
          WebkitBackdropFilter: 'blur(4px)', zIndex: 15, animation: 'wr-fade-in 0.3s ease-out',
        }}>
          <div style={{ display: 'flex', gap: '6px', marginBottom: '14px' }}>
            {[0, 1, 2, 3, 4].map(i => (
              <div key={i} style={{
                width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#818CF8',
                animation: `wr-dot-bounce 1.4s ease-in-out ${i * 0.12}s infinite`,
              }} />
            ))}
          </div>
          <span style={{ fontSize: '13px', fontWeight: 600, color: '#E2E8F0', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
            Loading Vehicles
          </span>
          <span style={{ fontSize: '11px', color: '#94A3B8', marginTop: '4px' }}>
            Fetching live positions...
          </span>
        </div>
      )}
    </div>
  )
}
