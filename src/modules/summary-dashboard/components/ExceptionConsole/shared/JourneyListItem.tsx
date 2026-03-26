/**
 * JourneyListItem — Vehicle journey card for right-panel lists.
 * Used in both live view (status list) and exceptions view (category journey list).
 */
export default function JourneyListItem({ vehicleNo, subtitle, delayMinutes, isSelected, onClick, showArrow }: {
  vehicleNo: string
  subtitle?: string | null
  delayMinutes?: number | null
  isSelected?: boolean
  onClick: () => void
  showArrow?: boolean
}) {
  const delayText = delayMinutes != null && delayMinutes > 0
    ? `Delayed by ${delayMinutes >= 60 ? `${Math.floor(delayMinutes / 60)} hr` : `${delayMinutes}m`}`
    : null

  return (
    <div
      onClick={onClick}
      style={{
        padding: 'var(--spacing-x3)',
        borderRadius: 'var(--radius-md)',
        border: '1px solid var(--border-primary)',
        background: isSelected ? 'var(--bg-secondary)' : 'transparent',
        cursor: 'pointer',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 'var(--spacing-x2)',
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-x1)', minWidth: 0 }}>
        <span style={{ fontSize: 'var(--font-size-sm-rem)', fontWeight: 600, color: 'var(--primary)' }}>
          {vehicleNo}
        </span>
        {subtitle && (
          <span style={{
            fontSize: 'var(--font-size-xs-rem)',
            color: 'var(--secondary)',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}>
            {subtitle}
          </span>
        )}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--spacing-x1)', flexShrink: 0 }}>
        {delayText && (
          <span style={{
            fontSize: 'var(--font-size-xs-rem)',
            fontWeight: 600,
            color: 'var(--critical)',
            whiteSpace: 'nowrap',
          }}>
            {delayText}
          </span>
        )}
        {showArrow && (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--secondary)" strokeWidth="2" strokeLinecap="round">
            <line x1="7" y1="17" x2="17" y2="7" /><polyline points="7,7 17,7 17,17" />
          </svg>
        )}
      </div>
    </div>
  )
}
