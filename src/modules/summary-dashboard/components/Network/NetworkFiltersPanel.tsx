import { useChromeMode } from '../shared/chromeMode'
import { getChromeInsetClass, getChromeInsetStyle } from '../shared/chromeSurface'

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
  const { chromeMode } = useChromeMode()

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-x3)' }}>
      {/* Show label */}
      <div style={{
        fontSize: 'var(--font-size-xs-rem)',
        fontWeight: 600,
        color: 'var(--tertiary)',
        textTransform: 'uppercase',
        letterSpacing: '0.1em',
      }}>
        Show
      </div>

      {/* Location filter buttons */}
      <div style={{ display: 'flex', gap: 'var(--spacing-x1)' }}>
        {FILTER_OPTIONS.map(({ value, label, icon }) => {
          const isActive = locationFilter === value
          return (
            <button
              key={value}
              className={isActive ? getChromeInsetClass(chromeMode) : undefined}
              type="button"
              onClick={() => onLocationFilterChange(value)}
              style={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 'var(--spacing-x1)',
                padding: 'var(--spacing-x3) var(--spacing-x2)',
                borderRadius: 'var(--radius-md)',
                border: `1px solid ${isActive ? 'var(--border-primary)' : 'var(--border-secondary)'}`,
                ...(isActive ? getChromeInsetStyle(chromeMode) : { background: 'transparent' }),
                cursor: 'pointer',
                transition: 'all 0.2s',
              }}
            >
              <svg
                width="18" height="18" viewBox="0 0 24 24" fill="none"
                stroke={isActive ? 'var(--primary)' : 'var(--tertiary)'}
                strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"
              >
                <path d={icon} />
              </svg>
              <span style={{
                fontSize: 'var(--font-size-xs-rem)',
                fontWeight: isActive ? 600 : 500,
                color: isActive ? 'var(--primary)' : 'var(--secondary)',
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
            fontSize: 'var(--font-size-xs-rem)',
            fontWeight: 600,
            color: 'var(--tertiary)',
            textTransform: 'uppercase',
            letterSpacing: '0.1em',
            marginTop: 'var(--spacing-x1)',
          }}>
            Filter
          </div>
          <div style={{ display: 'flex', gap: 'var(--spacing-x1)' }}>
            {onAtRiskOnlyChange != null && (
              <button
                type="button"
                onClick={() => onAtRiskOnlyChange(!showAtRiskOnly)}
                style={{
                  flex: 1,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 'var(--spacing-x1)',
                  padding: 'var(--spacing-x2) var(--spacing-x3)',
                  borderRadius: 'var(--radius-md)',
                  border: `1px solid ${showAtRiskOnly ? 'var(--critical)' : 'var(--border-secondary)'}`,
                  background: showAtRiskOnly
                    ? 'color-mix(in srgb, var(--critical) 14%, transparent)'
                    : 'transparent',
                  cursor: 'pointer',
                  transition: 'all 0.15s',
                }}
              >
                <span style={{
                  width: 10, height: 10, borderRadius: 3, flexShrink: 0,
                  border: `1.5px solid ${showAtRiskOnly ? 'var(--critical)' : 'var(--border-primary)'}`,
                  background: showAtRiskOnly ? 'var(--critical)' : 'transparent',
                }} />
                <span style={{
                  fontSize: 'var(--font-size-xs-rem)',
                  fontWeight: showAtRiskOnly ? 600 : 400,
                  color: showAtRiskOnly ? 'var(--critical)' : 'var(--secondary)',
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
                  gap: 'var(--spacing-x1)',
                  padding: 'var(--spacing-x2) var(--spacing-x3)',
                  borderRadius: 'var(--radius-md)',
                  border: `1px solid ${showDelayedOnly ? 'var(--critical)' : 'var(--border-secondary)'}`,
                  background: showDelayedOnly
                    ? 'color-mix(in srgb, var(--critical) 14%, transparent)'
                    : 'transparent',
                  cursor: 'pointer',
                  transition: 'all 0.15s',
                }}
              >
                <span style={{
                  width: 10, height: 10, borderRadius: 3, flexShrink: 0,
                  border: `1.5px solid ${showDelayedOnly ? 'var(--critical)' : 'var(--border-primary)'}`,
                  background: showDelayedOnly ? 'var(--critical)' : 'transparent',
                }} />
                <span style={{
                  fontSize: 'var(--font-size-xs-rem)',
                  fontWeight: showDelayedOnly ? 600 : 400,
                  color: showDelayedOnly ? 'var(--critical)' : 'var(--secondary)',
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
