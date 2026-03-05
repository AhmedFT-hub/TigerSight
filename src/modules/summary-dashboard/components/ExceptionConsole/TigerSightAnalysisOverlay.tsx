/* ── TigerSight AI Analysis Overlay ──
 * Displays AI-generated intelligence report with 6 sections:
 * Overview, Key Findings, Operational Diagnosis, Risk Assessment,
 * Next Expected Movement, Control Tower Recommendation
 */

import { useState, useEffect, useCallback, useRef } from 'react'
import type { JourneyTrackingDetails, JourneyAlert } from '../../data/liveVehicleService'
import type { TripIntelligence } from '../../data/ai/types'
import { generateTripIntelligence } from '../../data/ai/tripSummaryService'

function renderMarkdownLine(text: string): JSX.Element[] {
  const parts: JSX.Element[] = []
  const regex = /\*\*(.+?)\*\*/g
  let lastIdx = 0
  let match: RegExpExecArray | null
  let key = 0
  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIdx) {
      parts.push(<span key={key++}>{text.slice(lastIdx, match.index)}</span>)
    }
    parts.push(<strong key={key++} style={{ color: 'rgba(255,255,255,0.92)', fontWeight: 700 }}>{match[1]}</strong>)
    lastIdx = regex.lastIndex
  }
  if (lastIdx < text.length) {
    parts.push(<span key={key++}>{text.slice(lastIdx)}</span>)
  }
  return parts
}

function renderTextBlock(text: string, accentColor: string) {
  return text.split('\n').map((line, j) => {
    const trimmed = line.trim()
    if (!trimmed) return <div key={j} style={{ height: 4 }} />
    const isBullet = /^[-*\d]+[.)]\s/.test(trimmed)
    return (
      <div key={j} style={{
        paddingLeft: isBullet ? 8 : 0,
        marginBottom: 2,
        display: 'flex', gap: 6, alignItems: isBullet ? 'flex-start' : undefined,
      }}>
        {isBullet && (
          <div style={{
            width: 4, height: 4, borderRadius: '50%', background: `${accentColor}90`,
            flexShrink: 0, marginTop: 7,
          }} />
        )}
        <span>{renderMarkdownLine(isBullet ? trimmed.replace(/^[-*\d]+[.)]\s*/, '') : trimmed)}</span>
      </div>
    )
  })
}

interface Props {
  isOpen: boolean
  onClose: () => void
  tracking: JourneyTrackingDetails | null
  alerts: JourneyAlert[]
}

type Phase = 'entering' | 'scanning' | 'revealing' | 'complete'

const PHASE_TIMING = { entering: 900, scanning: 1800, revealing: 600 }

