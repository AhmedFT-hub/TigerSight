/* ── TigerSight AI Analysis Overlay ──
 * Premium results card with 21st.dev-inspired effects:
 * animated gradient border, glassmorphism, shimmer sweep, staggered reveals
 */

import { useState, useEffect, useCallback, useRef } from 'react'
import type { JourneyTrackingDetails, JourneyAlert } from '../../data/liveVehicleService'
import type { TripAISummary } from '../../data/ai/types'
import { generateTripSummary } from '../../data/ai/tripSummaryService'

interface Props {
  isOpen: boolean
  onClose: () => void
  tracking: JourneyTrackingDetails | null
  alerts: JourneyAlert[]
}

type Phase = 'entering' | 'scanning' | 'revealing' | 'complete'

const PHASE_TIMING = { entering: 900, scanning: 1800, revealing: 600 }

const RISK_CFG: Record<string, { label: string; color: string; bg: string; glow: string; icon: string }> = {
  LOW:    { label: 'Low Risk',    color: '#34D399', bg: 'rgba(52,211,153,0.10)', glow: '0 0 24px rgba(52,211,153,0.25), 0 0 48px rgba(52,211,153,0.08)', icon: '\u2713' },
  MEDIUM: { label: 'Medium Risk', color: '#FBBF24', bg: 'rgba(251,191,36,0.10)', glow: '0 0 24px rgba(251,191,36,0.25), 0 0 48px rgba(251,191,36,0.08)', icon: '\u26A0' },
  HIGH:   { label: 'High Risk',   color: '#F87171', bg: 'rgba(248,113,113,0.10)', glow: '0 0 24px rgba(248,113,113,0.25), 0 0 48px rgba(248,113,113,0.08)', icon: '\u2716' },
}

