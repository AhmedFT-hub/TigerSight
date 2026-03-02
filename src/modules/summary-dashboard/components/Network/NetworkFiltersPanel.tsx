export type LocationFilter = 'branches' | 'places' | 'consignees'

export type AnalyticsFilter = 'all' | 'delayed' | 'at_risk'

interface NetworkFiltersPanelProps {
  locationFilter: LocationFilter
  onLocationFilterChange: (filter: LocationFilter) => void
  showAtRiskOnly?: boolean
  onAtRiskOnlyChange?: (value: boolean) => void
  showDelayedOnly?: boolean
  onDelayedOnlyChange?: (value: boolean) => void
}

const FILTER_OPTIONS: { value: LocationFilter; label: string; icon: string }[] = [
  { value: 'branches', label: 'Branches', icon: 'M3 21h18M5 21V7l7-4 7 4v14M9 21v-6h6v6' },
  { value: 'places', label: 'Places', icon: 'M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z M12 7a3 3 0 100 6 3 3 0 000-6z' },
  { value: 'consignees', label: 'Consignees', icon: 'M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2 M9 3a4 4 0 100 8 4 4 0 000-8z M23 21v-2a4 4 0 00-3-3.87 M16 3.13a4 4 0 010 7.75' },
]

export default function NetworkFiltersPanel({
  locationFilter,
  onLocationFilterChange,
  showAtRiskOnly = false,
  onAtRiskOnlyChange,
  showDelayedOnly = false,
  onDelayedOnlyChange,
}: NetworkFiltersPanelProps) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      {/* Show label */}
      <div style={{
        fontSize: '10px',
        fontWeight: 600,
        color: 'rgba(255,255,255,0.25)',
        textTransform: 'uppercase',
        letterSpacing: '0.1em',
        paddingLeft: '2px',
      }}>
        Show
      </div>

      {/* Location filter buttons */}
      <div style={{ display: 'flex', gap: '6px' }}>
        {FILTER_OPTIONS.map(({ value, label, icon }) => {
          const isActive = locationFilter === value
          return (
            <button
              key={value}
              type="button"
              onClick={() => onLocationFilterChange(value)}
              style={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '6px',
                padding: '12px 8px',
                borderRadius: '10px',
                border: `1px solid ${isActive ? 'rgba(129,140,248,0.3)' : 'rgba(255,255,255,0.05)'}`,
                background: isActive ? 'rgba(129,140,248,0.1)' : 'rgba(255,255,255,0.02)',
                cursor: 'pointer',
                transition: 'all 0.2s',
              }}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke={isActive ? '#A5B4FC' : 'rgba(255,255,255,0.3)'}
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                style={{ transition: 'stroke 0.2s' }}
              >
                <path d={icon} />
              </svg>
              <span style={{
                fontSize: '10px',
                fontWeight: isActive ? 600 : 500,
                color: isActive ? '#C7D2FE' : 'rgba(255,255,255,0.4)',
                transition: 'color 0.2s',
              }}>
                {label}
              </span>
            </button>
          )
        })}
      </div>

      {/* Analytics toggles */}
      {(onAtRiskOnlyChange != null || onDelayedOnlyChange != null) && (
        <>
          <div style={{
            fontSize: '10px',
            fontWeight: 600,
            color: 'rgba(255,255,255,0.25)',
            textTransform: 'uppercase',
            letterSpacing: '0.1em',
            paddingLeft: '2px',
            marginTop: '4px',
          }}>
            Filter
          </div>
          <div style={{ display: 'flex', gap: '6px' }}>
            {onAtRiskOnlyChange != null && (
              <button
                type="button"
                onClick={() => onAtRiskOnlyChange(!showAtRiskOnly)}
                style={{
                  flex: 1,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                  padding: '8px 12px',
                  borderRadius: '8px',
                  border: `1px solid ${showAtRiskOnly ? 'rgba(249,115,22,0.3)' : 'rgba(255,255,255,0.05)'}`,
                  background: showAtRiskOnly ? 'rgba(249,115,22,0.08)' : 'rgba(255,255,255,0.02)',
                  cursor: 'pointer',
                  transition: 'all 0.15s',
                }}
              >
                <span style={{
                  width: '10px',
                  height: '10px',
                  borderRadius: '3px',
                  border: `1.5px solid ${showAtRiskOnly ? '#F97316' : 'rgba(255,255,255,0.15)'}`,
                  background: showAtRiskOnly ? '#F97316' : 'transparent',
                  transition: 'all 0.15s',
                  flexShrink: 0,
                }} />
                <span style={{
                  fontSize: '11px',
                  fontWeight: showAtRiskOnly ? 600 : 400,
                  color: showAtRiskOnly ? '#FDBA74' : 'rgba(255,255,255,0.45)',
                }}>
                  At Risk
                </span>
              </button>
            )}
            {onDelayedOnlyChange != null && (
              <button
                type="button"
                onClick={() => onDelayedOnlyChange(!showDelayedOnly)}
                style={{
                  flex: 1,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                  padding: '8px 12px',
                  borderRadius: '8px',
                  border: `1px solid ${showDelayedOnly ? 'rgba(239,68,68,0.3)' : 'rgba(255,255,255,0.05)'}`,
                  background: showDelayedOnly ? 'rgba(239,68,68,0.08)' : 'rgba(255,255,255,0.02)',
                  cursor: 'pointer',
                  transition: 'all 0.15s',
                }}
              >
                <span style={{
                  width: '10px',
                  height: '10px',
                  borderRadius: '3px',
                  border: `1.5px solid ${showDelayedOnly ? '#EF4444' : 'rgba(255,255,255,0.15)'}`,
                  background: showDelayedOnly ? '#EF4444' : 'transparent',
                  transition: 'all 0.15s',
                  flexShrink: 0,
                }} />
                <span style={{
                  fontSize: '11px',
                  fontWeight: showDelayedOnly ? 600 : 400,
                  color: showDelayedOnly ? '#FCA5A5' : 'rgba(255,255,255,0.45)',
                }}>
                  Delayed
                </span>
              </button>
            )}
          </div>
        </>
      )}
    </div>
  )
}
