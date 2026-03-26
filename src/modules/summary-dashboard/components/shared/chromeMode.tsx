import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'

export type ChromeMode = 'solid' | 'glass'

interface ChromeModeContextValue {
  chromeMode: ChromeMode
  setChromeMode: (mode: ChromeMode) => void
  toggleChromeMode: () => void
}

const STORAGE_KEY = 'summary-dashboard-chrome-mode'

const ChromeModeContext = createContext<ChromeModeContextValue | null>(null)

export function ChromeModeProvider({ children }: { children: ReactNode }) {
  const [chromeMode, setChromeModeState] = useState<ChromeMode>(() => {
    if (typeof window === 'undefined') return 'solid'
    const stored = window.localStorage.getItem(STORAGE_KEY)
    return stored === 'glass' ? 'glass' : 'solid'
  })

  useEffect(() => {
    if (typeof window === 'undefined') return
    window.localStorage.setItem(STORAGE_KEY, chromeMode)
  }, [chromeMode])

  const value = useMemo<ChromeModeContextValue>(() => ({
    chromeMode,
    setChromeMode: setChromeModeState,
    toggleChromeMode: () => {
      setChromeModeState((current) => (current === 'glass' ? 'solid' : 'glass'))
    },
  }), [chromeMode])

  return (
    <ChromeModeContext.Provider value={value}>
      {children}
    </ChromeModeContext.Provider>
  )
}

export function useChromeMode(): ChromeModeContextValue {
  const value = useContext(ChromeModeContext)
  if (!value) {
    throw new Error('useChromeMode must be used within ChromeModeProvider')
  }
  return value
}
