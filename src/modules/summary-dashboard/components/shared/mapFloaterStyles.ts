import type { CSSProperties } from 'react'

export const MAP_FLOATER_BAR_STYLE: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 'var(--spacing-x2)',
  padding: 'var(--spacing-x2) var(--spacing-x3)',
  borderRadius: 'var(--radius-xl)',
  background: 'color-mix(in srgb, var(--glass-bg-liquid, var(--bg-secondary)) 88%, transparent)',
  backdropFilter: 'blur(var(--glass-blur-liquid, 20px)) saturate(var(--glass-saturate-liquid, 1.8))',
  WebkitBackdropFilter: 'blur(var(--glass-blur-liquid, 20px)) saturate(var(--glass-saturate-liquid, 1.8))',
  border: '1px solid color-mix(in srgb, var(--glass-border-soft, var(--border-primary)) 85%, transparent)',
  boxShadow: 'var(--glass-shadow-liquid, var(--shadow-xl))',
}

export const MAP_FLOATER_GROUP_STYLE: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 'var(--spacing-x1)',
  padding: '2px',
  borderRadius: 'var(--radius-lg)',
  background: 'color-mix(in srgb, var(--glass-bg-subtle, var(--bg-primary)) 78%, transparent)',
  border: '1px solid color-mix(in srgb, var(--glass-border-subtle, var(--border-primary)) 72%, transparent)',
}

export const MAP_FLOATER_DIVIDER_STYLE: CSSProperties = {
  width: '1px',
  height: '18px',
  background: 'color-mix(in srgb, var(--border-primary) 80%, transparent)',
  margin: '0 var(--spacing-x1)',
  flexShrink: 0,
}

export function mapFloaterPillStyle(active = false): CSSProperties {
  return {
    padding: '5px 12px',
    borderRadius: 'var(--radius-md)',
    border: '1px solid transparent',
    background: active
      ? 'color-mix(in srgb, var(--text-primary) 12%, var(--bg-secondary))'
      : 'transparent',
    color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
    fontSize: 'var(--font-size-sm-rem)',
    fontWeight: active ? 600 : 500,
    cursor: 'pointer',
    transition: 'all 0.15s ease',
    whiteSpace: 'nowrap',
  }
}

export function mapFloaterActionStyle(tone: 'neutral' | 'accent' | 'critical' = 'neutral', active = false): CSSProperties {
  const tones = {
    neutral: {
      border: 'color-mix(in srgb, var(--border-primary) 90%, transparent)',
      background: active
        ? 'color-mix(in srgb, var(--text-primary) 10%, var(--bg-primary))'
        : 'color-mix(in srgb, var(--bg-primary) 88%, transparent)',
      color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
    },
    accent: {
      border: 'color-mix(in srgb, var(--secondary) 38%, var(--border-primary))',
      background: active
        ? 'color-mix(in srgb, var(--secondary) 18%, var(--bg-primary))'
        : 'color-mix(in srgb, var(--bg-primary) 88%, transparent)',
      color: active ? 'var(--primary)' : 'var(--text-secondary)',
    },
    critical: {
      border: 'color-mix(in srgb, var(--critical) 40%, var(--border-primary))',
      background: active
        ? 'color-mix(in srgb, var(--critical) 18%, var(--bg-primary))'
        : 'color-mix(in srgb, var(--critical) 12%, var(--bg-primary))',
      color: 'var(--critical)',
    },
  } as const

  return {
    padding: '5px 12px',
    borderRadius: 'var(--radius-md)',
    border: `1px solid ${tones[tone].border}`,
    background: tones[tone].background,
    color: tones[tone].color,
    fontSize: 'var(--font-size-sm-rem)',
    fontWeight: 600,
    cursor: 'pointer',
    transition: 'all 0.15s ease',
    whiteSpace: 'nowrap',
  }
}

export function mapFloaterCheckboxStyle(checked: boolean): CSSProperties {
  return {
    width: '12px',
    height: '12px',
    borderRadius: '3px',
    border: `1.5px solid ${checked ? 'var(--secondary)' : 'var(--border-primary)'}`,
    background: checked ? 'var(--secondary)' : 'transparent',
    transition: 'all 0.15s ease',
    flexShrink: 0,
  }
}
