import { useState, useCallback, useMemo, useEffect } from 'react'
import DeckGL from '@deck.gl/react'
import { HexagonLayer, ScreenGridLayer } from '@deck.gl/aggregation-layers'
import { ScatterplotLayer } from '@deck.gl/layers'
import { createIndiaBoundaryLayer } from '../../../map/layers/indiaBoundaryLayer'
import MapLibreMap from 'react-map-gl/maplibre'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { GlobalFilters } from '../types/metrics'
import { fetchJourneyRisks, type JourneyRisk } from '../data/journeyRisksApiService'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Icon, Logo, Button, useFTTheme } from 'ft-design-system'
import { getCartoTileUrlsForTheme, resolveFtMapTheme } from '../utils/mapTheme'
import MapBasemapVeil from './ExceptionConsole/shared/MapBasemapVeil'

interface JourneyRiskDashboardProps {
  globalFilters: GlobalFilters
}

interface ClusterData {
  position: [number, number]
  count: number
  journeys: JourneyRisk[]
  topCause: string
  riskLevel: 'HIGH' | 'MEDIUM'
}

type RiskLevel = 'HIGH' | 'MEDIUM'

// Calculate risk level based on ETA delta and primary cause
const calculateRiskLevel = (journey: JourneyRisk): RiskLevel => {
  if (journey.eta_delta_minutes > 45 || 
      journey.primary_cause === 'LONG_STOPPAGE' || 
      journey.primary_cause === 'STOPPAGE') {
    return 'HIGH'
  }
  return 'MEDIUM'
}

// Get risk counts by type
const getRiskCounts = (journeys: JourneyRisk[]) => {
  const counts = {
    stoppages: 0,
    dockDelays: 0,
    deviations: 0,
    other: 0
  }
  
  journeys.forEach(j => {
    if (j.primary_cause === 'STOPPAGE' || j.primary_cause === 'LONG_STOPPAGE') {
      counts.stoppages++
    } else if (j.primary_cause === 'DOCK' || j.primary_cause === 'DETENTION_ORIGIN') {
      counts.dockDelays++
    } else if (j.primary_cause === 'DEVIATION' || j.primary_cause === 'ROUTE_DEVIATION') {
      counts.deviations++
    } else {
      counts.other++
    }
  })
  
  return counts
}

