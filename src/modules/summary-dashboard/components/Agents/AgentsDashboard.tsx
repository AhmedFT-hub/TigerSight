import { useCallback, lazy, Suspense } from 'react'
import type { TabId } from '../../types/metrics'
import { getAgents } from '../../data/agentsService'
import AgentCard from './AgentCard'
import VoiceAgentPage from './VoiceAgentPage'
import CreateAssistantForm from './CreateAssistantForm'
import VoiceAgentPlayground from './VoiceAgentPlayground'

const NetworkOptimizer = lazy(() => import('../../../network-optimization/index'))

interface AgentsDashboardProps {
  activeTab: TabId
  onTabChange: (tab: TabId) => void
}

export default function AgentsDashboard({ activeTab, onTabChange }: AgentsDashboardProps) {
  const agents = getAgents()

  const handleAgentClick = useCallback((tabId: string) => {
    onTabChange(tabId as TabId)
  }, [onTabChange])

  // ── Sub-view: Network Optimizer ──
  if (activeTab === 'agents-network-optimizer') {
    return (
      <div style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden' }}>
        <button
          type="button"
          onClick={() => onTabChange('agents' as TabId)}
          style={{
            position: 'absolute',
            top: 12,
            left: 12,
            zIndex: 40,
            padding: '6px 14px',
            borderRadius: 8,
            border: '1px solid rgba(255,255,255,0.12)',
            background: 'rgba(2,4,8,0.7)',
            backdropFilter: 'blur(12px)',
            WebkitBackdropFilter: 'blur(12px)',
            color: 'rgba(255,255,255,0.6)',
            fontSize: 11,
            fontWeight: 500,
            cursor: 'pointer',
            fontFamily: "'JetBrains Mono', 'Inter', sans-serif",
            letterSpacing: '0.04em',
          }}
        >
          ← BACK
        </button>
        <Suspense fallback={<div style={{ color: 'rgba(255,255,255,0.5)', fontSize: 14, padding: 24 }}>Loading Network Optimizer...</div>}>
          <NetworkOptimizer />
        </Suspense>
      </div>
    )
  }

  // ── Sub-view: Playground ──
  if (activeTab === 'agents-voice-playground') {
    return (
      <div style={{ padding: '24px 24px' }}>
        <VoiceAgentPlayground
          onBack={() => onTabChange('agents-voice' as TabId)}
        />
      </div>
    )
  }

  // ── Sub-view: Create assistant form ──
  if (activeTab === 'agents-voice-create') {
    return (
      <div style={{ padding: '24px 24px' }}>
        <CreateAssistantForm
          onSave={() => onTabChange('agents-voice' as TabId)}
          onCancel={() => onTabChange('agents-voice' as TabId)}
        />
      </div>
    )
  }

  // ── Sub-view: Voice agent page ──
  if (activeTab === 'agents-voice') {
    return (
      <div style={{ padding: '24px 24px' }}>
        <VoiceAgentPage
          onCreateClick={() => onTabChange('agents-voice-create' as TabId)}
          onPlaygroundClick={() => onTabChange('agents-voice-playground' as TabId)}
          onBack={() => onTabChange('agents' as TabId)}
        />
      </div>
    )
  }

  // ── Default: Agent cards grid ──
  return (
    <div style={{ padding: '24px 24px' }}>
      <div style={{ marginBottom: 32 }}>
        <h2 style={{
          fontSize: 22,
          fontWeight: 600,
          color: '#FFFFFF',
          margin: '0 0 8px',
          letterSpacing: '-0.01em',
          fontFamily: 'var(--font-family-primary, Inter, sans-serif)',
        }}>
          Agents
        </h2>
        <p style={{
          fontSize: 13,
          color: 'rgba(255,255,255,0.38)',
          margin: 0,
          fontFamily: 'var(--font-family-primary, Inter, sans-serif)',
          lineHeight: 1.5,
        }}>
          AI-powered agents that automate control tower operations
        </p>
      </div>

      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fill, minmax(310px, 1fr))',
        gap: 20,
      }}>
        {agents.map((agent) => (
          <AgentCard
            key={agent.id}
            agent={agent}
            onClick={() => handleAgentClick(agent.tabId)}
          />
        ))}
      </div>
    </div>
  )
}
