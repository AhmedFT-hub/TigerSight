/* ── TigerSight AI Analysis Overlay ──
 * Redesigned for instant scannability:
 * - Risk badge + key metrics strip at top
 * - Bold overview headline
 * - Color-coded findings with severity
 * - 3-column bottom: Diagnosis | What's Next | Actions
 */

import { useState, useEffect, useCallback, useRef } from 'react'
import type { JourneyTrackingDetails, JourneyAlert } from '../../data/liveVehicleService'
import type { TripIntelligence } from '../../data/ai/types'
import { generateTripIntelligence } from '../../data/ai/tripSummaryService'

/* ── helpers ── */

function bold(text: string): JSX.Element[] {
  const parts: JSX.Element[] = []
  const rx = /\*\*(.+?)\*\*/g
  let last = 0, m: RegExpExecArray | null, k = 0
  while ((m = rx.exec(text)) !== null) {
    if (m.index > last) parts.push(<span key={k++}>{text.slice(last, m.index)}</span>)
    parts.push(<strong key={k++} style={{ color: '#fff', fontWeight: 700 }}>{m[1]}</strong>)
    last = rx.lastIndex
  }
  if (last < text.length) parts.push(<span key={k++}>{text.slice(last)}</span>)
  return parts
}

function bullets(text: string, color: string) {
  return text.split('\n').map((l, i) => {
    const t = l.trim()
    if (!t) return null
    const isBullet = /^[-*\d]+[.)]\s/.test(t)
    const clean = isBullet ? t.replace(/^[-*\d]+[.)]\s*/, '') : t
    return (
      <div key={i} style={{ display: 'flex', gap: 'var(--spacing-x2)', alignItems: 'flex-start', marginBottom: 'var(--spacing-x1)' }}>
        {isBullet && <span style={{ color, fontSize: 'var(--font-size-md-rem)', lineHeight: '18px', flexShrink: 0 }}>›</span>}
        <span style={{ fontSize: 'var(--font-size-xs-rem)', color: 'rgba(255,255,255,0.78)', lineHeight: 1.6 }}>{bold(clean)}</span>
      </div>
    )
  }).filter(Boolean)
}

function fmtDelay(mins: number): string {
  if (mins < 60) return `${mins}m`
  const h = Math.floor(mins / 60)
  const m = Math.round(mins % 60)
  return m > 0 ? `${h}h ${m}m` : `${h}h`
}

/* ── risk level from LLM text ── */
function extractRisk(text: string): { level: string; color: string; bg: string; border: string } {
  const upper = text.toUpperCase()
  if (upper.includes('CRITICAL')) return { level: 'CRITICAL', color: '#EF4444', bg: 'rgba(239,68,68,0.12)', border: 'rgba(239,68,68,0.25)' }
  if (upper.includes('HIGH')) return { level: 'HIGH', color: '#F97316', bg: 'rgba(249,115,22,0.12)', border: 'rgba(249,115,22,0.25)' }
  if (upper.includes('MEDIUM')) return { level: 'MEDIUM', color: '#FBBF24', bg: 'rgba(251,191,36,0.12)', border: 'rgba(251,191,36,0.25)' }
  return { level: 'LOW', color: '#34D399', bg: 'rgba(52,211,153,0.12)', border: 'rgba(52,211,153,0.25)' }
}

