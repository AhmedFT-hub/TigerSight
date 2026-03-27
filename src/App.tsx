import { useEffect, useState, useCallback, useRef } from 'react'
import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import SummaryDashboardPage from './modules/summary-dashboard/pages/SummaryDashboardPage'
import JourneysAtRiskPage from './modules/summary-dashboard/pages/JourneysAtRiskPage'
import LoginPage from './modules/summary-dashboard/pages/LoginPage'
import WelcomePage from './modules/summary-dashboard/pages/WelcomePage'
import TestComponent from './TestComponent'
import { useAuth } from './modules/summary-dashboard/auth/AuthContext'
import { AppLoaderProvider, useAppLoader } from './AppLoaderContext'
import NetworkGlobeLoader from './modules/summary-dashboard/components/Network/NetworkGlobeLoader'

// Protected route wrapper component
function ProtectedRoute({ children }: { children: React.ReactElement }) {
  const { isAuthenticated, isLoading } = useAuth()
  const location = useLocation()
  const { isAppLoading } = useAppLoader()

  // ── Fullscreen suggestion popup (shows BEFORE loading) ──
  const [fullscreenDismissed, setFullscreenDismissed] = useState(() => !!document.fullscreenElement)
  const fullscreenCheckedRef = useRef(false)

  // Check fullscreen state once after auth
  useEffect(() => {
    if (isAuthenticated && !fullscreenCheckedRef.current) {
      fullscreenCheckedRef.current = true
      if (document.fullscreenElement) setFullscreenDismissed(true)
    }
  }, [isAuthenticated])

  const handleEnterFullscreen = useCallback(() => {
    document.documentElement.requestFullscreen?.().catch(() => {})
    setFullscreenDismissed(true)
  }, [])

  const handleSkipFullscreen = useCallback(() => {
    setFullscreenDismissed(true)
  }, [])

  // Track whether globe animation has completed and whether data has loaded
  const [globeAnimDone, setGlobeAnimDone] = useState(false)
  const [wasLoading, setWasLoading] = useState(false)

  const shouldLoad = isLoading || isAppLoading

  // When loading starts, show the overlay
  useEffect(() => {
    if (shouldLoad && !wasLoading) {
      setWasLoading(true)
      setGlobeAnimDone(false)
    }
  }, [shouldLoad, wasLoading])

  // Reset when overlay is fully dismissed and a new load cycle starts
  useEffect(() => {
    if (!shouldLoad && globeAnimDone) {
      // Both done — allow reset for next load cycle after a tick
      const t = setTimeout(() => setWasLoading(false), 100)
      return () => clearTimeout(t)
    }
  }, [shouldLoad, globeAnimDone])

  const handleGlobeComplete = useCallback(() => {
    setGlobeAnimDone(true)
  }, [])

  // Show overlay until BOTH loading is done AND globe animation has finished
  const showOverlay = wasLoading && !(globeAnimDone && !shouldLoad)

  if (!isAuthenticated) {
    if (isLoading) {
      return (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'var(--bg-primary)', zIndex: 9999 }}>
          <NetworkGlobeLoader visible={true} onComplete={handleGlobeComplete} />
        </div>
      )
    }
    return <Navigate to="/login" state={{ from: location }} replace />
  }

  // Show welcome screen BEFORE anything else (before globe loader)
  if (!fullscreenDismissed) {
    return (
      <div style={{ position: 'fixed', inset: 0, zIndex: 10001 }}>
        <WelcomePage onEnterFullscreen={handleEnterFullscreen} onSkip={handleSkipFullscreen} />
      </div>
    )
  }

  return (
    <>
      {children}
      {showOverlay && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'var(--bg-primary)', zIndex: 9999 }}>
          <NetworkGlobeLoader visible={true} onComplete={handleGlobeComplete} />
        </div>
      )}
    </>
  )
}

function App() {
  useEffect(() => {
    const ensurePositionNode = () => {
      let node = document.querySelector('[data-select-position-global="true"]')
      if (!node) {
        node = document.createElement('div')
        node.setAttribute('data-select-position', JSON.stringify({ top: 0, left: 0, width: 0 }))
        node.setAttribute('data-select-position-global', 'true')
        node.style.display = 'none'
        document.body.prepend(node)
      }
      return node as HTMLDivElement
    }

    const updatePositionForTrigger = (trigger: HTMLElement) => {
      const rect = trigger.getBoundingClientRect()
      const position = { top: rect.bottom + 4, left: rect.left, width: rect.width }
      const node = ensurePositionNode()
      node.setAttribute('data-select-position', JSON.stringify(position))
    }

    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null
      const trigger = target?.closest('button[role="combobox"]') as HTMLElement | null
      if (trigger) {
        updatePositionForTrigger(trigger)
      }
    }

    document.addEventListener('mousedown', handlePointerDown)
    return () => document.removeEventListener('mousedown', handlePointerDown)
  }, [])

  return (
    <AppLoaderProvider>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/test" element={<TestComponent />} />
        <Route
          path="/summarydashboard/*"
          element={
            <ProtectedRoute>
              <SummaryDashboardPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/summarydashboard"
          element={<Navigate to="/summarydashboard/execute/liveview" replace />}
        />
        <Route
          path="/journeys-at-risk"
          element={<Navigate to="/summarydashboard/execute/journeys-at-risk" replace />}
        />
        <Route path="/" element={<Navigate to="/login" replace />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    </AppLoaderProvider>
  )
}

export default App
