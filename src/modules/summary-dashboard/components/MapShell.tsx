import type { CSSProperties, ReactNode } from 'react'

/**
 * MapShell — Shared map layout system with slotted panels.
 *
 * Provides a CSS Grid skeleton used by Live view, Exceptions, and Network.
 * Feature-specific content is plugged in via slots:
 *   leftPanel.content  — view switcher + summary/filters
 *   mapContent          — DeckGL/MapLibre map + globe loader
 *   topBar              — filter tabs row (optional, creates grid row 1)
 *   rightPanel          — journey list / detail / insight panel (optional, adds column 3)
 *   floatingOverlays    — absolute-positioned elements inside map cell
 *
 * The shell owns ONLY the grid layout, widths, borders, and responsive behavior.
 * It does NOT own feature state, data fetching, or panel internals.
 */

interface LeftPanelConfig {
  content: ReactNode
  /** Enable collapse toggle (Network uses this) */
  collapsible?: boolean
  collapsed?: boolean
  onCollapse?: (collapsed: boolean) => void
}

interface MapShellProps {
  leftPanel: LeftPanelConfig
  mapContent: ReactNode
  /** Filter/tabs bar — rendered as grid row 1 spanning columns 2+ */
  topBar?: ReactNode
  /** Right column content — journey list, detail panel, insight panel */
  rightPanel?: ReactNode
  /** Right column width (default 25%) */
  rightPanelWidth?: number | string
  /** Left panel expanded width (default 25%) */
  leftPanelWidth?: number | string
  /** Absolute-positioned overlays inside the map cell */
  floatingOverlays?: ReactNode
  /** Additional styles on the root container */
  style?: CSSProperties
  /** CSS class on root */
  className?: string
}

export default function MapShell({
  leftPanel,
  mapContent,
  topBar,
  rightPanel,
  rightPanelWidth = '25%',
  leftPanelWidth = '25%',
  floatingOverlays,
  style,
  className,
}: MapShellProps) {
  const isCollapsed = leftPanel.collapsible && leftPanel.collapsed
  const leftWidth = isCollapsed ? '48px' : typeof leftPanelWidth === 'number' ? `${leftPanelWidth}px` : leftPanelWidth
  const rightWidth = typeof rightPanelWidth === 'number' ? `${rightPanelWidth}px` : rightPanelWidth
  const hasRight = !!rightPanel
  const hasTopBar = !!topBar

  const gridTemplateColumns = hasRight
    ? `${leftWidth} 1fr ${rightWidth}`
    : `${leftWidth} 1fr`

  const gridTemplateRows = hasTopBar ? 'auto 1fr' : '1fr'
  const mapRow = hasTopBar ? '2 / -1' : '1 / -1'

  return (
    <div
      className={className}
      style={{
        height: '100%',
        minHeight: '500px',
        display: 'grid',
        gridTemplateColumns,
        gridTemplateRows,
        overflow: 'hidden',
        backgroundColor: 'var(--bg-primary)',
        ...style,
      }}
    >
      {/* Top bar — filter tabs row (optional, grid row 1) */}
      {hasTopBar && (
        <div style={{
          gridColumn: hasRight ? '2 / -1' : '2',
          gridRow: '1',
          display: 'flex',
          alignItems: 'center',
          gap: 'var(--spacing-x3)',
          padding: 'var(--spacing-x2) var(--spacing-x4)',
          background: 'var(--bg-primary)',
          borderBottom: '1px solid var(--border-primary)',
          overflow: 'hidden',
          zIndex: 12,
        }}>
          {topBar}
        </div>
      )}

      {/* Left panel — grid column 1 */}
      <div style={{
        gridColumn: '1',
        gridRow: '1 / -1',
        background: 'var(--bg-primary)',
        borderRight: '1px solid var(--border-primary)',
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        zIndex: 10,
      }}>
        {leftPanel.content}
      </div>

      {/* Map cell — grid column 2 */}
      <div style={{
        gridColumn: '2',
        gridRow: mapRow,
        position: 'relative',
        overflow: 'hidden',
      }}>
        {mapContent}
        {floatingOverlays}
      </div>

      {/* Right panel — grid column 3 (conditional) */}
      {hasRight && (
        <div style={{
          gridColumn: '3',
          gridRow: mapRow,
          borderLeft: '1px solid var(--border-primary)',
          background: 'var(--bg-primary)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
        }}>
          {rightPanel}
        </div>
      )}
    </div>
  )
}
