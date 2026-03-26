import { useEffect, useRef, useState } from 'react'
import { Viewer } from 'mapillary-js'
import 'mapillary-js/dist/mapillary.css'

const MAPILLARY_TOKEN = 'MLY|9293578740668498|8be455ab1e0b0688a380b05f9a4e42fb'

interface MapillaryStreetViewProps {
  latitude: number
  longitude: number
  onClose: () => void
}

async function findNearestImage(lat: number, lng: number): Promise<string | null> {
  const delta = 0.005 // ~500m bbox
  const bbox = `${lng - delta},${lat - delta},${lng + delta},${lat + delta}`
  const url = `https://graph.mapillary.com/images?access_token=${MAPILLARY_TOKEN}&fields=id,computed_geometry,captured_at&bbox=${bbox}&limit=50`

  const res = await fetch(url)
  if (!res.ok) return null
  const data = await res.json()
  if (!data.data || data.data.length === 0) return null

  // Find closest image to clicked point
  let closest = data.data[0]
  let minDist = Infinity
  for (const img of data.data) {
    const [iLng, iLat] = img.computed_geometry.coordinates
    const dist = (iLat - lat) ** 2 + (iLng - lng) ** 2
    if (dist < minDist) {
      minDist = dist
      closest = img
    }
  }
  return closest.id
}

export default function MapillaryStreetView({ latitude, longitude, onClose }: MapillaryStreetViewProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const viewerRef = useRef<Viewer | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'no-coverage'>('loading')

  useEffect(() => {
    let cancelled = false
    setStatus('loading')

    // Clean up previous viewer
    if (viewerRef.current) {
      viewerRef.current.remove()
      viewerRef.current = null
    }

    findNearestImage(latitude, longitude).then(imageId => {
      if (cancelled || !containerRef.current) return

      if (!imageId) {
        setStatus('no-coverage')
        return
      }

      const viewer = new Viewer({
        accessToken: MAPILLARY_TOKEN,
        container: containerRef.current,
        imageId,
      })

      viewer.on('image', () => {
        if (!cancelled) setStatus('ready')
      })

      viewerRef.current = viewer
    }).catch(() => {
      if (!cancelled) setStatus('no-coverage')
    })

    return () => {
      cancelled = true
      if (viewerRef.current) {
        viewerRef.current.remove()
        viewerRef.current = null
      }
    }
  }, [latitude, longitude])

  return (
    <div style={{
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      width: '45%',
      minWidth: '400px',
      zIndex: 20,
      display: 'flex',
      flexDirection: 'column',
      background: 'var(--bg-primary)',
      borderLeft: '1px solid var(--border-primary)',
      boxShadow: '-4px 0 24px rgba(0,0,0,0.3)',
      animation: 'sv-slide-in 0.3s ease-out',
    }}>
      <style>{`
        @keyframes sv-slide-in {
          from { transform: translateX(100%); opacity: 0; }
          to { transform: translateX(0); opacity: 1; }
        }
      `}</style>

      {/* Header */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: 'var(--spacing-x3) var(--spacing-x4)',
        borderBottom: '1px solid var(--border-primary)',
        background: 'var(--bg-primary)',
        flexShrink: 0,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--spacing-x2)' }}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--text-primary)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="10" />
            <circle cx="12" cy="12" r="3" />
            <line x1="12" y1="2" x2="12" y2="5" />
            <line x1="12" y1="19" x2="12" y2="22" />
            <line x1="2" y1="12" x2="5" y2="12" />
            <line x1="19" y1="12" x2="22" y2="12" />
          </svg>
          <span style={{ fontSize: 'var(--font-size-sm-rem)', fontWeight: 600, color: 'var(--text-primary)' }}>
            Street View
          </span>
          <span style={{ fontSize: 'var(--font-size-xs-rem)', color: 'var(--text-secondary)' }}>
            {latitude.toFixed(4)}, {longitude.toFixed(4)}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          style={{
            width: '28px',
            height: '28px',
            borderRadius: 'var(--radius-sm)',
            border: '1px solid var(--border-primary)',
            background: 'var(--border-primary)',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--text-secondary)',
          }}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      </div>

      {/* Viewer container */}
      <div ref={containerRef} style={{ flex: 1, position: 'relative' }}>
        {status === 'loading' && (
          <div style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 'var(--spacing-x3)',
            color: 'var(--text-secondary)',
            fontSize: 'var(--font-size-sm-rem)',
          }}>
            <div style={{
              width: '32px',
              height: '32px',
              border: '3px solid var(--border-primary)',
              borderTopColor: 'var(--text-primary)',
              borderRadius: '50%',
              animation: 'sv-spin 0.8s linear infinite',
            }} />
            <style>{`@keyframes sv-spin { to { transform: rotate(360deg); } }`}</style>
            Finding street imagery...
          </div>
        )}
        {status === 'no-coverage' && (
          <div style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 'var(--spacing-x3)',
            padding: 'var(--spacing-x6)',
            textAlign: 'center',
          }}>
            <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="var(--text-secondary)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" opacity="0.5">
              <circle cx="12" cy="12" r="10" />
              <line x1="4.93" y1="4.93" x2="19.07" y2="19.07" />
            </svg>
            <span style={{ fontSize: 'var(--font-size-sm-rem)', fontWeight: 600, color: 'var(--text-primary)' }}>
              No street imagery available
            </span>
            <span style={{ fontSize: 'var(--font-size-sm-rem)', color: 'var(--text-secondary)', maxWidth: '280px' }}>
              Mapillary doesn't have coverage at this location. Try clicking on a road or a more urban area.
            </span>
          </div>
        )}
      </div>

      {/* Footer attribution */}
      <div style={{
        padding: 'var(--spacing-x1) var(--spacing-x4)',
        borderTop: '1px solid var(--border-primary)',
        fontSize: 'var(--font-size-xs-rem)',
        color: 'var(--text-secondary)',
        textAlign: 'right',
        flexShrink: 0,
      }}>
        Imagery by Mapillary (CC BY-SA)
      </div>
    </div>
  )
}
