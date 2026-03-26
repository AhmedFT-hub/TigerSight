import type { ReactNode } from 'react'
import { useChromeMode } from '../../shared/chromeMode'
import { getChromeBorderColor, getChromeSurfaceClass, getChromeSurfaceStyle } from '../../shared/chromeSurface'

/**
 * RightPanelShell — Structural right column with header (title + close) + scrollable content.
 * Used for journey lists (live view status, exception category) and wrapping detail panels.
 */
export default function RightPanelShell({ title, onClose, children }: {
  title: string
  onClose: () => void
  children: ReactNode
}) {
  const { chromeMode } = useChromeMode()
  const dividerColor = getChromeBorderColor(chromeMode)

  return (
    <div
      className={getChromeSurfaceClass(chromeMode, 'primary')}
      style={{
      gridRow: '2 / -1',
      gridColumn: 3,
      borderLeft: `1px solid ${dividerColor}`,
      ...getChromeSurfaceStyle(chromeMode, 'primary'),
      overflow: 'hidden',
      display: 'flex',
      flexDirection: 'column',
    }}
    >
      {/* Header */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: 'var(--spacing-x4) var(--spacing-x5)',
        flexShrink: 0,
      }}>
        <span style={{ fontSize: 'var(--font-size-md-rem)', fontWeight: 600, color: 'var(--primary)' }}>
          {title}
        </span>
        <button
          type="button"
          onClick={onClose}
          style={{
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            color: 'var(--secondary)',
            padding: 'var(--spacing-x1)',
            display: 'flex',
          }}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      </div>

      {/* Scrollable content */}
      <div
        className="exc-scrollbar"
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: '0 var(--spacing-x4) var(--spacing-x4)',
          display: 'flex',
          flexDirection: 'column',
          gap: 'var(--spacing-x2)',
        }}
      >
        {children}
      </div>
    </div>
  )
}
