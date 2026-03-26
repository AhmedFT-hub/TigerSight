/**
 * Figma "Dark Mode" map-related tokens (design variables) for exception map + charts.
 * Source: Primary scale + semantic (Warning / Neutral / Positive / Critical / Border / BG).
 */
export const FIGMA_DARK_MAP = {
  bgPrimary: '#1A2330',
  bgSecondary: '#2C3547',
  borderPrimary: '#5F697B',
  borderSecondary: '#434F64',
  /** Journey statuses */
  warningLight: '#DD6A00', // Before origin / en route
  neutralLight: '#006ED3', // In transit
  positiveLight: '#00763D', // At destination
  criticalLight: '#990000', // Delay / danger emphasis
  neutralDark: '#B3DAFF', // Planned / soft accent
  tertiary: '#838C9D', // Muted / closed
} as const

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '')
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ]
}

export function figmaHexToRgba(hex: string, alpha: number): [number, number, number, number] {
  const [r, g, b] = hexToRgb(hex)
  return [r, g, b, Math.round(alpha)]
}

/** CSS rgba() for overlays (alpha 0–1). */
export function figmaHexToRgbaCss(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex)
  return `rgba(${r},${g},${b},${alpha})`
}
