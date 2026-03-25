// TigerSight unified design tokens for all Agent UI components
export const C = {
  bg: 'var(--bg-primary)',
  surface: 'var(--bg-secondary)',
  accent: '#FE8E11',
  accentLight: '#F4A854',
  success: '#00FF88',
  danger: '#FF3366',
  warning: '#FFB800',
  text: 'var(--text-primary)',
  muted: 'var(--text-secondary)',
  border: 'var(--border-primary)',
} as const

export const FONT_D = "'Syne', 'Inter', sans-serif"
export const FONT_M = "'JetBrains Mono', 'Geist Mono', 'SF Mono', monospace"
export const FONT_B = "'Inter', -apple-system, sans-serif"

export const GLASS = {
  background: 'var(--bg-primary)',
  backdropFilter: 'blur(24px)',
  WebkitBackdropFilter: 'blur(24px)',
} as const

// Common input style for forms
export const tsInputStyle: React.CSSProperties = {
  width: '100%',
  padding: '10px 12px',
  fontSize: 13,
  background: 'var(--bg-primary)',
  border: `1px solid var(--border-primary)`,
  borderRadius: 8,
  color: 'var(--text-primary)',
  outline: 'none',
  fontFamily: FONT_B,
  boxSizing: 'border-box',
}

export const tsLabelStyle: React.CSSProperties = {
  fontSize: 12,
  fontWeight: 500,
  color: 'var(--text-secondary)',
  marginBottom: 6,
  display: 'block',
  fontFamily: FONT_M,
  letterSpacing: '0.02em',
}

export const tsHintStyle: React.CSSProperties = {
  fontSize: 11,
  color: 'var(--text-secondary)',
  marginTop: 4,
}

// Section/card wrapper style
export const tsSectionStyle: React.CSSProperties = {
  background: 'var(--bg-secondary)',
  border: `1px solid var(--border-primary)`,
  borderRadius: 12,
  padding: 24,
}
