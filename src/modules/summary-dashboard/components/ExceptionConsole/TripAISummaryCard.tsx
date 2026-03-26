/* ── TripAISummaryCard — AI-powered trip intelligence card ── */

import { useState, useEffect, useCallback, useRef } from 'react'
import type { JourneyTrackingDetails, JourneyAlert } from '../../data/liveVehicleService'
import type { TripIntelligence } from '../../data/ai/types'
import { generateTripIntelligence } from '../../data/ai/tripSummaryService'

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
      background: 'linear-gradient(135deg, rgba(254,142,17,0.04) 0%, rgba(129,140,248,0.04) 100%)',
      border: '1px solid rgba(254,142,17,0.12)',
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
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#FE8E11" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 2L2 7l10 5 10-5-10-5z" />
            <path d="M2 17l10 5 10-5" />
            <path d="M2 12l10 5 10-5" />
          </svg>
          <span style={{ fontSize: 'var(--font-size-xs-rem)', fontWeight: 700, color: '#FE8E11', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
            Trip Intelligence
          </span>
        </div>
        <svg
          width="12" height="12" viewBox="0 0 24 24" fill="none"
          stroke="rgba(255,255,255,0.3)" strokeWidth="2.5" strokeLinecap="round"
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
                width: 14, height: 14, border: '2px solid rgba(254,142,17,0.3)',
                borderTopColor: '#FE8E11', borderRadius: '50%',
                animation: 'ai-spin 0.8s linear infinite',
              }} />
              <span style={{ fontSize: 'var(--font-size-xs-rem)', color: 'var(--text-secondary)' }}>Analyzing...</span>
              <style>{`@keyframes ai-spin { to { transform: rotate(360deg); } }`}</style>
            </div>
          )}

          {!loading && error && (
            <div style={{ fontSize: 'var(--font-size-xs-rem)', color: '#EF4444' }}>{error}</div>
          )}

          {!loading && !error && intelligence && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-x2)' }}>
              <p style={{ fontSize: 'var(--font-size-sm-rem)', color: 'var(--text-secondary)', lineHeight: 1.65, margin: 0 }}>
                {intelligence.overview}
              </p>
              {findingsBullets.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-x1)' }}>
                  {findingsBullets.map((item, i) => (
                    <div key={i} style={{ display: 'flex', gap: 'var(--spacing-x2)', alignItems: 'flex-start' }}>
                      <div style={{ width: 5, height: 5, borderRadius: '50%', background: '#FE8E11', flexShrink: 0, marginTop: 5 }} />
                      <span style={{ fontSize: 'var(--font-size-xs-rem)', color: 'var(--text-secondary)', lineHeight: 1.5 }}>{item}</span>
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
