import { useState, useCallback, useEffect } from 'react'
import { cn } from 'ft-design-system'
import { Icon } from 'ft-design-system'
import ModuleNavigationTabs from './ModuleNavigationTabs'
import { useChromeMode } from './shared/chromeMode'
import { getChromeBorderColor, getChromeInsetClass, getChromeInsetStyle, getChromeSurfaceClass, getChromeSurfaceStyle } from './shared/chromeSurface'

interface PageHeaderProps {
  /** Whether to use sticky positioning */
  sticky?: boolean
  /** Sticky top offset in pixels to sit below the app header */
  topOffset?: number
}

export default function PageHeader({ sticky = true, topOffset = 0 }: PageHeaderProps) {
  const [isFullscreen, setIsFullscreen] = useState(!!document.fullscreenElement)
  const { chromeMode, toggleChromeMode } = useChromeMode()
  const glassControlStyle = chromeMode === 'glass' ? getChromeInsetStyle(chromeMode) : { backgroundColor: 'transparent' as const }
  const dividerColor = getChromeBorderColor(chromeMode)

  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {})
    } else {
      document.exitFullscreen().catch(() => {})
    }
  }, [])

  useEffect(() => {
    const handler = () => setIsFullscreen(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', handler)
    return () => document.removeEventListener('fullscreenchange', handler)
  }, [])

  return (
    <div
      className={getChromeSurfaceClass(chromeMode, 'primary')}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0 var(--spacing-x5)',
        height: 48,
        ...getChromeSurfaceStyle(chromeMode, 'primary'),
        borderBottom: `1px solid ${dividerColor}`,
        boxShadow: `inset 0 -1px 0 ${dividerColor}`,
        ...(sticky ? {
          position: 'sticky' as const,
          top: topOffset,
          zIndex: 100,
        } : {}),
      }}
    >
      {/* Left — Sight branding */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--spacing-x2)', flexShrink: 0 }}>
        <Icon name="dashboard" size={18} color="var(--text-secondary)" />
        <span style={{
          fontSize: 20,
          fontWeight: 600,
          color: 'var(--text-primary)',
          fontFamily: 'var(--font-family-primary, Inter, sans-serif)',
        }}>
          Sight
        </span>
      </div>

      {/* Center — Module tabs */}
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', flex: 1, minWidth: 0 }}>
        <ModuleNavigationTabs />
      </div>

      {/* Right — Actions */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--spacing-x2)', flexShrink: 0 }}>
        <button
          type="button"
          onClick={toggleChromeMode}
          title={chromeMode === 'glass' ? 'Switch to solid chrome' : 'Switch to glass chrome'}
          aria-label={chromeMode === 'glass' ? 'Switch to solid chrome' : 'Switch to glass chrome'}
          className={cn(chromeMode === 'glass' && getChromeInsetClass(chromeMode))}
          style={{
            height: 32,
            padding: '0 var(--spacing-x3)',
            borderRadius: 'var(--radius-md)',
            ...glassControlStyle,
            border: chromeMode === 'glass' ? glassControlStyle.border : '1px solid var(--border-primary)',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--text-primary)',
            fontSize: 'var(--font-size-sm-rem)',
            fontWeight: 600,
            transition: 'all 0.15s',
          }}
        >
          Glass
        </button>
        <button
          type="button"
          onClick={toggleFullscreen}
          title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
          aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
          className={cn(chromeMode === 'glass' && getChromeInsetClass(chromeMode))}
          style={{
            width: 32,
            height: 32,
            borderRadius: 'var(--radius-md)',
            ...glassControlStyle,
            border: chromeMode === 'glass' ? glassControlStyle.border : '1px solid var(--border-primary)',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: chromeMode === 'glass' ? 'var(--text-primary)' : 'var(--text-secondary)',
            transition: 'all 0.15s',
          }}
          onMouseEnter={(e) => { e.currentTarget.style.color = 'var(--text-primary)' }}
          onMouseLeave={(e) => { e.currentTarget.style.color = 'var(--text-secondary)' }}
        >
          {isFullscreen ? (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3" />
            </svg>
          ) : (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
            </svg>
          )}
        </button>
      </div>
    </div>
  )
}
