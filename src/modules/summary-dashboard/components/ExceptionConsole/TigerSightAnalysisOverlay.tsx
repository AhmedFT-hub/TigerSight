/* ── TigerSight AI Analysis Overlay ──
 * Redesigned for instant scannability:
 * - Risk badge + key metrics strip at top
 * - Bold overview headline
 * - Color-coded findings with severity
 * - 3-column bottom: Diagnosis | What's Next | Actions
 */

import { useState, useEffect, useCallback, useRef } from 'react'
import type { ReactNode } from 'react'
import { Badge, Button, Card, Typography } from 'ft-design-system'
import type { JourneyTrackingDetails, JourneyAlert } from '../../data/liveVehicleService'
import type { TripIntelligence } from '../../data/ai/types'
import { generateTripIntelligence } from '../../data/ai/tripSummaryService'

const C = {
  text: 'var(--primary)',
  textMuted: 'var(--secondary)',
  textDim: 'var(--tertiary)',
  borderSoft: 'color-mix(in srgb, var(--border-primary) 60%, transparent)',
  accent: 'var(--warning)',
  accentSoft: 'color-mix(in srgb, var(--warning-light) 72%, transparent)',
  critical: 'var(--critical)',
  criticalSoft: 'color-mix(in srgb, var(--critical-light) 72%, transparent)',
  info: 'var(--neutral)',
  infoSoft: 'color-mix(in srgb, var(--neutral-light) 72%, transparent)',
  success: 'var(--positive)',
  successSoft: 'color-mix(in srgb, var(--positive-light) 72%, transparent)',
  bgCritical: 'color-mix(in srgb, var(--critical-light) 18%, transparent)',
  bgWarning: 'color-mix(in srgb, var(--warning-light) 18%, transparent)',
  bgInfo: 'color-mix(in srgb, var(--neutral-light) 18%, transparent)',
  bgSuccess: 'color-mix(in srgb, var(--positive-light) 18%, transparent)',
} as const

/* ── helpers ── */

