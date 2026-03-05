import { useCallback } from 'react'
import type { TabId } from '../../types/metrics'
import { getAgents } from '../../data/agentsService'
import AgentCard from './AgentCard'
import VoiceAgentPage from './VoiceAgentPage'
import CreateAssistantForm from './CreateAssistantForm'
import VoiceAgentPlayground from './VoiceAgentPlayground'

interface AgentsDashboardProps {
  activeTab: TabId
  onTabChange: (tab: TabId) => void
}

export default function AgentsDashboard({ activeTab, onTabChange }: AgentsDashboardProps) {
  const agents = getAgents()

  const handleAgentClick = useCallback((tabId: string) => {
    onTabChange(tabId as TabId)
  }, [onTabChange])

  // ── Sub-view: Playground ──
  if (activeTab === 'agents-voice-playground') {
    return (
      <div style={{ padding: '24px 16px' }}>
        <VoiceAgentPlayground
          onBack={() => onTabChange('agents-voice' as TabId)}
        />
      </div>
    )
  }

  // ── Sub-view: Create assistant form ──
  if (activeTab === 'agents-voice-create') {
    return (
      <div style={{ padding: '24px 16px' }}>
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
      <div style={{ padding: '24px 16px' }}>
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
    <div style={{ padding: '24px 16px' }}>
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
