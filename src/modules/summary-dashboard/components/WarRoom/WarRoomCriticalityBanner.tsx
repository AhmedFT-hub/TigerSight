import { useMemo } from 'react'
import type { CriticalityLevel, ExceptionType, OperationsCriticality } from '../../data/warRoomApiService'

interface WarRoomCriticalityBannerProps {
  criticality: OperationsCriticality | null
  isLoading: boolean
  onViewExceptions: (type: ExceptionType) => void
}

const LEVEL_CONFIG: Record<CriticalityLevel, { color: string; bgColor: string; borderColor: string; label: string }> = {
  HIGH: { color: '#EF4444', bgColor: 'rgba(239,68,68,0.08)', borderColor: 'rgba(239,68,68,0.2)', label: 'HIGH' },
  MEDIUM: { color: '#F97316', bgColor: 'rgba(249,115,22,0.08)', borderColor: 'rgba(249,115,22,0.2)', label: 'MEDIUM' },
  WATCH: { color: '#EAB308', bgColor: 'rgba(234,179,8,0.08)', borderColor: 'rgba(234,179,8,0.2)', label: 'WATCH' },
  STABLE: { color: '#22C55E', bgColor: 'rgba(34,197,94,0.08)', borderColor: 'rgba(34,197,94,0.2)', label: 'STABLE' },
}

export default function WarRoomCriticalityBanner({
  criticality,
  isLoading,
  onViewExceptions
}: WarRoomCriticalityBannerProps) {
  const config = useMemo(() => {
    if (!criticality) return LEVEL_CONFIG.STABLE
    return LEVEL_CONFIG[criticality.level]
  }, [criticality])

  if (isLoading) {
    return (
      <div style={{
        display: 'flex',
        alignItems: 'center',
        height: '52px',
        backgroundColor: '#0a0a0a',
        borderBottom: '1px solid #1a1a1a',
        padding: '0 24px',
        gap: '16px',
      }}>
        <div style={{ width: '160px', height: '12px', borderRadius: '6px', background: 'linear-gradient(90deg, #1a1a1a 25%, #222222 50%, #1a1a1a 75%)', backgroundSize: '200% 100%', animation: 'wr-shimmer 1.8s ease-in-out infinite' }} />
        <div style={{ width: '72px', height: '24px', borderRadius: '4px', background: 'linear-gradient(90deg, #1a1a1a 25%, #222222 50%, #1a1a1a 75%)', backgroundSize: '200% 100%', animation: 'wr-shimmer 1.8s ease-in-out 0.1s infinite' }} />
        <div style={{ flex: 1, display: 'flex', justifyContent: 'center' }}>
          <div style={{ width: '260px', height: '12px', borderRadius: '6px', background: 'linear-gradient(90deg, #1a1a1a 25%, #222222 50%, #1a1a1a 75%)', backgroundSize: '200% 100%', animation: 'wr-shimmer 1.8s ease-in-out 0.2s infinite' }} />
        </div>
        <div style={{ width: '140px', height: '12px', borderRadius: '6px', background: 'linear-gradient(90deg, #1a1a1a 25%, #222222 50%, #1a1a1a 75%)', backgroundSize: '200% 100%', animation: 'wr-shimmer 1.8s ease-in-out 0.3s infinite' }} />
      </div>
    )
  }

  if (!criticality) return null

  const exceptionLabel = criticality.primaryIssueType === 'long_stoppages'
    ? 'Long Stoppages'
    : criticality.primaryIssueType === 'delays'
    ? 'Delays'
    : criticality.primaryIssueType === 'dock_delays'
    ? 'Dock Delays'
    : 'Diversions'

  return (
    <div style={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      height: '52px',
      backgroundColor: config.bgColor,
      borderBottom: `1px solid ${config.borderColor}`,
      padding: '0 24px',
      flexShrink: 0,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
        <span style={{ fontSize: '12px', fontWeight: 500, color: 'rgba(255,255,255,0.4)', letterSpacing: '0.05em', textTransform: 'uppercase' }}>
          Operations Criticality
        </span>
        <span style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px',
          padding: '3px 10px',
          borderRadius: '4px',
          backgroundColor: config.color,
          color: '#FFFFFF',
          fontSize: '11px',
          fontWeight: 700,
          letterSpacing: '0.08em',
        }}>
          <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#FFFFFF', opacity: 0.8 }} />
          {config.label}
        </span>
      </div>

      <div style={{ flex: 1, textAlign: 'center', padding: '0 24px' }}>
        <span style={{ fontSize: '13px', fontWeight: 500, color: 'rgba(255,255,255,0.8)' }}>
          {criticality.primaryIssue}
        </span>
      </div>

      <button
        type="button"
        onClick={() => onViewExceptions(criticality.primaryIssueType)}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px',
          padding: '6px 12px',
          border: 'none',
          backgroundColor: 'transparent',
          color: config.color,
          fontSize: '13px',
          fontWeight: 600,
          cursor: 'pointer',
          whiteSpace: 'nowrap',
          borderRadius: '6px',
          transition: 'background-color 0.15s ease',
        }}
        onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.06)' }}
        onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = 'transparent' }}
      >
        View {exceptionLabel} ({criticality.primaryIssueCount})
        <span style={{ fontSize: '14px' }}>&rarr;</span>
      </button>
    </div>
  )
}
