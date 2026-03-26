import type { CSSProperties } from 'react'
import type { FtMapTheme } from '../../../utils/mapTheme'
import { FIGMA_DARK_MAP, figmaHexToRgbaCss } from '../figmaDarkMapTokens'
import { FT_NIGHT_MAP } from '../ftNightMapTokens'

const VEIL_Z = 1

/**
 * Post-tile overlay so Carto `dark_all` matches FT **dark** (slate) vs **night** (near-black)
 * separately; light has no veil.
 */
export default function MapBasemapVeil({ theme }: { theme: FtMapTheme }) {
  if (theme === 'light') return null

  const baseStyle: CSSProperties = {
    position: 'absolute',
    inset: 0,
    pointerEvents: 'none',
    zIndex: VEIL_Z,
  }

  if (theme === 'dark') {
    return (
      <div
        aria-hidden
        style={{
          ...baseStyle,
          background: `linear-gradient(180deg, ${figmaHexToRgbaCss(FIGMA_DARK_MAP.bgPrimary, 0.48)}, ${figmaHexToRgbaCss(FIGMA_DARK_MAP.bgSecondary, 0.36)})`,
          mixBlendMode: 'multiply',
        }}
      />
    )
  }

  return (
    <div
      aria-hidden
      style={{
        ...baseStyle,
        background: `linear-gradient(180deg, ${figmaHexToRgbaCss(FT_NIGHT_MAP.bgPrimary, 0.58)}, ${figmaHexToRgbaCss(FT_NIGHT_MAP.bgSecondary, 0.45)})`,
        mixBlendMode: 'multiply',
      }}
    />
  )
}