export default function TigerSightAnalysisOverlay({ isOpen, onClose, tracking, alerts }: Props) {
  const [phase, setPhase] = useState<Phase>('entering')
  const [summary, setSummary] = useState<TripAISummary | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [closing, setClosing] = useState(false)
  const dataReadyRef = useRef(false)
  const phaseTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined)

  useEffect(() => {
    if (!isOpen || !tracking) return
    dataReadyRef.current = false
    setSummary(null)
    setError(null)
    setPhase('entering')
    setClosing(false)
    generateTripSummary(tracking, alerts)
      .then(r => { setSummary(r.summary); dataReadyRef.current = true })
      .catch(e => { setError(e instanceof Error ? e.message : 'Analysis failed'); dataReadyRef.current = true })
  }, [isOpen, tracking, alerts])

  useEffect(() => {
    if (!isOpen) return
    clearTimeout(phaseTimerRef.current)
    if (phase === 'entering') {
      phaseTimerRef.current = setTimeout(() => setPhase('scanning'), PHASE_TIMING.entering)
    } else if (phase === 'scanning') {
      phaseTimerRef.current = setTimeout(() => {
        if (dataReadyRef.current) {
          setPhase('revealing')
        } else {
          const poll = setInterval(() => {
            if (dataReadyRef.current) { clearInterval(poll); setPhase('revealing') }
          }, 300)
          return () => clearInterval(poll)
        }
      }, PHASE_TIMING.scanning)
    } else if (phase === 'revealing') {
      phaseTimerRef.current = setTimeout(() => setPhase('complete'), PHASE_TIMING.revealing)
    }
    return () => clearTimeout(phaseTimerRef.current)
  }, [phase, isOpen])

  const handleClose = useCallback(() => {
    setClosing(true)
    setTimeout(() => onClose(), 400)
  }, [onClose])

  if (!isOpen) return null
  const showResults = phase === 'revealing' || phase === 'complete'
  if (!showResults) return null

  const risk = summary ? RISK_CFG[summary.riskLevel] || RISK_CFG.MEDIUM : null
  const activeAlerts = alerts.filter(a => a.alert_status === 'IN_PROGRESS').length
  const distPct = tracking ? Math.round((tracking.distanceCovered / Math.max(tracking.totalDistance, 1)) * 100) : 0

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 9999,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      opacity: closing ? 0 : 1,
      transform: closing ? 'scale(0.97)' : 'scale(1)',
      transition: 'opacity 0.4s ease, transform 0.4s ease',
    }}>
      <div style={{
        position: 'absolute', inset: 0,
        background: 'radial-gradient(ellipse at center, rgba(0,0,0,0.55) 0%, rgba(0,0,0,0.78) 100%)',
        backdropFilter: 'blur(8px) saturate(1.2)',
        WebkitBackdropFilter: 'blur(8px) saturate(1.2)',
        animation: 'tsa-backdrop 0.5s ease-out',
      }} onClick={handleClose} />

      <style>{`
        @keyframes tsa-backdrop { from { opacity: 0; } to { opacity: 1; } }

        @keyframes tsa-border-spin {
          from { --tsa-angle: 0deg; }
          to { --tsa-angle: 360deg; }
        }

        @keyframes tsa-card-enter {
          0% { opacity: 0; transform: translateY(32px) scale(0.96); filter: blur(6px); }
          60% { opacity: 1; filter: blur(0); }
          100% { transform: translateY(0) scale(1); }
        }

        @keyframes tsa-shimmer-sweep {
          0% { transform: translateX(-100%) skewX(-12deg); }
          100% { transform: translateX(200%) skewX(-12deg); }
        }

        @keyframes tsa-fade-up {
          from { opacity: 0; transform: translateY(16px); }
          to { opacity: 1; transform: translateY(0); }
        }

        @keyframes tsa-scale-in {
          from { opacity: 0; transform: scale(0.8); }
          to { opacity: 1; transform: scale(1); }
        }

        @keyframes tsa-pulse-ring {
          0% { transform: scale(1); opacity: 0.6; }
          100% { transform: scale(1.8); opacity: 0; }
        }

        @keyframes tsa-glow-pulse {
          0%, 100% { opacity: 0.5; }
          50% { opacity: 1; }
        }

        @keyframes tsa-progress-fill {
          from { width: 0%; }
          to { width: var(--tsa-pct); }
        }

        @keyframes tsa-float {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(-3px); }
        }

        .tsa-card-glass {
          position: relative;
          width: 560px;
          max-width: calc(100vw - 40px);
          max-height: calc(100vh - 80px);
          overflow-y: auto;
          z-index: 2;
          border-radius: 24px;
          background: linear-gradient(165deg, rgba(15,15,22,0.92) 0%, rgba(8,8,14,0.96) 100%);
          box-shadow:
            0 0 0 1px rgba(255,255,255,0.04) inset,
            0 40px 100px rgba(0,0,0,0.6),
            0 0 80px rgba(254,142,17,0.06);
          animation: tsa-card-enter 0.55s cubic-bezier(0.22, 1.0, 0.36, 1);
          backdrop-filter: blur(40px) saturate(1.4);
          -webkit-backdrop-filter: blur(40px) saturate(1.4);
        }

        .tsa-card-glass::before {
          content: '';
          position: absolute;
          inset: -1px;
          border-radius: 25px;
          padding: 1px;
          background: conic-gradient(
            from var(--tsa-angle, 0deg),
            transparent 0%,
            rgba(254,142,17,0.5) 10%,
            rgba(254,142,17,0.08) 20%,
            transparent 30%,
            transparent 70%,
            rgba(129,140,248,0.3) 80%,
            rgba(129,140,248,0.05) 90%,
            transparent 100%
          );
          mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
          -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
          mask-composite: exclude;
          -webkit-mask-composite: xor;
          animation: tsa-border-spin 4s linear infinite;
          pointer-events: none;
          z-index: 1;
        }

        @property --tsa-angle {
          syntax: '<angle>';
          inherits: false;
          initial-value: 0deg;
        }

        .tsa-card-glass::-webkit-scrollbar { width: 4px; }
        .tsa-card-glass::-webkit-scrollbar-track { background: transparent; }
        .tsa-card-glass::-webkit-scrollbar-thumb { background: rgba(254,142,17,0.15); border-radius: 4px; }

        .tsa-shimmer-bar {
          position: absolute;
          top: 0; left: 0; right: 0; height: 100%;
          overflow: hidden;
          pointer-events: none;
          border-radius: 24px;
        }
        .tsa-shimmer-bar::after {
          content: '';
          position: absolute;
          top: 0; left: 0;
          width: 40%;
          height: 100%;
          background: linear-gradient(
            90deg,
            transparent 0%,
            rgba(254,142,17,0.04) 40%,
            rgba(254,142,17,0.08) 50%,
            rgba(254,142,17,0.04) 60%,
            transparent 100%
          );
          animation: tsa-shimmer-sweep 2.5s ease-in-out 0.3s;
          animation-fill-mode: forwards;
        }

        .tsa-metric-card {
          flex: 1;
          padding: 12px 14px;
          border-radius: 14px;
          background: rgba(255,255,255,0.02);
          border: 1px solid rgba(255,255,255,0.04);
          transition: all 0.2s ease;
          position: relative;
          overflow: hidden;
        }
        .tsa-metric-card:hover {
          background: rgba(255,255,255,0.04);
          border-color: rgba(254,142,17,0.12);
          transform: translateY(-1px);
        }

        .tsa-section-card {
          padding: 16px 18px;
          border-radius: 16px;
          border: 1px solid rgba(255,255,255,0.04);
          position: relative;
          overflow: hidden;
          transition: border-color 0.2s;
        }
        .tsa-section-card:hover {
          border-color: rgba(255,255,255,0.08);
        }

        .tsa-issue-chip {
          display: flex;
          gap: 10px;
          align-items: flex-start;
          padding: 11px 14px;
          border-radius: 12px;
          background: rgba(248,113,113,0.03);
          border: 1px solid rgba(248,113,113,0.06);
          transition: all 0.2s;
        }
        .tsa-issue-chip:hover {
          background: rgba(248,113,113,0.06);
          border-color: rgba(248,113,113,0.12);
          transform: translateX(2px);
        }
      `}</style>

      <div className="tsa-card-glass">
        {/* Shimmer sweep on reveal */}
        <div className="tsa-shimmer-bar" />

        {/* ═══ Header ═══ */}
        <div style={{
          padding: '22px 24px 18px',
          borderBottom: '1px solid rgba(255,255,255,0.04)',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          position: 'relative',
          animation: 'tsa-fade-up 0.45s ease-out both',
        }}>
          {/* Gradient glow behind logo */}
          <div style={{
            position: 'absolute', top: -20, left: 10,
            width: 80, height: 80, borderRadius: '50%',
            background: 'radial-gradient(circle, rgba(254,142,17,0.12) 0%, transparent 70%)',
            filter: 'blur(20px)', pointerEvents: 'none',
          }} />

          <div style={{ display: 'flex', alignItems: 'center', gap: 12, position: 'relative' }}>
            {/* Animated logo with pulse ring */}
            <div style={{ position: 'relative', width: 36, height: 36, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <div style={{
                position: 'absolute', inset: -4, borderRadius: '50%',
                border: '1.5px solid rgba(254,142,17,0.2)',
                animation: 'tsa-pulse-ring 2.5s ease-out infinite',
              }} />
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#FE8E11" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ animation: 'tsa-float 3s ease-in-out infinite' }}>
                <path d="M12 2L2 7l10 5 10-5-10-5z" />
                <path d="M2 17l10 5 10-5" />
                <path d="M2 12l10 5 10-5" />
              </svg>
            </div>
            <div>
              <div style={{
                fontSize: 16, fontWeight: 800,
                background: 'linear-gradient(135deg, #FE8E11 0%, #FDB95B 50%, #FE8E11 100%)',
                WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent',
                backgroundClip: 'text',
                letterSpacing: '-0.01em',
              }}>
                TigerSight AI
              </div>
              <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.30)', marginTop: 2, letterSpacing: '0.02em' }}>
                {tracking?.vehicleNumber || 'Vehicle'} &middot; Trip Intelligence
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {risk && (
              <div style={{
                display: 'flex', alignItems: 'center', gap: 6,
                fontSize: 11, fontWeight: 700, padding: '5px 14px', borderRadius: 20,
                background: risk.bg, color: risk.color,
                border: `1px solid ${risk.color}18`,
                boxShadow: risk.glow,
                animation: 'tsa-scale-in 0.4s ease-out 0.2s both, tsa-glow-pulse 3s ease-in-out infinite 0.6s',
              }}>
                <span style={{ fontSize: 12 }}>{risk.icon}</span>
                {risk.label}
              </div>
            )}
            <button type="button" onClick={handleClose} style={{
              width: 34, height: 34, borderRadius: 12,
              border: '1px solid rgba(255,255,255,0.06)',
              background: 'rgba(255,255,255,0.03)',
              cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: 'rgba(255,255,255,0.35)', transition: 'all 0.2s',
            }}
              onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.08)'; e.currentTarget.style.color = 'rgba(255,255,255,0.6)'; e.currentTarget.style.borderColor = 'rgba(255,255,255,0.12)' }}
              onMouseLeave={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.03)'; e.currentTarget.style.color = 'rgba(255,255,255,0.35)'; e.currentTarget.style.borderColor = 'rgba(255,255,255,0.06)' }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>
        </div>

        {/* ═══ Metrics Row ═══ */}
        {tracking && (
          <div style={{
            display: 'flex', gap: 8, padding: '16px 24px 0',
            animation: 'tsa-fade-up 0.45s ease-out 0.08s both',
          }}>
            {/* Distance */}
            <div className="tsa-metric-card">
              <div style={{ fontSize: 9, fontWeight: 700, color: 'rgba(255,255,255,0.25)', letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 6 }}>
                Distance
              </div>
              <div style={{ fontSize: 18, fontWeight: 800, color: '#E2E8F0', letterSpacing: '-0.02em', lineHeight: 1 }}>
                {Math.round(tracking.distanceCovered)}
                <span style={{ fontSize: 11, fontWeight: 500, color: 'rgba(255,255,255,0.3)', marginLeft: 2 }}>
                  / {Math.round(tracking.totalDistance)} km
                </span>
              </div>
              <div style={{ marginTop: 8, height: 3, borderRadius: 2, background: 'rgba(255,255,255,0.04)', overflow: 'hidden' }}>
                <div style={{
                  height: '100%', borderRadius: 2,
                  background: 'linear-gradient(90deg, #3B82F6, #60A5FA)',
                  width: `${distPct}%`,
                  '--tsa-pct': `${distPct}%`,
                  animation: 'tsa-progress-fill 1s ease-out 0.4s both',
                } as any} />
              </div>
            </div>

            {/* Alerts */}
            <div className="tsa-metric-card">
              <div style={{ fontSize: 9, fontWeight: 700, color: 'rgba(255,255,255,0.25)', letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 6 }}>
                Active Alerts
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}>
                <span style={{
                  fontSize: 18, fontWeight: 800, letterSpacing: '-0.02em', lineHeight: 1,
                  color: activeAlerts > 0 ? '#F87171' : '#34D399',
                }}>
                  {activeAlerts}
                </span>
                <span style={{ fontSize: 11, fontWeight: 500, color: 'rgba(255,255,255,0.3)' }}>
                  / {alerts.length}
                </span>
              </div>
              {activeAlerts > 0 && (
                <div style={{ marginTop: 6, display: 'flex', gap: 4 }}>
                  {alerts.filter(a => a.alert_status === 'IN_PROGRESS').slice(0, 3).map((a, i) => (
                    <span key={i} style={{
                      fontSize: 8, fontWeight: 600, padding: '2px 6px', borderRadius: 4,
                      background: 'rgba(248,113,113,0.08)', color: 'rgba(248,113,113,0.7)',
                      border: '1px solid rgba(248,113,113,0.06)',
                      whiteSpace: 'nowrap',
                    }}>
                      {a.alert_name === 'long_stoppage' ? 'Stoppage' : a.alert_name === 'route_deviation' ? 'Deviation' : a.alert_name === 'transit_delay' ? 'Delay' : a.alert_name.replace(/_/g, ' ')}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Drops / Delay */}
            <div className="tsa-metric-card">
              <div style={{ fontSize: 9, fontWeight: 700, color: 'rgba(255,255,255,0.25)', letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 6 }}>
                {tracking.delayMinutes && tracking.delayMinutes > 0 ? 'Delay' : 'Drops'}
              </div>
              {tracking.delayMinutes && tracking.delayMinutes > 0 ? (
                <div style={{ fontSize: 18, fontWeight: 800, color: '#FBBF24', letterSpacing: '-0.02em', lineHeight: 1 }}>
                  {tracking.delayMinutes >= 60
                    ? `${Math.floor(tracking.delayMinutes / 60)}h ${tracking.delayMinutes % 60}m`
                    : `${tracking.delayMinutes}m`
                  }
                </div>
              ) : (
                <div style={{ fontSize: 18, fontWeight: 800, color: '#E2E8F0', letterSpacing: '-0.02em', lineHeight: 1 }}>
                  {tracking.dropsCompleted}
                  <span style={{ fontSize: 11, fontWeight: 500, color: 'rgba(255,255,255,0.3)', marginLeft: 2 }}>
                    / {tracking.totalDrops}
                  </span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ═══ Content ═══ */}
        <div style={{ padding: '16px 24px 24px' }}>
          {error && (
            <div style={{
              padding: 18, borderRadius: 14,
              background: 'rgba(239,68,68,0.06)', border: '1px solid rgba(239,68,68,0.1)',
              color: '#F87171', fontSize: 13, textAlign: 'center', lineHeight: 1.5,
            }}>
              {error}
            </div>
          )}

          {summary && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {/* ── Trip Summary ── */}
              <div style={{ animation: 'tsa-fade-up 0.45s ease-out 0.12s both' }}>
                <p style={{
                  fontSize: 14, color: 'rgba(255,255,255,0.78)', lineHeight: 1.75, margin: 0,
                  fontWeight: 400, letterSpacing: '0.005em',
                }}>
                  {summary.tripSummary}
                </p>
              </div>

              {/* ── Current Status ── */}
              <div className="tsa-section-card" style={{
                background: 'linear-gradient(135deg, rgba(129,140,248,0.05) 0%, rgba(99,102,241,0.02) 100%)',
                borderColor: 'rgba(129,140,248,0.08)',
                animation: 'tsa-fade-up 0.45s ease-out 0.18s both',
              }}>
                {/* Subtle gradient orb */}
                <div style={{
                  position: 'absolute', top: -20, right: -20, width: 80, height: 80,
                  borderRadius: '50%', background: 'radial-gradient(circle, rgba(129,140,248,0.08), transparent 70%)',
                  filter: 'blur(16px)', pointerEvents: 'none',
                }} />
                <div style={{
                  fontSize: 10, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase',
                  marginBottom: 8, display: 'flex', alignItems: 'center', gap: 8,
                  color: '#818CF8',
                }}>
                  <div style={{
                    width: 7, height: 7, borderRadius: '50%', background: '#818CF8',
                    boxShadow: '0 0 10px rgba(129,140,248,0.6)',
                    animation: 'tsa-glow-pulse 2s ease-in-out infinite',
                  }} />
                  Current Status
                </div>
                <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.72)', lineHeight: 1.65, position: 'relative' }}>
                  {summary.currentStatus}
                </div>
              </div>

              {/* ── Key Issues ── */}
              {summary.keyIssues.length > 0 && (
                <div style={{ animation: 'tsa-fade-up 0.45s ease-out 0.24s both' }}>
                  <div style={{
                    fontSize: 10, fontWeight: 700, color: 'rgba(255,255,255,0.25)',
                    letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 8,
                    display: 'flex', alignItems: 'center', gap: 8,
                  }}>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#F87171" strokeWidth="2.5" strokeLinecap="round">
                      <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
                      <line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" />
                    </svg>
                    Key Issues
                    <span style={{
                      fontSize: 9, fontWeight: 700, padding: '1px 7px', borderRadius: 6,
                      background: 'rgba(248,113,113,0.1)', color: '#F87171',
                      marginLeft: 2,
                    }}>
                      {summary.keyIssues.length}
                    </span>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {summary.keyIssues.map((issue, i) => (
                      <div key={i} className="tsa-issue-chip" style={{
                        animation: `tsa-fade-up 0.35s ease-out ${0.28 + i * 0.06}s both`,
                      }}>
                        <div style={{
                          width: 6, height: 6, borderRadius: '50%',
                          background: 'linear-gradient(135deg, #F87171, #EF4444)',
                          boxShadow: '0 0 6px rgba(248,113,113,0.3)',
                          flexShrink: 0, marginTop: 5,
                        }} />
                        <span style={{ fontSize: 13, color: 'rgba(255,255,255,0.68)', lineHeight: 1.55 }}>
                          {issue}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* ── Next Movement ── */}
              <div className="tsa-section-card" style={{
                background: 'linear-gradient(135deg, rgba(52,211,153,0.04) 0%, rgba(16,185,129,0.01) 100%)',
                borderColor: 'rgba(52,211,153,0.08)',
                animation: 'tsa-fade-up 0.45s ease-out 0.36s both',
              }}>
                <div style={{
                  position: 'absolute', top: -16, right: -16, width: 60, height: 60,
                  borderRadius: '50%', background: 'radial-gradient(circle, rgba(52,211,153,0.06), transparent 70%)',
                  filter: 'blur(14px)', pointerEvents: 'none',
                }} />
                <div style={{
                  fontSize: 10, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase',
                  marginBottom: 8, display: 'flex', alignItems: 'center', gap: 8,
                  color: '#34D399',
                }}>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#34D399" strokeWidth="2.5" strokeLinecap="round">
                    <path d="M5 12h14M12 5l7 7-7 7" />
                  </svg>
                  Next Movement
                </div>
                <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.72)', lineHeight: 1.65, position: 'relative' }}>
                  {summary.nextMovement}
                </div>
              </div>

              {/* ── Footer ── */}
              <div style={{
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                gap: 8, paddingTop: 8,
                animation: 'tsa-fade-up 0.45s ease-out 0.44s both',
              }}>
                <div style={{
                  width: 24, height: 1,
                  background: 'linear-gradient(90deg, transparent, rgba(254,142,17,0.15), transparent)',
                }} />
                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="rgba(254,142,17,0.3)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 2L2 7l10 5 10-5-10-5z" />
                  <path d="M2 17l10 5 10-5" />
                  <path d="M2 12l10 5 10-5" />
                </svg>
                <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.18)', fontWeight: 600, letterSpacing: '0.06em' }}>
                  Powered by TigerSight AI
                </span>
                <div style={{
                  width: 24, height: 1,
                  background: 'linear-gradient(90deg, transparent, rgba(254,142,17,0.15), transparent)',
                }} />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
