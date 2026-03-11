import { useState, useMemo, useCallback, useEffect } from 'react'
import { C, FONT_D, FONT_M, FONT_B } from './agentTheme'
import {
  fetchRinggAssistants,
  ringgToDisplayItem,
} from '../../data/agentsService'
import type { AssistantDisplayItem, RinggAssistant } from '../../data/agentsService'
import AssistantCard from './AssistantCard'
import DetailsOverlay from './DetailsOverlay'
import TestCallModal from './TestCallModal'

interface VoiceAgentPageProps {
  onCreateClick: () => void
  onPlaygroundClick: () => void
  onBack: () => void
}

export default function VoiceAgentPage({ onCreateClick, onPlaygroundClick, onBack }: VoiceAgentPageProps) {
  const [detailsId, setDetailsId] = useState<string | null>(null)
  const [testCallId, setTestCallId] = useState<string | null>(null)
  const [ringgAgents, setRinggAgents] = useState<RinggAssistant[]>([])
  const [loading, setLoading] = useState(true)

  const loadAgents = useCallback(() => {
    setLoading(true)
    fetchRinggAssistants()
      .then(setRinggAgents)
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => { loadAgents() }, [loadAgents])

  const allItems: AssistantDisplayItem[] = useMemo(
    () => ringgAgents.map(ringgToDisplayItem),
    [ringgAgents]
  )

  const detailsItem = useMemo(
    () => allItems.find((a) => a.id === detailsId) ?? null,
    [allItems, detailsId]
  )

  const testCallItem = useMemo(
    () => allItems.find((a) => a.id === testCallId) ?? null,
    [allItems, testCallId]
  )

  return (
    <div>
      {/* Header */}
      <div style={{ marginBottom: 28 }}>
        <button
          type="button"
          onClick={onBack}
          style={{
            background: 'none',
            border: 'none',
            color: C.muted,
            cursor: 'pointer',
            fontSize: 13,
            padding: 0,
            fontFamily: FONT_M,
            transition: 'color 0.2s',
          }}
          onMouseEnter={(e) => { e.currentTarget.style.color = `${C.text}B3` }}
          onMouseLeave={(e) => { e.currentTarget.style.color = C.muted }}
        >
          ← Back to Agents
        </button>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginTop: 14 }}>
          <div>
            <h2 style={{
              fontSize: 22,
              fontWeight: 600,
              color: C.text,
              margin: '0 0 6px',
              letterSpacing: '-0.01em',
              fontFamily: FONT_D,
            }}>
              Voice Calling Agent
            </h2>
            <p style={{
              fontSize: 13,
              color: C.muted,
              margin: 0,
              fontFamily: FONT_B,
            }}>
              Manage your automated voice calling assistants.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button
              type="button"
              onClick={onPlaygroundClick}
              style={{
                padding: '9px 20px',
                fontSize: 13,
                fontWeight: 600,
                color: `${C.text}B3`,
                background: C.surface,
                border: `1px solid ${C.border}`,
                borderRadius: 8,
                cursor: 'pointer',
                fontFamily: FONT_B,
                whiteSpace: 'nowrap',
                flexShrink: 0,
                transition: 'all 0.2s',
                letterSpacing: '0.01em',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = `${C.accent}1F`
                e.currentTarget.style.borderColor = `${C.accent}40`
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = C.surface
                e.currentTarget.style.borderColor = C.border
              }}
            >
              Playground
            </button>
            <button
              type="button"
              onClick={onCreateClick}
              style={{
                padding: '9px 20px',
                fontSize: 13,
                fontWeight: 600,
                color: C.text,
                background: `${C.accent}1F`,
                border: `1px solid ${C.accent}40`,
                borderRadius: 8,
                cursor: 'pointer',
                fontFamily: FONT_B,
                whiteSpace: 'nowrap',
                flexShrink: 0,
                transition: 'all 0.2s',
                letterSpacing: '0.01em',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = `${C.accent}33`
                e.currentTarget.style.borderColor = `${C.accent}66`
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = `${C.accent}1F`
                e.currentTarget.style.borderColor = `${C.accent}40`
              }}
            >
              + Create Assistant
            </button>
          </div>
        </div>
      </div>

      {/* Loading state */}
      {loading && (
        <div style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '60px 20px',
          gap: 16,
        }}>
          <div style={{
            width: 32,
            height: 32,
            border: `3px solid ${C.border}`,
            borderTopColor: C.accent,
            borderRadius: '50%',
            animation: 'spin 0.8s linear infinite',
          }} />
          <span style={{
            fontSize: 13,
            color: C.muted,
            fontFamily: FONT_B,
          }}>
            Loading assistants…
          </span>
          <style>{`@keyframes spin { to { transform: rotate(360deg) } }`}</style>
        </div>
      )}

      {/* Empty state */}
      {!loading && allItems.length === 0 && (
        <div style={{
          textAlign: 'center',
          padding: '60px 20px',
          color: C.muted,
          fontSize: 14,
          fontFamily: FONT_B,
        }}>
          <div style={{ fontSize: 36, marginBottom: 12, opacity: 0.4 }}>📞</div>
          No assistants yet. Click "Create Assistant" to get started.
        </div>
      )}

      {/* Cards grid */}
      {!loading && allItems.length > 0 && (
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))',
          gap: 16,
        }}>
          {allItems.map((item) => (
            <AssistantCard
              key={item.id}
              item={item}
              onDetails={() => setDetailsId(item.id)}
              onTestCall={() => setTestCallId(item.id)}
            />
          ))}
        </div>
      )}

      {/* Details overlay (right side panel) */}
      {detailsItem && (
        <DetailsOverlay
          item={detailsItem}
          onClose={() => setDetailsId(null)}
        />
      )}

      {/* Test Call modal (popup) */}
      {testCallItem && (
        <TestCallModal
          item={testCallItem}
          onClose={() => setTestCallId(null)}
        />
      )}
    </div>
  )
}
