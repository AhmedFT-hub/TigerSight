import { useState, useEffect } from 'react'
import { fetchAgentDetails } from '../../data/agentsService'
import type { AssistantDisplayItem, AgentDetails } from '../../data/agentsService'

interface DetailsOverlayProps {
  item: AssistantDisplayItem
  onClose: () => void
}

const detailLabelStyle: React.CSSProperties = {
  fontSize: 10,
  fontWeight: 600,
  color: 'rgba(255,255,255,0.3)',
  textTransform: 'uppercase',
  letterSpacing: '0.05em',
  marginBottom: 4,
}

const detailValueStyle: React.CSSProperties = {
  fontSize: 12,
  color: 'rgba(255,255,255,0.6)',
  lineHeight: 1.5,
  whiteSpace: 'pre-wrap',
  wordBreak: 'break-word',
}

export default function DetailsOverlay({ item, onClose }: DetailsOverlayProps) {
  const [details, setDetails] = useState<AgentDetails | null>(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!item.ringgAgentId) return
    setLoading(true)
    fetchAgentDetails(item.ringgAgentId)
      .then(setDetails)
      .finally(() => setLoading(false))
  }, [item.ringgAgentId])

  const prompt = details?.agent_config?.agent_prompt
  const introMsg = details?.agent_config?.intro_message
  const voiceName = details?.voice?.name
  const lang = details?.language
  const secLang = details?.secondary_language
  const kbName = details?.knowledge_base_name

  return (
    <>
      {/* Backdrop */}
      <div
        onClick={onClose}
        style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(0,0,0,0.5)',
          zIndex: 999,
          animation: 'detailsFadeIn 0.2s ease',
        }}
      />

      {/* Slide-over panel */}
      <div style={{
        position: 'fixed',
        top: 0,
        right: 0,
        bottom: 0,
        width: 480,
        maxWidth: '90vw',
        background: 'rgba(14, 14, 16, 0.98)',
        backdropFilter: 'blur(24px)',
        WebkitBackdropFilter: 'blur(24px)',
        borderLeft: '1px solid rgba(255,255,255,0.08)',
        zIndex: 1000,
        display: 'flex',
        flexDirection: 'column',
        animation: 'detailsSlideIn 0.25s cubic-bezier(0.22, 1, 0.36, 1)',
        fontFamily: 'var(--font-family-primary, Inter, sans-serif)',
      }}>
        {/* Header */}
        <div style={{
          padding: '20px 24px',
          borderBottom: '1px solid rgba(255,255,255,0.06)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexShrink: 0,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{
              width: 36,
              height: 36,
              borderRadius: 8,
              background: 'rgba(255,255,255,0.06)',
              border: '1px solid rgba(255,255,255,0.08)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 17,
              overflow: 'hidden',
            }}>
              {item.voiceAvatar ? (
                <img src={item.voiceAvatar} alt="" style={{ width: 32, height: 32, borderRadius: 6, objectFit: 'cover' }} />
              ) : item.icon}
            </div>
            <div>
              <div style={{ fontSize: 15, fontWeight: 600, color: '#FFF' }}>{item.name}</div>
              <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.3)' }}>Agent Details</div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'rgba(255,255,255,0.06)',
              border: '1px solid rgba(255,255,255,0.08)',
              borderRadius: 8,
              color: 'rgba(255,255,255,0.5)',
              cursor: 'pointer',
              fontSize: 14,
              width: 32,
              height: 32,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              transition: 'all 0.2s',
            }}
          >
            ✕
          </button>
        </div>

        {/* Body */}
        <div style={{ flex: 1, overflow: 'auto', padding: '20px 24px' }}>
          {loading && (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '40px 0', gap: 12 }}>
              <div style={{
                width: 24,
                height: 24,
                border: '2px solid rgba(255,255,255,0.08)',
                borderTopColor: 'rgba(255,255,255,0.4)',
                borderRadius: '50%',
                animation: 'spin 0.8s linear infinite',
              }} />
              <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.25)' }}>Loading details...</span>
            </div>
          )}

          {!loading && !details && (
            <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.25)', textAlign: 'center', padding: '40px 0' }}>
              No details available for this agent.
            </div>
          )}

          {details && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
              {/* Agent Prompt */}
              {prompt && (
                <div>
                  <div style={detailLabelStyle}>Agent Prompt</div>
                  <div style={{
                    ...detailValueStyle,
                    maxHeight: 200,
                    overflow: 'auto',
                    padding: '10px 12px',
                    background: 'rgba(0,0,0,0.2)',
                    borderRadius: 8,
                    border: '1px solid rgba(255,255,255,0.04)',
                  }}>{prompt}</div>
                </div>
              )}

              {/* Intro Message */}
              {introMsg && (
                <div>
                  <div style={detailLabelStyle}>Intro Message</div>
                  <div style={{
                    ...detailValueStyle,
                    padding: '10px 12px',
                    background: 'rgba(0,0,0,0.2)',
                    borderRadius: 8,
                    border: '1px solid rgba(255,255,255,0.04)',
                  }}>{introMsg}</div>
                </div>
              )}

              {/* Voice & Language row */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                {voiceName && (
                  <div>
                    <div style={detailLabelStyle}>Voice</div>
                    <div style={detailValueStyle}>{voiceName}</div>
                  </div>
                )}
                {lang && (
                  <div>
                    <div style={detailLabelStyle}>Language</div>
                    <div style={detailValueStyle}>{lang}{secLang ? ` + ${secLang}` : ''}</div>
                  </div>
                )}
              </div>

              {/* Knowledge Base */}
              {kbName && (
                <div>
                  <div style={detailLabelStyle}>Knowledge Base</div>
                  <div style={detailValueStyle}>{kbName}</div>
                </div>
              )}

              {/* Custom Variables */}
              {details.agent_config?.custom_variables && Object.keys(details.agent_config.custom_variables).length > 0 && (
                <div>
                  <div style={detailLabelStyle}>Custom Variables</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {Object.keys(details.agent_config.custom_variables).map((v) => (
                      <code key={v} style={{
                        fontSize: 11,
                        color: 'rgba(255,255,255,0.5)',
                        background: 'rgba(255,255,255,0.06)',
                        border: '1px solid rgba(255,255,255,0.06)',
                        borderRadius: 4,
                        padding: '2px 8px',
                      }}>{`{${v}}`}</code>
                    ))}
                  </div>
                </div>
              )}

              {/* Tags */}
              {item.tags.length > 0 && (
                <div>
                  <div style={detailLabelStyle}>Tags</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {item.tags.map((tag) => (
                      <span key={tag} style={{
                        fontSize: 11,
                        fontWeight: 500,
                        color: 'rgba(255,255,255,0.5)',
                        background: 'rgba(255,255,255,0.04)',
                        border: '1px solid rgba(255,255,255,0.08)',
                        borderRadius: 20,
                        padding: '3px 10px',
                        textTransform: 'capitalize',
                      }}>{tag}</span>
                    ))}
                  </div>
                </div>
              )}

              {/* Meta info */}
              <div style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: 14,
                paddingTop: 14,
                borderTop: '1px solid rgba(255,255,255,0.05)',
              }}>
                <div>
                  <div style={detailLabelStyle}>Created</div>
                  <div style={detailValueStyle}>
                    {(() => {
                      try { return new Date(item.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) }
                      catch { return '—' }
                    })()}
                  </div>
                </div>
                {item.callCount > 0 && (
                  <div>
                    <div style={detailLabelStyle}>Total Calls</div>
                    <div style={detailValueStyle}>{item.callCount}</div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      <style>{`
        @keyframes detailsSlideIn {
          from { transform: translateX(100%); }
          to { transform: translateX(0); }
        }
        @keyframes detailsFadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes spin {
          to { transform: rotate(360deg); }
        }
      `}</style>
    </>
  )
}
