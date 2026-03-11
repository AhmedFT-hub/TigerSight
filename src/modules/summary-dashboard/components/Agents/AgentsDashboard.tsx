import { useCallback, lazy, Suspense } from 'react'
import type { TabId } from '../../types/metrics'
import { getAgents } from '../../data/agentsService'
import AgentCard from './AgentCard'
import VoiceAgentPage from './VoiceAgentPage'
import CreateAssistantForm from './CreateAssistantForm'
import VoiceAgentPlayground from './VoiceAgentPlayground'
import SentryAgentPage from './SentryAgentPage'
import { C, FONT_D, FONT_M, FONT_B } from './agentTheme'

const NetworkOptimizer = lazy(() => import('../../../network-optimization/index'))
const DiversionDetection = lazy(() => import('../../../diversion-detection/index'))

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
            border: `1px solid ${C.border}`,
            background: `${C.bg}B3`,
            backdropFilter: 'blur(12px)',
            WebkitBackdropFilter: 'blur(12px)',
            color: `${C.text}99`,
            fontSize: 11,
            fontWeight: 500,
            cursor: 'pointer',
            fontFamily: FONT_M,
            letterSpacing: '0.04em',
          }}
        >
          ← BACK
        </button>
        <Suspense fallback={<div style={{ color: `${C.text}80`, fontSize: 14, padding: 24 }}>Loading Optima...</div>}>
          <NetworkOptimizer />
        </Suspense>
      </div>
    )
  }

  // ── Sub-view: Diversion Detection ──
  if (activeTab === 'agents-diversion-detection') {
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
            border: `1px solid ${C.border}`,
            background: `${C.bg}B3`,
            backdropFilter: 'blur(12px)',
            WebkitBackdropFilter: 'blur(12px)',
            color: `${C.text}99`,
            fontSize: 11,
            fontWeight: 500,
            cursor: 'pointer',
            fontFamily: FONT_M,
            letterSpacing: '0.04em',
          }}
        >
          ← BACK
        </button>
        <Suspense fallback={<div style={{ color: `${C.text}80`, fontSize: 14, padding: 24 }}>Loading Diversion Detection...</div>}>
          <DiversionDetection />
        </Suspense>
      </div>
    )
  }

  // ── Sub-view: Sentry ──
  if (activeTab === 'agents-sentry') {
    return (
      <div style={{ padding: '24px 24px' }}>
        <SentryAgentPage
          onBack={() => onTabChange('agents' as TabId)}
        />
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
          color: C.text,
          margin: '0 0 8px',
          letterSpacing: '-0.01em',
          fontFamily: FONT_D,
        }}>
          Agents
        </h2>
        <p style={{
          fontSize: 13,
          color: C.muted,
          margin: 0,
          fontFamily: FONT_B,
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
