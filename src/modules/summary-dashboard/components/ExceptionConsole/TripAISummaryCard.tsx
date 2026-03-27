/* ── TripAISummaryCard — AI-powered trip intelligence card ── */

import { useState, useEffect, useCallback, useRef } from 'react'
import type { JourneyTrackingDetails, JourneyAlert } from '../../data/liveVehicleService'
import type { TripIntelligence } from '../../data/ai/types'
import { generateTripIntelligence } from '../../data/ai/tripSummaryService'

const C = {
  accent: 'var(--warning)',
  accentSoft: 'color-mix(in srgb, var(--warning-light) 72%, transparent)',
  text: 'var(--primary)',
  textMuted: 'var(--secondary)',
  textDim: 'var(--tertiary)',
  critical: 'var(--critical)',
} as const

interface TripAISummaryCardProps {
  tracking: JourneyTrackingDetails | null
  alerts: JourneyAlert[]
}

export default function TripAISummaryCard({ tracking, alerts }: TripAISummaryCardProps) {
  const [intelligence, setIntelligence] = useState<TripIntelligence | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isExpanded, setIsExpanded] = useState(true)
  const prevKeyRef = useRef<string>('')

  const generate = useCallback(async () => {
    if (!tracking) return
    setLoading(true)
    setError(null)
    try {
      const result = await generateTripIntelligence(tracking, alerts)
      setIntelligence(result.intelligence)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate summary')
    } finally {
      setLoading(false)
    }
  }, [tracking, alerts])

  useEffect(() => {
    if (!tracking) return
    const key = `${tracking.journeyId}:${tracking.journeyStatus}:${alerts.length}`
    if (key === prevKeyRef.current) return
    prevKeyRef.current = key
    generate()
  }, [tracking, alerts, generate])

  if (!tracking) return null

  const findingsBullets = intelligence?.findings
    ? intelligence.findings.split('\n').map(l => l.replace(/^[\s*\-]+/, '').trim()).filter(Boolean)
    : []

  return (
    <div style={{
      borderRadius: 'var(--radius-lg)',
      background: `linear-gradient(135deg, ${C.accentSoft} 0%, color-mix(in srgb, var(--neutral-light) 16%, transparent) 100%)`,
      border: `1px solid ${C.accentSoft}`,
      overflow: 'hidden',
    }}>
      <div
        style={{
          padding: 'var(--spacing-x3) var(--spacing-x4)',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          cursor: 'pointer',
        }}
        onClick={() => setIsExpanded(!isExpanded)}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--spacing-x2)' }}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={C.accent} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 2L2 7l10 5 10-5-10-5z" />
            <path d="M2 17l10 5 10-5" />
            <path d="M2 12l10 5 10-5" />
          </svg>
          <span style={{ fontSize: 'var(--font-size-xs-rem)', fontWeight: 700, color: C.accent, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
            Trip Intelligence
          </span>
        </div>
        <svg
          width="12" height="12" viewBox="0 0 24 24" fill="none"
          stroke={C.textDim} strokeWidth="2.5" strokeLinecap="round"
          style={{ transition: 'transform 0.2s', transform: isExpanded ? 'rotate(0)' : 'rotate(-90deg)' }}
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </div>

      {isExpanded && (
        <div style={{ padding: '0 var(--spacing-x4) var(--spacing-x3)' }}>
          {loading && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--spacing-x2)' }}>
              <div style={{
                width: 14, height: 14, border: `2px solid ${C.accentSoft}`,
                borderTopColor: C.accent, borderRadius: '50%',
                animation: 'ai-spin 0.8s linear infinite',
              }} />
              <span style={{ fontSize: 'var(--font-size-xs-rem)', color: C.textMuted }}>Analyzing...</span>
              <style>{`@keyframes ai-spin { to { transform: rotate(360deg); } }`}</style>
            </div>
          )}

          {!loading && error && (
            <div style={{ fontSize: 'var(--font-size-xs-rem)', color: C.critical }}>{error}</div>
          )}

          {!loading && !error && intelligence && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-x2)' }}>
              <p style={{ fontSize: 'var(--font-size-sm-rem)', color: C.textMuted, lineHeight: 1.65, margin: 0 }}>
                {intelligence.overview}
              </p>
              {findingsBullets.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-x1)' }}>
                  {findingsBullets.map((item, i) => (
                    <div key={i} style={{ display: 'flex', gap: 'var(--spacing-x2)', alignItems: 'flex-start' }}>
                      <div style={{ width: 5, height: 5, borderRadius: '50%', background: C.accent, flexShrink: 0, marginTop: 5 }} />
                      <span style={{ fontSize: 'var(--font-size-xs-rem)', color: C.textMuted, lineHeight: 1.5 }}>{item}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