export default function TigerSightAnalysisOverlay({ isOpen, onClose, tracking, alerts }: Props) {
  const [phase, setPhase] = useState<Phase>('entering')
  const [intelligence, setIntelligence] = useState<TripIntelligence | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [closing, setClosing] = useState(false)
  const dataReadyRef = useRef(false)
  const phaseTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined)

  useEffect(() => {
    if (!isOpen || !tracking) return
    dataReadyRef.current = false
    setIntelligence(null)
    setError(null)
    setPhase('entering')
    setClosing(false)
    generateTripIntelligence(tracking, alerts)
      .then(r => { setIntelligence(r.intelligence); dataReadyRef.current = true })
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

  const activeAlerts = alerts.filter(a => a.alert_status === 'IN_PROGRESS').length
  const distPct = tracking ? Math.round((tracking.distanceCovered / Math.max(tracking.totalDistance, 1)) * 100) : 0

  const findingsBullets = intelligence?.findings
    ? intelligence.findings.split('\n').map(l => l.trim()).filter(l => l.length > 0)
    : []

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
        @keyframes tsa-border-spin { from { --tsa-angle: 0deg; } to { --tsa-angle: 360deg; } }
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
          from { opacity: 0; transform: translateY(12px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes tsa-scale-in { from { opacity: 0; transform: scale(0.8); } to { opacity: 1; transform: scale(1); } }
        @keyframes tsa-pulse-ring { 0% { transform: scale(1); opacity: 0.6; } 100% { transform: scale(1.8); opacity: 0; } }
        @keyframes tsa-float { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-3px); } }

        @property --tsa-angle { syntax: '<angle>'; inherits: false; initial-value: 0deg; }

        .tsa-card-glass {
          position: relative;
          width: 920px;
          max-width: calc(100vw - 40px);
          max-height: calc(100vh - 80px);
          overflow-y: auto;
          scrollbar-width: none;
          -ms-overflow-style: none;
          z-index: 2;
          border-radius: 20px;
          background: linear-gradient(165deg, rgba(15,15,22,0.95) 0%, rgba(8,8,14,0.98) 100%);
          box-shadow: 0 0 0 1px rgba(255,255,255,0.04) inset, 0 40px 100px rgba(0,0,0,0.6), 0 0 80px rgba(254,142,17,0.06);
          animation: tsa-card-enter 0.55s cubic-bezier(0.22, 1.0, 0.36, 1);
          backdrop-filter: blur(40px) saturate(1.4);
          -webkit-backdrop-filter: blur(40px) saturate(1.4);
        }
        .tsa-card-glass::-webkit-scrollbar { display: none; }
        .tsa-card-glass::before {
          content: ''; position: absolute; inset: -1px; border-radius: 21px; padding: 1px;
          background: conic-gradient(from var(--tsa-angle, 0deg), transparent 0%, rgba(254,142,17,0.5) 10%, rgba(254,142,17,0.08) 20%, transparent 30%, transparent 70%, rgba(129,140,248,0.3) 80%, rgba(129,140,248,0.05) 90%, transparent 100%);
          mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
          -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
          mask-composite: exclude; -webkit-mask-composite: xor;
          animation: tsa-border-spin 4s linear infinite; pointer-events: none; z-index: 1;
        }

        .tsa-shimmer-bar { position: absolute; top: 0; left: 0; right: 0; height: 100%; overflow: hidden; pointer-events: none; border-radius: 20px; }
        .tsa-shimmer-bar::after {
          content: ''; position: absolute; top: 0; left: 0; width: 40%; height: 100%;
          background: linear-gradient(90deg, transparent 0%, rgba(254,142,17,0.04) 40%, rgba(254,142,17,0.08) 50%, rgba(254,142,17,0.04) 60%, transparent 100%);
          animation: tsa-shimmer-sweep 2.5s ease-in-out 0.3s forwards;
        }

        .tsa-section {
          padding: 12px 14px; border-radius: 12px;
          border: 1px solid rgba(255,255,255,0.04);
          position: relative; overflow: hidden; transition: border-color 0.2s;
        }
        .tsa-section:hover { border-color: rgba(255,255,255,0.08); }

        .tsa-finding-item {
          padding: 7px 12px; border-radius: 8px;
          border: 1px solid rgba(254,142,17,0.06); transition: all 0.2s;
        }
        .tsa-finding-item:hover { transform: translateX(2px); }
      `}</style>

      <div className="tsa-card-glass">
        <div className="tsa-shimmer-bar" />

        {/* ═══ Header ═══ */}
        <div style={{
          padding: '16px 22px 12px',
          borderBottom: '1px solid rgba(255,255,255,0.04)',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          position: 'relative', animation: 'tsa-fade-up 0.45s ease-out both',
        }}>
          <div style={{ position: 'absolute', top: -20, left: 10, width: 80, height: 80, borderRadius: '50%', background: 'radial-gradient(circle, rgba(254,142,17,0.12) 0%, transparent 70%)', filter: 'blur(20px)', pointerEvents: 'none' }} />
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, position: 'relative' }}>
            <div style={{ position: 'relative', width: 32, height: 32, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <div style={{ position: 'absolute', inset: -4, borderRadius: '50%', border: '1.5px solid rgba(254,142,17,0.2)', animation: 'tsa-pulse-ring 2.5s ease-out infinite' }} />
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#FE8E11" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ animation: 'tsa-float 3s ease-in-out infinite' }}>
                <path d="M12 2L2 7l10 5 10-5-10-5z" /><path d="M2 17l10 5 10-5" /><path d="M2 12l10 5 10-5" />
              </svg>
            </div>
            <div>
              <div style={{ fontSize: 15, fontWeight: 800, background: 'linear-gradient(135deg, #FE8E11 0%, #FDB95B 50%, #FE8E11 100%)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent', backgroundClip: 'text', letterSpacing: '-0.01em' }}>
                Trip Intelligence
              </div>
              <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.30)', marginTop: 1, letterSpacing: '0.02em' }}>
                {tracking?.vehicleNumber || 'Vehicle'} &middot; TigerSight AI
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={{ fontSize: 10, fontWeight: 700, padding: '3px 10px', borderRadius: 16, background: 'rgba(59,130,246,0.08)', color: '#60A5FA', border: '1px solid rgba(59,130,246,0.12)' }}>
              {distPct}%
            </div>
            {activeAlerts > 0 && (
              <div style={{ fontSize: 10, fontWeight: 700, padding: '3px 10px', borderRadius: 16, background: 'rgba(248,113,113,0.08)', color: '#F87171', border: '1px solid rgba(248,113,113,0.12)', animation: 'tsa-scale-in 0.4s ease-out 0.2s both' }}>
                {activeAlerts} alert{activeAlerts > 1 ? 's' : ''}
              </div>
            )}
            <button type="button" onClick={handleClose} style={{
              width: 30, height: 30, borderRadius: 8, border: '1px solid rgba(255,255,255,0.06)',
              background: 'rgba(255,255,255,0.03)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: 'rgba(255,255,255,0.35)', transition: 'all 0.2s',
            }}
              onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.08)'; e.currentTarget.style.color = 'rgba(255,255,255,0.6)' }}
              onMouseLeave={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.03)'; e.currentTarget.style.color = 'rgba(255,255,255,0.35)' }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>
        </div>

        {/* ═══ Content ═══ */}
        <div style={{ padding: '12px 22px 20px' }}>
          {error && (
            <div style={{ padding: 16, borderRadius: 12, background: 'rgba(239,68,68,0.06)', border: '1px solid rgba(239,68,68,0.1)', color: '#F87171', fontSize: 13, textAlign: 'center', lineHeight: 1.5 }}>
              {error}
            </div>
          )}

          {intelligence && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>

              {/* ── 1. Overview ── */}
              <div style={{ animation: 'tsa-fade-up 0.45s ease-out 0.06s both' }}>
                <SectionHeader icon="info" color="#FE8E11" label="Overview" />
                <p style={{ fontSize: 13, color: 'rgba(255,255,255,0.82)', lineHeight: 1.7, margin: 0 }}>
                  {renderMarkdownLine(intelligence.overview)}
                </p>
              </div>

              <Divider />

              {/* ── 2. Key Findings ── */}
              {findingsBullets.length > 0 && (
                <>
                  <div style={{ animation: 'tsa-fade-up 0.45s ease-out 0.12s both' }}>
                    <SectionHeader icon="alert" color="#FBBF24" label="Key Findings" badge={findingsBullets.length} />
                    <div style={{ display: 'grid', gridTemplateColumns: findingsBullets.length > 2 ? '1fr 1fr' : '1fr', gap: 5 }}>
                      {findingsBullets.map((item, i) => {
                        const isCritical = item.startsWith('\u{1F534}')
                        const isWarning = item.startsWith('\u{1F7E1}')
                        const bg = isCritical ? 'rgba(248,113,113,0.04)' : isWarning ? 'rgba(251,191,36,0.04)' : 'rgba(52,211,153,0.04)'
                        const border = isCritical ? 'rgba(248,113,113,0.10)' : isWarning ? 'rgba(251,191,36,0.10)' : 'rgba(52,211,153,0.10)'
                        return (
                          <div key={i} className="tsa-finding-item" style={{
                            animation: `tsa-fade-up 0.3s ease-out ${0.16 + i * 0.04}s both`,
                            background: bg, borderColor: border,
                          }}>
                            <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.78)', lineHeight: 1.55 }}>
                              {renderMarkdownLine(item)}
                            </span>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                  <Divider />
                </>
              )}

              {/* ── 3 & 4: Diagnosis + Risk in 2-column grid ── */}
              {(intelligence.diagnosis || intelligence.risk) && (
                <div style={{
                  display: 'grid',
                  gridTemplateColumns: intelligence.diagnosis && intelligence.risk ? '1fr 1fr' : '1fr',
                  gap: 10,
                  animation: 'tsa-fade-up 0.45s ease-out 0.22s both',
                }}>
                  {intelligence.diagnosis && (
                    <div className="tsa-section" style={{ background: 'linear-gradient(135deg, rgba(248,113,113,0.04) 0%, rgba(239,68,68,0.01) 100%)', borderColor: 'rgba(248,113,113,0.08)' }}>
                      <SectionHeader icon="diagnosis" color="#F87171" label="Operational Diagnosis" />
                      <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', lineHeight: 1.65 }}>
                        {renderTextBlock(intelligence.diagnosis, '#F87171')}
                      </div>
                    </div>
                  )}
                  {intelligence.risk && (
                    <div className="tsa-section" style={{ background: 'linear-gradient(135deg, rgba(249,115,22,0.04) 0%, rgba(249,115,22,0.01) 100%)', borderColor: 'rgba(249,115,22,0.08)' }}>
                      <SectionHeader icon="risk" color="#F97316" label="Risk Assessment" />
                      <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', lineHeight: 1.65 }}>
                        {renderTextBlock(intelligence.risk, '#F97316')}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* ── 5 & 6: Next Movement + Recommendation in 2-column grid ── */}
              {(intelligence.nextMovement || intelligence.recommendation) && (
                <div style={{
                  display: 'grid',
                  gridTemplateColumns: intelligence.nextMovement && intelligence.recommendation ? '1fr 1fr' : '1fr',
                  gap: 10,
                  animation: 'tsa-fade-up 0.45s ease-out 0.30s both',
                }}>
                  {intelligence.nextMovement && (
                    <div className="tsa-section" style={{ background: 'linear-gradient(135deg, rgba(129,140,248,0.04) 0%, rgba(99,102,241,0.01) 100%)', borderColor: 'rgba(129,140,248,0.08)' }}>
                      <SectionHeader icon="next" color="#818CF8" label="Next Expected Movement" />
                      <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', lineHeight: 1.65 }}>
                        {renderTextBlock(intelligence.nextMovement, '#818CF8')}
                      </div>
                    </div>
                  )}
                  {intelligence.recommendation && (
                    <div className="tsa-section" style={{ background: 'linear-gradient(135deg, rgba(52,211,153,0.04) 0%, rgba(16,185,129,0.01) 100%)', borderColor: 'rgba(52,211,153,0.08)' }}>
                      <SectionHeader icon="rec" color="#34D399" label="Control Tower Recommendation" />
                      <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', lineHeight: 1.65 }}>
                        {renderTextBlock(intelligence.recommendation, '#34D399')}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* ── Footer ── */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, paddingTop: 4, animation: 'tsa-fade-up 0.45s ease-out 0.38s both' }}>
                <div style={{ width: 24, height: 1, background: 'linear-gradient(90deg, transparent, rgba(254,142,17,0.15), transparent)' }} />
                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="rgba(254,142,17,0.3)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 2L2 7l10 5 10-5-10-5z" /><path d="M2 17l10 5 10-5" /><path d="M2 12l10 5 10-5" />
                </svg>
                <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.18)', fontWeight: 600, letterSpacing: '0.06em' }}>
                  Powered by TigerSight AI
                </span>
                <div style={{ width: 24, height: 1, background: 'linear-gradient(90deg, transparent, rgba(254,142,17,0.15), transparent)' }} />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

/* ── Sub-components ── */

function Divider() {
  return <div style={{ height: 1, background: 'rgba(255,255,255,0.04)' }} />
}

const SECTION_ICONS: Record<string, (color: string) => JSX.Element> = {
  info: (c) => <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10" /><path d="M12 16v-4M12 8h.01" /></svg>,
  alert: (c) => <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2" strokeLinecap="round"><path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" /><line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" /></svg>,
  diagnosis: (c) => <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 12h-4l-3 9L9 3l-3 9H2" /></svg>,
  risk: (c) => <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></svg>,
  next: (c) => <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2" strokeLinecap="round"><path d="M5 12h14M12 5l7 7-7 7" /></svg>,
  rec: (c) => <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 11 12 14 22 4" /><path d="M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11" /></svg>,
}

function SectionHeader({ icon, color, label, badge }: { icon: string; color: string; label: string; badge?: number }) {
  const renderIcon = SECTION_ICONS[icon]
  return (
    <div style={{
      fontSize: 9, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase',
      marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6, color,
    }}>
      {renderIcon ? renderIcon(color) : null}
      {label}
      {badge != null && (
        <span style={{ fontSize: 9, fontWeight: 700, padding: '1px 6px', borderRadius: 6, background: `${color}18`, color, marginLeft: 2 }}>
          {badge}
        </span>
      )}
    </div>
  )
}
