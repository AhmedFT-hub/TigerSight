/**
 * Returns CARTO basemap variant based on current theme.
 * dark/night → dark_all, light → light_all
 */
export function getCartoVariant(isDark: boolean, isNight?: boolean): 'dark_all' | 'light_all' {
  return (isDark || isNight) ? 'dark_all' : 'light_all'
}

/**
 * Returns CARTO tile URLs for the current theme.
 */
export function getCartoTileUrls(isDark: boolean, isNight?: boolean): string[] {
  const variant = getCartoVariant(isDark, isNight)
  return [
    `https://a.basemaps.cartocdn.com/${variant}/{z}/{x}/{y}{r}.png`,
    `https://b.basemaps.cartocdn.com/${variant}/{z}/{x}/{y}{r}.png`,
    `https://c.basemaps.cartocdn.com/${variant}/{z}/{x}/{y}{r}.png`,
  ]
}
