import React, { useEffect, useState, useCallback, useRef } from 'react'
import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import SummaryDashboardPage from './modules/summary-dashboard/pages/SummaryDashboardPage'
import JourneysAtRiskPage from './modules/summary-dashboard/pages/JourneysAtRiskPage'
import LoginPage from './modules/summary-dashboard/pages/LoginPage'
import TestComponent from './TestComponent'
import { useAuth } from './modules/summary-dashboard/auth/AuthContext'
import { AppLoaderProvider, useAppLoader } from './AppLoaderContext'
import NetworkGlobeLoader from './modules/summary-dashboard/components/Network/NetworkGlobeLoader'

// ── Welcome Card (21st.dev-inspired) ──────────────────────────────────────

function WelcomeCard({ tsLogoUrl, onFullscreen, onSkip }: { tsLogoUrl: string; onFullscreen: () => void; onSkip: () => void }) {
  const cardRef = useRef<HTMLDivElement>(null)
  const [mouse, setMouse] = useState({ x: 280, y: 300 })

  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    if (!cardRef.current) return
    const r = cardRef.current.getBoundingClientRect()
    setMouse({ x: e.clientX - r.left, y: e.clientY - r.top })
  }, [])

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 10001,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: '#000',
      overflow: 'hidden',
    }}>
      <style>{`
        @keyframes wc-enter { from { opacity:0; transform: translateY(30px) scale(0.96); } to { opacity:1; transform: translateY(0) scale(1); } }
        @keyframes wc-fade-up { from { opacity:0; transform: translateY(12px); } to { opacity:1; transform: translateY(0); } }
        @keyframes wc-aurora { 0% { transform: translate(-30%,-20%) rotate(0deg); } 50% { transform: translate(10%,10%) rotate(180deg); } 100% { transform: translate(-30%,-20%) rotate(360deg); } }
        @keyframes wc-shimmer { 0% { background-position: -200% center; } 100% { background-position: 200% center; } }
        @keyframes wc-border-rotate { 0% { --wc-angle: 0deg; } 100% { --wc-angle: 360deg; } }
        @keyframes wc-pulse-dot { 0%,100% { opacity: 0.3; } 50% { opacity: 1; } }
        @keyframes wc-float { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-6px); } }
      `}</style>

      {/* Aurora background blobs */}
      <div style={{
        position: 'absolute', width: '140%', height: '140%',
        top: '-20%', left: '-20%',
        pointerEvents: 'none',
      }}>
        <div style={{
          position: 'absolute', width: '600px', height: '600px',
          borderRadius: '50%', filter: 'blur(120px)', opacity: 0.07,
          background: 'radial-gradient(circle, #FE8E11 0%, transparent 70%)',
          top: '10%', left: '20%',
          animation: 'wc-aurora 20s ease-in-out infinite',
        }} />
        <div style={{
          position: 'absolute', width: '500px', height: '500px',
          borderRadius: '50%', filter: 'blur(100px)', opacity: 0.05,
          background: 'radial-gradient(circle, #818CF8 0%, transparent 70%)',
          bottom: '10%', right: '15%',
          animation: 'wc-aurora 25s ease-in-out infinite reverse',
        }} />
        <div style={{
          position: 'absolute', width: '400px', height: '400px',
          borderRadius: '50%', filter: 'blur(80px)', opacity: 0.04,
          background: 'radial-gradient(circle, #22D3EE 0%, transparent 70%)',
          top: '50%', left: '60%',
          animation: 'wc-aurora 18s ease-in-out infinite 5s',
        }} />
      </div>

      {/* Noise texture */}
      <div style={{
        position: 'absolute', inset: 0, pointerEvents: 'none', opacity: 0.03,
        backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")`,
        backgroundSize: '128px 128px',
      }} />

      {/* Card with animated border */}
      <div
        ref={cardRef}
        onMouseMove={handleMouseMove}
        style={{
          position: 'relative',
          width: '560px', maxWidth: 'calc(100vw - 40px)',
          animation: 'wc-enter 0.6s cubic-bezier(0.16, 1, 0.3, 1) both',
        }}
      >
        {/* Conic gradient border */}
        <div style={{
          position: 'absolute', inset: -1, borderRadius: 21,
          background: `conic-gradient(from ${(mouse.x * 0.5)}deg at ${mouse.x}px ${mouse.y}px, rgba(254,142,17,0.4), rgba(129,140,248,0.3) 25%, transparent 40%, rgba(34,211,238,0.2) 60%, transparent 75%, rgba(254,142,17,0.4))`,
          opacity: 0.7,
          pointerEvents: 'none',
          transition: 'background 0.1s',
        }} />

        {/* Card body */}
        <div style={{
          position: 'relative',
          borderRadius: 20,
          background: 'rgba(8,8,10,0.95)',
          backdropFilter: 'blur(40px)',
          WebkitBackdropFilter: 'blur(40px)',
          overflow: 'hidden',
          boxShadow: '0 40px 100px rgba(0,0,0,0.6), inset 0 1px 0 rgba(255,255,255,0.04)',
        }}>
          {/* Mouse spotlight */}
          <div style={{
            position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 1,
            background: `radial-gradient(600px circle at ${mouse.x}px ${mouse.y}px, rgba(255,255,255,0.025), transparent 50%)`,
          }} />

          {/* Preview area */}
          <div style={{
            position: 'relative', height: 200,
            background: 'linear-gradient(180deg, rgba(15,15,18,1) 0%, rgba(10,10,12,1) 100%)',
            borderBottom: '1px solid rgba(255,255,255,0.06)',
            overflow: 'hidden',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            {/* Grid pattern */}
            <div style={{
              position: 'absolute', inset: 0, opacity: 0.03,
              backgroundImage: 'linear-gradient(rgba(255,255,255,0.5) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.5) 1px, transparent 1px)',
              backgroundSize: '32px 32px',
              maskImage: 'radial-gradient(ellipse at center, black 30%, transparent 70%)',
              WebkitMaskImage: 'radial-gradient(ellipse at center, black 30%, transparent 70%)',
            }} />

            {/* Central glow */}
            <div style={{
              position: 'absolute', width: 300, height: 200,
              borderRadius: '50%', filter: 'blur(60px)',
              background: 'radial-gradient(circle, rgba(254,142,17,0.1) 0%, rgba(129,140,248,0.06) 50%, transparent 100%)',
            }} />

            {/* Dashboard mockup */}
            <div style={{
              position: 'relative', width: 400, height: 130,
              borderRadius: 12, border: '1px solid rgba(255,255,255,0.07)',
              background: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(12px)',
              padding: '14px 18px', display: 'flex', gap: 14,
              animation: 'wc-float 5s ease-in-out infinite',
              boxShadow: '0 12px 40px rgba(0,0,0,0.4)',
            }}>
              <div style={{ width: 110, display: 'flex', flexDirection: 'column', gap: 7 }}>
                <div style={{ height: 8, width: '75%', borderRadius: 4, background: 'rgba(254,142,17,0.18)' }} />
                <div style={{ height: 5, width: '55%', borderRadius: 3, background: 'rgba(255,255,255,0.05)' }} />
                <div style={{ flex: 1, borderRadius: 6, background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.03)' }} />
                <div style={{ display: 'flex', gap: 3 }}>
                  {['rgba(239,68,68,0.12)', 'rgba(249,115,22,0.12)', 'rgba(59,130,246,0.12)'].map((bg, i) => (
                    <div key={i} style={{ flex: 1, height: 14, borderRadius: 3, background: bg }} />
                  ))}
                </div>
              </div>
              <div style={{
                flex: 1, borderRadius: 8, position: 'relative', overflow: 'hidden',
                background: 'linear-gradient(160deg, rgba(15,23,42,0.3) 0%, rgba(0,0,0,0.2) 100%)',
                border: '1px solid rgba(255,255,255,0.03)',
              }}>
                {[[28,22],[52,38],[38,58],[68,32],[23,48],[58,62],[43,28],[73,52]].map(([x, y], i) => (
                  <div key={i} style={{
                    position: 'absolute', left: `${x}%`, top: `${y}%`,
                    width: 3.5, height: 3.5, borderRadius: '50%',
                    background: i < 2 ? '#EF4444' : i < 4 ? '#F97316' : '#818CF8',
                    boxShadow: `0 0 6px ${i < 2 ? 'rgba(239,68,68,0.4)' : i < 4 ? 'rgba(249,115,22,0.3)' : 'rgba(129,140,248,0.3)'}`,
                    animation: `wc-pulse-dot ${2 + i * 0.3}s ease-in-out infinite ${i * 0.2}s`,
                  }} />
                ))}
                <svg style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}>
                  <path d="M28,48 Q48,18 73,52" fill="none" stroke="rgba(129,140,248,0.2)" strokeWidth="1.5" strokeDasharray="4 3" />
                </svg>
              </div>
            </div>
          </div>

          {/* Content */}
          <div style={{
            position: 'relative', zIndex: 2,
            padding: '30px 40px 34px',
            display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center',
          }}>
            {/* Logo */}
            <img
              src={tsLogoUrl}
              alt="TigerSight"
              style={{ height: 34, marginBottom: 18, animation: 'wc-fade-up 0.5s ease-out 0.2s both' }}
            />

            {/* Heading with shimmer */}
            <div style={{
              fontSize: 22, fontWeight: 700, letterSpacing: '-0.025em', lineHeight: 1.3,
              marginBottom: 12,
              background: 'linear-gradient(90deg, #f4f4f5, rgba(255,255,255,0.6), #f4f4f5, rgba(255,255,255,0.6), #f4f4f5)',
              backgroundSize: '200% auto',
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
              backgroundClip: 'text',
              animation: 'wc-shimmer 4s linear infinite, wc-fade-up 0.5s ease-out 0.3s both',
            }}>
              Welcome to TigerSight
            </div>

            {/* Description */}
            <div style={{
              fontSize: 14, color: '#8b8b94', lineHeight: 1.7, maxWidth: 420, marginBottom: 12,
              animation: 'wc-fade-up 0.5s ease-out 0.4s both',
            }}>
              AI-powered control tower for real-time fleet visibility, exception monitoring, and proactive risk management across your supply chain.
            </div>

            {/* Feature pills */}
            <div style={{
              display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center',
              marginBottom: 24,
              animation: 'wc-fade-up 0.5s ease-out 0.5s both',
            }}>
              {[
                { icon: '📍', label: 'Live Tracking' },
                { icon: '⚠️', label: 'Exception Alerts' },
                { icon: '🤖', label: 'AI Insights' },
                { icon: '📊', label: 'Risk Analytics' },
              ].map((f) => (
                <span key={f.label} style={{
                  display: 'inline-flex', alignItems: 'center', gap: 5,
                  padding: '5px 13px', borderRadius: 20,
                  background: 'rgba(255,255,255,0.03)',
                  border: '1px solid rgba(255,255,255,0.06)',
                  fontSize: 12, fontWeight: 500, color: '#c4c4cc',
                  transition: 'all 0.2s',
                }}>
                  {f.icon} {f.label}
                </span>
              ))}
            </div>

            {/* Fullscreen note */}
            <div style={{
              display: 'flex', alignItems: 'center', gap: 10,
              padding: '10px 16px', borderRadius: 10, width: '100%',
              background: 'rgba(129,140,248,0.04)',
              border: '1px solid rgba(129,140,248,0.1)',
              marginBottom: 22,
              animation: 'wc-fade-up 0.5s ease-out 0.55s both',
            }}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#818CF8" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
                <polyline points="15 3 21 3 21 9" />
                <polyline points="9 21 3 21 3 15" />
                <line x1="21" y1="3" x2="14" y2="10" />
                <line x1="3" y1="21" x2="10" y2="14" />
              </svg>
              <span style={{ fontSize: 12, color: '#818CF8', fontWeight: 500, textAlign: 'left' }}>
                Fullscreen mode recommended for the best experience
              </span>
            </div>

            {/* Buttons */}
            <div style={{
              display: 'flex', gap: 10, width: '100%',
              animation: 'wc-fade-up 0.5s ease-out 0.6s both',
            }}>
              <button
                type="button"
                onClick={onFullscreen}
                style={{
                  flex: 1, padding: '12px 0',
                  borderRadius: 10,
                  border: '1px solid rgba(255,255,255,0.15)',
                  background: 'rgba(255,255,255,0.08)',
                  color: '#FFF',
                  fontSize: 14, fontWeight: 600, cursor: 'pointer',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                  transition: 'all 0.2s',
                  fontFamily: 'var(--font-family-primary, Inter, sans-serif)',
                }}
                onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.13)'; e.currentTarget.style.borderColor = 'rgba(255,255,255,0.25)' }}
                onMouseLeave={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.08)'; e.currentTarget.style.borderColor = 'rgba(255,255,255,0.15)' }}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="15 3 21 3 21 9" />
                  <polyline points="9 21 3 21 3 15" />
                  <line x1="21" y1="3" x2="14" y2="10" />
                  <line x1="3" y1="21" x2="10" y2="14" />
                </svg>
                Enter Fullscreen
              </button>
              <button
                type="button"
                onClick={onSkip}
                style={{
                  flex: 1, padding: '12px 0',
                  borderRadius: 10,
                  border: '1px solid rgba(255,255,255,0.06)',
                  background: 'rgba(255,255,255,0.03)',
                  color: '#6b6b73',
                  fontSize: 14, fontWeight: 500, cursor: 'pointer',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                  transition: 'all 0.2s',
                  fontFamily: 'var(--font-family-primary, Inter, sans-serif)',
                }}
                onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.06)'; e.currentTarget.style.color = '#a1a1aa' }}
                onMouseLeave={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.03)'; e.currentTarget.style.color = '#6b6b73' }}
              >
                Continue Without
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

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
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'var(--background)', zIndex: 9999 }}>
          <NetworkGlobeLoader visible={true} onComplete={handleGlobeComplete} />
        </div>
      )
    }
    return <Navigate to="/login" state={{ from: location }} replace />
  }

  // Show welcome screen BEFORE anything else (before globe loader)
  if (!fullscreenDismissed) {
    const tsLogoUrl = `${import.meta.env.PROD ? 'https://tiger-sight.vercel.app' : ''}/tigersight-logo.svg`
    return <WelcomeCard tsLogoUrl={tsLogoUrl} onFullscreen={handleEnterFullscreen} onSkip={handleSkipFullscreen} />
  }

  return (
    <>
      {children}
      {showOverlay && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'var(--background)', zIndex: 9999 }}>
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
          path="/summarydashboard"
          element={
            <ProtectedRoute>
              <SummaryDashboardPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/journeys-at-risk"
          element={<Navigate to="/summarydashboard?tab=journeys-at-risk" replace />}
        />
        <Route path="/" element={<Navigate to="/login" replace />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    </AppLoaderProvider>
  )
}

export default App
