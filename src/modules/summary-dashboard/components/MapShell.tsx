import type { CSSProperties, ReactNode } from 'react'
import { useChromeMode } from './shared/chromeMode'
import { getChromeBorderColor, getChromeSurfaceClass, getChromeSurfaceStyle } from './shared/chromeSurface'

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
  /** Layout mode for side chrome. `overlay` renders map full-bleed with chrome floating above it. */
  panelMode?: 'grid' | 'overlay' | 'auto'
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
  panelMode = 'grid',
}: MapShellProps) {
  const { chromeMode } = useChromeMode()
  const primaryBorderColor = getChromeBorderColor(chromeMode)
  const isCollapsed = leftPanel.collapsible && leftPanel.collapsed
  const leftWidth = isCollapsed ? '48px' : typeof leftPanelWidth === 'number' ? `${leftPanelWidth}px` : leftPanelWidth
  const rightWidth = typeof rightPanelWidth === 'number' ? `${rightPanelWidth}px` : rightPanelWidth
  const hasRight = !!rightPanel
  const hasTopBar = !!topBar
  const resolvedPanelMode = panelMode === 'auto'
    ? (chromeMode === 'glass' ? 'overlay' : 'grid')
    : panelMode

  const gridTemplateColumns = hasRight
    ? `${leftWidth} 1fr ${rightWidth}`
    : `${leftWidth} 1fr`

  const gridTemplateRows = hasTopBar ? 'auto 1fr' : '1fr'
  const mapRow = hasTopBar ? '2 / -1' : '1 / -1'

  if (resolvedPanelMode === 'overlay') {
    return (
      <div
        className={className}
        style={{
          height: '100%',
          minHeight: '500px',
          position: 'relative',
          overflow: 'hidden',
          backgroundColor: 'var(--bg-primary)',
          ...style,
        }}
      >
        <div style={{ position: 'absolute', inset: 0, zIndex: 0 }}>
          {mapContent}
        </div>

        {hasTopBar && (
          <div
            className={chromeMode === 'glass' ? '' : getChromeSurfaceClass(chromeMode, 'primary')}
            style={{
            position: 'absolute',
            top: 0,
            left: leftWidth,
            right: hasRight ? rightWidth : 0,
            display: 'flex',
            alignItems: 'center',
            gap: 'var(--spacing-x3)',
            padding: 'var(--spacing-x2) var(--spacing-x4)',
            ...(chromeMode === 'glass' ? {
              background: 'color-mix(in srgb, var(--glass-bg-liquid, var(--bg-primary)) 60%, transparent)',
              backdropFilter: 'blur(var(--glass-blur-sm, 12px)) saturate(var(--glass-saturate-sm, 1.5))',
              WebkitBackdropFilter: 'blur(var(--glass-blur-sm, 12px)) saturate(var(--glass-saturate-sm, 1.5))',
            } : getChromeSurfaceStyle(chromeMode, 'primary')),
            borderBottom: `1px solid ${primaryBorderColor}`,
            overflow: 'hidden',
            zIndex: 12,
            }}
          >
            {topBar}
          </div>
        )}

        <div
          className={getChromeSurfaceClass(chromeMode, 'primary')}
          style={{
          position: 'absolute',
          top: 0,
          left: 0,
          bottom: 0,
          width: leftWidth,
          ...getChromeSurfaceStyle(chromeMode, 'primary'),
          borderRight: `1px solid ${primaryBorderColor}`,
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          zIndex: 11,
        }}
        >
          {leftPanel.content}
        </div>

        {hasRight && (
          <div
            className={getChromeSurfaceClass(chromeMode, 'primary')}
            style={{
            position: 'absolute',
            top: hasTopBar ? 0 : 0,
            right: 0,
            bottom: 0,
            width: rightWidth,
            ...getChromeSurfaceStyle(chromeMode, 'primary'),
            borderLeft: `1px solid ${primaryBorderColor}`,
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            zIndex: 11,
          }}
          >
            {rightPanel}
          </div>
        )}

        <div style={{ position: 'absolute', inset: 0, zIndex: 20, pointerEvents: 'none' }}>
          <div style={{ position: 'relative', width: '100%', height: '100%', pointerEvents: 'none' }}>
            <div style={{ pointerEvents: 'auto' }}>
              {floatingOverlays}
            </div>
          </div>
        </div>
      </div>
    )
  }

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
        <div
          className={getChromeSurfaceClass(chromeMode, 'primary')}
          style={{
          gridColumn: hasRight ? '2 / -1' : '2',
          gridRow: '1',
          display: 'flex',
          alignItems: 'center',
          gap: 'var(--spacing-x3)',
          padding: 'var(--spacing-x2) var(--spacing-x4)',
          ...getChromeSurfaceStyle(chromeMode, 'primary'),
          borderBottom: `1px solid ${primaryBorderColor}`,
          overflow: 'hidden',
          zIndex: 12,
        }}
        >
          {topBar}
        </div>
      )}

      {/* Left panel — grid column 1 */}
      <div
        className={getChromeSurfaceClass(chromeMode, 'primary')}
        style={{
        gridColumn: '1',
        gridRow: '1 / -1',
        ...getChromeSurfaceStyle(chromeMode, 'primary'),
        borderRight: `1px solid ${primaryBorderColor}`,
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        zIndex: 10,
      }}
      >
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
        <div
        className={getChromeSurfaceClass(chromeMode, 'primary')}
        style={{
          gridColumn: '3',
          gridRow: mapRow,
          ...getChromeSurfaceStyle(chromeMode, 'primary'),
          borderLeft: `1px solid ${primaryBorderColor}`,
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
        }}
        >
          {rightPanel}
        </div>
      )}
    </div>
  )
}
