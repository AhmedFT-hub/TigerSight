import { createContext, useContext, useState, useEffect, type ReactNode } from 'react'

type Theme = 'light' | 'dark'
type ThemeVariant = 'origin-ui' | 'ft-dark'

interface ThemeContextValue {
  theme: Theme
  toggleTheme: () => void
  isDark: boolean
  variant: ThemeVariant
  setVariant: (v: ThemeVariant) => void
}

const ThemeContext = createContext<ThemeContextValue | null>(null)

const STORAGE_KEY = 'ts-theme'
const VARIANT_KEY = 'ts-theme-variant'

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY)
      if (stored === 'light' || stored === 'dark') return stored
    } catch {}
    return 'dark'
  })

  const [variant, setVariant] = useState<ThemeVariant>(() => {
    try {
      const stored = localStorage.getItem(VARIANT_KEY)
      if (stored === 'origin-ui' || stored === 'ft-dark') return stored as ThemeVariant
    } catch {}
    return 'origin-ui'
  })

  useEffect(() => {
    const root = document.documentElement
    if (theme === 'dark') {
      root.classList.add('dark')
    } else {
      root.classList.remove('dark')
    }
    // Apply variant class
    root.classList.remove('ft-dark', 'origin-ui')
    root.classList.add(variant)
    try {
      localStorage.setItem(STORAGE_KEY, theme)
      localStorage.setItem(VARIANT_KEY, variant)
    } catch {}
  }, [theme, variant])

  const toggleTheme = () => setTheme(prev => (prev === 'dark' ? 'light' : 'dark'))

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme, isDark: theme === 'dark', variant, setVariant }}>
      {children}
    </ThemeContext.Provider>
  )
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider')
  return ctx
}