/* ── types ── */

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
  if (phase !== 'revealing' && phase !== 'complete') return null

  /* ── derived data ── */
  const activeAlerts = alerts.filter(a => a.alert_status === 'IN_PROGRESS').length
  const distPct = tracking ? Math.round((tracking.distanceCovered / Math.max(tracking.totalDistance, 1)) * 100) : 0
  const distKm = tracking ? Math.round(tracking.distanceCovered) : 0
  const totalKm = tracking ? Math.round(tracking.totalDistance) : 0
  const delayMins = tracking?.delayMinutes ?? 0
  const drops = tracking ? `${tracking.dropsCompleted}/${tracking.totalDrops}` : '—'
  const signal = tracking?.trackingStrength ?? null
  const risk = intelligence?.risk ? extractRisk(intelligence.risk) : { level: 'LOW', color: '#34D399', bg: 'rgba(52,211,153,0.12)', border: 'rgba(52,211,153,0.25)' }

  const findings = intelligence?.findings
    ? intelligence.findings.split('\n').map(l => l.trim()).filter(l => l.length > 0)
    : []

  /* ── risk text without the repeated "RISK LEVEL: X" line ── */
  const riskBody = intelligence?.risk
    ? intelligence.risk.split('\n').filter(l => !/^RISK\s*LEVEL/i.test(l.trim())).join('\n').trim()
    : ''

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 9999,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      opacity: closing ? 0 : 1,
      transform: closing ? 'scale(0.97)' : 'scale(1)',
      transition: 'opacity 0.4s ease, transform 0.4s ease',
    }}>
      {/* backdrop */}
      <div style={{
        position: 'absolute', inset: 0,
        background: 'radial-gradient(ellipse at center, rgba(0,0,0,0.55) 0%, rgba(0,0,0,0.78) 100%)',
        backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)',
        animation: 'tsa-in 0.5s ease-out',
      }} onClick={handleClose} />

      <style>{`
        @keyframes tsa-in { from { opacity: 0 } to { opacity: 1 } }
        @keyframes tsa-card { 0% { opacity:0; transform: translateY(24px) scale(0.97) } 100% { opacity:1; transform: translateY(0) scale(1) } }
        @keyframes tsa-up { from { opacity:0; transform: translateY(10px) } to { opacity:1; transform: translateY(0) } }
        @keyframes tsa-pop { from { opacity:0; transform: scale(0.85) } to { opacity:1; transform: scale(1) } }
        @keyframes tsa-spin { from { --a: 0deg } to { --a: 360deg } }
        @property --a { syntax: '<angle>'; inherits: false; initial-value: 0deg; }

        .tsa-card {
          position: relative; z-index: 2;
          width: 940px; max-width: calc(100vw - 32px); max-height: calc(100vh - 64px);
          overflow-y: auto; scrollbar-width: none; -ms-overflow-style: none;
          border-radius: 20px;
          background: linear-gradient(170deg, rgba(16,16,24,0.97) 0%, rgba(8,8,14,0.99) 100%);
          box-shadow: 0 0 0 1px rgba(255,255,255,0.05) inset, 0 32px 80px rgba(0,0,0,0.6);
          animation: tsa-card 0.5s cubic-bezier(0.22, 1, 0.36, 1);
        }
        .tsa-card::-webkit-scrollbar { display: none }
        .tsa-card::before {
          content:''; position:absolute; inset:-1px; border-radius:21px; padding:1px; pointer-events:none; z-index:1;
          background: conic-gradient(from var(--a,0deg), transparent 0%, rgba(254,142,17,0.45) 10%, transparent 25%, transparent 75%, rgba(99,102,241,0.25) 85%, transparent 100%);
          mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
          -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
          mask-composite: exclude; -webkit-mask-composite: xor;
          animation: tsa-spin 5s linear infinite;
        }
      `}</style>

      <div className="tsa-card">

        {/* ════════ HEADER: vehicle + close ════════ */}
        <div style={{
          padding: 'var(--spacing-x3) var(--spacing-x5)', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          borderBottom: '1px solid rgba(255,255,255,0.05)',
          animation: 'tsa-up 0.4s ease-out both',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--spacing-x2)' }}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#FE8E11" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 2L2 7l10 5 10-5-10-5z" /><path d="M2 17l10 5 10-5" /><path d="M2 12l10 5 10-5" />
            </svg>
            <div>
              <span style={{ fontSize: 'var(--font-size-sm-rem)', fontWeight: 800, color: '#FE8E11' }}>Trip Intelligence</span>
              <span style={{ fontSize: 'var(--font-size-xs-rem)', color: 'var(--text-tertiary, rgba(255,255,255,0.3))', marginLeft: 'var(--spacing-x2)' }}>
                {tracking?.vehicleNumber} &middot; TigerSight AI
              </span>
            </div>
          </div>
          <button type="button" onClick={handleClose} style={{
            width: 28, height: 28, borderRadius: 'var(--radius-md)', border: '1px solid rgba(255,255,255,0.08)',
            background: 'transparent', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: 'var(--text-tertiary, rgba(255,255,255,0.4))', transition: 'all 0.15s',
          }}
            onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.08)'; e.currentTarget.style.color = '#fff' }}
            onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'rgba(255,255,255,0.4)' }}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {/* ════════ METRICS STRIP ════════ */}
        <div style={{
          padding: 'var(--spacing-x3) var(--spacing-x5)', display: 'flex', gap: 'var(--spacing-x2)', flexWrap: 'wrap', alignItems: 'center',
          borderBottom: '1px solid rgba(255,255,255,0.05)',
          animation: 'tsa-up 0.4s ease-out 0.05s both',
        }}>
          {/* Risk badge — the most important signal */}
          <div style={{
            padding: 'var(--spacing-x1) var(--spacing-x3)', borderRadius: 'var(--radius-md)',
            background: risk.bg, border: `1px solid ${risk.border}`,
            display: 'flex', alignItems: 'center', gap: 'var(--spacing-x1)',
          }}>
            <div style={{ width: 8, height: 8, borderRadius: '50%', background: risk.color, boxShadow: `0 0 8px ${risk.color}60` }} />
            <span style={{ fontSize: 'var(--font-size-xs-rem)', fontWeight: 800, color: risk.color, letterSpacing: '0.06em' }}>{risk.level} RISK</span>
          </div>

          <div style={{ width: 1, height: 24, background: 'rgba(255,255,255,0.06)' }} />

          {/* Stat chips */}
          {delayMins > 0 && (
            <StatChip label="Delay" value={fmtDelay(delayMins)} color="#EF4444" />
          )}
          <StatChip label="Progress" value={`${distPct}%`} sub={`${distKm}/${totalKm} km`} color="#60A5FA" />
          <StatChip label="Drops" value={drops} color="#A78BFA" />
          {activeAlerts > 0 && (
            <StatChip label="Alerts" value={String(activeAlerts)} color="#F87171" />
          )}
          {signal != null && (
            <StatChip label="Signal" value={`${signal}%`} color={signal >= 70 ? '#34D399' : signal >= 40 ? '#FBBF24' : '#EF4444'} />
          )}
        </div>

        {/* ════════ CONTENT ════════ */}
        <div style={{ padding: 'var(--spacing-x4) var(--spacing-x5) var(--spacing-x5)' }}>
          {error && (
            <div style={{ padding: 'var(--spacing-x3)', borderRadius: 'var(--radius-md)', background: 'rgba(239,68,68,0.06)', border: '1px solid rgba(239,68,68,0.1)', color: '#F87171', fontSize: 'var(--font-size-sm-rem)', textAlign: 'center' }}>
              {error}
            </div>
          )}

          {intelligence && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-x3)' }}>

              {/* ── OVERVIEW: the headline ── */}
              <div style={{ animation: 'tsa-up 0.4s ease-out 0.1s both' }}>
                <p style={{
                  fontSize: 'var(--font-size-sm-rem)', color: 'var(--text-primary)', lineHeight: 1.7, margin: 0,
                  borderLeft: '3px solid #FE8E11', paddingLeft: 'var(--spacing-x3)',
                }}>
                  {bold(intelligence.overview)}
                </p>
              </div>

              {/* ── KEY FINDINGS: severity-colored cards ── */}
              {findings.length > 0 && (
                <div style={{ animation: 'tsa-up 0.4s ease-out 0.15s both' }}>
                  <Label text="Key Findings" color="#FBBF24" />
                  <div style={{ display: 'grid', gridTemplateColumns: findings.length > 3 ? '1fr 1fr' : '1fr', gap: 'var(--spacing-x1)' }}>
                    {findings.map((item, i) => {
                      const crit = item.startsWith('\u{1F534}')
                      const warn = item.startsWith('\u{1F7E1}')
                      const ok = item.startsWith('\u{1F7E2}')
                      const accent = crit ? '#EF4444' : warn ? '#FBBF24' : ok ? '#34D399' : '#60A5FA'
                      const bg = crit ? 'rgba(239,68,68,0.06)' : warn ? 'rgba(251,191,36,0.05)' : ok ? 'rgba(52,211,153,0.05)' : 'rgba(96,165,250,0.05)'
                      return (
                        <div key={i} style={{
                          padding: 'var(--spacing-x2) var(--spacing-x3)', borderRadius: 'var(--radius-md)',
                          background: bg,
                          borderLeft: `3px solid ${accent}`,
                          animation: `tsa-up 0.3s ease-out ${0.18 + i * 0.04}s both`,
                        }}>
                          <span style={{ fontSize: 'var(--font-size-xs-rem)', color: 'var(--text-primary)', lineHeight: 1.6 }}>
                            {bold(item)}
                          </span>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* ── BOTTOM 3-COLUMN: Diagnosis | What's Next | Actions ── */}
              <div style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr 1fr',
                gap: 'var(--spacing-x2)',
                animation: 'tsa-up 0.4s ease-out 0.28s both',
              }}>
                {/* Diagnosis */}
                <div style={{
                  padding: 'var(--spacing-x3) var(--spacing-x4)', borderRadius: 'var(--radius-lg)',
                  background: 'linear-gradient(160deg, rgba(248,113,113,0.06) 0%, rgba(248,113,113,0.02) 100%)',
                  border: '1px solid rgba(248,113,113,0.08)',
                }}>
                  <Label text="What's Happening" color="#F87171" />
                  {intelligence.diagnosis ? (
                    <div style={{ fontSize: 'var(--font-size-xs-rem)', color: 'var(--text-secondary)', lineHeight: 1.65 }}>
                      {bullets(intelligence.diagnosis, '#F87171')}
                    </div>
                  ) : <EmptyNote />}
                  {/* Risk note inline */}
                  {riskBody && (
                    <div style={{
                      marginTop: 'var(--spacing-x2)', padding: 'var(--spacing-x2) var(--spacing-x2)', borderRadius: 'var(--radius-md)',
                      background: risk.bg, border: `1px solid ${risk.border}`,
                    }}>
                      <span style={{ fontSize: 'var(--font-size-xs-rem)', color: risk.color, fontWeight: 700 }}>Risk: </span>
                      <span style={{ fontSize: 'var(--font-size-xs-rem)', color: 'rgba(255,255,255,0.7)', lineHeight: 1.5 }}>
                        {bold(riskBody.split('\n')[0])}
                      </span>
                    </div>
                  )}
                </div>

                {/* What's Next */}
                <div style={{
                  padding: 'var(--spacing-x3) var(--spacing-x4)', borderRadius: 'var(--radius-lg)',
                  background: 'linear-gradient(160deg, rgba(129,140,248,0.06) 0%, rgba(129,140,248,0.02) 100%)',
                  border: '1px solid rgba(129,140,248,0.08)',
                }}>
                  <Label text="What's Next" color="#818CF8" />
                  {intelligence.nextMovement ? (
                    <div style={{ fontSize: 'var(--font-size-xs-rem)', color: 'var(--text-secondary)', lineHeight: 1.65 }}>
                      {bullets(intelligence.nextMovement, '#818CF8')}
                    </div>
                  ) : <EmptyNote />}
                </div>

                {/* Actions */}
                <div style={{
                  padding: 'var(--spacing-x3) var(--spacing-x4)', borderRadius: 'var(--radius-lg)',
                  background: 'linear-gradient(160deg, rgba(52,211,153,0.06) 0%, rgba(52,211,153,0.02) 100%)',
                  border: '1px solid rgba(52,211,153,0.08)',
                }}>
                  <Label text="Actions Required" color="#34D399" />
                  {intelligence.recommendation ? (
                    <div style={{ fontSize: 'var(--font-size-xs-rem)', color: 'var(--text-secondary)', lineHeight: 1.65 }}>
                      {intelligence.recommendation.split('\n').map((l, i) => {
                        const t = l.trim()
                        if (!t) return null
                        const numMatch = t.match(/^(\d+)[.)]\s*(.*)/)
                        if (numMatch) {
                          return (
                            <div key={i} style={{ display: 'flex', gap: 'var(--spacing-x2)', alignItems: 'flex-start', marginBottom: 'var(--spacing-x1)' }}>
                              <span style={{
                                width: 20, height: 20, borderRadius: 'var(--radius-sm)', flexShrink: 0,
                                background: 'rgba(52,211,153,0.12)', border: '1px solid rgba(52,211,153,0.2)',
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                fontSize: 'var(--font-size-xs-rem)', fontWeight: 800, color: '#34D399',
                              }}>{numMatch[1]}</span>
                              <span style={{ fontSize: 'var(--font-size-xs-rem)', color: 'var(--text-primary)', lineHeight: 1.55 }}>
                                {bold(numMatch[2])}
                              </span>
                            </div>
                          )
                        }
                        return (
                          <div key={i} style={{ marginBottom: 'var(--spacing-x1)' }}>
                            <span style={{ fontSize: 'var(--font-size-xs-rem)', color: 'rgba(255,255,255,0.78)', lineHeight: 1.55 }}>{bold(t)}</span>
                          </div>
                        )
                      }).filter(Boolean)}
                    </div>
                  ) : <EmptyNote />}
                </div>
              </div>

              {/* ── FOOTER ── */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 'var(--spacing-x1)', paddingTop: 2, animation: 'tsa-up 0.4s ease-out 0.36s both' }}>
                <div style={{ width: 20, height: 1, background: 'rgba(254,142,17,0.12)' }} />
                <span style={{ fontSize: 9, color: 'rgba(255,255,255,0.15)', fontWeight: 600, letterSpacing: '0.06em' }}>
                  TIGERSIGHT AI
                </span>
                <div style={{ width: 20, height: 1, background: 'rgba(254,142,17,0.12)' }} />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

/* ── Sub-components ── */

function Label({ text, color }: { text: string; color: string }) {
  return (
    <div style={{
      fontSize: 'var(--font-size-xs-rem)', fontWeight: 800, letterSpacing: '0.07em', textTransform: 'uppercase',
      color, marginBottom: 'var(--spacing-x2)', display: 'flex', alignItems: 'center', gap: 'var(--spacing-x1)',
    }}>
      <div style={{ width: 4, height: 4, borderRadius: 1, background: color, opacity: 0.6 }} />
      {text}
    </div>
  )
}

function StatChip({ label, value, sub, color }: { label: string; value: string; sub?: string; color: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'baseline', gap: 'var(--spacing-x1)', padding: '2px 0' }}>
      <span style={{ fontSize: 'var(--font-size-xs-rem)', color: 'var(--text-tertiary, rgba(255,255,255,0.35))', fontWeight: 600 }}>{label}</span>
      <span style={{ fontSize: 'var(--font-size-sm-rem)', fontWeight: 800, color, fontVariantNumeric: 'tabular-nums' }}>{value}</span>
      {sub && <span style={{ fontSize: 'var(--font-size-xs-rem)', color: 'rgba(255,255,255,0.25)' }}>{sub}</span>}
    </div>
  )
}

function EmptyNote() {
  return <span style={{ fontSize: 'var(--font-size-xs-rem)', color: 'rgba(255,255,255,0.25)', fontStyle: 'italic' }}>No data available</span>
}
