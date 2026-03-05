/* ── TripAISummaryCard — AI-powered trip summary UI ── */

import { useState, useEffect, useCallback, useRef } from 'react'
import type { JourneyTrackingDetails, JourneyAlert } from '../../data/liveVehicleService'
import type { TripAISummary } from '../../data/ai/types'
import { generateTripSummary } from '../../data/ai/tripSummaryService'

interface TripAISummaryCardProps {
  tracking: JourneyTrackingDetails | null
  alerts: JourneyAlert[]
}

const RISK_BADGE: Record<string, { label: string; icon: string; color: string; bg: string }> = {
  LOW: { label: 'Low Risk', icon: '\u{1F7E2}', color: '#22C55E', bg: 'rgba(34,197,94,0.1)' },
  MEDIUM: { label: 'Medium Risk', icon: '\u{1F7E1}', color: '#F59E0B', bg: 'rgba(245,158,11,0.1)' },
  HIGH: { label: 'High Risk', icon: '\u{1F534}', color: '#EF4444', bg: 'rgba(239,68,68,0.1)' },
}

export default function TripAISummaryCard({ tracking, alerts }: TripAISummaryCardProps) {
  const [summary, setSummary] = useState<TripAISummary | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isExpanded, setIsExpanded] = useState(true)
  const prevKeyRef = useRef<string>('')

  const generate = useCallback(async () => {
    if (!tracking) return
    setLoading(true)
    setError(null)
    try {
      const result = await generateTripSummary(tracking, alerts)
      setSummary(result.summary)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate summary')
    } finally {
      setLoading(false)
    }
  }, [tracking, alerts])

  // Auto-generate when tracking data changes
  useEffect(() => {
    if (!tracking) return
    const key = `${tracking.journeyId}:${tracking.journeyStatus}:${alerts.length}`
    if (key === prevKeyRef.current) return
    prevKeyRef.current = key
    generate()
  }, [tracking, alerts, generate])

  if (!tracking) return null

  const risk = summary ? RISK_BADGE[summary.riskLevel] || RISK_BADGE.MEDIUM : null

  return (
    <div style={{
      borderRadius: '12px',
      background: 'linear-gradient(135deg, rgba(254,142,17,0.04) 0%, rgba(129,140,248,0.04) 100%)',
      border: '1px solid rgba(254,142,17,0.12)',
      overflow: 'hidden',
    }}>
      {/* Header */}
      <div
        style={{
          padding: '12px 16px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          cursor: 'pointer',
        }}
        onClick={() => setIsExpanded(!isExpanded)}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#FE8E11" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 2L2 7l10 5 10-5-10-5z" />
            <path d="M2 17l10 5 10-5" />
            <path d="M2 12l10 5 10-5" />
          </svg>
          <span style={{ fontSize: 11, fontWeight: 700, color: '#FE8E11', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
            AI Trip Summary
          </span>
          {risk && !loading && (
            <span style={{
              fontSize: 10, fontWeight: 600, padding: '2px 8px', borderRadius: '8px',
              background: risk.bg, color: risk.color, border: `1px solid ${risk.color}25`,
              marginLeft: 4,
            }}>
              {risk.icon} {risk.label}
            </span>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {!loading && summary && (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); generate() }}
              title="Regenerate summary"
              style={{
                width: 24, height: 24, border: 'none', background: 'transparent',
                cursor: 'pointer', color: 'rgba(255,255,255,0.3)', display: 'flex',
                alignItems: 'center', justifyContent: 'center', borderRadius: 6,
                transition: 'color 0.15s',
              }}
              onMouseEnter={e => { e.currentTarget.style.color = '#FE8E11' }}
              onMouseLeave={e => { e.currentTarget.style.color = 'rgba(255,255,255,0.3)' }}
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                <polyline points="23 4 23 10 17 10" />
                <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
              </svg>
            </button>
          )}
          <svg
            width="12" height="12" viewBox="0 0 24 24" fill="none"
            stroke="rgba(255,255,255,0.3)" strokeWidth="2.5" strokeLinecap="round"
            style={{ transition: 'transform 0.2s', transform: isExpanded ? 'rotate(0)' : 'rotate(-90deg)' }}
          >
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </div>
      </div>

      {/* Content */}
      {isExpanded && (
        <div style={{ padding: '0 16px 14px' }}>
          {/* Loading state */}
          {loading && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                <div style={{
                  width: 14, height: 14, border: '2px solid rgba(254,142,17,0.3)',
                  borderTopColor: '#FE8E11', borderRadius: '50%',
                  animation: 'ai-spin 0.8s linear infinite',
                }} />
                <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.4)', fontWeight: 500 }}>
                  TigerSight AI is analyzing this trip...
                </span>
              </div>
              {[1, 2, 3].map(i => (
                <div key={i} style={{
                  height: i === 1 ? 48 : 20, borderRadius: 8,
                  background: 'linear-gradient(90deg, rgba(255,255,255,0.02) 25%, rgba(255,255,255,0.05) 50%, rgba(255,255,255,0.02) 75%)',
                  backgroundSize: '200% 100%',
                  animation: 'ai-shimmer 1.5s ease-in-out infinite',
                }} />
              ))}
              <style>{`
                @keyframes ai-spin { to { transform: rotate(360deg); } }
                @keyframes ai-shimmer { 0% { background-position: -200% 0; } 100% { background-position: 200% 0; } }
              `}</style>
            </div>
          )}

          {/* Error state */}
          {!loading && error && (
            <div style={{
              padding: '10px 14px', borderRadius: 8,
              background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.15)',
              display: 'flex', alignItems: 'center', gap: 8,
            }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#EF4444" strokeWidth="2" strokeLinecap="round">
                <circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
              <span style={{ fontSize: 12, color: '#EF4444' }}>{error}</span>
              <button
                type="button"
                onClick={generate}
                style={{
                  marginLeft: 'auto', fontSize: 11, fontWeight: 600, color: '#EF4444',
                  background: 'transparent', border: 'none', cursor: 'pointer', textDecoration: 'underline',
                }}
              >
                Retry
              </button>
            </div>
          )}

          {/* Summary content */}
          {!loading && !error && summary && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {/* Trip Summary */}
              <p style={{
                fontSize: 13, color: 'rgba(255,255,255,0.75)', lineHeight: 1.65, margin: 0,
              }}>
                {summary.tripSummary}
              </p>

              {/* Current Status */}
              <div style={{
                padding: '10px 14px', borderRadius: 8,
                background: 'rgba(129,140,248,0.06)', border: '1px solid rgba(129,140,248,0.1)',
              }}>
                <div style={{
                  fontSize: 10, fontWeight: 600, color: '#818CF8', letterSpacing: '0.05em',
                  textTransform: 'uppercase', marginBottom: 4,
                }}>
                  Current Status
                </div>
                <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.8)', lineHeight: 1.5 }}>
                  {summary.currentStatus}
                </div>
              </div>

              {/* Key Issues */}
              {summary.keyIssues.length > 0 && (
                <div>
                  <div style={{
                    fontSize: 10, fontWeight: 600, color: 'rgba(255,255,255,0.3)',
                    letterSpacing: '0.05em', textTransform: 'uppercase', marginBottom: 6,
                  }}>
                    Key Issues
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {summary.keyIssues.map((issue, i) => (
                      <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                        <div style={{
                          width: 5, height: 5, borderRadius: '50%', background: '#EF4444',
                          flexShrink: 0, marginTop: 5,
                        }} />
                        <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.65)', lineHeight: 1.5 }}>
                          {issue}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Next Movement */}
              <div style={{
                padding: '10px 14px', borderRadius: 8,
                background: 'rgba(34,197,94,0.05)', border: '1px solid rgba(34,197,94,0.1)',
              }}>
                <div style={{
                  fontSize: 10, fontWeight: 600, color: '#22C55E', letterSpacing: '0.05em',
                  textTransform: 'uppercase', marginBottom: 4,
                }}>
                  Next Movement
                </div>
                <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.8)', lineHeight: 1.5 }}>
                  {summary.nextMovement}
                </div>
              </div>

              {/* Footer - Powered by */}
              <div style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                paddingTop: 4,
              }}>
                <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.2)' }}>
                  Powered by TigerSight AI
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
