import { useState, useMemo, useCallback, useEffect } from 'react'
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
            color: 'rgba(255,255,255,0.4)',
            cursor: 'pointer',
            fontSize: 13,
            padding: 0,
            fontFamily: 'var(--font-family-primary, Inter, sans-serif)',
            transition: 'color 0.2s',
          }}
          onMouseEnter={(e) => { e.currentTarget.style.color = 'rgba(255,255,255,0.7)' }}
          onMouseLeave={(e) => { e.currentTarget.style.color = 'rgba(255,255,255,0.4)' }}
        >
          ← Back to Agents
        </button>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginTop: 14 }}>
          <div>
            <h2 style={{
              fontSize: 22,
              fontWeight: 600,
              color: '#FFF',
              margin: '0 0 6px',
              letterSpacing: '-0.01em',
              fontFamily: 'var(--font-family-primary, Inter, sans-serif)',
            }}>
              Voice Calling Agent
            </h2>
            <p style={{
              fontSize: 13,
              color: 'rgba(255,255,255,0.38)',
              margin: 0,
              fontFamily: 'var(--font-family-primary, Inter, sans-serif)',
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
                color: '#FFF',
                background: 'rgba(255,255,255,0.1)',
                border: '1px solid rgba(255,255,255,0.18)',
                borderRadius: 10,
                cursor: 'pointer',
                fontFamily: 'var(--font-family-primary, Inter, sans-serif)',
                whiteSpace: 'nowrap',
                flexShrink: 0,
                transition: 'all 0.2s',
                letterSpacing: '0.01em',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = 'rgba(255,255,255,0.15)'
                e.currentTarget.style.borderColor = 'rgba(255,255,255,0.25)'
                e.currentTarget.style.transform = 'translateY(-1px)'
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = 'rgba(255,255,255,0.1)'
                e.currentTarget.style.borderColor = 'rgba(255,255,255,0.18)'
                e.currentTarget.style.transform = 'translateY(0)'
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
                color: '#FFF',
                background: 'rgba(255,255,255,0.1)',
                border: '1px solid rgba(255,255,255,0.18)',
                borderRadius: 10,
                cursor: 'pointer',
                fontFamily: 'var(--font-family-primary, Inter, sans-serif)',
                whiteSpace: 'nowrap',
                flexShrink: 0,
                transition: 'all 0.2s',
                letterSpacing: '0.01em',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = 'rgba(255,255,255,0.15)'
                e.currentTarget.style.borderColor = 'rgba(255,255,255,0.25)'
                e.currentTarget.style.transform = 'translateY(-1px)'
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = 'rgba(255,255,255,0.1)'
                e.currentTarget.style.borderColor = 'rgba(255,255,255,0.18)'
                e.currentTarget.style.transform = 'translateY(0)'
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
            border: '3px solid rgba(255,255,255,0.08)',
            borderTopColor: 'rgba(255,255,255,0.5)',
            borderRadius: '50%',
            animation: 'spin 0.8s linear infinite',
          }} />
          <span style={{
            fontSize: 13,
            color: 'rgba(255,255,255,0.3)',
            fontFamily: 'var(--font-family-primary, Inter, sans-serif)',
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
          color: 'rgba(255,255,255,0.25)',
          fontSize: 14,
          fontFamily: 'var(--font-family-primary, Inter, sans-serif)',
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
