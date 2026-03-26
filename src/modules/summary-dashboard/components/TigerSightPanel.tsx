import { useState } from 'react'
import type { TigerSightInsight } from '../data/tigerSightEngine'

interface TigerSightPanelProps {
  insight: TigerSightInsight | null
  isLoading?: boolean
  defaultCollapsed?: boolean
  compact?: boolean
}

/* ── Inline SVG icons ── */

function SparklesIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--warning)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z" />
      <path d="M20 3v4" />
      <path d="M22 5h-4" />
    </svg>
  )
}

function TigerSightLogo({ height = 36 }: { height?: number }) {
  const aspectRatio = 165 / 72
  const width = height * aspectRatio
  return (
    <img
      src={`${import.meta.env.PROD ? 'https://tiger-sight.vercel.app' : ''}/tigersight-logo.svg`}
      alt="TigerSight"
      width={width}
      height={height}
      style={{ display: 'block', flexShrink: 0 }}
    />
  )
}

function ChevronDown({ expanded }: { expanded: boolean }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="var(--secondary)"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{
        transition: 'transform 0.25s ease',
        transform: expanded ? 'rotate(180deg)' : 'rotate(0deg)',
        flexShrink: 0,
      }}
    >
      <path d="M6 9l6 6 6-6" />
    </svg>
  )
}

/* ── Gradient backgrounds from Figma ── */

const COLLAPSED_BG = 'linear-gradient(90deg, rgba(254,142,17,0.08) 0%, rgba(254,142,17,0.04) 40%, var(--bg-primary) 100%)'

const EXPANDED_BG = 'linear-gradient(179deg, var(--bg-secondary) 1.7%, var(--bg-primary) 97.2%)'
const EXPANDED_OVERLAY = `radial-gradient(ellipse at 5% 10%, rgba(254,142,17,0.06) 0%, rgba(59,130,246,0.03) 46%, rgba(239,68,68,0.02) 100%)`

