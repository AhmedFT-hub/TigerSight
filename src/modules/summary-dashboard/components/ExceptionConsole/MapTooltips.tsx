/* ── 21st.dev-inspired Map Tooltip Components ── */
import { type CSSProperties, type ReactNode } from 'react'

/* ── Design tokens ── */
const TK = {
  bg: 'var(--bg-primary)',
  bgSubtle: 'var(--bg-secondary)',
  border: 'var(--border-primary)',
  borderHover: 'var(--border-hover, rgba(255,255,255,0.14))',
  text: 'var(--text-primary)',
  textMuted: 'var(--text-secondary)',
  textDim: 'var(--text-tertiary, var(--text-secondary))',
  radius: '10px',
  radiusSm: '6px',
  shadow: 'var(--shadow-xl)',
  shadowGlow: (color: string, intensity = 0.15) => `var(--shadow-xl), 0 0 20px color-mix(in srgb, ${color} ${Math.round(intensity * 100)}%, transparent)`,
  blur: 'blur(20px) saturate(1.8)',
  fontMono: "'SF Mono', 'Fira Code', 'Consolas', monospace",
}

/* ── Keyframe CSS (inject once) ── */
const TOOLTIP_STYLES_ID = 'map-tooltip-21st-styles'
function ensureStyles() {
  if (typeof document === 'undefined') return
  if (document.getElementById(TOOLTIP_STYLES_ID)) return
  const style = document.createElement('style')
  style.id = TOOLTIP_STYLES_ID
  style.textContent = `
    @keyframes tt-enter { from { opacity: 0; transform: translateY(6px) scale(0.97); } to { opacity: 1; transform: translateY(0) scale(1); } }
    @keyframes tt-enter-up { from { opacity: 0; transform: translate(-50%, -100%) translateY(8px) scale(0.96); } to { opacity: 1; transform: translate(-50%, -100%) translateY(0) scale(1); } }
    @keyframes tt-pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.5; } }
    @keyframes tt-glow-ring { 0%, 100% { box-shadow: 0 0 4px currentColor; } 50% { box-shadow: 0 0 10px currentColor; } }
    .tt-base { font-family: -apple-system, BlinkMacSystemFont, 'Inter', 'Segoe UI', sans-serif; -webkit-font-smoothing: antialiased; }
    .tt-base * { box-sizing: border-box; }
  `
  document.head.appendChild(style)
}

/* ── Tooltip Shell ── */
interface TooltipShellProps {
  x: number
  y: number
  accentColor?: string
  glowColor?: string
  maxWidth?: number
  minWidth?: number
  children: ReactNode
  zIndex?: number
  borderLeft?: boolean
}

export function TooltipShell({ x, y, accentColor, glowColor, maxWidth = 280, minWidth = 200, children, zIndex = 20, borderLeft }: TooltipShellProps) {
  ensureStyles()
  const clampedX = Math.min(x + 14, (typeof window !== 'undefined' ? window.innerWidth : 1200) - maxWidth - 16)
  return (
    <div className="tt-base" style={{
      position: 'absolute',
      left: clampedX,
      top: y - 10,
      zIndex,
      pointerEvents: 'none',
      animation: 'tt-enter 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
      maxWidth,
      minWidth,
    }}>
      <div style={{
        padding: 'var(--spacing-x2) var(--spacing-x3)',
        background: TK.bg,
        backdropFilter: TK.blur,
        WebkitBackdropFilter: TK.blur,
        border: `1px solid ${accentColor ? `color-mix(in srgb, ${accentColor} 18%, transparent)` : TK.border}`,
        borderLeft: borderLeft && accentColor ? `3px solid ${accentColor}` : undefined,
        borderRadius: TK.radius,
        boxShadow: glowColor ? TK.shadowGlow(glowColor) : TK.shadow,
      }}>
        {children}
      </div>
    </div>
  )
}

/* ── Stemmed Tooltip (floats above a map point) ── */
interface StemTooltipProps {
  screenX: number
  screenY: number
  stemHeight?: number
  accentColor: string
  glowColor?: string
  maxWidth?: number
  children: ReactNode
  zIndex?: number
  highlighted?: boolean
}

