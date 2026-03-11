// TigerSight unified design tokens for all Agent UI components
export const C = {
  bg: '#000000',
  surface: '#0a0a0a',
  accent: '#FE8E11',
  accentLight: '#F4A854',
  success: '#00FF88',
  danger: '#FF3366',
  warning: '#FFB800',
  text: '#F0F4FF',
  muted: '#525252',
  border: '#1a1a1a',
} as const

export const FONT_D = "'Syne', 'Inter', sans-serif"
export const FONT_M = "'JetBrains Mono', 'Geist Mono', 'SF Mono', monospace"
export const FONT_B = "'Inter', -apple-system, sans-serif"

export const GLASS = {
  background: 'rgba(10, 10, 10, 0.88)',
  backdropFilter: 'blur(24px)',
  WebkitBackdropFilter: 'blur(24px)',
} as const

// Common input style for forms
export const tsInputStyle: React.CSSProperties = {
  width: '100%',
  padding: '10px 12px',
  fontSize: 13,
  background: 'rgba(0, 0, 0, 0.6)',
  border: `1px solid ${C.border}`,
  borderRadius: 8,
  color: C.text,
  outline: 'none',
  fontFamily: FONT_B,
  boxSizing: 'border-box',
}

export const tsLabelStyle: React.CSSProperties = {
  fontSize: 12,
  fontWeight: 500,
  color: `${C.text}99`,
  marginBottom: 6,
  display: 'block',
  fontFamily: FONT_M,
  letterSpacing: '0.02em',
}

export const tsHintStyle: React.CSSProperties = {
  fontSize: 11,
  color: C.muted,
  marginTop: 4,
}

// Section/card wrapper style
export const tsSectionStyle: React.CSSProperties = {
  background: `${C.surface}80`,
  border: `1px solid ${C.border}`,
  borderRadius: 12,
  padding: 24,
}