export default function TigerSightPanel({
  insight,
  isLoading = false,
  defaultCollapsed = true,
  compact = false,
}: TigerSightPanelProps) {
  const [collapsed, setCollapsed] = useState(defaultCollapsed)

  /* ── Loading shimmer ── */
  if (isLoading) {
    return (
      <div style={{
        borderRadius: 16,
        background: COLLAPSED_BG,
        border: '1px solid var(--border-primary)',
        padding: compact ? '12px 16px' : '16px 20px',
        marginBottom: compact ? 8 : 12,
        boxShadow: 'var(--shadow-md)',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <SparklesIcon />
          <div style={{
            flex: 1,
            height: 14,
            borderRadius: 7,
            background: 'linear-gradient(90deg, rgba(254,142,17,0.05) 25%, rgba(254,142,17,0.12) 50%, rgba(254,142,17,0.05) 75%)',
            backgroundSize: '200% 100%',
            animation: 'exc-shimmer 1.8s ease-in-out infinite',
          }} />
        </div>
      </div>
    )
  }

  if (!insight) return null

  /* ═══════════════════════════════════════
     COLLAPSED STATE — Figma Design 2
     Slim gradient bar with sparkles + summary
     ═══════════════════════════════════════ */
  if (collapsed) {
    return (
      <button
        type="button"
        onClick={() => setCollapsed(false)}
        style={{
          display: 'flex',
          alignItems: 'center',
          width: '100%',
          minHeight: compact ? 48 : 56,
          padding: compact ? '10px 16px' : '14px 24px',
          borderRadius: 16,
          background: COLLAPSED_BG,
          border: '1px solid var(--border-primary)',
          boxShadow: 'var(--shadow-md)',
          cursor: 'pointer',
          textAlign: 'left',
          marginBottom: compact ? 8 : 12,
          gap: 10,
          transition: 'box-shadow 0.2s ease',
        }}
      >
        {/* Sparkles icon */}
        <SparklesIcon />

        {/* Summary text */}
        <span style={{
          flex: 1,
          fontSize: compact ? 13 : 14,
          fontWeight: 600,
          color: 'var(--warning)',
          lineHeight: 1.4,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}>
          {insight.summary}
        </span>

        {/* "powered by" + TigerSight logo */}
        <span style={{
          fontSize: 12,
          fontWeight: 500,
          color: 'var(--secondary)',
          whiteSpace: 'nowrap',
          flexShrink: 0,
        }}>
          powered by
        </span>
        <TigerSightLogo height={compact ? 24 : 30} />

        <ChevronDown expanded={false} />
      </button>
    )
  }

  /* ═══════════════════════════════════════
     EXPANDED STATE — Figma Design 1
     Full card with Summary + Recommendations
     ═══════════════════════════════════════ */
  return (
    <div style={{
      borderRadius: 16,
      border: '1px solid var(--border-primary)',
      boxShadow: 'var(--shadow-md)',
      overflow: 'hidden',
      marginBottom: compact ? 8 : 12,
      position: 'relative',
    }}>
      {/* Layered gradient background */}
      <div style={{
        position: 'absolute',
        inset: 0,
        background: EXPANDED_BG,
        borderRadius: 16,
      }} />
      <div style={{
        position: 'absolute',
        inset: 0,
        background: EXPANDED_OVERLAY,
        borderRadius: 16,
      }} />

      {/* Content */}
      <div style={{ position: 'relative', zIndex: 1 }}>
        {/* Header row: TigerSight logo + collapse button */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          padding: compact ? '12px 16px 8px' : '16px 24px 10px',
          gap: 8,
        }}>
          <TigerSightLogo height={compact ? 32 : 40} />
          <span style={{ flex: 1 }} />

          <button
            type="button"
            onClick={() => setCollapsed(true)}
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              padding: 4,
              display: 'flex',
              alignItems: 'center',
            }}
            aria-label="Collapse TigerSight"
          >
            <ChevronDown expanded />
          </button>
        </div>

        {/* Summary section */}
        <div style={{ padding: compact ? '0 16px' : '0 24px' }}>
          <div style={{
            fontSize: compact ? 14 : 16,
            fontWeight: 500,
            color: 'color-mix(in srgb, var(--warning) 72%, white)',
            marginBottom: 8,
          }}>
            Summary
          </div>
          <p style={{
            fontSize: compact ? 13 : 15,
            fontWeight: 400,
            color: 'var(--primary)',
            lineHeight: 1.4,
            margin: '0 0 16px 0',
          }}>
            {insight.summary}
          </p>
        </div>

        {/* Divider */}
        <div style={{
          height: 1,
          background: 'var(--border-primary)',
          margin: compact ? '0 16px' : '0 24px',
        }} />

        {/* Recommendation section */}
        {insight.groups.length > 0 && (
          <div style={{ padding: compact ? '12px 16px 16px' : '16px 24px 24px' }}>
            <div style={{
              fontSize: compact ? 14 : 16,
              fontWeight: 500,
              color: 'color-mix(in srgb, var(--warning) 72%, white)',
              marginBottom: 12,
            }}>
              Recommendation
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: compact ? 14 : 18 }}>
              {insight.groups.map((group, i) => (
                <div key={i}>
                  {/* Category heading with emoji */}
                  <div style={{
                    fontSize: compact ? 13 : 15,
                    fontWeight: 500,
                    color: 'color-mix(in srgb, var(--warning) 72%, white)',
                    marginBottom: 6,
                  }}>
                    {group.emoji} {group.category}
                  </div>

                  {/* Observation + Recommendation bullets */}
                  <ul style={{
                    margin: 0,
                    paddingLeft: 22,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                    listStyleType: 'disc',
                  }}>
                    <li style={{
                      fontSize: compact ? 12 : 15,
                      color: 'var(--primary)',
                      lineHeight: 1.4,
                    }}>
                      <span style={{ fontWeight: 500 }}>Observation:</span>
                      <br />
                      <span style={{ fontWeight: 400 }}>{group.observation}</span>
                    </li>
                    <li style={{
                      fontSize: compact ? 12 : 15,
                      color: 'var(--primary)',
                      lineHeight: 1.4,
                    }}>
                      <span style={{ fontWeight: 500 }}>Recommendation:</span>
                      <br />
                      <span style={{ fontWeight: 400 }}>{group.recommendation}</span>
                    </li>
                  </ul>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Fallback: flat observations + recommendations if no groups */}
        {insight.groups.length === 0 && (insight.observations.length > 0 || insight.recommendations.length > 0) && (
          <div style={{ padding: compact ? '12px 16px 16px' : '16px 24px 24px' }}>
            {insight.observations.length > 0 && (
              <>
                <div style={{
                  fontSize: compact ? 14 : 16,
                  fontWeight: 500,
                  color: 'color-mix(in srgb, var(--warning) 72%, white)',
                  marginBottom: 8,
                }}>
                  Observations
                </div>
                <ul style={{
                  margin: '0 0 12px 0',
                  paddingLeft: 22,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                  listStyleType: 'disc',
                }}>
                  {insight.observations.map((obs, i) => (
                    <li key={i} style={{
                      fontSize: compact ? 12 : 15,
                      color: 'var(--primary)',
                      lineHeight: 1.4,
                      fontWeight: 400,
                    }}>
                      {obs}
                    </li>
                  ))}
                </ul>
              </>
            )}
            {insight.recommendations.length > 0 && (
              <>
                <div style={{
                  fontSize: compact ? 14 : 16,
                  fontWeight: 500,
                  color: 'color-mix(in srgb, var(--warning) 72%, white)',
                  marginBottom: 8,
                }}>
                  Recommendations
                </div>
                <ul style={{
                  margin: 0,
                  paddingLeft: 22,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                  listStyleType: 'disc',
                }}>
                  {insight.recommendations.map((rec, i) => (
                    <li key={i} style={{
                      fontSize: compact ? 12 : 15,
                      color: 'var(--primary)',
                      lineHeight: 1.4,
                      fontWeight: 400,
                    }}>
                      {rec}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
