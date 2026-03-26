/**
 * FT design system has three themes (light / dark / night); Carto basemaps expose two
 * raster families (light_all / dark_all). Map visuals for dark vs night diverge via
 * overlays and MapLibre paint in the exception map (and similar).
 */

export type FtMapTheme = 'light' | 'dark' | 'night'

/**
 * Resolve map theme from `useFTTheme()` flags. Night wins when both could apply.
 */
export function resolveFtMapTheme(isDark: boolean, isNight: boolean): FtMapTheme {
  if (!isDark && !isNight) return 'light'
  if (isNight) return 'night'
  return 'dark'
}

export function getCartoVariantForTheme(theme: FtMapTheme): 'dark_all' | 'light_all' {
  return theme === 'light' ? 'light_all' : 'dark_all'
}

/** CARTO tile URLs for a resolved FT map theme. */
export function getCartoTileUrlsForTheme(theme: FtMapTheme): string[] {
  const variant = getCartoVariantForTheme(theme)
  return [
    `https://a.basemaps.cartocdn.com/${variant}/{z}/{x}/{y}{r}.png`,
    `https://b.basemaps.cartocdn.com/${variant}/{z}/{x}/{y}{r}.png`,
    `https://c.basemaps.cartocdn.com/${variant}/{z}/{x}/{y}{r}.png`,
  ]
}

/**
 * @deprecated Prefer resolveFtMapTheme + getCartoTileUrlsForTheme for explicit three-way logic.
 * Kept for WarRoom / Network / Journeys maps until migrated.
 */
export function getCartoVariant(isDark: boolean, isNight?: boolean): 'dark_all' | 'light_all' {
  return getCartoVariantForTheme(resolveFtMapTheme(isDark, !!isNight))
}

/**
 * @deprecated Prefer getCartoTileUrlsForTheme(resolveFtMapTheme(...)).
 */
export function getCartoTileUrls(isDark: boolean, isNight?: boolean): string[] {
  return getCartoTileUrlsForTheme(resolveFtMapTheme(isDark, !!isNight))
}