export default function JourneyRiskDashboard({ globalFilters }: JourneyRiskDashboardProps) {
  const { isDark, isNight } = useFTTheme()
  const mapTheme = useMemo(() => resolveFtMapTheme(isDark, isNight), [isDark, isNight])
  const riskBaseMapStyle = useMemo(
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

  console.log('[JourneyRiskDashboard] Component mounting with filters:', globalFilters)

  const [journeyRisks, setJourneyRisks] = useState<JourneyRisk[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selectedCluster, setSelectedCluster] = useState<ClusterData | null>(null)
  const [hoveredCluster, setHoveredCluster] = useState<ClusterData | null>(null)
  const [mapError, setMapError] = useState<string | null>(null)
  const [webglSupported, setWebglSupported] = useState<boolean | null>(null)
  const [webglReady, setWebglReady] = useState(false)
  
  // Filter states
  const [selectedTransporter, setSelectedTransporter] = useState<string>('all')
  const [selectedOrigin, setSelectedOrigin] = useState<string>('all')
  const [selectedDestination, setSelectedDestination] = useState<string>('all')

  // Check WebGL support with more thorough checks
  useEffect(() => {
    const checkWebGL = () => {
      try {
        const canvas = document.createElement('canvas')
        // Try WebGL2 first (required for maxTextureDimension2D)
        const gl2 = canvas.getContext('webgl2', { 
          failIfMajorPerformanceCaveat: false,
          powerPreference: 'high-performance'
        })
        const gl = gl2 || canvas.getContext('webgl', {
          failIfMajorPerformanceCaveat: false,
          powerPreference: 'high-performance'
        })
        
        if (gl) {
          // Check if WebGL context has required properties
          try {
            const hasGetParameter = gl.getParameter && typeof gl.getParameter === 'function'
            
            // Try to access basic WebGL parameters
            const maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE || 0x0D33)
            
            // For WebGL2, check for maxTextureDimension2D (this is what MapLibre needs)
            let hasMaxTextureDim2D = false
            if (gl2) {
              try {
                // WebGL2 has MAX_TEXTURE_SIZE_2D which is similar
                const maxTex2D = gl2.getParameter(gl2.MAX_TEXTURE_SIZE)
                hasMaxTextureDim2D = maxTex2D !== null && maxTex2D !== undefined
              } catch (e) {
                // If WebGL2 parameter access fails, we'll still try to render but log a warning
                console.warn('[JourneyRiskDashboard] WebGL2 parameter check failed, will attempt render:', e)
                hasMaxTextureDim2D = true // Allow render attempt
              }
            } else {
              // WebGL1 doesn't have maxTextureDimension2D, but MapLibre might still work
              // We'll allow it but log a warning
              console.warn('[JourneyRiskDashboard] WebGL1 detected, MapLibre may have limited functionality')
              hasMaxTextureDim2D = true // Allow render attempt with WebGL1
            }
            
            const hasRequiredProps = hasGetParameter && maxTextureSize !== null && maxTextureSize !== undefined
            
            setWebglSupported(hasRequiredProps && hasMaxTextureDim2D)
            if (hasRequiredProps) {
              // Small delay to ensure WebGL context is fully ready before rendering
              setTimeout(() => {
                setWebglReady(true)
                console.log('[JourneyRiskDashboard] WebGL ready, WebGL2:', !!gl2)
              }, 150)
            } else {
              console.warn('[JourneyRiskDashboard] WebGL context missing required properties')
              setWebglReady(false)
            }
          } catch (e) {
            console.warn('[JourneyRiskDashboard] WebGL parameter check failed:', e)
            // Still allow render attempt - error handlers will catch issues
            setWebglSupported(true)
            setTimeout(() => {
              setWebglReady(true)
            }, 150)
          }
        } else {
          setWebglSupported(false)
          setWebglReady(false)
          console.warn('[JourneyRiskDashboard] WebGL not supported')
        }
      } catch (e) {
        console.error('[JourneyRiskDashboard] WebGL check failed:', e)
        // On error, still attempt to render - let error handlers catch issues
        setWebglSupported(true)
        setTimeout(() => {
          setWebglReady(true)
        }, 200)
      }
    }
    
    // Run check after component mount
    checkWebGL()
  }, [])

  // Test render - ensure component is rendering
  useEffect(() => {
    console.log('[JourneyRiskDashboard] Component rendered successfully')
  }, [])

  // Fix DeckGL view-default-view positioning
  // DeckGL applies inline styles dynamically, so we need to override them via DOM manipulation
  // Reset to 0,0 to properly align map within its container
  useEffect(() => {
    const fixMapPosition = () => {
      const viewElement = document.getElementById('view-default-view')
      if (viewElement) {
        viewElement.style.left = '0px'
        viewElement.style.top = '0px'
        viewElement.style.width = '100%'
        viewElement.style.height = '100%'
      }
    }

    // Apply immediately
    fixMapPosition()

    // Also apply after a short delay to catch any late updates
    const timeoutId = setTimeout(fixMapPosition, 100)
    const timeoutId2 = setTimeout(fixMapPosition, 500)

    // Use MutationObserver to watch for style changes
    const observer = new MutationObserver((mutations) => {
      mutations.forEach((mutation) => {
        if (mutation.type === 'attributes' && mutation.attributeName === 'style') {
          fixMapPosition()
        }
      })
    })

    const viewElement = document.getElementById('view-default-view')
    if (viewElement) {
      observer.observe(viewElement, {
        attributes: true,
        attributeFilter: ['style']
      })
    }

    return () => {
      clearTimeout(timeoutId)
      clearTimeout(timeoutId2)
      observer.disconnect()
    }
  }, [webglReady])

  // Error boundary for map rendering
  useEffect(() => {
    const handleError = (event: ErrorEvent) => {
      // Filter out WebGL errors that might be recoverable
      const errorMessage = event.error?.message || ''
      if (errorMessage.includes('maxTextureDimension2D') || 
          errorMessage.includes('WebGL') ||
          errorMessage.includes('texture')) {
        console.warn('[JourneyRiskDashboard] WebGL error (may be recoverable):', event.error)
        // Don't set mapError for WebGL texture errors - they might resolve
        return
      }
      console.error('[JourneyRiskDashboard] Map rendering error:', event.error)
      setMapError(event.error?.message || 'Map rendering error')
    }
    
    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      const errorMessage = event.reason?.message || String(event.reason || '')
      if (errorMessage.includes('maxTextureDimension2D') || 
          errorMessage.includes('WebGL')) {
        console.warn('[JourneyRiskDashboard] WebGL promise rejection (may be recoverable):', event.reason)
        return
      }
      console.error('[JourneyRiskDashboard] Unhandled promise rejection:', event.reason)
    }
    
    window.addEventListener('error', handleError)
    window.addEventListener('unhandledrejection', handleUnhandledRejection)
    return () => {
      window.removeEventListener('error', handleError)
      window.removeEventListener('unhandledrejection', handleUnhandledRejection)
    }
  }, [])

  // Fetch journey risks
  useEffect(() => {
    const loadJourneyRisks = async () => {
      try {
        setIsLoading(true)
        setError(null)
        console.log('[JourneyRiskDashboard] Fetching journey risks with filters:', globalFilters)
        const data = await fetchJourneyRisks(globalFilters)
        console.log('[JourneyRiskDashboard] Received journey risks:', data.length, 'journeys')
        setJourneyRisks(data)
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : 'Failed to load journey risks'
        setError(errorMessage)
        console.error('[JourneyRiskDashboard] Error fetching journey risks:', err)
        // Set empty array on error so UI can still render
        setJourneyRisks([])
      } finally {
        setIsLoading(false)
      }
    }

    loadJourneyRisks()
  }, [globalFilters])

  // Get unique values for filters
  const transporters = useMemo(() => {
    const unique = Array.from(new Set(journeyRisks.map(j => j.transporter))).sort()
    return unique
  }, [journeyRisks])

  const origins = useMemo(() => {
    const unique = Array.from(new Set(journeyRisks.map(j => j.origin))).sort()
    return unique
  }, [journeyRisks])

  const destinations = useMemo(() => {
    const unique = Array.from(new Set(journeyRisks.map(j => j.destination))).sort()
    return unique
  }, [journeyRisks])

  // Filter journeys based on selected filters
  const filteredJourneys = useMemo(() => {
    return journeyRisks.filter(journey => {
      if (selectedTransporter !== 'all' && journey.transporter !== selectedTransporter) return false
      if (selectedOrigin !== 'all' && journey.origin !== selectedOrigin) return false
      if (selectedDestination !== 'all' && journey.destination !== selectedDestination) return false
      return true
    })
  }, [journeyRisks, selectedTransporter, selectedOrigin, selectedDestination])

  // Prepare data for hexagon layer (clustering)
  const hexagonData = useMemo(() => {
    return filteredJourneys.map(journey => ({
      position: [journey.current_location.lng, journey.current_location.lat] as [number, number],
      journey
    }))
  }, [filteredJourneys])

  // Calculate clusters for tooltip
  const clusters = useMemo(() => {
    const clusterMap = new Map<string, JourneyRisk[]>()
    
    filteredJourneys.forEach(journey => {
      // Round coordinates to create cluster keys (approximately 5km radius)
      const lat = Math.round(journey.current_location.lat * 10) / 10
      const lng = Math.round(journey.current_location.lng * 10) / 10
      const key = `${lat},${lng}`
      
      if (!clusterMap.has(key)) {
        clusterMap.set(key, [])
      }
      clusterMap.get(key)!.push(journey)
    })

    return Array.from(clusterMap.entries()).map(([key, journeys]) => {
      const [lat, lng] = key.split(',').map(Number)
      const causes = journeys.map(j => j.primary_cause)
      const causeCounts = causes.reduce((acc, cause) => {
        acc[cause] = (acc[cause] || 0) + 1
        return acc
      }, {} as Record<string, number>)
      const topCause = Object.entries(causeCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || 'UNKNOWN'
      
      // Calculate overall risk level for cluster (HIGH if any journey is HIGH)
      const riskLevel = journeys.some(j => calculateRiskLevel(j) === 'HIGH') ? 'HIGH' : 'MEDIUM'

      return {
        position: [lng, lat] as [number, number],
        count: journeys.length,
        journeys,
        topCause,
        riskLevel
      }
    }).sort((a, b) => b.count - a.count) // Sort by count descending
  }, [filteredJourneys])
  
  // Get top clusters (top 3)
  const topClusters = useMemo(() => {
    return clusters.slice(0, 3)
  }, [clusters])
  
  // Risk counts
  const riskCounts = useMemo(() => {
    return getRiskCounts(filteredJourneys)
  }, [filteredJourneys])
  
  // State for UI elements
  const [risksCardExpanded, setRisksCardExpanded] = useState(true)
  const [topClustersExpanded, setTopClustersExpanded] = useState(true)
  const [showDelayedVehicles, setShowDelayedVehicles] = useState(true)

  // Calculate map center and zoom
  const initialViewState = useMemo(() => {
    if (filteredJourneys.length === 0) {
      return {
        longitude: 77.5946, // Default to India center
        latitude: 12.9716,
        zoom: 5,
        pitch: 0,
        bearing: 0
      }
    }

    const lngs = filteredJourneys.map(j => j.current_location.lng)
    const lats = filteredJourneys.map(j => j.current_location.lat)
    const centerLng = (Math.min(...lngs) + Math.max(...lngs)) / 2
    const centerLat = (Math.min(...lats) + Math.max(...lats)) / 2

    return {
      longitude: centerLng,
      latitude: centerLat,
      zoom: 6,
      pitch: 0,
      bearing: 0
    }
  }, [filteredJourneys])

  // Hexagon layer
  const hexagonLayer = new HexagonLayer<{ position: [number, number] }>({
    id: 'hexagon-layer',
    data: hexagonData,
    getPosition: d => d.position,
    radius: 5000, // 5km radius
    elevationScale: 100,
    extruded: true,
    pickable: true,
    elevationRange: [0, 1000],
    colorRange: [
      [255, 255, 178, 200],
      [254, 217, 118, 200],
      [254, 178, 76, 200],
      [253, 141, 60, 200],
      [240, 59, 32, 200],
      [189, 0, 38, 200]
    ],
    coverage: 0.9,
    onHover: (info) => {
      if (info.object) {
        const cluster = clusters.find(c => 
          Math.abs(c.position[0] - info.object.position[0]) < 0.1 &&
          Math.abs(c.position[1] - info.object.position[1]) < 0.1
        )
        setHoveredCluster(cluster || null)
      } else {
        setHoveredCluster(null)
      }
    },
    onClick: (info) => {
      if (info.object) {
        const cluster = clusters.find(c => 
          Math.abs(c.position[0] - info.object.position[0]) < 0.1 &&
          Math.abs(c.position[1] - info.object.position[1]) < 0.1
        )
        setSelectedCluster(cluster || null)
      }
    }
  })

  // Screen grid layer for density visualization
  const heatmapLayer = new ScreenGridLayer<{ position: [number, number], journey: JourneyRisk }>({
    id: 'heatmap-layer',
    data: hexagonData,
    getPosition: d => d.position,
    getWeight: 1,
    cellSizePixels: 80,
    colorRange: [
      [59, 130, 246],      // Blue
      [34, 197, 94],       // Green
      [234, 179, 8],       // Yellow
      [249, 115, 22],      // Orange
      [239, 68, 68]        // Red
    ] as [number, number, number][],
    aggregation: 'SUM',
    opacity: 0.8,
    gpuAggregation: true,
  })

  // Scatterplot layer for individual vehicles
  const scatterplotLayer = new ScatterplotLayer<{ position: [number, number], journey: JourneyRisk }>({
    id: 'scatterplot-layer',
    data: hexagonData,
    getPosition: d => d.position,
    getRadius: 50,
    getFillColor: [255, 0, 0, 180],
    pickable: true,
    radiusMinPixels: 3,
    radiusMaxPixels: 8
  })

  const handleRowClick = useCallback((tripId: string) => {
    console.log('Trip ID clicked:', tripId)
    // TODO: Navigate to Trip Live view
  }, [])

  // Debug logging
  useEffect(() => {
    console.log('[JourneyRiskDashboard] Render state:', {
      isLoading,
      error,
      journeyRisksCount: journeyRisks.length,
      filteredJourneysCount: filteredJourneys.length,
      hexagonDataCount: hexagonData.length,
      clustersCount: clusters.length
    })
  }, [isLoading, error, journeyRisks.length, filteredJourneys.length, hexagonData.length, clusters.length])

  if (isLoading) {
    return (
      <div style={{ 
        display: 'flex', 
        flexDirection: 'column',
        alignItems: 'center', 
        justifyContent: 'center', 
        height: '100vh',
        background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
        color: '#ffffff',
        fontFamily: 'var(--font-family-primary, "Inter", sans-serif)'
      }}>
        <div style={{
          width: '48px',
          height: '48px',
          border: '4px solid rgba(255, 255, 255, 0.3)',
          borderTopColor: '#ffffff',
          borderRadius: '50%',
          animation: 'spin 1s linear infinite',
          marginBottom: '20px'
        }}></div>
        <div style={{ fontSize: '18px', fontWeight: 600, marginBottom: '8px' }}>Loading Journey Risks</div>
        <div style={{ fontSize: '14px', opacity: 0.9 }}>Fetching real-time data...</div>
        <style>{`
          @keyframes spin {
            to { transform: rotate(360deg); }
          }
        `}</style>
      </div>
    )
  }

  if (error) {
    return (
      <div style={{ 
        display: 'flex', 
        flexDirection: 'column',
        alignItems: 'center', 
        justifyContent: 'center', 
        height: '100vh',
        backgroundColor: '#000000',
        color: '#dc2626',
        fontFamily: 'var(--font-family-primary, "Inter", sans-serif)',
        padding: '24px'
      }}>
        <div style={{ fontSize: '18px', fontWeight: 600, marginBottom: '8px' }}>Error Loading Dashboard</div>
        <div style={{ fontSize: '14px', color: '#ef4444', marginBottom: '16px', textAlign: 'center', maxWidth: '500px' }}>
          {error}
        </div>
        <button
          onClick={() => window.location.reload()}
          style={{
            padding: '8px 16px',
            backgroundColor: '#dc2626',
            color: '#ffffff',
            border: 'none',
            borderRadius: '6px',
            cursor: 'pointer',
            fontSize: '14px'
          }}
        >
          Retry
        </button>
      </div>
    )
  }

  // Always render the component structure, even if there's an error
  return (
    <div style={{ 
      display: 'flex', 
      flexDirection: 'column', 
      height: 'calc(100vh - 200px)',
      minHeight: '600px',
      width: '100%',
      backgroundColor: '#000000',
      fontFamily: 'var(--font-family-primary, "Inter", sans-serif)',
      overflow: 'hidden'
    }}>

      {/* Map Container */}
      <div style={{ 
        position: 'relative', 
        flex: 1, 
        height: '70vh',
        backgroundColor: '#0a0a0a',
        minHeight: '400px'
      }}>
        {mapError ? (
          <div style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            height: '100%',
            color: '#dc2626',
            fontSize: '14px',
            padding: '24px',
            textAlign: 'center'
          }}>
            <div style={{ marginBottom: '8px' }}>Map Error: {mapError}</div>
            <button
              onClick={() => {
                setMapError(null)
                window.location.reload()
              }}
              style={{
                padding: '6px 12px',
                backgroundColor: '#dc2626',
                color: '#ffffff',
                border: 'none',
                borderRadius: '4px',
                cursor: 'pointer',
                fontSize: '12px'
              }}
            >
              Reload Page
            </button>
          </div>
        ) : webglSupported === false ? (
          <div style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            height: '100%',
            color: '#94a3b8',
            fontSize: '14px',
            padding: '24px',
            textAlign: 'center'
          }}>
            <div style={{ marginBottom: '8px' }}>WebGL is not supported in your browser</div>
            <div style={{ fontSize: '12px', color: '#71717a' }}>
              Please use a modern browser with WebGL support to view the map
            </div>
          </div>
        ) : !webglReady && webglSupported !== false ? (
          <div style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            height: '100%',
            color: '#94a3b8',
            fontSize: '14px',
            padding: '24px',
            textAlign: 'center'
          }}>
            <div style={{ marginBottom: '8px' }}>Initializing map...</div>
          </div>
        ) : hexagonData.length > 0 && webglReady ? (
          <>
            <DeckGL
              initialViewState={initialViewState}
              controller={true}
              layers={[createIndiaBoundaryLayer(), heatmapLayer, hexagonLayer, scatterplotLayer]}
              glOptions={{
                preserveDrawingBuffer: true,
                antialias: false,
                stencil: false,
                depth: false,
                failIfMajorPerformanceCaveat: false,
                powerPreference: 'high-performance'
              }}
              onLoad={() => {
                console.log('[JourneyRiskDashboard] DeckGL loaded successfully')
              }}
              onError={(error) => {
                console.error('[JourneyRiskDashboard] DeckGL error:', error)
                // Don't set error for WebGL texture dimension errors - they're often recoverable
                const errorMsg = error.message || String(error || 'DeckGL rendering error')
                if (!errorMsg.includes('maxTextureDimension2D') && 
                    !errorMsg.includes('texture') &&
                    !errorMsg.includes('WebGL') &&
                    !errorMsg.includes('getParameter')) {
                  setMapError(errorMsg)
                } else {
                  console.warn('[JourneyRiskDashboard] Suppressed WebGL error:', errorMsg)
                }
              }}
            >
              <MapLibreMap
                mapStyle={riskBaseMapStyle as any}
                preventStyleDiffing={true}
                reuseMaps={false}
                onLoad={() => {
                  console.log('[JourneyRiskDashboard] MapLibre loaded successfully')
                }}
                onError={(error) => {
                  console.error('[JourneyRiskDashboard] MapLibre error:', error)
                  const errorMsg = error.error?.message || error.message || String(error || 'MapLibre error')
                  // Don't set error for WebGL texture dimension errors
                  if (!errorMsg.includes('maxTextureDimension2D') && 
                      !errorMsg.includes('texture') &&
                      !errorMsg.includes('WebGL') &&
                      !errorMsg.includes('getParameter')) {
                    setMapError(errorMsg)
                  } else {
                    console.warn('[JourneyRiskDashboard] Suppressed MapLibre WebGL error:', errorMsg)
                  }
                }}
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
            color: '#94a3b8',
            fontSize: '14px',
            padding: '24px'
          }}>
            <div style={{ marginBottom: '8px' }}>No journey data available to display on map</div>
            {error && (
              <div style={{ fontSize: '12px', color: '#71717a', marginTop: '8px' }}>
                {error}
              </div>
            )}
          </div>
        )}

        {/* Map Legend - Top Right */}
        <div style={{
          position: 'absolute',
          top: 16,
          right: 16,
          backgroundColor: '#000000',
          padding: '12px 16px',
          borderRadius: '8px',
          boxShadow: '0 4px 12px rgba(0, 0, 0, 0.15)',
          zIndex: 1000,
          display: 'flex',
          flexDirection: 'column',
          gap: '8px',
          minWidth: '180px'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <div style={{ width: '12px', height: '12px', borderRadius: '50%', backgroundColor: '#f97316' }}></div>
            <span style={{ fontSize: '13px', color: '#e2e8f0' }}>High Risk</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <div style={{ width: '12px', height: '12px', borderRadius: '50%', backgroundColor: '#eab308' }}></div>
            <span style={{ fontSize: '13px', color: '#e2e8f0' }}>Medium Risk</span>
          </div>
          {showDelayedVehicles && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <div style={{ width: '12px', height: '12px', borderRadius: '50%', backgroundColor: '#94a3b8' }}></div>
                <span style={{ fontSize: '13px', color: '#e2e8f0' }}>Delayed Vehicles</span>
              </div>
              <button
                onClick={() => setShowDelayedVehicles(false)}
                style={{
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  padding: '2px 6px',
                  fontSize: '16px',
                  color: '#94a3b8',
                  lineHeight: 1
                }}
              >
                ×
              </button>
            </div>
          )}
        </div>

        {/* Risks Summary Card - Top Left */}
        <div style={{
          position: 'absolute',
          top: 16,
          left: 16,
          backgroundColor: '#000000',
          borderRadius: '8px',
          boxShadow: '0 4px 12px rgba(0, 0, 0, 0.15)',
          zIndex: 1000,
          minWidth: '280px',
          borderLeft: '4px solid #ef4444'
        }}>
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '12px 16px',
            borderBottom: risksCardExpanded ? '1px solid #1a1a1a' : 'none',
            cursor: 'pointer'
          }}
          onClick={() => setRisksCardExpanded(!risksCardExpanded)}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Icon name="alert-triangle" size={18} color="#ef4444" />
              <span style={{ fontSize: '16px', fontWeight: 600, color: '#e2e8f0' }}>
                Risks: {filteredJourneys.length}
              </span>
            </div>
            <Icon 
              name={risksCardExpanded ? "chevron-up" : "chevron-down"} 
              size={16} 
              color="#94a3b8" 
            />
          </div>
          {risksCardExpanded && (
            <div style={{ padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Icon name="alert-circle" size={16} color="#ef4444" />
                  <span style={{ fontSize: '14px', color: '#e2e8f0' }}>
                    {riskCounts.stoppages} stoppages
                  </span>
                </div>
                <div style={{ display: 'flex', gap: '4px' }}>
                  <button style={{ padding: '4px', border: 'none', background: 'none', cursor: 'pointer' }}>
                    <Icon name="link" size={14} color="#94a3b8" />
                  </button>
                  <button style={{ padding: '4px', border: 'none', background: 'none', cursor: 'pointer' }}>
                    <Icon name="trash" size={14} color="#94a3b8" />
                  </button>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Icon name="clock" size={16} color="#f97316" />
                  <span style={{ fontSize: '14px', color: '#e2e8f0' }}>
                    {riskCounts.dockDelays} Dock Delays
                  </span>
                </div>
                <div style={{ display: 'flex', gap: '4px' }}>
                  <button style={{ padding: '4px', border: 'none', background: 'none', cursor: 'pointer' }}>
                    <Icon name="warehouse" size={14} color="#94a3b8" />
                  </button>
                  <button style={{ padding: '4px', border: 'none', background: 'none', cursor: 'pointer' }}>
                    <Icon name="trash" size={14} color="#94a3b8" />
                  </button>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Icon name="alert-triangle" size={16} color="#ef4444" />
                  <span style={{ fontSize: '14px', color: '#e2e8f0' }}>
                    {riskCounts.deviations} Deviations
                  </span>
                </div>
                <button style={{ padding: '4px', border: 'none', background: 'none', cursor: 'pointer' }}>
                  <Icon name="trash" size={14} color="#94a3b8" />
                </button>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <div style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#94a3b8' }}></div>
                  <span style={{ fontSize: '14px', color: '#e2e8f0' }}>
                    {riskCounts.other} Other
                  </span>
                </div>
                <button style={{ padding: '4px', border: 'none', background: 'none', cursor: 'pointer' }}>
                  <Icon name="check" size={14} color="#94a3b8" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Top Clusters Sidebar - Right */}
        {topClustersExpanded && !selectedCluster && (
          <div style={{
            position: 'absolute',
            top: 16,
            right: 16,
            backgroundColor: '#000000',
            borderRadius: '8px',
            boxShadow: '0 4px 12px rgba(0, 0, 0, 0.15)',
            zIndex: 1000,
            minWidth: '280px',
            maxWidth: '320px'
          }}>
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '12px 16px',
              borderBottom: '1px solid #1a1a1a'
            }}>
              <span style={{ fontSize: '16px', fontWeight: 600, color: '#e2e8f0' }}>Top Clusters</span>
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                <button style={{ padding: '4px', border: 'none', background: 'none', cursor: 'pointer' }}>
                  <Icon name="chevron-left" size={16} color="#94a3b8" />
                </button>
                <button style={{ padding: '4px', border: 'none', background: 'none', cursor: 'pointer' }}>
                  <Icon name="chevron-right" size={16} color="#94a3b8" />
                </button>
                <button 
                  onClick={() => setTopClustersExpanded(false)}
                  style={{ padding: '4px', border: 'none', background: 'none', cursor: 'pointer' }}
                >
                  <Icon name="chevron-down" size={16} color="#94a3b8" />
                </button>
              </div>
            </div>
            <div style={{ padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {topClusters.map((cluster, index) => {
                const cityName = cluster.topCause === 'LONG_STOPPAGE' ? 'Pune' : 
                                cluster.topCause === 'DOCK' ? 'Hosur Cluster' : 
                                'Nagpur Transition'
                return (
                  <div 
                    key={index}
                    onClick={() => setSelectedCluster(cluster)}
                    style={{
                      padding: '12px',
                      borderRadius: '6px',
                      border: '1px solid #1a1a1a',
                      cursor: 'pointer',
                      transition: 'all 0.2s',
                      backgroundColor: selectedCluster === cluster ? '#0a0a0a' : '#000000'
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.backgroundColor = '#0a0a0a'
                      e.currentTarget.style.borderColor = '#222222'
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.backgroundColor = selectedCluster === cluster ? '#0a0a0a' : '#000000'
                      e.currentTarget.style.borderColor = '#1a1a1a'
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '8px' }}>
                      <div>
                        <div style={{ fontSize: '14px', fontWeight: 600, color: '#e2e8f0', marginBottom: '4px' }}>
                          {cityName} / {cluster.count} Journeys
                        </div>
                        <div style={{
                          display: 'inline-block',
                          padding: '2px 8px',
                          borderRadius: '4px',
                          fontSize: '11px',
                          fontWeight: 700,
                          backgroundColor: cluster.riskLevel === 'HIGH' ? '#450a0a' : '#451a03',
                          color: cluster.riskLevel === 'HIGH' ? '#ef4444' : '#fbbf24',
                          marginBottom: '4px'
                        }}>
                          {cluster.riskLevel} Risk
                        </div>
                      </div>
                    </div>
                    <div style={{ fontSize: '12px', color: '#94a3b8', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      {cluster.riskLevel === 'HIGH' ? (
                        <Icon name="alert-circle" size={12} color="#ef4444" />
                      ) : (
                        <div style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#eab308' }}></div>
                      )}
                      <span>{cluster.topCause}</span>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* Cluster Popup */}
        {selectedCluster && (
          <div style={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            backgroundColor: '#000000',
            borderRadius: '8px',
            boxShadow: '0 8px 24px rgba(0, 0, 0, 0.2)',
            zIndex: 2000,
            minWidth: '320px',
            maxWidth: '400px'
          }}>
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '16px',
              borderBottom: '1px solid #1a1a1a'
            }}>
              <span style={{ fontSize: '18px', fontWeight: 600, color: '#e2e8f0' }}>
                {selectedCluster.topCause === 'LONG_STOPPAGE' ? 'Pune' : 
                 selectedCluster.topCause === 'DOCK' ? 'Hosur Cluster' : 
                 'Nagpur Transition'}
              </span>
              <button
                onClick={() => setSelectedCluster(null)}
                style={{
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  padding: '4px',
                  fontSize: '20px',
                  color: '#94a3b8',
                  lineHeight: 1
                }}
              >
                ×
              </button>
            </div>
            <div style={{ padding: '16px' }}>
              <div style={{ fontSize: '14px', color: '#94a3b8', marginBottom: '12px' }}>
                Delayed: {selectedCluster.count} Journeys
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Icon name="alert-circle" size={14} color="#ef4444" />
                  <span style={{ fontSize: '13px', color: '#e2e8f0' }}>
                    {riskCounts.stoppages} Long Stoppage
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Icon name="alert-triangle" size={14} color="#ef4444" />
                  <span style={{ fontSize: '13px', color: '#e2e8f0' }}>
                    {riskCounts.dockDelays} Dock Delays
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Icon name="check-circle" size={14} color="#10b981" />
                  <span style={{ fontSize: '13px', color: '#e2e8f0' }}>
                    {riskCounts.deviations} Route Deviations
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

      </div>

      {/* Bottom Table */}
      <div style={{
        height: '30vh',
        borderTop: '2px solid #1a1a1a',
        backgroundColor: '#000000',
        overflow: 'auto',
        boxShadow: '0 -2px 8px rgba(0, 0, 0, 0.05)'
      }}>
        <div style={{ 
          padding: '16px 24px', 
          borderBottom: '2px solid #1a1a1a',
          backgroundColor: '#000000',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between'
        }}>
          <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 600, color: '#e2e8f0' }}>
            {filteredJourneys.length} Risky Journeys
          </h3>
        </div>
        <div style={{ padding: '0', overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: '0', fontSize: '14px' }}>
            <thead>
              <tr>
                <th style={{ 
                  textAlign: 'left', 
                  padding: '12px 16px', 
                  fontWeight: 600, 
                  color: '#e2e8f0',
                  fontSize: '12px',
                  backgroundColor: '#0a0a0a',
                  borderBottom: '1px solid #1a1a1a',
                  position: 'sticky',
                  top: 0,
                  zIndex: 10
                }}>Trip</th>
                <th style={{ 
                  textAlign: 'left', 
                  padding: '12px 16px', 
                  fontWeight: 600, 
                  color: '#e2e8f0',
                  fontSize: '12px',
                  backgroundColor: '#0a0a0a',
                  borderBottom: '1px solid #1a1a1a',
                  position: 'sticky',
                  top: 0,
                  zIndex: 10
                }}>Vehicle Number</th>
                <th style={{ 
                  textAlign: 'left', 
                  padding: '12px 16px', 
                  fontWeight: 600, 
                  color: '#e2e8f0',
                  fontSize: '12px',
                  backgroundColor: '#0a0a0a',
                  borderBottom: '1px solid #1a1a1a',
                  position: 'sticky',
                  top: 0,
                  zIndex: 10,
                  cursor: 'pointer'
                }}>
                  Risk Level ↓
                </th>
                <th style={{ 
                  textAlign: 'left', 
                  padding: '12px 16px', 
                  fontWeight: 600, 
                  color: '#e2e8f0',
                  fontSize: '12px',
                  backgroundColor: '#0a0a0a',
                  borderBottom: '1px solid #1a1a1a',
                  position: 'sticky',
                  top: 0,
                  zIndex: 10,
                  cursor: 'pointer'
                }}>
                  ETA Delta ↓
                </th>
                <th style={{ 
                  textAlign: 'left', 
                  padding: '12px 16px', 
                  fontWeight: 600, 
                  color: '#e2e8f0',
                  fontSize: '12px',
                  backgroundColor: '#0a0a0a',
                  borderBottom: '1px solid #1a1a1a',
                  position: 'sticky',
                  top: 0,
                  zIndex: 10
                }}>Primary Cause</th>
                <th style={{ 
                  textAlign: 'left', 
                  padding: '12px 16px', 
                  fontWeight: 600, 
                  color: '#e2e8f0',
                  fontSize: '12px',
                  backgroundColor: '#0a0a0a',
                  borderBottom: '1px solid #1a1a1a',
                  position: 'sticky',
                  top: 0,
                  zIndex: 10
                }}>Current State</th>
                <th style={{ 
                  textAlign: 'left', 
                  padding: '12px 16px', 
                  fontWeight: 600, 
                  color: '#e2e8f0',
                  fontSize: '12px',
                  backgroundColor: '#0a0a0a',
                  borderBottom: '1px solid #1a1a1a',
                  position: 'sticky',
                  top: 0,
                  zIndex: 10
                }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredJourneys.map((journey, index) => {
                const riskLevel = calculateRiskLevel(journey)
                return (
                  <tr
                    key={journey.trip_id}
                    onClick={() => handleRowClick(journey.trip_id)}
                    style={{
                      borderBottom: '1px solid #111111',
                      cursor: 'pointer',
                      transition: 'all 0.2s',
                      backgroundColor: index % 2 === 0 ? '#000000' : '#0a0a0a'
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.backgroundColor = '#111111'
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.backgroundColor = index % 2 === 0 ? '#000000' : '#0a0a0a'
                    }}
                  >
                    <td style={{ padding: '12px 16px', color: '#e2e8f0', fontWeight: 500 }}>{journey.trip_id}</td>
                    <td style={{ padding: '12px 16px', color: '#e2e8f0', fontSize: '13px' }}>
                      {journey.vehicle_number || '-'}
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <span style={{
                        display: 'inline-block',
                        padding: '4px 10px',
                        borderRadius: '12px',
                        fontSize: '11px',
                        fontWeight: 700,
                        color: '#ffffff',
                        backgroundColor: riskLevel === 'HIGH' ? '#ef4444' : '#f97316'
                      }}>
                        {riskLevel}
                      </span>
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <span style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        fontSize: '13px',
                        fontWeight: 500,
                        color: riskLevel === 'HIGH' ? '#ef4444' : '#f97316'
                      }}>
                        <span style={{
                          width: '6px',
                          height: '6px',
                          borderRadius: '50%',
                          backgroundColor: riskLevel === 'HIGH' ? '#ef4444' : '#f97316'
                        }}></span>
                        {journey.eta_delta_minutes > 0 ? '+' : ''}{journey.eta_delta_minutes} min
                      </span>
                    </td>
                    <td style={{ padding: '12px 16px', color: '#a1a1aa', fontSize: '13px' }}>
                      {journey.primary_cause === 'STOPPAGE' || journey.primary_cause === 'LONG_STOPPAGE' ? 'Long Stoppage' :
                       journey.primary_cause === 'DOCK' || journey.primary_cause === 'DETENTION_ORIGIN' ? 'Dock Delays' :
                       journey.primary_cause === 'DEVIATION' || journey.primary_cause === 'ROUTE_DEVIATION' ? 'Route Deviations' :
                       journey.primary_cause}
                    </td>
                    <td style={{ padding: '12px 16px', color: '#94a3b8', fontSize: '13px' }}>{journey.current_state}</td>
                    <td style={{ padding: '12px 16px' }}>
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          // Handle action
                        }}
                        style={{
                          padding: '6px 12px',
                          borderRadius: '6px',
                          fontSize: '12px',
                          fontWeight: 600,
                          backgroundColor: '#fbbf24',
                          color: '#1e293b',
                          border: 'none',
                          cursor: 'pointer',
                          transition: 'all 0.2s'
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.backgroundColor = '#f59e0b'
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.backgroundColor = '#fbbf24'
                        }}
                      >
                        {journey.current_state === 'IN_TRANSIT' ? 'Call Driver' : 'Call Warehouse'}
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {filteredJourneys.length === 0 && (
            <div style={{ 
              textAlign: 'center', 
              padding: '60px 40px', 
              color: '#94a3b8'
            }}>
              <div style={{ fontSize: '48px', marginBottom: '16px' }}>📊</div>
              <div style={{ fontSize: '18px', fontWeight: 600, color: '#e2e8f0', marginBottom: '8px' }}>
                No risky journeys found
              </div>
              <div style={{ fontSize: '14px', color: '#71717a' }}>
                Try adjusting your filters to see more results
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
