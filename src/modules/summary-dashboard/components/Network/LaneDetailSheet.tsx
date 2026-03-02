import type { NetworkLane } from '../../data/networkData'

interface LaneDetailSheetProps {
  lane: NetworkLane | null
  isOpen: boolean
  onClose: () => void
}

const PERF_LABEL: Record<string, string> = {
  healthy: 'Healthy',
  moderate: 'Moderate risk',
  high_delay: 'High delay',
}

const TREND_LABEL: Record<string, string> = {
  up: '↑ Up',
  down: '↓ Down',
  stable: '→ Stable',
}

export default function LaneDetailSheet({ lane, isOpen, onClose }: LaneDetailSheetProps) {
  if (!lane) return null

  return (
    <>
      {/* Backdrop */}
      <div
        role="presentation"
        onClick={onClose}
        style={{
          position: 'absolute',
          inset: 0,
          zIndex: 15,
          backgroundColor: 'rgba(0,0,0,0.4)',
          opacity: isOpen ? 1 : 0,
          pointerEvents: isOpen ? 'auto' : 'none',
          transition: 'opacity 0.25s ease',
        }}
      />
      {/* Bottom sheet — same dark style as JourneyDetailOverlay */}
      <div
        style={{
          position: 'absolute',
          left: '50%',
          transform: `translateX(-50%) translateY(${isOpen ? '0' : '100%'})`,
          bottom: 0,
          width: '100%',
          maxWidth: '480px',
          maxHeight: '45vh',
          zIndex: 20,
          borderRadius: '16px 16px 0 0',
          background: '#000000',
          border: '1px solid #404040',
          borderBottom: 'none',
          boxShadow: '0 -8px 32px rgba(0,0,0,0.5)',
          transition: 'transform 0.35s cubic-bezier(0.4, 0, 0.2, 1)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <div style={{ padding: '16px 20px', borderBottom: '1px solid rgba(255,255,255,0.08)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
          <div style={{ fontSize: '16px', fontWeight: 600, color: '#F1F5F9' }}>Lane details</div>
          <button
            type="button"
            onClick={onClose}
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '8px',
              border: '1px solid rgba(255,255,255,0.1)',
              background: 'rgba(255,255,255,0.05)',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'rgba(255,255,255,0.7)',
            }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
        <div className="exc-scrollbar" style={{ flex: 1, overflowY: 'auto', padding: '20px' }}>
          <div style={{ fontSize: '18px', fontWeight: 700, color: '#FFFFFF', marginBottom: '16px' }}>{lane.name}</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 14px', borderRadius: '10px', backgroundColor: 'rgba(255,255,255,0.04)' }}>
              <span style={{ fontSize: '13px', color: 'rgba(255,255,255,0.6)' }}>Volume</span>
              <span style={{ fontSize: '15px', fontWeight: 700, color: '#FFFFFF', fontVariantNumeric: 'tabular-nums' }}>{lane.volume}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 14px', borderRadius: '10px', backgroundColor: 'rgba(255,255,255,0.04)' }}>
              <span style={{ fontSize: '13px', color: 'rgba(255,255,255,0.6)' }}>OTIF %</span>
              <span style={{ fontSize: '15px', fontWeight: 700, color: lane.otifPct >= 90 ? '#86EFAC' : lane.otifPct >= 70 ? '#FDE68A' : '#FCA5A5', fontVariantNumeric: 'tabular-nums' }}>{lane.otifPct}%</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 14px', borderRadius: '10px', backgroundColor: 'rgba(255,255,255,0.04)' }}>
              <span style={{ fontSize: '13px', color: 'rgba(255,255,255,0.6)' }}>Avg transit time</span>
              <span style={{ fontSize: '15px', fontWeight: 700, color: '#FFFFFF', fontVariantNumeric: 'tabular-nums' }}>{lane.avgTransitTimeHours}h</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 14px', borderRadius: '10px', backgroundColor: 'rgba(255,255,255,0.04)' }}>
              <span style={{ fontSize: '13px', color: 'rgba(255,255,255,0.6)' }}>Delay hotspots</span>
              <span style={{ fontSize: '15px', fontWeight: 700, color: lane.delayHotspots > 0 ? '#FCA5A5' : '#86EFAC', fontVariantNumeric: 'tabular-nums' }}>{lane.delayHotspots}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 14px', borderRadius: '10px', backgroundColor: 'rgba(255,255,255,0.04)' }}>
              <span style={{ fontSize: '13px', color: 'rgba(255,255,255,0.6)' }}>Cost/km trend</span>
              <span style={{ fontSize: '15px', fontWeight: 700, color: lane.costPerKmTrend === 'up' ? '#FCA5A5' : lane.costPerKmTrend === 'down' ? '#86EFAC' : 'rgba(255,255,255,0.8)' }}>
                {TREND_LABEL[lane.costPerKmTrend] ?? lane.costPerKmTrend}
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 14px', borderRadius: '10px', backgroundColor: 'rgba(255,255,255,0.04)' }}>
              <span style={{ fontSize: '13px', color: 'rgba(255,255,255,0.6)' }}>Performance</span>
              <span
                style={{
                  fontSize: '13px',
                  fontWeight: 600,
                  padding: '4px 10px',
                  borderRadius: '6px',
                  backgroundColor: lane.performance === 'healthy' ? 'rgba(34,197,94,0.15)' : lane.performance === 'high_delay' ? 'rgba(239,68,68,0.15)' : 'rgba(234,179,8,0.15)',
                  color: lane.performance === 'healthy' ? '#86EFAC' : lane.performance === 'high_delay' ? '#FCA5A5' : '#FDE68A',
                }}
              >
                {PERF_LABEL[lane.performance] ?? lane.performance}
              </span>
            </div>
          </div>
        </div>
      </div>
    </>
  )
}
