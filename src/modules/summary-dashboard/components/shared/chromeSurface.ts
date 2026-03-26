import { cn, getGlassClasses, type GlassVariant } from 'ft-design-system'
import type { CSSProperties } from 'react'
import type { ChromeMode } from './chromeMode'

function toneVar(tone: 'primary' | 'secondary'): string {
  return tone === 'secondary' ? 'var(--bg-secondary)' : 'var(--bg-primary)'
}

function chromeGlassVariant(chromeMode: ChromeMode, emphasis: 'surface' | 'inset'): GlassVariant {
  if (chromeMode !== 'glass') return false
  return emphasis === 'surface' ? 'liquid' : 'subtle'
}

export function getChromeBorderColor(
  chromeMode: ChromeMode,
  emphasis: 'primary' | 'secondary' = 'primary',
): string {
  if (chromeMode !== 'glass') {
    return emphasis === 'secondary' ? 'var(--border-secondary)' : 'var(--border-primary)'
  }
  return emphasis === 'secondary' ? 'var(--glass-border-subtle)' : 'var(--glass-border-soft)'
}

export function getChromeSurfaceClass(
  chromeMode: ChromeMode,
  tone: 'primary' | 'secondary' = 'primary',
): string {
  const solidBg = tone === 'secondary' ? 'bg-[var(--bg-secondary)]' : 'bg-[var(--bg-primary)]'
  return cn(
    getGlassClasses(chromeGlassVariant(chromeMode, 'surface'), solidBg, ''),
    chromeMode === 'glass' && 'summary-liquid-surface',
  )
}

export function getChromeInsetClass(chromeMode: ChromeMode): string {
  return cn(getGlassClasses(
    chromeGlassVariant(chromeMode, 'inset'),
    'bg-[var(--bg-secondary)]',
    'border border-[var(--border-primary)]',
  ), chromeMode === 'glass' && 'summary-liquid-inset')
}

export function getChromeSurfaceStyle(
  chromeMode: ChromeMode,
  tone: 'primary' | 'secondary' = 'primary',
): CSSProperties {
  const base = toneVar(tone)

  if (chromeMode === 'glass') {
    return {
      background: 'var(--glass-bg-liquid)',
      backdropFilter: 'blur(var(--glass-blur-liquid)) saturate(var(--glass-saturate-liquid))',
      WebkitBackdropFilter: 'blur(var(--glass-blur-liquid)) saturate(var(--glass-saturate-liquid))',
      borderColor: 'var(--glass-border-soft)',
      boxShadow: 'var(--glass-shadow-liquid)',
    }
  }

  return {
    background: base,
    backdropFilter: 'none',
    WebkitBackdropFilter: 'none',
    boxShadow: 'none',
  }
}

export function getChromeInsetStyle(chromeMode: ChromeMode): CSSProperties {
  if (chromeMode === 'glass') {
    return {
      background: 'var(--glass-bg-subtle)',
      backdropFilter: 'blur(var(--glass-blur-sm)) saturate(var(--glass-saturate-sm))',
      WebkitBackdropFilter: 'blur(var(--glass-blur-sm)) saturate(var(--glass-saturate-sm))',
      border: '1px solid var(--glass-border-subtle)',
      boxShadow: 'var(--glass-shadow)',
    }
  }

  return {
    background: 'var(--bg-secondary)',
    border: '1px solid var(--border-primary)',
    boxShadow: 'none',
  }
}
