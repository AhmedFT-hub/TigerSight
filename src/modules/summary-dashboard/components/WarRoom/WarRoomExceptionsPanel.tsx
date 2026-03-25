import { useState, useMemo } from 'react'
import type { ExceptionDetail, ExceptionType, SliceDimension } from '../../data/warRoomApiService'

interface WarRoomExceptionsPanelProps {
  isOpen: boolean
  onClose: () => void
  exceptions: ExceptionDetail[]
  isLoading: boolean
  defaultTab?: ExceptionType
  onSliceChange?: (dimension: SliceDimension) => void
  onTabChange?: (tab: ExceptionType) => void
}

const TAB_ORDER: ExceptionType[] = ['delays', 'long_stoppages', 'dock_delays', 'diversions']

const TAB_LABELS: Record<ExceptionType, string> = {
  delays: 'Delays',
  long_stoppages: 'Long Stoppages',
  dock_delays: 'Dock Delays',
  diversions: 'Diversions',
}

const SLICE_OPTIONS: { value: SliceDimension; label: string }[] = [
  { value: 'transporter', label: 'Transporter' },
  { value: 'destination', label: 'Destination' },
  { value: 'origin', label: 'Origin' },
  { value: 'route', label: 'Route' },
]

export default function WarRoomExceptionsPanel({
  isOpen,
  onClose,
  exceptions,
  isLoading,
  defaultTab = 'long_stoppages',
  onSliceChange,
  onTabChange,
}: WarRoomExceptionsPanelProps) {
  const [activeTab, setActiveTab] = useState<ExceptionType>(defaultTab)
  const [sliceBy, setSliceBy] = useState<SliceDimension>('transporter')

  const activeException = useMemo(() => {
    return exceptions.find(e => e.type === activeTab)
  }, [exceptions, activeTab])

  const sliceData = useMemo(() => {
    if (!activeException) return []
    return activeException.slices[sliceBy] || []
  }, [activeException, sliceBy])

  const maxRootCauseCount = useMemo(() => {
    if (!activeException) return 1
    return Math.max(...activeException.rootCauses.map(r => r.count), 1)
  }, [activeException])

  const availableTabs = useMemo(() => {
    return TAB_ORDER.filter(t => exceptions.some(e => e.type === t))
  }, [exceptions])

  return (
    <>
      {/* Backdrop — no click-to-close, pass-through to map */}
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: '100%',
          height: '100%',
          pointerEvents: 'none',
          zIndex: 29,
        }}
      />

      {/* Overlay Panel — right-fitted, dark translucent */}
      <div
        style={{
          position: 'absolute',
          top: '12px',
          right: '12px',
          bottom: '12px',
          width: '400px',
          maxWidth: 'calc(100% - 24px)',
          background: 'linear-gradient(160deg, rgba(20,25,35,0.88), rgba(15,20,30,0.92))',
          backdropFilter: 'blur(24px) saturate(1.4)',
          WebkitBackdropFilter: 'blur(24px) saturate(1.4)',
          boxShadow: '0 8px 40px rgba(0,0,0,0.35), 0 2px 12px rgba(0,0,0,0.2), inset 0 1px 0 rgba(255,255,255,0.04)',
          borderRadius: '14px',
          display: 'flex',
          flexDirection: 'column',
          zIndex: 30,
          border: '1px solid rgba(255, 255, 255, 0.08)',
          transform: isOpen
            ? 'translateX(0)'
            : 'translateX(calc(100% + 12px))',
          opacity: isOpen ? 1 : 0,
          pointerEvents: isOpen ? 'auto' : 'none',
          transition: 'transform 0.35s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
          overflow: 'hidden',
        }}
      >
      {/* Header */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '18px 20px 14px',
        borderBottom: '1px solid rgba(255,255,255,0.06)',
        flexShrink: 0,
      }}>
        <h2 style={{ margin: 0, fontSize: '15px', fontWeight: 700, color: '#F1F5F9', letterSpacing: '-0.01em' }}>
          Exceptions
        </h2>
        <button
          type="button"
          onClick={onClose}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: '32px',
            height: '32px',
            border: 'none',
            backgroundColor: 'transparent',
            borderRadius: '8px',
            cursor: 'pointer',
            color: 'rgba(148,163,184,0.7)',
            transition: 'all 0.15s',
          }}
          onMouseEnter={e => { e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.06)'; e.currentTarget.style.color = '#CBD5E1' }}
          onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'transparent'; e.currentTarget.style.color = 'rgba(148,163,184,0.7)' }}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      </div>

      {/* Tabs */}
      <div style={{
        display: 'flex',
        gap: '2px',
        padding: '0 20px',
        borderBottom: '1px solid rgba(255,255,255,0.06)',
        flexShrink: 0,
      }}>
        {availableTabs.map(tab => {
          const exc = exceptions.find(e => e.type === tab)
          const isActive = activeTab === tab
          return (
            <button
              key={tab}
              type="button"
              onClick={() => {
                setActiveTab(tab)
                setSliceBy('transporter')
                onSliceChange?.('transporter')
                onTabChange?.(tab)
              }}
              style={{
                padding: '10px 12px',
                border: 'none',
                backgroundColor: 'transparent',
                color: isActive ? '#F1F5F9' : 'rgba(148,163,184,0.6)',
                fontSize: '12px',
                fontWeight: isActive ? 600 : 400,
                cursor: 'pointer',
                borderBottom: isActive ? '2px solid #818CF8' : '2px solid transparent',
                transition: 'all 0.15s',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                whiteSpace: 'nowrap',
              }}
            >
              {TAB_LABELS[tab]}
              {exc && (
                <span style={{
                  fontSize: '10px',
                  fontWeight: 600,
                  padding: '1px 6px',
                  borderRadius: '10px',
                  backgroundColor: isActive ? 'rgba(129,140,248,0.2)' : 'rgba(255,255,255,0.06)',
                  color: isActive ? '#A5B4FC' : 'rgba(148,163,184,0.6)',
                }}>
                  {exc.count}
                </span>
              )}
            </button>
          )
        })}
      </div>

      {/* Content */}
      <div style={{
        flex: 1,
        overflowY: 'auto',
        padding: '16px 20px 20px',
      }}>
        {isLoading ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', padding: '4px 0' }}>
            <div style={{ width: '200px', height: '14px', borderRadius: '7px', background: 'linear-gradient(90deg, rgba(255,255,255,0.04) 25%, rgba(255,255,255,0.08) 50%, rgba(255,255,255,0.04) 75%)', backgroundSize: '200% 100%', animation: 'wr-shimmer 1.8s ease-in-out infinite' }} />
            <div>
              <div style={{ width: '50px', height: '10px', borderRadius: '5px', background: 'linear-gradient(90deg, rgba(255,255,255,0.04) 25%, rgba(255,255,255,0.08) 50%, rgba(255,255,255,0.04) 75%)', backgroundSize: '200% 100%', animation: 'wr-shimmer 1.8s ease-in-out 0.1s infinite', marginBottom: '8px' }} />
              <div style={{ width: '100%', height: '36px', borderRadius: '6px', background: 'linear-gradient(90deg, rgba(255,255,255,0.04) 25%, rgba(255,255,255,0.08) 50%, rgba(255,255,255,0.04) 75%)', backgroundSize: '200% 100%', animation: 'wr-shimmer 1.8s ease-in-out 0.15s infinite' }} />
            </div>
            <div style={{ border: '1px solid rgba(255,255,255,0.06)', borderRadius: '8px', overflow: 'hidden' }}>
              <div style={{ display: 'flex', gap: '12px', padding: '10px 14px', backgroundColor: 'rgba(255,255,255,0.03)', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                <div style={{ flex: 1, height: '10px', borderRadius: '5px', background: 'linear-gradient(90deg, rgba(255,255,255,0.04) 25%, rgba(255,255,255,0.08) 50%, rgba(255,255,255,0.04) 75%)', backgroundSize: '200% 100%', animation: 'wr-shimmer 1.8s ease-in-out 0.2s infinite' }} />
                <div style={{ width: '60px', height: '10px', borderRadius: '5px', background: 'linear-gradient(90deg, rgba(255,255,255,0.04) 25%, rgba(255,255,255,0.08) 50%, rgba(255,255,255,0.04) 75%)', backgroundSize: '200% 100%', animation: 'wr-shimmer 1.8s ease-in-out 0.25s infinite' }} />
                <div style={{ width: '60px', height: '10px', borderRadius: '5px', background: 'linear-gradient(90deg, rgba(255,255,255,0.04) 25%, rgba(255,255,255,0.08) 50%, rgba(255,255,255,0.04) 75%)', backgroundSize: '200% 100%', animation: 'wr-shimmer 1.8s ease-in-out 0.3s infinite' }} />
              </div>
              {[0, 1, 2, 3, 4].map(i => (
                <div key={i} style={{ display: 'flex', gap: '12px', padding: '12px 14px', borderBottom: i < 4 ? '1px solid rgba(255,255,255,0.03)' : 'none', animation: `wr-skeleton-row 1.5s ease-in-out ${i * 0.1}s infinite` }}>
                  <div style={{ flex: 1, height: '12px', borderRadius: '6px', background: 'linear-gradient(90deg, rgba(255,255,255,0.04) 25%, rgba(255,255,255,0.08) 50%, rgba(255,255,255,0.04) 75%)', backgroundSize: '200% 100%', animation: `wr-shimmer 1.8s ease-in-out ${0.3 + i * 0.08}s infinite` }} />
                  <div style={{ width: '40px', height: '12px', borderRadius: '6px', background: 'linear-gradient(90deg, rgba(255,255,255,0.04) 25%, rgba(255,255,255,0.08) 50%, rgba(255,255,255,0.04) 75%)', backgroundSize: '200% 100%', animation: `wr-shimmer 1.8s ease-in-out ${0.35 + i * 0.08}s infinite` }} />
                  <div style={{ width: '50px', height: '12px', borderRadius: '6px', background: 'linear-gradient(90deg, rgba(255,255,255,0.04) 25%, rgba(255,255,255,0.08) 50%, rgba(255,255,255,0.04) 75%)', backgroundSize: '200% 100%', animation: `wr-shimmer 1.8s ease-in-out ${0.4 + i * 0.08}s infinite` }} />
                </div>
              ))}
            </div>
            <div>
              <div style={{ width: '150px', height: '12px', borderRadius: '6px', background: 'linear-gradient(90deg, rgba(255,255,255,0.04) 25%, rgba(255,255,255,0.08) 50%, rgba(255,255,255,0.04) 75%)', backgroundSize: '200% 100%', animation: 'wr-shimmer 1.8s ease-in-out 0.5s infinite', marginBottom: '12px' }} />
              {[0, 1, 2, 3].map(i => (
                <div key={i} style={{ marginBottom: '10px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                    <div style={{ width: `${100 - i * 15}px`, height: '10px', borderRadius: '5px', background: 'linear-gradient(90deg, rgba(255,255,255,0.04) 25%, rgba(255,255,255,0.08) 50%, rgba(255,255,255,0.04) 75%)', backgroundSize: '200% 100%', animation: `wr-shimmer 1.8s ease-in-out ${0.55 + i * 0.08}s infinite` }} />
                    <div style={{ width: '40px', height: '10px', borderRadius: '5px', background: 'linear-gradient(90deg, rgba(255,255,255,0.04) 25%, rgba(255,255,255,0.08) 50%, rgba(255,255,255,0.04) 75%)', backgroundSize: '200% 100%', animation: `wr-shimmer 1.8s ease-in-out ${0.6 + i * 0.08}s infinite` }} />
                  </div>
                  <div style={{ height: '6px', borderRadius: '3px', background: 'linear-gradient(90deg, rgba(255,255,255,0.04) 25%, rgba(255,255,255,0.08) 50%, rgba(255,255,255,0.04) 75%)', backgroundSize: '200% 100%', animation: `wr-shimmer 1.8s ease-in-out ${0.65 + i * 0.08}s infinite`, width: `${90 - i * 18}%` }} />
                </div>
              ))}
            </div>
          </div>
        ) : !activeException ? (
          <div style={{ textAlign: 'center', padding: '40px 0', color: 'rgba(148,163,184,0.6)', fontSize: '13px' }}>
            No data available
          </div>
        ) : (
          <>
            {/* Title */}
            <div style={{ marginBottom: '18px' }}>
              <h3 style={{ margin: '0 0 4px', fontSize: '14px', fontWeight: 600, color: '#E2E8F0' }}>
                {activeException.label} &mdash; {activeException.count} active issues
              </h3>
            </div>

            {/* Slice selector */}
            <div style={{ marginBottom: '18px' }}>
              <label style={{ display: 'block', fontSize: '11px', fontWeight: 500, color: 'rgba(148,163,184,0.7)', marginBottom: '6px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Slice by
              </label>
              <select
                value={sliceBy}
                onChange={(e) => {
                  const dim = e.target.value as SliceDimension
                  setSliceBy(dim)
                  onSliceChange?.(dim)
                }}
                style={{
                  width: '100%',
                  padding: '8px 12px',
                  borderRadius: '8px',
                  border: '1px solid rgba(255,255,255,0.08)',
                  fontSize: '13px',
                  color: '#E2E8F0',
                  backgroundColor: 'rgba(255,255,255,0.05)',
                  cursor: 'pointer',
                  outline: 'none',
                  appearance: 'none',
                  WebkitAppearance: 'none',
                  backgroundImage: `url("data:image/svg+xml,%3Csvg width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%2394A3B8' stroke-width='2' stroke-linecap='round' stroke-linejoin='round' xmlns='http://www.w3.org/2000/svg'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E")`,
                  backgroundRepeat: 'no-repeat',
                  backgroundPosition: 'right 10px center',
                  paddingRight: '32px',
                }}
              >
                {SLICE_OPTIONS.map(opt => (
                  <option key={opt.value} value={opt.value} style={{ backgroundColor: '#111111', color: '#E2E8F0' }}>{opt.label}</option>
                ))}
              </select>
            </div>

            {/* Dynamic Table */}
            <div style={{
              border: '1px solid rgba(255,255,255,0.06)',
              borderRadius: '10px',
              overflow: 'hidden',
              marginBottom: '22px',
            }}>
              <div style={{
                display: 'grid',
                gridTemplateColumns: '1fr 70px 80px',
                gap: '8px',
                padding: '10px 14px',
                backgroundColor: 'rgba(255,255,255,0.03)',
                borderBottom: '1px solid rgba(255,255,255,0.06)',
              }}>
                <span style={{ fontSize: '10px', fontWeight: 600, color: 'rgba(148,163,184,0.6)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  {SLICE_OPTIONS.find(o => o.value === sliceBy)?.label}
                </span>
                <span style={{ fontSize: '10px', fontWeight: 600, color: 'rgba(148,163,184,0.6)', textTransform: 'uppercase', letterSpacing: '0.06em', textAlign: 'right' }}>
                  Journeys
                </span>
                <span style={{ fontSize: '10px', fontWeight: 600, color: 'rgba(148,163,184,0.6)', textTransform: 'uppercase', letterSpacing: '0.06em', textAlign: 'right' }}>
                  Avg Impact
                </span>
              </div>
              {sliceData.map((slice, idx) => (
                <div
                  key={idx}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 70px 80px',
                    gap: '8px',
                    padding: '10px 14px',
                    borderBottom: idx < sliceData.length - 1 ? '1px solid rgba(255,255,255,0.03)' : 'none',
                    transition: 'background-color 0.1s',
                  }}
                  onMouseEnter={e => { e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.04)' }}
                  onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'transparent' }}
                >
                  <span style={{ fontSize: '13px', color: '#CBD5E1', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {slice.dimension}
                  </span>
                  <span style={{ fontSize: '13px', color: '#E2E8F0', textAlign: 'right', fontWeight: 600 }}>
                    {slice.journeyCount}
                  </span>
                  <span style={{ fontSize: '13px', color: '#F87171', textAlign: 'right', fontWeight: 500 }}>
                    {slice.avgImpact}
                  </span>
                </div>
              ))}
              {sliceData.length === 0 && (
                <div style={{ padding: '20px 14px', textAlign: 'center', color: 'rgba(148,163,184,0.5)', fontSize: '13px' }}>
                  No data for this dimension
                </div>
              )}
            </div>

            {/* Root Cause Breakdown */}
            <div>
              <h4 style={{ margin: '0 0 12px', fontSize: '12px', fontWeight: 600, color: '#CBD5E1', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Root Cause Breakdown
              </h4>
              {activeException.rootCauses.map((rc, idx) => (
                <div key={idx} style={{ marginBottom: '12px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '5px' }}>
                    <span style={{ fontSize: '12px', color: '#CBD5E1', fontWeight: 500 }}>{rc.cause}</span>
                    <span style={{ fontSize: '12px', color: 'rgba(148,163,184,0.6)' }}>{rc.count} ({rc.percentage}%)</span>
                  </div>
                  <div style={{
                    height: '5px',
                    backgroundColor: 'rgba(255,255,255,0.06)',
                    borderRadius: '3px',
                    overflow: 'hidden',
                  }}>
                    <div style={{
                      height: '100%',
                      width: `${(rc.count / maxRootCauseCount) * 100}%`,
                      background: 'linear-gradient(90deg, #818CF8, #6366F1)',
                      borderRadius: '3px',
                      transition: 'width 0.3s ease',
                    }} />
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
      </div>
    </>
  )
}