function bold(text: string): ReactNode[] {
  const parts: ReactNode[] = []
  const rx = /\*\*(.+?)\*\*/g
  let last = 0, m: RegExpExecArray | null, k = 0
  while ((m = rx.exec(text)) !== null) {
    if (m.index > last) parts.push(<span key={k++}>{text.slice(last, m.index)}</span>)
    parts.push(<strong key={k++} style={{ color: C.text, fontWeight: 700 }}>{m[1]}</strong>)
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
        <span style={{ fontSize: 'var(--font-size-xs-rem)', color: C.textMuted, lineHeight: 1.6 }}>{bold(clean)}</span>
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
  if (upper.includes('CRITICAL')) return { level: 'CRITICAL', color: C.critical, bg: C.bgCritical, border: C.criticalSoft }
  if (upper.includes('HIGH')) return { level: 'HIGH', color: C.accent, bg: C.bgWarning, border: C.accentSoft }
  if (upper.includes('MEDIUM')) return { level: 'MEDIUM', color: C.accent, bg: C.bgWarning, border: C.accentSoft }
  return { level: 'LOW', color: C.success, bg: C.bgSuccess, border: C.successSoft }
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
  const risk = intelligence?.risk ? extractRisk(intelligence.risk) : { level: 'LOW', color: C.success, bg: C.bgSuccess, border: C.successSoft }
  const riskVariant = risk.level === 'CRITICAL' ? 'danger' : risk.level === 'LOW' ? 'success' : 'neutral'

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
          background: linear-gradient(170deg, color-mix(in srgb, var(--bg-primary) 96%, black) 0%, color-mix(in srgb, var(--bg-primary) 99%, black) 100%);
          box-shadow: 0 0 0 1px color-mix(in srgb, var(--border-primary) 30%, transparent) inset, 0 32px 80px color-mix(in srgb, var(--bg-primary) 55%, transparent);
          animation: tsa-card 0.5s cubic-bezier(0.22, 1, 0.36, 1);
        }
        .tsa-card::-webkit-scrollbar { display: none }
        .tsa-card::before {
          content:''; position:absolute; inset:-1px; border-radius:21px; padding:1px; pointer-events:none; z-index:1;
          background: conic-gradient(from var(--a,0deg), transparent 0%, color-mix(in srgb, var(--warning) 45%, transparent) 10%, transparent 25%, transparent 75%, color-mix(in srgb, var(--neutral) 25%, transparent) 85%, transparent 100%);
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
          borderBottom: `1px solid ${C.borderSoft}`,
          animation: 'tsa-up 0.4s ease-out both',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--spacing-x2)' }}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={C.accent} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 2L2 7l10 5 10-5-10-5z" /><path d="M2 17l10 5 10-5" /><path d="M2 12l10 5 10-5" />
            </svg>
            <div>
              <Typography variant="body-primary-semibold" style={{ fontWeight: 800, color: C.accent, display: 'inline-block' }}>
                Trip Intelligence
              </Typography>
              <Typography variant="body-secondary-regular" style={{ color: C.textDim, marginLeft: 'var(--spacing-x2)', display: 'inline-block' }}>
                {tracking?.vehicleNumber} &middot; TigerSight AI
              </Typography>
            </div>
          </div>
          <Button variant="secondary" size="sm" onClick={handleClose} style={{ minWidth: 32, width: 32, height: 32, padding: 0 }}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </Button>
        </div>

        {/* ════════ METRICS STRIP ════════ */}
        <div style={{
          padding: 'var(--spacing-x3) var(--spacing-x5)', display: 'flex', gap: 'var(--spacing-x2)', flexWrap: 'wrap', alignItems: 'center',
          borderBottom: `1px solid ${C.borderSoft}`,
          animation: 'tsa-up 0.4s ease-out 0.05s both',
        }}>
          {/* Risk badge — the most important signal */}
          <div style={{
            padding: 'var(--spacing-x1) var(--spacing-x2)',
            borderRadius: 'var(--radius-md)',
            background: risk.bg,
            border: `1px solid ${risk.border}`,
            display: 'flex', alignItems: 'center', gap: 'var(--spacing-x1)',
          }}>
            <div style={{ width: 8, height: 8, borderRadius: '50%', background: risk.color, boxShadow: `0 0 8px ${risk.color}60` }} />
            <Badge variant={riskVariant as any} size="sm">
              {risk.level} RISK
            </Badge>
          </div>

          <div style={{ width: 1, height: 24, background: C.borderSoft }} />

          {/* Stat chips */}
          {delayMins > 0 && (
            <StatChip label="Delay" value={fmtDelay(delayMins)} color={C.critical} />
          )}
          <StatChip label="Progress" value={`${distPct}%`} sub={`${distKm}/${totalKm} km`} color={C.info} />
          <StatChip label="Drops" value={drops} color={C.info} />
          {activeAlerts > 0 && (
            <StatChip label="Alerts" value={String(activeAlerts)} color={C.critical} />
          )}
          {signal != null && (
            <StatChip label="Signal" value={`${signal}%`} color={signal >= 70 ? C.success : signal >= 40 ? C.accent : C.critical} />
          )}
        </div>

        {/* ════════ CONTENT ════════ */}
        <div style={{ padding: 'var(--spacing-x4) var(--spacing-x5) var(--spacing-x5)' }}>
          {error && (
            <div style={{ padding: 'var(--spacing-x3)', borderRadius: 'var(--radius-md)', background: C.bgCritical, border: `1px solid ${C.criticalSoft}`, color: C.critical, fontSize: 'var(--font-size-sm-rem)', textAlign: 'center' }}>
              {error}
            </div>
          )}

          {intelligence && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-x3)' }}>

              {/* ── OVERVIEW: the headline ── */}
              <div style={{ animation: 'tsa-up 0.4s ease-out 0.1s both' }}>
                <p style={{
                  fontSize: 'var(--font-size-sm-rem)', color: C.text, lineHeight: 1.7, margin: 0,
                  borderLeft: `3px solid ${C.accent}`, paddingLeft: 'var(--spacing-x3)',
                }}>
                  {bold(intelligence.overview)}
                </p>
              </div>

              {/* ── KEY FINDINGS: severity-colored cards ── */}
              {findings.length > 0 && (
                <div style={{ animation: 'tsa-up 0.4s ease-out 0.15s both' }}>
                  <Label text="Key Findings" color={C.accent} />
                  <div style={{ display: 'grid', gridTemplateColumns: findings.length > 3 ? '1fr 1fr' : '1fr', gap: 'var(--spacing-x1)' }}>
                    {findings.map((item, i) => {
                      const crit = item.startsWith('\u{1F534}')
                      const warn = item.startsWith('\u{1F7E1}')
                      const ok = item.startsWith('\u{1F7E2}')
                      const accent = crit ? C.critical : warn ? C.accent : ok ? C.success : C.info
                      const bg = crit ? C.bgCritical : warn ? C.bgWarning : ok ? C.bgSuccess : C.bgInfo
                      return (
                        <Card key={i} style={{
                          padding: 'var(--spacing-x2)',
                          background: bg,
                          borderLeft: `3px solid ${accent}`,
                          animation: `tsa-up 0.3s ease-out ${0.18 + i * 0.04}s both`,
                          boxShadow: 'none',
                        }}>
                          <span style={{ fontSize: 'var(--font-size-sm-rem)', color: C.text, lineHeight: 1.5 }}>
                            {bold(item)}
                          </span>
                        </Card>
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
                <Card style={{
                  padding: 'var(--spacing-x3) var(--spacing-x4)',
                  background: `linear-gradient(160deg, ${C.bgCritical} 0%, color-mix(in srgb, var(--bg-primary) 96%, transparent) 100%)`,
                  border: `1px solid ${C.criticalSoft}`,
                  boxShadow: 'none',
                }}>
                  <Label text="What's Happening" color={C.critical} />
                  {intelligence.diagnosis ? (
                    <div style={{ fontSize: 'var(--font-size-xs-rem)', color: C.textMuted, lineHeight: 1.65 }}>
                      {bullets(intelligence.diagnosis, C.critical)}
                    </div>
                  ) : <EmptyNote />}
                  {/* Risk note inline */}
                  {riskBody && (
                    <div style={{
                      marginTop: 'var(--spacing-x2)', padding: 'var(--spacing-x2) var(--spacing-x2)', borderRadius: 'var(--radius-md)',
                      background: risk.bg, border: `1px solid ${risk.border}`,
                    }}>
                      <span style={{ fontSize: 'var(--font-size-xs-rem)', color: risk.color, fontWeight: 700 }}>Risk: </span>
                      <span style={{ fontSize: 'var(--font-size-xs-rem)', color: C.textMuted, lineHeight: 1.5 }}>
                        {bold(riskBody.split('\n')[0])}
                      </span>
                    </div>
                  )}
                </Card>

                {/* What's Next */}
                <Card style={{
                  padding: 'var(--spacing-x3) var(--spacing-x4)',
                  background: `linear-gradient(160deg, ${C.bgInfo} 0%, color-mix(in srgb, var(--bg-primary) 96%, transparent) 100%)`,
                  border: `1px solid ${C.infoSoft}`,
                  boxShadow: 'none',
                }}>
                  <Label text="What's Next" color={C.info} />
                  {intelligence.nextMovement ? (
                    <div style={{ fontSize: 'var(--font-size-xs-rem)', color: C.textMuted, lineHeight: 1.65 }}>
                      {bullets(intelligence.nextMovement, C.info)}
                    </div>
                  ) : <EmptyNote />}
                </Card>

                {/* Actions */}
                <Card style={{
                  padding: 'var(--spacing-x3) var(--spacing-x4)',
                  background: `linear-gradient(160deg, ${C.bgSuccess} 0%, color-mix(in srgb, var(--bg-primary) 96%, transparent) 100%)`,
                  border: `1px solid ${C.successSoft}`,
                  boxShadow: 'none',
                }}>
                  <Label text="Actions Required" color={C.success} />
                  {intelligence.recommendation ? (
                    <div style={{ fontSize: 'var(--font-size-xs-rem)', color: C.textMuted, lineHeight: 1.65 }}>
                      {intelligence.recommendation.split('\n').map((l, i) => {
                        const t = l.trim()
                        if (!t) return null
                        const numMatch = t.match(/^(\d+)[.)]\s*(.*)/)
                        if (numMatch) {
                          return (
                            <div key={i} style={{ display: 'flex', gap: 'var(--spacing-x2)', alignItems: 'flex-start', marginBottom: 'var(--spacing-x1)' }}>
                              <span style={{
                                width: 20, height: 20, borderRadius: 'var(--radius-sm)', flexShrink: 0,
                                background: C.bgSuccess, border: `1px solid ${C.successSoft}`,
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                fontSize: 'var(--font-size-xs-rem)', fontWeight: 800, color: C.success,
                              }}>{numMatch[1]}</span>
                              <span style={{ fontSize: 'var(--font-size-xs-rem)', color: C.text, lineHeight: 1.55 }}>
                                {bold(numMatch[2])}
                              </span>
                            </div>
                          )
                        }
                        return (
                          <div key={i} style={{ marginBottom: 'var(--spacing-x1)' }}>
                            <span style={{ fontSize: 'var(--font-size-xs-rem)', color: C.textMuted, lineHeight: 1.55 }}>{bold(t)}</span>
                          </div>
                        )
                      }).filter(Boolean)}
                    </div>
                  ) : <EmptyNote />}
                </Card>
              </div>

              {/* ── FOOTER ── */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 'var(--spacing-x1)', paddingTop: 2, animation: 'tsa-up 0.4s ease-out 0.36s both' }}>
                <div style={{ width: 20, height: 1, background: C.accentSoft }} />
                <span style={{ fontSize: 9, color: C.textDim, fontWeight: 600, letterSpacing: '0.06em' }}>
                  TIGERSIGHT AI
                </span>
                <div style={{ width: 20, height: 1, background: C.accentSoft }} />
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
      <span style={{ fontSize: 'var(--font-size-xs-rem)', color: C.textDim, fontWeight: 600 }}>{label}</span>
      <span style={{ fontSize: 'var(--font-size-sm-rem)', fontWeight: 800, color, fontVariantNumeric: 'tabular-nums' }}>{value}</span>
      {sub && <span style={{ fontSize: 'var(--font-size-xs-rem)', color: C.textDim }}>{sub}</span>}
    </div>
  )
}

function EmptyNote() {
  return <span style={{ fontSize: 'var(--font-size-xs-rem)', color: C.textDim, fontStyle: 'italic' }}>No data available</span>
}