export function StemTooltip({ screenX, screenY, stemHeight = 44, accentColor, glowColor, maxWidth = 240, children, zIndex = 18, highlighted }: StemTooltipProps) {
  ensureStyles()
  const borderAlpha = highlighted ? 0.5 : 0.22
  const stemAlpha = highlighted ? 0.7 : 0.45
  const dotSize = highlighted ? 10 : 7
  return (
    <div className="tt-base" style={{
      position: 'absolute',
      left: screenX,
      top: screenY - stemHeight,
      zIndex,
      pointerEvents: 'none',
      transform: 'translate(-50%, -100%)',
      animation: 'tt-enter-up 0.25s cubic-bezier(0.16, 1, 0.3, 1)',
    }}>
      {/* Card */}
      <div style={{
        padding: 'var(--spacing-x2) var(--spacing-x3)',
        borderRadius: TK.radius,
        background: TK.bg,
        backdropFilter: TK.blur,
        WebkitBackdropFilter: TK.blur,
        border: `1px solid color-mix(in srgb, ${accentColor} ${Math.round(borderAlpha * 100)}%, transparent)`,
        boxShadow: glowColor
          ? TK.shadowGlow(glowColor, highlighted ? 0.2 : 0.1)
          : TK.shadow,
        maxWidth,
        transition: 'border-color 0.3s, box-shadow 0.3s',
      }}>
        {children}
      </div>
      {/* Stem + dot */}
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
        <div style={{
          width: 1.5,
          height: stemHeight - 14,
          background: `linear-gradient(to bottom, color-mix(in srgb, ${accentColor} ${Math.round(stemAlpha * 100)}%, transparent), color-mix(in srgb, ${accentColor} 8%, transparent))`,
          transition: 'background 0.3s',
        }} />
        <div style={{
          width: dotSize,
          height: dotSize,
          borderRadius: '50%',
          background: accentColor,
          boxShadow: `0 0 ${highlighted ? 14 : 8}px color-mix(in srgb, ${accentColor} 50%, transparent)`,
          transition: 'width 0.3s, height 0.3s, box-shadow 0.3s',
        }} />
      </div>
    </div>
  )
}

/* ── Badge (severity / status / type label) ── */
interface BadgeProps {
  label: string
  color: string
  bgAlpha?: number
  uppercase?: boolean
  size?: 'xs' | 'sm'
  pulse?: boolean
  style?: CSSProperties
}

export function Badge({ label, color, bgAlpha = 0.12, uppercase = true, size = 'xs', pulse, style }: BadgeProps) {
  const fontSize = size === 'xs' ? 9 : 10
  const py = size === 'xs' ? 1 : 2
  const px = size === 'xs' ? 6 : 8
  return (
    <span style={{
      fontSize,
      fontWeight: 700,
      padding: `${py}px ${px}px`,
      borderRadius: '5px',
      letterSpacing: uppercase ? '0.04em' : undefined,
      textTransform: uppercase ? 'uppercase' : undefined,
      background: `color-mix(in srgb, ${color} ${Math.round(bgAlpha * 100)}%, transparent)`,
      color,
      lineHeight: 1.4,
      whiteSpace: 'nowrap',
      animation: pulse ? 'tt-pulse 2s ease-in-out infinite' : undefined,
      ...style,
    }}>
      {label}
    </span>
  )
}

/* ── Metric Pill (compact data point) ── */
interface MetricPillProps {
  icon?: ReactNode
  value: string
  color?: string
  muted?: boolean
}

export function MetricPill({ icon, value, color, muted }: MetricPillProps) {
  return (
    <span style={{
      display: 'inline-flex',
      alignItems: 'center',
      gap: 'var(--spacing-x1)',
      fontSize: 'var(--font-size-xs-rem)',
      fontWeight: 600,
      padding: '2px 7px',
      borderRadius: '5px',
      background: color ? `color-mix(in srgb, ${color} 10%, transparent)` : 'color-mix(in srgb, var(--bg-secondary) 60%, transparent)',
      color: muted ? TK.textDim : (color || TK.textMuted),
      whiteSpace: 'nowrap',
      lineHeight: 1.4,
    }}>
      {icon}
      {value}
    </span>
  )
}

