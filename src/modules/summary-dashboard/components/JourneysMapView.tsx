import { useState, useCallback, useMemo, useEffect, useRef } from 'react'
import { useFTTheme } from 'ft-design-system'
import { getCartoTileUrlsForTheme, resolveFtMapTheme } from '../utils/mapTheme'
import MapBasemapVeil from './ExceptionConsole/shared/MapBasemapVeil'
import DeckGL from '@deck.gl/react'
import { ScatterplotLayer } from '@deck.gl/layers'
import { createIndiaBoundaryLayer } from '../../../map/layers/indiaBoundaryLayer'
import MapLibreMap from 'react-map-gl/maplibre'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { GlobalFilters } from '../types/metrics'
import { fetchAllJourneysWithLocations } from '../data/journeyRisksApiService'

interface JourneysMapViewProps {
  globalFilters: GlobalFilters
}

export default function JourneysMapView({ globalFilters }: JourneysMapViewProps) {
  const { isDark, isNight } = useFTTheme()

  const [journeys, setJourneys] = useState<any[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [webglReady, setWebglReady] = useState(false)
  const [beaconAnimationFrame, setBeaconAnimationFrame] = useState(0)
  const animationRef = useRef<number>()

  // Beacon animation loop for red markers
  useEffect(() => {
    const animate = () => {
      setBeaconAnimationFrame(prev => (prev + 1) % 120) // 120 frames for slower animation (half blink rate)
      animationRef.current = requestAnimationFrame(animate)
    }
    
    if (webglReady) {
      animationRef.current = requestAnimationFrame(animate)
    }
    
    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current)
      }
    }
  }, [webglReady])

  // Check WebGL support
  useEffect(() => {
    const checkWebGL = () => {
      try {
        const canvas = document.createElement('canvas')
        const gl = canvas.getContext('webgl2') || canvas.getContext('webgl')
        if (gl) {
          setTimeout(() => {
            setWebglReady(true)
          }, 150)
        } else {
          setWebglReady(false)
        }
      } catch (e) {
        console.error('[JourneysMapView] WebGL check failed:', e)
        setWebglReady(false)
      }
    }
    checkWebGL()
  }, [])

  // Fetch journeys
  useEffect(() => {
    const loadJourneys = async () => {
      try {
        setIsLoading(true)
        setError(null)
        const data = await fetchAllJourneysWithLocations(globalFilters)
        setJourneys(data)
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : 'Failed to load journeys'
        setError(errorMessage)
        console.error('[JourneysMapView] Error fetching journeys:', err)
        setJourneys([])
      } finally {
        setIsLoading(false)
      }
    }

    loadJourneys()
  }, [globalFilters])

  // Generate random markers when no data is available
  const generateRandomMarkers = useCallback(() => {
    const markers: Array<{ position: [number, number], color: 'red' | 'green' }> = []
    const indiaBounds = {
      minLat: 6.5,
      maxLat: 37.0,
      minLng: 68.0,
      maxLng: 97.5
    }
    
    // Generate 20-30 random markers
    const count = Math.floor(Math.random() * 11) + 20
    for (let i = 0; i < count; i++) {
      const lat = indiaBounds.minLat + Math.random() * (indiaBounds.maxLat - indiaBounds.minLat)
      const lng = indiaBounds.minLng + Math.random() * (indiaBounds.maxLng - indiaBounds.minLng)
      const color = Math.random() > 0.5 ? 'red' : 'green' // 50% red, 50% green
      markers.push({
        position: [lng, lat],
        color
      })
    }
    return markers
  }, [])

  // Prepare data for scatterplot layer
  const scatterplotData = useMemo(() => {
    if (journeys.length > 0) {
      return journeys.map(journey => ({
        position: [journey.current_location.lng, journey.current_location.lat] as [number, number],
        journey,
        color: 'blue' as const
      }))
    } else {
      // Generate random markers when no data
      return generateRandomMarkers().map(marker => ({
        position: marker.position,
        color: marker.color,
        journey: null
      }))
    }
  }, [journeys, generateRandomMarkers])

  // Calculate map center and zoom
  const initialViewState = useMemo(() => {
    if (journeys.length === 0) {
      return {
        longitude: 77.5946, // Default to India center
        latitude: 12.9716,
        zoom: 5,
        pitch: 0,
        bearing: 0
      }
    }

    const lngs = journeys.map(j => j.current_location.lng)
    const lats = journeys.map(j => j.current_location.lat)
    const centerLng = (Math.min(...lngs) + Math.max(...lngs)) / 2
    const centerLat = (Math.min(...lats) + Math.max(...lats)) / 2

    return {
      longitude: centerLng,
      latitude: centerLat,
      zoom: 6,
      pitch: 0,
      bearing: 0
    }
  }, [journeys])

  const mapTheme = useMemo(() => resolveFtMapTheme(isDark, isNight), [isDark, isNight])
  const baseMapStyle = useMemo(
    () => ({
      version: 8 as const,
      sources: {
        'raster-tiles': {
          type: 'raster' as const,
          tiles: getCartoTileUrlsForTheme(mapTheme),
          tileSize: 256,
          attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors © <a href="https://carto.com/attributions">CARTO</a>',
        },
      },
      layers: [
        {
          id: 'simple-tiles',
          type: 'raster' as const,
          source: 'raster-tiles',
          minzoom: 0,
          maxzoom: 22,
        },
      ],
    }),
    [mapTheme]
  )

  // Filter red and green markers
  const redMarkers = useMemo(() => {
    return scatterplotData.filter(d => d.color === 'red')
  }, [scatterplotData])

  const greenMarkers = useMemo(() => {
    return scatterplotData.filter(d => d.color === 'green')
  }, [scatterplotData])

  const blueMarkers = useMemo(() => {
    return scatterplotData.filter(d => !d.color || d.color === 'blue')
  }, [scatterplotData])

  // Beacon layer for red markers (pulsing effect)
  // Create new layer instance on each animation frame for smooth animation
  const beaconLayer = useMemo(() => {
    if (redMarkers.length === 0) return null
    
    const progress = (beaconAnimationFrame / 120) * Math.PI * 2 // Slower animation (120 frames = half blink rate)
    const pulseScale = 1 + Math.sin(progress) * 0.6 // Pulse between 1x and 1.6x
    const opacity = Math.max(30, 150 - Math.sin(progress) * 100) // Fade between 30 and 150
    
    return new ScatterplotLayer<{ position: [number, number], journey: any, color?: 'red' | 'green' | 'blue' }>({
      id: 'beacon-layer',
      data: redMarkers,
      getPosition: d => d.position,
      getRadius: 150 * pulseScale, // Larger radius for beacon effect
      getFillColor: [239, 68, 68, opacity],
      pickable: false,
      radiusMinPixels: 10 * pulseScale,
      radiusMaxPixels: 25 * pulseScale,
      updateTriggers: {
        getRadius: beaconAnimationFrame,
        getFillColor: beaconAnimationFrame
      }
    })
  }, [redMarkers, beaconAnimationFrame])

  // Main scatterplot layer for all markers
  const scatterplotLayer = new ScatterplotLayer<{ position: [number, number], journey: any, color?: 'red' | 'green' | 'blue' }>({
    id: 'scatterplot-layer',
    data: scatterplotData,
    getPosition: d => d.position,
    getRadius: 100,
    getFillColor: d => {
      if (d.color === 'red') return [239, 68, 68, 255] // Red (solid)
      if (d.color === 'green') return [34, 197, 94, 255] // Green (solid)
      return [59, 130, 246, 255] // Blue (default, solid)
    },
    pickable: true,
    radiusMinPixels: 6,
    radiusMaxPixels: 12,
    onHover: (info) => {
      // Could add tooltip here
    }
  })

  if (isLoading) {
    return (
      <div style={{ 
        display: 'flex', 
        alignItems: 'center', 
        justifyContent: 'center', 
        height: '100%',
        minHeight: '400px',
        backgroundColor: '#000000'
      }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: '16px', color: '#a1a1aa', marginBottom: '8px' }}>Loading journeys...</div>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div style={{ 
        display: 'flex', 
        alignItems: 'center', 
        justifyContent: 'center', 
        height: '100%',
        minHeight: '400px',
        backgroundColor: '#000000',
        color: '#dc2626',
        padding: '24px'
      }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: '16px', fontWeight: 600, marginBottom: '8px' }}>Error Loading Map</div>
          <div style={{ fontSize: '14px', color: '#ef4444' }}>{error}</div>
        </div>
      </div>
    )
  }

  if (!webglReady) {
    return (
      <div style={{ 
        display: 'flex', 
        alignItems: 'center', 
        justifyContent: 'center', 
        height: '100%',
        minHeight: '400px',
        backgroundColor: '#000000',
        color: '#a1a1aa'
      }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: '16px', marginBottom: '8px' }}>Initializing map...</div>
        </div>
      </div>
    )
  }

  return (
    <div style={{ 
      position: 'relative', 
      height: '100%',
      minHeight: '400px',
      backgroundColor: '#000000',
      overflow: 'hidden'
    }}>
      {webglReady ? (
        <>
          <DeckGL
            initialViewState={initialViewState}
            controller={true}
            layers={[
              createIndiaBoundaryLayer(),
              ...(beaconLayer ? [beaconLayer] : []), // Beacon layer first (behind)
              ...(scatterplotData.length > 0 ? [scatterplotLayer] : []) // Main markers on top
            ]}
            glOptions={{
              preserveDrawingBuffer: true,
              antialias: false,
              stencil: false,
              depth: false,
              failIfMajorPerformanceCaveat: false,
              powerPreference: 'high-performance'
            }}
          >
            <MapLibreMap
              mapStyle={baseMapStyle as any}
              preventStyleDiffing={true}
              reuseMaps={false}
            />
          </DeckGL>
          <MapBasemapVeil theme={mapTheme} />
        </>
      ) : (
        <div style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          height: '100%',
          color: '#a1a1aa',
          fontSize: '14px',
          padding: '24px'
        }}>
          <div style={{ marginBottom: '8px' }}>Initializing map...</div>
        </div>
      )}
      
      {/* Show message overlay when no data but map is ready */}
      {webglReady && scatterplotData.length === 0 && !isLoading && (
        <div style={{
          position: 'absolute',
          top: '16px',
          left: '50%',
          transform: 'translateX(-50%)',
          backgroundColor: 'rgba(255, 255, 255, 0.95)',
          padding: '12px 24px',
          borderRadius: '8px',
          boxShadow: '0 4px 12px rgba(0, 0, 0, 0.15)',
          zIndex: 1000,
          fontSize: '14px',
          color: '#a1a1aa',
          display: 'flex',
          alignItems: 'center',
          gap: '8px'
        }}>
          <span>No journey data available to display</span>
        </div>
      )}
    </div>
  )
}
