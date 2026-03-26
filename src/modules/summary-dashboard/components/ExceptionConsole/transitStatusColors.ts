/**
 * Journey status RGBA for map vehicle layers (deck.gl) and RGB for Live View charts.
 * Keep map and pie/stacked-bar colors in sync.
 */
export const TRANSIT_STATUS_COLORS: Record<string, [number, number, number, number]> = {
  IN_TRANSIT: [0, 109, 211, 220], // blue
  AT_ORIGIN: [139, 90, 43, 220], // brown — at plant
  BEFORE_ORIGIN: [245, 124, 0, 220], // orange
  AT_DESTINATION: [0, 153, 77, 220], // green
  IN_RETURN: [128, 0, 128, 220],
  AFTER_DESTINATION: [73, 85, 106, 220],
  PLANNED: [179, 217, 255, 220],
  CLOSED: [197, 202, 211, 180],
}

export const TRANSIT_STATUS_DEFAULT: [number, number, number, number] = [179, 217, 255, 200]

/** CSS rgb() for Chart.js and HTML segments (ignores alpha). */
export function transitStatusChartRgb(status: string, fallback = '#71717a'): string {
  const c = TRANSIT_STATUS_COLORS[status]
  if (!c) return fallback
  return `rgb(${c[0]},${c[1]},${c[2]})`
}