/* ── Tooltip Title ── */
export function TTitle({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return (
    <div style={{
      fontSize: 'var(--font-size-sm-rem)',
      fontWeight: 600,
      color: TK.text,
      lineHeight: 1.35,
      letterSpacing: '-0.01em',
      ...style,
    }}>
      {children}
    </div>
  )
}

/* ── Tooltip Subtitle / secondary text ── */
export function TSub({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return (
    <div style={{
      fontSize: 'var(--font-size-xs-rem)',
      color: TK.textMuted,
      lineHeight: 1.4,
      ...style,
    }}>
      {children}
    </div>
  )
}

/* ── Tooltip dim text ── */
export function TDim({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return (
    <span style={{ fontSize: 9, color: TK.textDim, lineHeight: 1.5, ...style }}>
      {children}
    </span>
  )
}

/* ── Row layout ── */
export function TRow({ children, gap = 6, style }: { children: ReactNode; gap?: number; style?: CSSProperties }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap, ...style }}>
      {children}
    </div>
  )
}

/* ── Divider ── */
export function TDivider() {
  return <div style={{ height: 1, background: 'color-mix(in srgb, var(--border-primary) 60%, transparent)', margin: 'var(--spacing-x1) 0' }} />
}

/* ── Status Dot (animated) ── */
export function StatusDot({ color, size = 8, glow }: { color: string; size?: number; glow?: boolean }) {
  return (
    <span style={{
      display: 'inline-block',
      width: size,
      height: size,
      borderRadius: '50%',
      backgroundColor: color,
      boxShadow: glow ? `0 0 8px color-mix(in srgb, ${color} 60%, transparent)` : undefined,
      flexShrink: 0,
    }} />
  )
}

/* ── Icon wrappers ── */
export function AlertTriangleIcon({ color = 'var(--critical)', size = 13 }: { color?: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round">
      <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
      <line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" />
    </svg>
  )
}

export function StopCircleIcon({ color = 'var(--critical)', size = 13 }: { color?: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round">
      <circle cx="12" cy="12" r="10" /><rect x="9" y="9" width="6" height="6" rx="1" />
    </svg>
  )
}

export function ClockIcon({ color = 'var(--tertiary)', size = 10 }: { color?: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round">
      <circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" />
    </svg>
  )
}

export function CheckIcon({ color = 'var(--positive)', size = 10 }: { color?: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  )
}

export function ArrowInIcon({ color = 'var(--positive)', size = 9 }: { color?: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round">
      <polyline points="15 3 21 3 21 9" /><line x1="21" y1="3" x2="14" y2="10" /><path d="M21 14v5a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h5" />
    </svg>
  )
}

export function ArrowOutIcon({ color = 'var(--critical)', size = 9 }: { color?: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round">
      <polyline points="9 21 3 21 3 15" /><line x1="3" y1="21" x2="10" y2="14" /><path d="M21 14v5a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h5" />
    </svg>
  )
}

/* ── Alert label formatter ── */
export function formatAlertLabel(alertName: string): string {
  switch (alertName) {
    case 'long_stoppage': return 'Long Stoppage'
    case 'route_deviation': return 'Route Deviation'
    case 'transit_delay': return 'Transit Delay'
    case 'sta_breach': return 'STA Breach'
    case 'untracked': return 'Untracked'
    default: return alertName.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
  }
}

/* ── Color tokens ── */
export const TOOLTIP_COLORS = {
  red: 'rgb(239,68,68)',
  redMuted: 'rgb(248,113,113)',
  orange: 'rgb(254,142,17)',
  green: 'rgb(52,211,153)',
  greenDark: 'rgb(0,153,77)',
  blue: 'rgb(56,189,248)',
  amber: 'rgb(221,106,0)',
  indigo: 'rgb(129,140,248)',
} as const
