import { FIGMA_DARK_MAP, figmaHexToRgba } from './figmaDarkMapTokens'

/**
 * Journey status RGBA for map vehicle layers (deck.gl) and RGB for Live View charts.
 * Aligned with Figma Dark Mode: Warning_Light, Border_Primary, Neutral_Light, Positive_Light, etc.
 */
const ST = 220

export const TRANSIT_STATUS_COLORS: Record<string, [number, number, number, number]> = {
  BEFORE_ORIGIN: figmaHexToRgba(FIGMA_DARK_MAP.warningLight, ST),
  AT_ORIGIN: figmaHexToRgba(FIGMA_DARK_MAP.borderPrimary, ST),
  IN_TRANSIT: figmaHexToRgba(FIGMA_DARK_MAP.neutralLight, ST),
  AT_DESTINATION: figmaHexToRgba(FIGMA_DARK_MAP.positiveLight, ST),
  IN_RETURN: [128, 0, 128, ST],
  AFTER_DESTINATION: figmaHexToRgba(FIGMA_DARK_MAP.borderSecondary, ST),
  PLANNED: figmaHexToRgba(FIGMA_DARK_MAP.neutralDark, ST),
  CLOSED: figmaHexToRgba(FIGMA_DARK_MAP.tertiary, 180),
}

export const TRANSIT_STATUS_DEFAULT: [number, number, number, number] = figmaHexToRgba(
  FIGMA_DARK_MAP.neutralDark,
  200,
)

/** CSS rgb() for Chart.js and HTML segments (ignores alpha). */
export function transitStatusChartRgb(status: string, fallback = '#71717a'): string {
  const c = TRANSIT_STATUS_COLORS[status]
  if (!c) return fallback
  return `rgb(${c[0]},${c[1]},${c[2]})`
}
