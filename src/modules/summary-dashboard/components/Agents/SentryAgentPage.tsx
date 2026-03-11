import { useState, useEffect, useCallback, useMemo, type CSSProperties } from 'react'
import { C, FONT_D, FONT_B, FONT_M, GLASS } from './agentTheme'
import { fetchSentrySubAgents, type SentrySubAgent } from '../../data/sentryAgentService'
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell,
  AreaChart, Area, Legend,
  PieChart, Pie,
} from 'recharts'

/* ─── Static data imports ─── */
import staticKpis from '../../data/sentry-evals/kpis.json'
import staticFunnel from '../../data/sentry-evals/funnel.json'
import staticQuality from '../../data/sentry-evals/resolution-quality.json'
import staticBusinessValue from '../../data/sentry-evals/business-value.json'
import staticBenchmark from '../../data/sentry-evals/agent-benchmark.json'
import staticSeverity from '../../data/sentry-evals/severity.json'
import staticIncidentTypes from '../../data/sentry-evals/incident-types.json'
import staticTimeline from '../../data/sentry-evals/timeline.json'
import staticSystemLearnings from '../../data/sentry-evals/system-learnings.json'
import staticCombinedLearnings from '../../data/sentry-evals/combined-learnings.json'
import staticTransactions from '../../data/sentry-evals/transactions.json'
import staticFilterOptions from '../../data/sentry-evals/filter-options.json'

/* ─── Types ─── */
interface KPIs { total_incidents: number; critical_incidents: number; auto_resolved_pct: number; manual_intervention_pct: number; avg_resolution_tat: number; p90_resolution_tat: number; shipment_value_protected: number; ai_value_delivered: number; avg_confidence_score: number }
interface FunnelStage { stage: string; count: number; pct: number }
interface ResolutionQuality { auto_resolution_success_rate: number; escalation_rate: number; reopen_rate: number; false_positive_rate: number; p50_resolution_time: number; p90_resolution_time: number }
interface BusinessValue { risk_avoided: { shipment_value_protected: number }; cost_avoided: { penalty_avoided: number; delay_cost_avoided: number; detention_avoided: number; total: number }; productivity_gain: { manual_hours_saved: number; calls_avoided: number; value: number }; ai_value_delivered: number }
interface AgentBenchmark { agent_type: string; incident_type: string; incidents_handled: number; auto_resolution_rate: number; avg_resolution_tat: number; reopen_rate: number }
interface SeverityItem { severity: string; count: number }
interface IncidentTypeItem { incident_type: string; count: number }
interface TimelineItem { date: string; total: number; auto_resolved: number; critical: number }
interface SystemLearning { incident_type: string; agent_type: string; pattern: string; auto_resolution_rate: number; avg_tat: number | null; key_insight: string; source: string }
interface Transaction { id: string; alert_id: string; alert_name: string; alert_text: string; status: string; severity: string; resolution_tat_minutes: number | null; computed_confidence_score: number | null; performance_summary: string | null; company_name: string | null; route: string | null; location: string | null; alert_generated_at: string; alert_updated_at: string; is_auto_resolved: boolean }
interface Filters { date_from?: string; date_to?: string; incident_type?: string; severity?: string; status?: string }

/* ─── Colors ─── */
const ACC = C.accent        // #FE8E11 orange
const ACC_RGB = '254,142,17'
const CYAN = '#00D4FF'
const PURPLE = '#A855F7'
const GREEN = C.success     // #00FF88
const RED = C.danger        // #FF3366
const BLUE = '#3B82F6'
const AMBER = C.warning     // #FFB800

const SEVERITY_COLORS: Record<string, string> = { CRITICAL: RED, HIGH: AMBER, MEDIUM: BLUE, LOW: GREEN }
const FUNNEL_COLORS = [CYAN, BLUE, PURPLE, GREEN, AMBER, '#6366F1', RED]
const BAR_COLORS = [CYAN, BLUE, PURPLE, GREEN, AMBER, '#EC4899', '#6366F1', '#14B8A6', ACC, '#A855F7', '#22D3EE', '#84CC16']

const TOOLTIP_STYLE = { background: C.surface, border: `1px solid ${C.border}`, borderRadius: 8, color: C.text }

/* ─── Format helpers ─── */
function fmtNum(n: number | null | undefined): string {
  if (n == null) return '—'
  if (n >= 10_000_000) return `${(n / 10_000_000).toFixed(1)}Cr`
  if (n >= 100_000) return `${(n / 100_000).toFixed(1)}L`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`
  return n.toLocaleString('en-IN')
}
function fmtCur(n: number | null | undefined): string { return n == null ? '—' : `₹${fmtNum(n)}` }
function fmtMin(mins: number | null | undefined): string {
  if (mins == null) return '—'
  if (mins < 60) return `${Math.round(mins)}m`
  const h = Math.floor(mins / 60), m = Math.round(mins % 60)
  if (h >= 24) return `${Math.floor(h / 24)}d ${h % 24}h`
  return `${h}h ${m}m`
}
function fmtPct(n: number | null | undefined): string { return n == null ? '—' : `${n.toFixed(1)}%` }
function fmtDate(s: string | null | undefined): string {
  if (!s) return '—'
  return new Date(s).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}
function incLabel(name: string): string { return name.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()) }

/* ─── Shared UI primitives ─── */

/* (card primitives inlined into each component) */

function SectionCard({ title, accent, children, description }: { title: string; accent: string; children: React.ReactNode; description?: string }) {
  return (
    <div style={{
      position: 'relative', borderRadius: 18, overflow: 'hidden',
      background: `linear-gradient(160deg, ${C.surface}EE, ${C.bg}EE)`,
      border: `1px solid ${C.border}`,
      backdropFilter: 'blur(24px)', WebkitBackdropFilter: 'blur(24px)',
    }}>
      {/* Accent top edge */}
      <div style={{ height: 2, background: `linear-gradient(90deg, transparent, ${accent}, transparent)`, opacity: 0.7 }} />
      <div style={{
        padding: '16px 24px 12px', display: 'flex', alignItems: 'center', gap: 12,
        borderBottom: `1px solid ${C.border}40`,
      }}>
        <div style={{ width: 4, height: 20, borderRadius: 2, background: accent, flexShrink: 0 }} />
        <div>
          <div style={{ fontSize: 13, fontWeight: 700, color: C.text, fontFamily: FONT_D, letterSpacing: '-0.01em' }}>{title}</div>
          {description && <div style={{ fontSize: 11, color: C.muted, marginTop: 2, fontFamily: FONT_B, lineHeight: 1.4 }}>{description}</div>}
        </div>
      </div>
      <div>{children}</div>
    </div>
  )
}

function Shimmer({ height = 200 }: { height?: number }) {
  return (
    <>
      <div style={{ height, borderRadius: 10, background: 'linear-gradient(90deg, rgba(255,255,255,0.02) 25%, rgba(255,255,255,0.05) 50%, rgba(255,255,255,0.02) 75%)', backgroundSize: '200% 100%', animation: 'sentry-shimmer 1.5s ease-in-out infinite' }} />
      <style>{`@keyframes sentry-shimmer { 0% { background-position: -200% 0; } 100% { background-position: 200% 0; } }`}</style>
    </>
  )
}

/* ─── Props ─── */
interface SentryAgentPageProps { onBack: () => void }

/* ─── Priority colors for sub-agent cards ─── */
const PRIORITY_COLORS: Record<string, { bg: string; color: string }> = {
  HIGH: { bg: 'rgba(239,68,68,0.12)', color: '#EF4444' },
  MEDIUM: { bg: 'rgba(251,191,36,0.12)', color: '#FBBF24' },
  LOW: { bg: 'rgba(107,114,128,0.12)', color: '#6B7280' },
}

/* ─── EVAL TABS ─── */
const EVAL_TABS = [
  { key: 'overview', label: 'Overview' },
  { key: 'business', label: 'Business Value' },
  { key: 'learnings', label: 'Learnings' },
  { key: 'transactions', label: 'Transactions' },
] as const

/* ══════════════════════════════════════════════ */
/* ─── Main Component ─── */
/* ══════════════════════════════════════════════ */

export default function SentryAgentPage({ onBack }: SentryAgentPageProps) {
  const [view, setView] = useState<'agents' | 'evals'>('agents')
  const [agents, setAgents] = useState<SentrySubAgent[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    fetchSentrySubAgents().then(result => {
      setAgents(result)
      setLoading(false)
    })
  }, [])

  const activeAgents = agents.filter(a => a.isActive)
  const inactiveAgents = agents.filter(a => !a.isActive)

  // ── Evals view ──
  if (view === 'evals') {
    return <SentryEvalsView onBack={() => setView('agents')} />
  }

  // ── Default: Sub-agents view ──
  return (
    <div style={{ maxWidth: 900 }}>
      {/* Back button */}
      <button type="button" onClick={onBack} style={{
        padding: '6px 14px', borderRadius: 8, border: `1px solid ${C.border}`,
        background: 'transparent', color: `${C.text}99`, fontSize: 11, fontWeight: 500,
        cursor: 'pointer', fontFamily: FONT_M, letterSpacing: '0.04em', marginBottom: 24,
      }}>
        ← BACK
      </button>

      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 8 }}>
        <div style={{
          width: 48, height: 48, borderRadius: 14,
          background: `linear-gradient(135deg, rgba(${ACC_RGB}, 0.15), rgba(${ACC_RGB}, 0.05))`,
          border: `1px solid rgba(${ACC_RGB}, 0.2)`,
          display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 24,
        }}>🛡️</div>
        <div>
          <h2 style={{ fontSize: 22, fontWeight: 600, color: C.text, margin: 0, letterSpacing: '-0.01em', fontFamily: FONT_D }}>
            Sentry
          </h2>
          <p style={{ fontSize: 13, color: C.muted, margin: '4px 0 0', fontFamily: FONT_B }}>
            Exception Agent — Automated alert detection, triage, and resolution
          </p>
        </div>
        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 12 }}>
          {/* Evals button */}
          <button type="button" onClick={() => setView('evals')} style={{
            padding: '7px 16px', borderRadius: 8,
            border: `1px solid rgba(${ACC_RGB}, 0.3)`,
            background: `rgba(${ACC_RGB}, 0.08)`,
            color: ACC, fontSize: 12, fontWeight: 600,
            cursor: 'pointer', fontFamily: FONT_M, letterSpacing: '0.02em',
            transition: 'all 0.2s',
            display: 'flex', alignItems: 'center', gap: 6,
          }}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={ACC} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 3v18h18" /><path d="M18 17V9" /><path d="M13 17V5" /><path d="M8 17v-3" />
            </svg>
            Evals
          </button>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={{ width: 8, height: 8, borderRadius: '50%', background: GREEN, boxShadow: `0 0 8px ${GREEN}80` }} />
            <span style={{ fontSize: 12, fontWeight: 600, color: GREEN, fontFamily: FONT_M }}>ONLINE</span>
          </div>
        </div>
      </div>

      {/* Stats bar */}
      <div style={{ display: 'flex', gap: 12, marginTop: 20, marginBottom: 28 }}>
        {[
          { label: 'Workflows', value: agents.length, color: C.text },
          { label: 'Published', value: activeAgents.length, color: GREEN },
          { label: 'Inactive', value: inactiveAgents.length, color: C.muted },
        ].map(stat => (
          <div key={stat.label} style={{
            flex: 1, padding: '14px 16px', borderRadius: 12,
            ...GLASS, border: `1px solid ${C.border}`,
          }}>
            <div style={{ fontSize: 10, fontWeight: 500, color: C.muted, fontFamily: FONT_M, letterSpacing: '0.06em', textTransform: 'uppercase', marginBottom: 6 }}>
              {stat.label}
            </div>
            <div style={{ fontSize: 24, fontWeight: 700, color: stat.color, fontFamily: FONT_D }}>
              {loading ? '—' : stat.value}
            </div>
          </div>
        ))}
      </div>

      {/* Sub-agents list */}
      <div style={{ marginBottom: 16 }}>
        <h3 style={{
          fontSize: 14, fontWeight: 600, color: `${C.text}CC`,
          margin: '0 0 14px', fontFamily: FONT_D, letterSpacing: '-0.01em',
        }}>
          Deployed Workflows
        </h3>
      </div>

      {loading ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {[1, 2, 3, 4].map(i => (
            <div key={i} style={{
              height: 80, borderRadius: 12,
              background: 'linear-gradient(90deg, rgba(255,255,255,0.02) 25%, rgba(255,255,255,0.04) 50%, rgba(255,255,255,0.02) 75%)',
              backgroundSize: '200% 100%',
              animation: 'sentry-shimmer 1.5s ease-in-out infinite',
            }} />
          ))}
          <style>{`@keyframes sentry-shimmer { 0% { background-position: -200% 0; } 100% { background-position: 200% 0; } }`}</style>
        </div>
      ) : agents.length === 0 ? (
        <div style={{
          padding: '40px 20px', textAlign: 'center',
          ...GLASS, border: `1px solid ${C.border}`, borderRadius: 12,
        }}>
          <div style={{ fontSize: 28, marginBottom: 10, opacity: 0.3 }}>🛡️</div>
          <div style={{ fontSize: 13, color: `${C.text}60`, fontWeight: 500 }}>No workflows configured</div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {agents.map((agent) => {
            const inactive = !agent.isActive
            const prioStyle = PRIORITY_COLORS[agent.priority ?? ''] ?? null
            return (
              <div key={agent.id} style={{
                padding: '16px 18px', borderRadius: 12,
                ...GLASS,
                border: `1px solid ${inactive ? C.border : `rgba(${ACC_RGB}, 0.15)`}`,
                opacity: inactive ? 0.6 : 1,
                transition: 'all 0.2s',
              }}>
                {/* Top row: status dot + name + badges */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{
                    width: 10, height: 10, borderRadius: '50%', flexShrink: 0,
                    background: inactive ? C.muted : ACC,
                    boxShadow: inactive ? 'none' : `0 0 8px rgba(${ACC_RGB}, 0.5)`,
                  }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{
                      fontSize: 14, fontWeight: 600,
                      color: inactive ? `${C.text}80` : C.text,
                      fontFamily: FONT_B,
                    }}>
                      {agent.name}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexShrink: 0 }}>
                    {prioStyle && (
                      <span style={{
                        fontSize: 9, fontWeight: 700, padding: '2px 7px', borderRadius: 5,
                        background: prioStyle.bg, color: prioStyle.color,
                        fontFamily: FONT_M, textTransform: 'uppercase', letterSpacing: '0.04em',
                      }}>
                        {agent.priority}
                      </span>
                    )}
                    <span style={{
                      fontSize: 10, fontWeight: 600, padding: '3px 8px', borderRadius: 6,
                      background: inactive ? `${C.border}` : `rgba(${ACC_RGB}, 0.12)`,
                      color: inactive ? C.muted : ACC,
                      fontFamily: FONT_M,
                    }}>
                      {agent.status === 'PUBLISHED' ? `v${agent.version}` : agent.status}
                    </span>
                    <div style={{
                      width: 28, height: 28, borderRadius: 8,
                      background: inactive ? `${C.border}80` : `rgba(${ACC_RGB}, 0.08)`,
                      border: `1px solid ${inactive ? C.border : `rgba(${ACC_RGB}, 0.15)`}`,
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      fontSize: 12,
                    }}>
                      {inactive ? '⏸' : '✦'}
                    </div>
                  </div>
                </div>

                {/* Description */}
                {agent.description && (
                  <div style={{
                    fontSize: 12, color: C.muted, marginTop: 6,
                    fontFamily: FONT_B, lineHeight: 1.4,
                  }}>
                    {agent.description}
                  </div>
                )}

                {/* Escalation levels */}
                {agent.escalationLevels.length > 0 && (
                  <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 8 }}>
                    {agent.escalationLevels.map((level) => (
                      <span key={level} style={{
                        fontSize: 9, fontWeight: 500, padding: '2px 7px', borderRadius: 5,
                        background: `${C.border}`,
                        color: `${C.text}60`,
                        fontFamily: FONT_M,
                      }}>
                        {level}
                      </span>
                    ))}
                  </div>
                )}

                {/* Code identifier */}
                <div style={{
                  fontSize: 10, color: `${C.text}25`, marginTop: 6,
                  fontFamily: FONT_M,
                }}>
                  {agent.code} · {agent.fteid}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

/* ══════════════════════════════════════════════ */
/* ─── Sentry Evals View — Redesigned ─── */
/* ══════════════════════════════════════════════ */

function SentryEvalsView({ onBack }: { onBack: () => void }) {
  const [activeTab, setActiveTab] = useState<string>('overview')
  const [filters, setFilters] = useState<Filters>({})

  const updateFilter = useCallback((key: keyof Filters, value: string | undefined) => {
    setFilters(prev => {
      const next = { ...prev }
      if (!value) delete next[key]; else (next as Record<string, string>)[key] = value
      return next
    })
  }, [])

  const kpis = staticKpis as KPIs
  const funnel = staticFunnel as FunnelStage[]
  const quality = staticQuality as ResolutionQuality
  const businessValue = staticBusinessValue as BusinessValue
  const benchmark = staticBenchmark as AgentBenchmark[]
  const severity = staticSeverity as SeverityItem[]
  const incidentTypes = staticIncidentTypes as IncidentTypeItem[]
  const timeline = staticTimeline as TimelineItem[]
  const systemLearnings = staticSystemLearnings as SystemLearning[]
  const combinedLearnings = staticCombinedLearnings as SystemLearning[]
  const transactions = (staticTransactions as { data: Transaction[] }).data

  return (
    <div style={{ maxWidth: 1400 }}>
      <style>{`
        @keyframes eval-glow-pulse { 0%,100% { opacity: 0.6; } 50% { opacity: 1; } }
        @keyframes eval-bar-fill { from { transform: scaleX(0); } to { transform: scaleX(1); } }
        @keyframes eval-number-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
        @keyframes eval-shimmer { 0% { background-position: -200% 0; } 100% { background-position: 200% 0; } }
      `}</style>

      {/* Back */}
      <button type="button" onClick={onBack} style={{
        padding: '6px 14px', borderRadius: 8, border: `1px solid ${C.border}`,
        background: 'transparent', color: `${C.text}99`, fontSize: 11, fontWeight: 500,
        cursor: 'pointer', fontFamily: FONT_M, letterSpacing: '0.04em', marginBottom: 20,
      }}>
        ← BACK TO SENTRY
      </button>

      {/* ── Hero header with gradient border ── */}
      <div style={{
        position: 'relative', borderRadius: 20, padding: 1, marginBottom: 28,
        background: `linear-gradient(135deg, ${ACC}40, ${CYAN}30, ${PURPLE}30, ${ACC}20)`,
      }}>
        <div style={{
          borderRadius: 19, padding: '28px 32px',
          background: `linear-gradient(135deg, ${C.bg}, ${C.surface})`,
          position: 'relative', overflow: 'hidden',
        }}>
          {/* Background mesh */}
          <div style={{ position: 'absolute', inset: 0, opacity: 0.03, backgroundImage: `radial-gradient(${ACC} 1px, transparent 1px)`, backgroundSize: '24px 24px', pointerEvents: 'none' }} />
          <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 20 }}>
            <div style={{
              width: 56, height: 56, borderRadius: 16,
              background: `linear-gradient(135deg, rgba(${ACC_RGB}, 0.2), rgba(${ACC_RGB}, 0.05))`,
              border: `1px solid rgba(${ACC_RGB}, 0.3)`,
              display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 28,
              boxShadow: `0 0 40px rgba(${ACC_RGB}, 0.15)`,
            }}>🛡️</div>
            <div style={{ flex: 1 }}>
              <h2 style={{ fontSize: 26, fontWeight: 700, color: C.text, margin: 0, fontFamily: FONT_D, letterSpacing: '-0.02em' }}>
                Agent Performance
              </h2>
              <p style={{ fontSize: 13, color: C.muted, margin: '4px 0 0', fontFamily: FONT_B }}>
                Sentry AI — Control Tower Exception Resolution Engine
              </p>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{
                width: 10, height: 10, borderRadius: '50%', background: GREEN,
                boxShadow: `0 0 12px ${GREEN}80`,
                animation: 'eval-glow-pulse 2s ease-in-out infinite',
              }} />
              <span style={{ fontSize: 12, fontWeight: 600, color: GREEN, fontFamily: FONT_M }}>LIVE</span>
            </div>
          </div>
        </div>
      </div>

      {/* ── Filters ── */}
      <FiltersBar filters={filters} onFilterChange={updateFilter} onClear={() => setFilters({})} />

      {/* ── Tab navigation — pill style ── */}
      <div style={{
        display: 'flex', gap: 4, marginBottom: 28, padding: 4, borderRadius: 14,
        background: `${C.surface}CC`, border: `1px solid ${C.border}`, width: 'fit-content',
      }}>
        {EVAL_TABS.map(tab => {
          const active = activeTab === tab.key
          return (
            <button key={tab.key} type="button" onClick={() => setActiveTab(tab.key)} style={{
              padding: '9px 22px', borderRadius: 10, fontSize: 13, fontWeight: active ? 600 : 500,
              fontFamily: FONT_B, cursor: 'pointer', border: 'none', transition: 'all 0.25s cubic-bezier(0.22,1,0.36,1)',
              background: active ? `linear-gradient(135deg, rgba(${ACC_RGB}, 0.18), rgba(${ACC_RGB}, 0.08))` : 'transparent',
              color: active ? ACC : `${C.text}50`,
              boxShadow: active ? `0 2px 16px rgba(${ACC_RGB}, 0.12), inset 0 1px 0 rgba(${ACC_RGB}, 0.1)` : 'none',
            }}>
              {tab.label}
            </button>
          )
        })}
      </div>

      {/* ── Tab content ── */}
      {activeTab === 'overview' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
          <KPIStrip data={kpis} />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
            <IncidentFunnelChart data={funnel} />
            <ResolutionQualityPanel data={quality} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
            <TimelineChartView data={timeline} />
            <SeverityChartView data={severity} />
          </div>
          <IncidentTypeChartView data={incidentTypes} />
        </div>
      )}

      {activeTab === 'business' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
          <BusinessValuePanelView data={businessValue} />
          <AgentBenchmarkView data={benchmark} />
        </div>
      )}

      {activeTab === 'learnings' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
          <LongStoppageLearningsView />
          <SemanticLearningsView systemData={systemLearnings} combinedData={combinedLearnings} />
        </div>
      )}

      {activeTab === 'transactions' && (
        <TransactionDrilldownView data={transactions} />
      )}
    </div>
  )
}

/* ══════════════════════════════════════════════ */
/* ─── Filters Bar ─── */
/* ══════════════════════════════════════════════ */

function FiltersBar({ filters, onFilterChange, onClear }: { filters: Filters; onFilterChange: (k: keyof Filters, v: string | undefined) => void; onClear: () => void }) {
  const activeCount = Object.keys(filters).length

  const chipStyle = (active: boolean): CSSProperties => ({
    padding: '7px 16px', borderRadius: 10, fontSize: 12, fontWeight: active ? 600 : 500,
    fontFamily: FONT_B, cursor: 'pointer',
    border: `1px solid ${active ? `rgba(${ACC_RGB}, 0.4)` : C.border}`,
    background: active ? `rgba(${ACC_RGB}, 0.1)` : `${C.surface}80`,
    color: active ? ACC : `${C.text}60`, transition: 'all 0.2s',
  })

  return (
    <div style={{ margin: '12px 0 20px', display: 'flex', alignItems: 'center', gap: 10 }}>
      <span style={{ fontSize: 10, fontWeight: 700, color: `${C.text}35`, fontFamily: FONT_M, letterSpacing: '0.08em', textTransform: 'uppercase' }}>Filter</span>
      <FilterDropdown label="Incident Type" value={filters.incident_type} options={staticFilterOptions.incident_types.map(t => ({ label: incLabel(t), value: t }))} onChange={v => onFilterChange('incident_type', v)} chipStyle={chipStyle} />
      <FilterDropdown label="Severity" value={filters.severity} options={staticFilterOptions.severities.map(s => ({ label: s, value: s }))} onChange={v => onFilterChange('severity', v)} chipStyle={chipStyle} />
      <FilterDropdown label="Status" value={filters.status} options={staticFilterOptions.statuses.map(s => ({ label: s.replace(/_/g, ' '), value: s }))} onChange={v => onFilterChange('status', v)} chipStyle={chipStyle} />
      {activeCount > 0 && (
        <button type="button" onClick={onClear} style={{
          fontSize: 11, color: RED, cursor: 'pointer', background: 'none', border: 'none',
          fontFamily: FONT_M, fontWeight: 600, padding: '4px 8px',
        }}>Clear ({activeCount})</button>
      )}
    </div>
  )
}

function FilterDropdown({ label, value, options, onChange, chipStyle }: { label: string; value?: string; options: { label: string; value: string }[]; onChange: (v: string | undefined) => void; chipStyle: (active: boolean) => CSSProperties }) {
  const [open, setOpen] = useState(false)
  const active = !!value
  return (
    <div style={{ position: 'relative' }}>
      <button type="button" onClick={() => setOpen(!open)} style={chipStyle(active)}>
        {active ? options.find(o => o.value === value)?.label ?? label : label} ▾
      </button>
      {open && (
        <>
          <div style={{ position: 'fixed', inset: 0, zIndex: 40 }} onClick={() => setOpen(false)} />
          <div style={{
            position: 'absolute', top: '100%', marginTop: 6, left: 0, zIndex: 50,
            minWidth: 220, maxHeight: 280, overflowY: 'auto',
            background: `${C.surface}F5`, backdropFilter: 'blur(16px)', WebkitBackdropFilter: 'blur(16px)',
            border: `1px solid ${C.border}`, borderRadius: 14,
            boxShadow: '0 12px 40px rgba(0,0,0,0.5)',
          }}>
            <button type="button" onClick={() => { onChange(undefined); setOpen(false) }} style={{ display: 'block', width: '100%', textAlign: 'left', padding: '11px 18px', fontSize: 12, fontWeight: !value ? 600 : 400, color: !value ? ACC : `${C.text}70`, background: !value ? `rgba(${ACC_RGB}, 0.06)` : 'none', border: 'none', cursor: 'pointer', fontFamily: FONT_B }}>All</button>
            {options.map(o => (
              <button key={o.value} type="button" onClick={() => { onChange(o.value); setOpen(false) }} style={{ display: 'block', width: '100%', textAlign: 'left', padding: '11px 18px', fontSize: 12, fontWeight: value === o.value ? 600 : 400, color: value === o.value ? ACC : `${C.text}70`, background: value === o.value ? `rgba(${ACC_RGB}, 0.08)` : 'none', border: 'none', cursor: 'pointer', fontFamily: FONT_B, transition: 'all 0.15s' }}>
                {o.label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

/* ══════════════════════════════════════════════ */
/* ─── KPI Strip ─── */
/* ══════════════════════════════════════════════ */

function KPIStrip({ data }: { data: KPIs }) {
  // Hero row — the 3 most important metrics, big and prominent
  const heroes = [
    { label: 'Auto Resolution Rate', value: fmtPct(data.auto_resolved_pct), raw: data.auto_resolved_pct, color: GREEN, icon: '⚡', suffix: '', delta: '+12.3%', deltaUp: true },
    { label: 'Total Incidents Handled', value: fmtNum(data.total_incidents), raw: 100, color: ACC, icon: '🔥', suffix: '', delta: '19.3K processed', deltaUp: true },
    { label: 'AI Value Delivered', value: fmtCur(data.ai_value_delivered), raw: 100, color: CYAN, icon: '💎', suffix: '', delta: '₹39.7L saved', deltaUp: true },
  ]

  const secondary = [
    { label: 'Critical Incidents', value: fmtNum(data.critical_incidents), color: RED, pct: (data.critical_incidents / data.total_incidents) * 100 },
    { label: 'Manual Intervention', value: fmtPct(data.manual_intervention_pct), color: AMBER, pct: data.manual_intervention_pct },
    { label: 'Avg Resolution TAT', value: fmtMin(data.avg_resolution_tat), color: BLUE, pct: Math.min((data.avg_resolution_tat / data.p90_resolution_tat) * 100, 100) },
    { label: 'P90 TAT', value: fmtMin(data.p90_resolution_tat), color: PURPLE, pct: 90 },
    { label: 'Value Protected', value: fmtCur(data.shipment_value_protected), color: GREEN, pct: 80 },
    { label: 'Avg Confidence', value: fmtPct(data.avg_confidence_score), color: ACC, pct: data.avg_confidence_score },
  ]

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Hero KPIs */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16 }}>
        {heroes.map(h => (
          <div key={h.label} style={{
            position: 'relative', borderRadius: 18, padding: 1, overflow: 'hidden',
            background: `linear-gradient(135deg, ${h.color}50, ${h.color}10)`,
          }}>
            <div style={{
              borderRadius: 17, padding: '22px 24px', position: 'relative', overflow: 'hidden',
              background: `linear-gradient(145deg, ${C.bg}, ${C.surface})`,
            }}>
              {/* Radial accent glow */}
              <div style={{ position: 'absolute', top: -20, right: -20, width: 100, height: 100, borderRadius: '50%', background: h.color, opacity: 0.06, filter: 'blur(30px)', pointerEvents: 'none' }} />
              <div style={{ position: 'relative' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                  <span style={{ fontSize: 18 }}>{h.icon}</span>
                  <span style={{ fontSize: 10, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.08em', color: `${C.text}60`, fontFamily: FONT_M }}>{h.label}</span>
                </div>
                <div style={{
                  fontSize: 36, fontWeight: 800, fontFamily: FONT_D, letterSpacing: '-0.02em',
                  background: `linear-gradient(135deg, ${h.color}, ${h.color}BB)`,
                  WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent',
                  animation: 'eval-number-in 0.6s ease-out both',
                  lineHeight: 1.1,
                }}>
                  {h.value}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 10 }}>
                  <span style={{
                    fontSize: 10, fontWeight: 600, padding: '2px 8px', borderRadius: 6,
                    background: h.deltaUp ? 'rgba(0,255,136,0.1)' : 'rgba(255,51,102,0.1)',
                    color: h.deltaUp ? GREEN : RED,
                    fontFamily: FONT_M,
                  }}>
                    {h.deltaUp ? '↑' : '↓'} {h.delta}
                  </span>
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Secondary KPIs — compact with inline bar */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 10 }}>
        {secondary.map(s => (
          <div key={s.label} style={{
            ...GLASS, border: `1px solid ${C.border}`, borderRadius: 14, padding: '14px 16px',
            position: 'relative', overflow: 'hidden',
          }}>
            <div style={{ fontSize: 9, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em', color: C.muted, fontFamily: FONT_M, marginBottom: 8 }}>{s.label}</div>
            <div style={{ fontSize: 20, fontWeight: 700, color: s.color, fontFamily: FONT_D, marginBottom: 8, lineHeight: 1 }}>{s.value}</div>
            {/* Mini bar */}
            <div style={{ height: 3, borderRadius: 2, background: `${C.border}80`, overflow: 'hidden' }}>
              <div style={{
                height: '100%', borderRadius: 2, background: s.color,
                width: `${Math.min(s.pct, 100)}%`,
                transformOrigin: 'left', animation: 'eval-bar-fill 1s ease-out both',
              }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

/* ══════════════════════════════════════════════ */
/* ─── Incident Funnel ─── */
/* ══════════════════════════════════════════════ */

function IncidentFunnelChart({ data }: { data: FunnelStage[] }) {
  const max = data[0]?.count || 1
  return (
    <SectionCard title="Incident Funnel" accent={PURPLE} description="Pipeline flow — detection through resolution">
      <div style={{ padding: '20px 24px' }}>
        {/* Visual funnel bars */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {data.map((s, i) => {
            const pct = (s.count / max) * 100
            const color = FUNNEL_COLORS[i % FUNNEL_COLORS.length]
            return (
              <div key={s.stage} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={{ width: 90, fontSize: 11, fontWeight: 500, color: `${C.text}80`, fontFamily: FONT_B, textAlign: 'right', flexShrink: 0 }}>{s.stage}</div>
                <div style={{ flex: 1, position: 'relative', height: 32, borderRadius: 8, background: `${C.border}40`, overflow: 'hidden' }}>
                  <div style={{
                    position: 'absolute', inset: 0, borderRadius: 8,
                    background: `linear-gradient(90deg, ${color}CC, ${color}60)`,
                    width: `${pct}%`,
                    transformOrigin: 'left', animation: 'eval-bar-fill 0.8s ease-out both',
                    animationDelay: `${i * 0.08}s`,
                    boxShadow: `0 0 16px ${color}25`,
                  }} />
                  <div style={{
                    position: 'relative', zIndex: 1, height: '100%', display: 'flex', alignItems: 'center',
                    padding: '0 12px', gap: 8,
                  }}>
                    <span style={{ fontSize: 14, fontWeight: 700, color: C.text, fontFamily: FONT_D }}>{fmtNum(s.count)}</span>
                    <span style={{ fontSize: 10, color: `${C.text}50`, fontFamily: FONT_M }}>{s.pct}%</span>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
        {/* Conversion highlight */}
        <div style={{
          marginTop: 16, padding: '10px 14px', borderRadius: 10,
          background: `linear-gradient(135deg, rgba(0,255,136,0.06), rgba(0,255,136,0.02))`,
          border: `1px solid rgba(0,255,136,0.15)`,
          display: 'flex', alignItems: 'center', gap: 10,
        }}>
          <span style={{ fontSize: 18, fontWeight: 800, color: GREEN, fontFamily: FONT_D }}>{data.find(s => s.stage === 'Auto Resolved')?.pct ?? 0}%</span>
          <span style={{ fontSize: 11, color: `${C.text}70`, fontFamily: FONT_B }}>auto-resolved without human intervention</span>
        </div>
      </div>
    </SectionCard>
  )
}

/* ══════════════════════════════════════════════ */
/* ─── Resolution Quality ─── */
/* ══════════════════════════════════════════════ */

function ResolutionQualityPanel({ data }: { data: ResolutionQuality }) {
  const metrics = [
    { label: 'Auto Resolution', value: fmtPct(data.auto_resolution_success_rate), raw: data.auto_resolution_success_rate, color: GREEN, good: true },
    { label: 'Escalation Rate', value: fmtPct(data.escalation_rate), raw: data.escalation_rate, color: AMBER, good: data.escalation_rate < 5 },
    { label: 'Reopen Rate', value: fmtPct(data.reopen_rate), raw: data.reopen_rate, color: GREEN, good: true },
    { label: 'False Positives', value: fmtPct(data.false_positive_rate), raw: data.false_positive_rate, color: GREEN, good: true },
    { label: 'P50 Resolution', value: fmtMin(data.p50_resolution_time), raw: 50, color: CYAN, good: true },
    { label: 'P90 Resolution', value: fmtMin(data.p90_resolution_time), raw: 90, color: PURPLE, good: false },
  ]

  return (
    <SectionCard title="Resolution Quality" accent={GREEN} description="Accuracy and speed of AI-driven resolution">
      <div style={{ padding: '20px 24px', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
        {metrics.map(m => (
          <div key={m.label} style={{
            background: `linear-gradient(160deg, ${C.surface}CC, ${C.bg}CC)`,
            border: `1px solid ${C.border}60`, borderRadius: 12, padding: '16px 16px 14px',
            position: 'relative', overflow: 'hidden',
          }}>
            {/* Quality indicator dot */}
            <div style={{ position: 'absolute', top: 12, right: 12, width: 6, height: 6, borderRadius: '50%', background: m.good ? GREEN : AMBER, boxShadow: `0 0 6px ${m.good ? GREEN : AMBER}60` }} />
            <div style={{ fontSize: 9, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em', color: C.muted, fontFamily: FONT_M, marginBottom: 8 }}>{m.label}</div>
            <div style={{ fontSize: 24, fontWeight: 700, color: m.color, fontFamily: FONT_D, lineHeight: 1 }}>{m.value}</div>
          </div>
        ))}
      </div>
    </SectionCard>
  )
}

/* ══════════════════════════════════════════════ */
/* ─── Timeline Chart ─── */
/* ══════════════════════════════════════════════ */

function TimelineChartView({ data }: { data: TimelineItem[] }) {
  return (
    <SectionCard title="Incident Timeline" accent={CYAN} description="Daily volume trend — total, auto-resolved, critical">
      <div style={{ padding: '20px 24px' }}>
        <ResponsiveContainer width="100%" height={300}>
          <AreaChart data={data}>
            <defs>
              <linearGradient id="gT" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={BLUE} stopOpacity={0.35} /><stop offset="100%" stopColor={BLUE} stopOpacity={0.02} /></linearGradient>
              <linearGradient id="gA" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={GREEN} stopOpacity={0.35} /><stop offset="100%" stopColor={GREEN} stopOpacity={0.02} /></linearGradient>
              <linearGradient id="gC" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={RED} stopOpacity={0.35} /><stop offset="100%" stopColor={RED} stopOpacity={0.02} /></linearGradient>
            </defs>
            <XAxis dataKey="date" tick={{ fill: C.muted, fontSize: 9, fontFamily: FONT_M }} axisLine={{ stroke: `${C.border}60` }} tickLine={false} />
            <YAxis tick={{ fill: C.muted, fontSize: 10, fontFamily: FONT_M }} axisLine={false} tickLine={false} width={40} />
            <Tooltip contentStyle={{ ...TOOLTIP_STYLE, borderRadius: 12, boxShadow: '0 8px 32px rgba(0,0,0,0.4)' }} />
            <Area type="monotone" dataKey="total" stroke={BLUE} fill="url(#gT)" strokeWidth={2.5} name="Total" dot={false} activeDot={{ r: 4, fill: BLUE, stroke: C.bg, strokeWidth: 2 }} />
            <Area type="monotone" dataKey="auto_resolved" stroke={GREEN} fill="url(#gA)" strokeWidth={2.5} name="Auto Resolved" dot={false} activeDot={{ r: 4, fill: GREEN, stroke: C.bg, strokeWidth: 2 }} />
            <Area type="monotone" dataKey="critical" stroke={RED} fill="url(#gC)" strokeWidth={2} name="Critical" dot={false} activeDot={{ r: 4, fill: RED, stroke: C.bg, strokeWidth: 2 }} />
          </AreaChart>
        </ResponsiveContainer>
        {/* Legend chips */}
        <div style={{ display: 'flex', gap: 16, marginTop: 12, justifyContent: 'center' }}>
          {[{ label: 'Total', color: BLUE }, { label: 'Auto Resolved', color: GREEN }, { label: 'Critical', color: RED }].map(l => (
            <div key={l.label} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <div style={{ width: 8, height: 3, borderRadius: 2, background: l.color }} />
              <span style={{ fontSize: 10, color: `${C.text}60`, fontFamily: FONT_M }}>{l.label}</span>
            </div>
          ))}
        </div>
      </div>
    </SectionCard>
  )
}

/* ══════════════════════════════════════════════ */
/* ─── Severity Chart ─── */
/* ══════════════════════════════════════════════ */

function SeverityChartView({ data }: { data: SeverityItem[] }) {
  const total = data.reduce((s, d) => s + d.count, 0)
  return (
    <SectionCard title="Severity Distribution" accent={RED} description="Incident breakdown by severity level">
      <div style={{ padding: '20px 24px', display: 'flex', alignItems: 'center', gap: 24 }}>
        <div style={{ flex: '0 0 200px', position: 'relative' }}>
          <ResponsiveContainer width="100%" height={200}>
            <PieChart>
              <Pie data={data} dataKey="count" nameKey="severity" cx="50%" cy="50%" innerRadius={58} outerRadius={88} strokeWidth={2} stroke={C.bg}>
                {data.map(e => <Cell key={e.severity} fill={SEVERITY_COLORS[e.severity] || C.muted} />)}
              </Pie>
              <Tooltip contentStyle={{ ...TOOLTIP_STYLE, borderRadius: 12, boxShadow: '0 8px 32px rgba(0,0,0,0.4)' }} />
            </PieChart>
          </ResponsiveContainer>
          {/* Center label */}
          <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%,-50%)', textAlign: 'center', pointerEvents: 'none' }}>
            <div style={{ fontSize: 22, fontWeight: 800, color: C.text, fontFamily: FONT_D }}>{fmtNum(total)}</div>
            <div style={{ fontSize: 9, color: C.muted, fontFamily: FONT_M, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Total</div>
          </div>
        </div>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 8 }}>
          {data.map(e => {
            const pct = (e.count / total) * 100
            const color = SEVERITY_COLORS[e.severity] || C.muted
            return (
              <div key={e.severity} style={{
                display: 'flex', alignItems: 'center', gap: 12,
                padding: '10px 14px', borderRadius: 10,
                background: `${C.surface}80`, border: `1px solid ${C.border}40`,
              }}>
                <div style={{ width: 10, height: 10, borderRadius: 3, background: color, flexShrink: 0, boxShadow: `0 0 8px ${color}40` }} />
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 11, fontWeight: 600, color: C.text, fontFamily: FONT_B }}>{e.severity}</div>
                  <div style={{ height: 3, borderRadius: 2, marginTop: 4, background: `${C.border}60`, overflow: 'hidden' }}>
                    <div style={{ height: '100%', borderRadius: 2, background: color, width: `${pct}%`, transformOrigin: 'left', animation: 'eval-bar-fill 0.8s ease-out both' }} />
                  </div>
                </div>
                <div style={{ textAlign: 'right', flexShrink: 0 }}>
                  <div style={{ fontSize: 16, fontWeight: 700, color: color, fontFamily: FONT_D }}>{fmtNum(e.count)}</div>
                  <div style={{ fontSize: 9, color: C.muted, fontFamily: FONT_M }}>{pct.toFixed(1)}%</div>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </SectionCard>
  )
}

/* ══════════════════════════════════════════════ */
/* ─── Incident Type Chart ─── */
/* ══════════════════════════════════════════════ */

function IncidentTypeChartView({ data }: { data: IncidentTypeItem[] }) {
  const max = data.reduce((m, d) => Math.max(m, d.count), 1)
  const total = data.reduce((s, d) => s + d.count, 0)
  return (
    <SectionCard title="Incidents by Type" accent={CYAN} description="Volume distribution across exception categories">
      <div style={{ padding: '20px 24px' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {data.map((d, i) => {
            const pct = (d.count / max) * 100
            const color = BAR_COLORS[i % BAR_COLORS.length]
            const share = ((d.count / total) * 100).toFixed(1)
            return (
              <div key={d.incident_type} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '6px 0' }}>
                <div style={{ width: 140, fontSize: 12, fontWeight: 500, color: `${C.text}90`, fontFamily: FONT_B, textAlign: 'right', flexShrink: 0 }}>{incLabel(d.incident_type)}</div>
                <div style={{ flex: 1, height: 28, borderRadius: 6, background: `${C.border}30`, overflow: 'hidden', position: 'relative' }}>
                  <div style={{
                    position: 'absolute', inset: 0, borderRadius: 6,
                    background: `linear-gradient(90deg, ${color}BB, ${color}50)`,
                    width: `${pct}%`,
                    transformOrigin: 'left', animation: 'eval-bar-fill 0.7s ease-out both',
                    animationDelay: `${i * 0.05}s`,
                  }} />
                  <div style={{ position: 'relative', zIndex: 1, height: '100%', display: 'flex', alignItems: 'center', padding: '0 10px' }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: C.text, fontFamily: FONT_D }}>{fmtNum(d.count)}</span>
                  </div>
                </div>
                <span style={{ width: 45, fontSize: 10, color: C.muted, fontFamily: FONT_M, textAlign: 'right', flexShrink: 0 }}>{share}%</span>
              </div>
            )
          })}
        </div>
      </div>
    </SectionCard>
  )
}

/* ══════════════════════════════════════════════ */
/* ─── Business Value Panel ─── */
/* ══════════════════════════════════════════════ */

function BusinessValuePanelView({ data }: { data: BusinessValue }) {
  const rowS: CSSProperties = { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 0' }
  const lblS: CSSProperties = { fontSize: 13, color: `${C.text}80`, fontFamily: FONT_B }
  const valS: CSSProperties = { fontSize: 13, fontWeight: 600, color: `${C.text}CC`, fontFamily: FONT_M }
  const divider: CSSProperties = { height: 1, background: `${C.border}40`, margin: '4px 0' }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      {/* Giant hero value card */}
      <div style={{
        position: 'relative', borderRadius: 22, padding: 1, overflow: 'hidden',
        background: `linear-gradient(135deg, ${ACC}60, ${GREEN}40, ${CYAN}40, ${PURPLE}30)`,
      }}>
        <div style={{
          borderRadius: 21, padding: '36px 40px', position: 'relative', overflow: 'hidden',
          background: `linear-gradient(160deg, ${C.bg}, ${C.surface})`,
          textAlign: 'center',
        }}>
          <div style={{ position: 'absolute', inset: 0, opacity: 0.04, backgroundImage: `radial-gradient(${ACC} 1px, transparent 1px)`, backgroundSize: '20px 20px', pointerEvents: 'none' }} />
          <div style={{ position: 'absolute', top: -60, left: '50%', transform: 'translateX(-50%)', width: 300, height: 300, borderRadius: '50%', background: ACC, opacity: 0.04, filter: 'blur(80px)', pointerEvents: 'none' }} />
          <div style={{ position: 'relative' }}>
            <div style={{ fontSize: 11, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.1em', color: `${C.text}50`, fontFamily: FONT_M, marginBottom: 8 }}>Total AI Value Delivered</div>
            <div style={{
              fontSize: 52, fontWeight: 800, fontFamily: FONT_D, letterSpacing: '-0.03em', lineHeight: 1.1,
              background: `linear-gradient(135deg, ${ACC}, ${AMBER}, ${GREEN})`,
              WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent',
              animation: 'eval-number-in 0.8s ease-out both',
            }}>
              {fmtCur(data.ai_value_delivered)}
            </div>
            <div style={{ fontSize: 12, color: `${C.text}40`, fontFamily: FONT_B, marginTop: 8 }}>
              Across risk mitigation, cost savings, and productivity improvements
            </div>
          </div>
        </div>
      </div>

      {/* Three value pillars */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16 }}>
        {/* Risk Avoided */}
        <div style={{
          borderRadius: 18, position: 'relative', overflow: 'hidden',
          background: `linear-gradient(160deg, ${C.surface}EE, ${C.bg}EE)`,
          border: `1px solid ${C.border}`,
        }}>
          <div style={{ height: 3, background: `linear-gradient(90deg, transparent, ${GREEN}, transparent)`, opacity: 0.6 }} />
          <div style={{ padding: '20px 22px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
              <div style={{ width: 32, height: 32, borderRadius: 10, background: `rgba(0,255,136,0.1)`, border: `1px solid rgba(0,255,136,0.2)`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16 }}>🛡</div>
              <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: GREEN, fontFamily: FONT_M }}>Risk Avoided</span>
            </div>
            <div style={{ fontSize: 28, fontWeight: 800, color: GREEN, fontFamily: FONT_D, marginBottom: 16 }}>{fmtCur(data.risk_avoided.shipment_value_protected)}</div>
            <div style={rowS}><span style={lblS}>Shipment Value Protected</span><span style={valS}>{fmtCur(data.risk_avoided.shipment_value_protected)}</span></div>
          </div>
        </div>

        {/* Cost Avoided */}
        <div style={{
          borderRadius: 18, position: 'relative', overflow: 'hidden',
          background: `linear-gradient(160deg, ${C.surface}EE, ${C.bg}EE)`,
          border: `1px solid ${C.border}`,
        }}>
          <div style={{ height: 3, background: `linear-gradient(90deg, transparent, ${CYAN}, transparent)`, opacity: 0.6 }} />
          <div style={{ padding: '20px 22px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
              <div style={{ width: 32, height: 32, borderRadius: 10, background: `rgba(0,212,255,0.1)`, border: `1px solid rgba(0,212,255,0.2)`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16 }}>💰</div>
              <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: CYAN, fontFamily: FONT_M }}>Cost Avoided</span>
            </div>
            <div style={{ fontSize: 28, fontWeight: 800, color: CYAN, fontFamily: FONT_D, marginBottom: 16 }}>{fmtCur(data.cost_avoided.total)}</div>
            <div style={rowS}><span style={lblS}>Penalty Avoided</span><span style={valS}>{fmtCur(data.cost_avoided.penalty_avoided)}</span></div>
            <div style={rowS}><span style={lblS}>Delay Cost</span><span style={valS}>{fmtCur(data.cost_avoided.delay_cost_avoided)}</span></div>
            <div style={rowS}><span style={lblS}>Detention Cost</span><span style={valS}>{fmtCur(data.cost_avoided.detention_avoided)}</span></div>
            <div style={divider} />
            <div style={{ ...rowS, paddingTop: 4 }}><span style={{ ...lblS, fontWeight: 600, color: C.text }}>Total</span><span style={{ ...valS, color: CYAN, fontWeight: 700, fontSize: 15 }}>{fmtCur(data.cost_avoided.total)}</span></div>
          </div>
        </div>

        {/* Productivity */}
        <div style={{
          borderRadius: 18, position: 'relative', overflow: 'hidden',
          background: `linear-gradient(160deg, ${C.surface}EE, ${C.bg}EE)`,
          border: `1px solid ${C.border}`,
        }}>
          <div style={{ height: 3, background: `linear-gradient(90deg, transparent, ${PURPLE}, transparent)`, opacity: 0.6 }} />
          <div style={{ padding: '20px 22px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
              <div style={{ width: 32, height: 32, borderRadius: 10, background: `rgba(168,85,247,0.1)`, border: `1px solid rgba(168,85,247,0.2)`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16 }}>⚡</div>
              <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: PURPLE, fontFamily: FONT_M }}>Productivity</span>
            </div>
            <div style={{ fontSize: 28, fontWeight: 800, color: PURPLE, fontFamily: FONT_D, marginBottom: 16 }}>{fmtCur(data.productivity_gain.value)}</div>
            <div style={rowS}><span style={lblS}>Manual Hours Saved</span><span style={valS}>{fmtNum(data.productivity_gain.manual_hours_saved)}h</span></div>
            <div style={rowS}><span style={lblS}>Calls Avoided</span><span style={valS}>{fmtNum(data.productivity_gain.calls_avoided)}</span></div>
            <div style={divider} />
            <div style={{ ...rowS, paddingTop: 4 }}><span style={{ ...lblS, fontWeight: 600, color: C.text }}>Value</span><span style={{ ...valS, color: PURPLE, fontWeight: 700, fontSize: 15 }}>{fmtCur(data.productivity_gain.value)}</span></div>
          </div>
        </div>
      </div>
    </div>
  )
}

/* ══════════════════════════════════════════════ */
/* ─── Agent Benchmark Table ─── */
/* ══════════════════════════════════════════════ */

function AgentBenchmarkView({ data }: { data: AgentBenchmark[] }) {
  const headers = ['Incident Type', 'Incidents', 'Auto Resolution', 'Avg TAT', 'Reopen Rate']
  return (
    <SectionCard title="Agent Benchmark" accent={PURPLE} description="Per-type performance breakdown">
      <div style={{ padding: '8px 24px 20px' }}>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: '0 4px' }}>
            <thead>
              <tr>
                {headers.map(h => (
                  <th key={h} style={{ textAlign: 'left', padding: '12px 16px', fontSize: 10, fontWeight: 700, color: `${C.text}40`, textTransform: 'uppercase', letterSpacing: '0.08em', fontFamily: FONT_M }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.map((row, i) => {
                const rateColor = row.auto_resolution_rate >= 90 ? GREEN : row.auto_resolution_rate >= 70 ? AMBER : RED
                return (
                  <tr key={i} style={{ transition: 'all 0.15s' }} onMouseEnter={e => { e.currentTarget.style.background = `${C.surface}CC`; e.currentTarget.style.transform = 'scale(1.005)' }} onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.transform = 'scale(1)' }}>
                    <td style={{ padding: '12px 16px', fontSize: 13, fontWeight: 600, color: C.text, fontFamily: FONT_B, borderRadius: '10px 0 0 10px' }}>{incLabel(row.incident_type)}</td>
                    <td style={{ padding: '12px 16px', fontSize: 13, color: `${C.text}CC`, fontFamily: FONT_M }}>{fmtNum(row.incidents_handled)}</td>
                    <td style={{ padding: '12px 16px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <div style={{ width: 60, height: 6, borderRadius: 3, background: `${C.border}60`, overflow: 'hidden' }}>
                          <div style={{ height: '100%', borderRadius: 3, background: rateColor, width: `${row.auto_resolution_rate}%` }} />
                        </div>
                        <span style={{ fontSize: 13, fontWeight: 700, color: rateColor, fontFamily: FONT_M }}>{fmtPct(row.auto_resolution_rate)}</span>
                      </div>
                    </td>
                    <td style={{ padding: '12px 16px', fontSize: 13, color: `${C.text}CC`, fontFamily: FONT_M }}>{fmtMin(row.avg_resolution_tat)}</td>
                    <td style={{ padding: '12px 16px', fontSize: 13, color: row.reopen_rate === 0 ? GREEN : AMBER, fontFamily: FONT_M, fontWeight: 600, borderRadius: '0 10px 10px 0' }}>{fmtPct(row.reopen_rate)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </SectionCard>
  )
}

/* ══════════════════════════════════════════════ */
/* ─── Long Stoppage Learnings ─── */
/* ══════════════════════════════════════════════ */

const LONG_STOPPAGE_LEARNINGS = [
  { title: 'High Auto-Resolution Rate', detail: '78.7% of long stoppage incidents were auto-resolved by the AI agent, demonstrating strong autonomous handling capability.', metric: '78.7%', metricLabel: 'Auto-Resolved', color: GREEN },
  { title: 'Critical Severity Dominates', detail: '36.7% of long stoppages are CRITICAL (282 incidents). Even critical incidents maintain a 77% auto-resolution rate.', metric: '282', metricLabel: 'Critical', color: RED },
  { title: 'Stoppage Duration Varies', detail: 'Average 6.7 hours (median 2.4h). 33% under 1 hour, 4.6% exceed 24 hours — long tail of severe cases.', metric: '6.7h', metricLabel: 'Avg Duration', color: ACC },
  { title: 'Resolution TAT Needs Work', detail: 'Mean TAT is 17.3 hours, P90 of 39.7 hours. Faster escalation for extended stoppages could reduce this.', metric: '17.3h', metricLabel: 'Mean TAT', color: BLUE },
  { title: 'Concentrated Impact', detail: '96.2% of long stoppages affect Ultratech Cement. Targeted optimization for Ultratech routes would have outsized impact.', metric: '96.2%', metricLabel: 'Ultratech Share', color: PURPLE },
  { title: 'Repeat Offender Corridors', detail: 'Bellary-STO to Yemmiganur (57), Chitradurga-STO to Belgur (46), and Bellary-STO to Hospet (39) are top 3 routes.', metric: '90', metricLabel: 'Unique Routes', color: CYAN },
  { title: '139 Active Incidents', detail: '18.1% of long stoppages remain ACTIVE — an opportunity to improve closure rates through better escalation.', metric: '18.1%', metricLabel: 'Still Active', color: AMBER },
  { title: 'Manual Intervention Rare', detail: 'Only 25 incidents (3.3%) required manual resolution. Focus manual effort on complex edge cases.', metric: '3.3%', metricLabel: 'Manual', color: GREEN },
]

function LongStoppageLearningsView() {
  return (
    <SectionCard title="Long Stoppage Learnings" accent={AMBER} description="Key patterns from 769 long stoppage incidents">
      <div style={{ padding: '20px 24px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          {LONG_STOPPAGE_LEARNINGS.map(l => (
            <div key={l.title} style={{
              position: 'relative', borderRadius: 14, overflow: 'hidden',
              background: `linear-gradient(160deg, ${C.surface}CC, ${C.bg}CC)`,
              border: `1px solid ${C.border}60`,
              padding: '18px 20px',
            }}>
              {/* Accent corner glow */}
              <div style={{ position: 'absolute', top: -10, right: -10, width: 60, height: 60, borderRadius: '50%', background: l.color, opacity: 0.06, filter: 'blur(20px)', pointerEvents: 'none' }} />
              <div style={{ position: 'relative' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, marginBottom: 10 }}>
                  <span style={{ fontSize: 13, fontWeight: 700, color: C.text, fontFamily: FONT_B, lineHeight: 1.3 }}>{l.title}</span>
                  <div style={{
                    textAlign: 'center', flexShrink: 0, padding: '6px 12px', borderRadius: 10,
                    background: `${l.color}12`, border: `1px solid ${l.color}25`,
                  }}>
                    <div style={{ fontSize: 20, fontWeight: 800, color: l.color, fontFamily: FONT_D, lineHeight: 1.1 }}>{l.metric}</div>
                    <div style={{ fontSize: 8, color: `${C.text}50`, textTransform: 'uppercase', letterSpacing: '0.06em', fontFamily: FONT_M, marginTop: 2 }}>{l.metricLabel}</div>
                  </div>
                </div>
                <p style={{ fontSize: 12, color: `${C.text}60`, lineHeight: 1.55, margin: 0, fontFamily: FONT_B }}>{l.detail}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </SectionCard>
  )
}

/* ══════════════════════════════════════════════ */
/* ─── Semantic Learnings ─── */
/* ══════════════════════════════════════════════ */

function SemanticLearningsView({ systemData, combinedData }: { systemData: SystemLearning[]; combinedData: SystemLearning[] }) {
  const [search, setSearch] = useState('')
  const [tab, setTab] = useState<'system' | 'combined'>('system')

  const active = tab === 'system' ? systemData : combinedData
  const filtered = search ? active.filter(l => Object.values(l).some(v => String(v).toLowerCase().includes(search.toLowerCase()))) : active

  return (
    <SectionCard title="Semantic Learnings" accent={PURPLE} description="AI-extracted insights and patterns from incident data">
      <div style={{ padding: '20px 24px' }}>
        <div style={{ display: 'flex', gap: 12, marginBottom: 20 }}>
          <div style={{ flex: 1, position: 'relative' }}>
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search learnings..." style={{
              width: '100%', padding: '10px 14px 10px 36px', fontSize: 12,
              background: `${C.bg}CC`, border: `1px solid ${C.border}`,
              borderRadius: 10, color: C.text, fontFamily: FONT_B, outline: 'none', boxSizing: 'border-box',
            }} />
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={C.muted} strokeWidth="2" strokeLinecap="round" style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)' }}>
              <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
          </div>
          <div style={{ display: 'flex', borderRadius: 10, overflow: 'hidden', border: `1px solid ${C.border}` }}>
            {(['system', 'combined'] as const).map(t => (
              <button key={t} type="button" onClick={() => setTab(t)} style={{
                padding: '10px 18px', fontSize: 11, fontWeight: 600, fontFamily: FONT_M, cursor: 'pointer', border: 'none', textTransform: 'capitalize',
                background: tab === t ? `rgba(${ACC_RGB}, 0.15)` : `${C.surface}80`,
                color: tab === t ? ACC : `${C.text}50`,
                transition: 'all 0.2s',
              }}>
                {t} ({(t === 'system' ? systemData : combinedData).length})
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {filtered.map((l, i) => (
            <div key={i} style={{
              borderRadius: 14, padding: '16px 20px', position: 'relative', overflow: 'hidden',
              background: `linear-gradient(160deg, ${C.surface}CC, ${C.bg}CC)`,
              border: `1px solid ${C.border}60`,
            }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                <span style={{ fontSize: 10, fontWeight: 600, padding: '3px 10px', borderRadius: 8, background: `rgba(0,212,255,0.1)`, border: `1px solid rgba(0,212,255,0.15)`, color: CYAN, fontFamily: FONT_M }}>{incLabel(l.incident_type)}</span>
                <span style={{ fontSize: 10, fontWeight: 600, padding: '3px 10px', borderRadius: 8, background: `rgba(0,255,136,0.1)`, border: `1px solid rgba(0,255,136,0.15)`, color: GREEN, fontFamily: FONT_M }}>{fmtPct(l.auto_resolution_rate)} auto</span>
                {l.avg_tat != null && <span style={{ fontSize: 10, fontWeight: 600, padding: '3px 10px', borderRadius: 8, background: `rgba(59,130,246,0.1)`, border: `1px solid rgba(59,130,246,0.15)`, color: BLUE, fontFamily: FONT_M }}>{fmtMin(l.avg_tat)} avg TAT</span>}
              </div>
              <p style={{ fontSize: 11, color: `${C.text}40`, margin: '0 0 6px', fontFamily: FONT_M }}>{l.pattern}</p>
              <p style={{ fontSize: 13, color: `${C.text}CC`, margin: 0, fontFamily: FONT_B, lineHeight: 1.5 }}>{l.key_insight}</p>
            </div>
          ))}
        </div>
      </div>
    </SectionCard>
  )
}

/* ══════════════════════════════════════════════ */
/* ─── Transaction Drilldown ─── */
/* ══════════════════════════════════════════════ */

function TransactionDrilldownView({ data }: { data: Transaction[] }) {
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<Transaction | null>(null)
  const PAGE_SIZE = 15

  const filtered = useMemo(() => {
    if (!search) return data
    const lower = search.toLowerCase()
    return data.filter(t =>
      t.id.toLowerCase().includes(lower) ||
      (t.route ?? '').toLowerCase().includes(lower) ||
      t.alert_text.toLowerCase().includes(lower) ||
      t.alert_name.toLowerCase().includes(lower)
    )
  }, [data, search])

  const totalPages = Math.ceil(filtered.length / PAGE_SIZE)
  const pageData = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)

  useEffect(() => { setPage(1) }, [search])

  const sevColor = (s: string) => SEVERITY_COLORS[s] ?? C.muted
  const statusColor = (s: string) => {
    if (s === 'AUTO_RESOLVED') return GREEN
    if (s === 'RESOLVED') return BLUE
    return AMBER
  }

  const badge = (text: string, color: string): CSSProperties => ({
    fontSize: 10, fontWeight: 700, padding: '3px 10px', borderRadius: 8,
    background: `${color}15`, border: `1px solid ${color}25`, color, fontFamily: FONT_M, display: 'inline-block',
  })

  return (
    <>
      <SectionCard title="Transaction Drilldown" accent={CYAN} description="Click any row for AI analysis and confidence assessment">
        <div style={{ padding: '20px 24px' }}>
          {/* Search */}
          <div style={{ position: 'relative', marginBottom: 20 }}>
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by ID, route, or text..." style={{
              width: '100%', padding: '12px 16px 12px 40px', fontSize: 13,
              background: `${C.bg}CC`, border: `1px solid ${C.border}`,
              borderRadius: 12, color: C.text, fontFamily: FONT_B, outline: 'none', boxSizing: 'border-box',
            }} />
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={C.muted} strokeWidth="2" strokeLinecap="round" style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)' }}>
              <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
          </div>

          {/* Table */}
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: '0 3px' }}>
              <thead>
                <tr>
                  {['Type', 'Severity', 'Status', 'Customer', 'TAT', 'Confidence', 'Created'].map(h => (
                    <th key={h} style={{ textAlign: 'left', padding: '12px 14px', fontSize: 10, fontWeight: 700, color: `${C.text}40`, textTransform: 'uppercase', letterSpacing: '0.08em', fontFamily: FONT_M }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {pageData.map(t => (
                  <tr key={t.id} onClick={() => setSelected(t)} style={{ cursor: 'pointer', transition: 'all 0.15s' }} onMouseEnter={e => { e.currentTarget.style.background = `${C.surface}CC` }} onMouseLeave={e => { e.currentTarget.style.background = 'transparent' }}>
                    <td style={{ padding: '12px 14px', fontSize: 12, fontWeight: 600, color: `${C.text}CC`, fontFamily: FONT_B, borderRadius: '10px 0 0 10px' }}>{incLabel(t.alert_name)}</td>
                    <td style={{ padding: '12px 14px' }}><span style={badge(t.severity, sevColor(t.severity))}>{t.severity}</span></td>
                    <td style={{ padding: '12px 14px' }}><span style={badge(t.status.replace(/_/g, ' '), statusColor(t.status))}>{t.status.replace(/_/g, ' ')}</span></td>
                    <td style={{ padding: '12px 14px', fontSize: 12, color: C.muted, fontFamily: FONT_B, maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.company_name || '—'}</td>
                    <td style={{ padding: '12px 14px', fontSize: 12, color: `${C.text}CC`, fontFamily: FONT_M }}>{fmtMin(t.resolution_tat_minutes)}</td>
                    <td style={{ padding: '12px 14px' }}>
                      {t.computed_confidence_score ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <div style={{ width: 36, height: 5, borderRadius: 3, background: `${C.border}60`, overflow: 'hidden' }}>
                            <div style={{ height: '100%', borderRadius: 3, background: t.computed_confidence_score > 70 ? GREEN : t.computed_confidence_score > 40 ? AMBER : RED, width: `${t.computed_confidence_score}%` }} />
                          </div>
                          <span style={{ fontSize: 11, fontWeight: 600, color: `${C.text}CC`, fontFamily: FONT_M }}>{t.computed_confidence_score.toFixed(0)}%</span>
                        </div>
                      ) : <span style={{ fontSize: 12, color: C.muted }}>—</span>}
                    </td>
                    <td style={{ padding: '12px 14px', fontSize: 11, color: C.muted, fontFamily: FONT_M, borderRadius: '0 10px 10px 0' }}>{fmtDate(t.alert_generated_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 20, padding: '12px 0', borderTop: `1px solid ${C.border}40` }}>
              <span style={{ fontSize: 11, color: C.muted, fontFamily: FONT_M }}>{filtered.length} results — Page {page}/{totalPages}</span>
              <div style={{ display: 'flex', gap: 6 }}>
                {[{ label: '← Prev', disabled: page <= 1, go: -1 }, { label: 'Next →', disabled: page >= totalPages, go: 1 }].map(b => (
                  <button key={b.label} type="button" disabled={b.disabled} onClick={() => setPage(p => p + b.go)} style={{
                    padding: '7px 16px', fontSize: 11, fontWeight: 600, borderRadius: 8,
                    border: `1px solid ${b.disabled ? C.border : `rgba(${ACC_RGB}, 0.3)`}`,
                    background: b.disabled ? 'transparent' : `rgba(${ACC_RGB}, 0.06)`,
                    color: b.disabled ? C.muted : ACC,
                    cursor: b.disabled ? 'default' : 'pointer', fontFamily: FONT_M,
                    opacity: b.disabled ? 0.4 : 1, transition: 'all 0.2s',
                  }}>{b.label}</button>
                ))}
              </div>
            </div>
          )}
        </div>
      </SectionCard>

      {/* Detail Drawer */}
      {selected && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 50, display: 'flex', justifyContent: 'flex-end' }}>
          <div style={{ position: 'absolute', inset: 0, background: 'rgba(2,4,8,0.75)', backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)' }} onClick={() => setSelected(null)} />
          <div style={{
            position: 'relative', width: '100%', maxWidth: 500,
            background: `linear-gradient(180deg, ${C.surface}, ${C.bg})`,
            borderLeft: `1px solid ${C.border}`, overflowY: 'auto',
          }}>
            {/* Sticky header */}
            <div style={{
              position: 'sticky', top: 0, zIndex: 10,
              display: 'flex', justifyContent: 'space-between', alignItems: 'center',
              padding: '18px 24px',
              background: `${C.surface}F5`, backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)',
              borderBottom: `1px solid ${C.border}`,
            }}>
              <span style={{ fontSize: 16, fontWeight: 700, color: C.text, fontFamily: FONT_D }}>Transaction Detail</span>
              <button type="button" onClick={() => setSelected(null)} style={{
                width: 32, height: 32, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center',
                background: `${C.border}80`, border: 'none', color: C.muted, cursor: 'pointer', fontSize: 16,
              }}>✕</button>
            </div>
            <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 18 }}>
              {/* Status badges */}
              <div style={{ display: 'flex', gap: 8 }}>
                <span style={badge(selected.severity, sevColor(selected.severity))}>{selected.severity}</span>
                <span style={badge(selected.status.replace(/_/g, ' '), statusColor(selected.status))}>{selected.status.replace(/_/g, ' ')}</span>
                {selected.is_auto_resolved && <span style={badge('Auto-Resolved', GREEN)}>Auto-Resolved</span>}
              </div>

              {/* Key fields */}
              <DetailRow label="Incident ID" value={selected.id} mono />
              <DetailRow label="Type" value={incLabel(selected.alert_name)} />
              <DetailRow label="Description" value={selected.alert_text} />
              <DetailRow label="Customer" value={selected.company_name || '—'} />
              <DetailRow label="Route" value={selected.route || '—'} />
              <DetailRow label="Resolution TAT" value={fmtMin(selected.resolution_tat_minutes)} highlight />
              <DetailRow label="Confidence" value={selected.computed_confidence_score ? `${selected.computed_confidence_score.toFixed(1)}%` : '—'} highlight />
              <DetailRow label="Created" value={fmtDate(selected.alert_generated_at)} />

              {/* AI Analysis */}
              <div style={{
                padding: '18px 20px', borderRadius: 14,
                background: `linear-gradient(160deg, rgba(0,212,255,0.06), rgba(0,212,255,0.02))`,
                border: `1px solid rgba(0,212,255,0.2)`,
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                  <div style={{ width: 6, height: 6, borderRadius: '50%', background: CYAN, boxShadow: `0 0 8px ${CYAN}60` }} />
                  <span style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: CYAN, fontFamily: FONT_M }}>AI Analysis</span>
                </div>
                <div style={{ fontSize: 13, color: `${C.text}CC`, lineHeight: 1.6, margin: '0 0 14px', fontFamily: FONT_B }}>{highlightSummary(selected.performance_summary || '—')}</div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {[
                    { icon: '📍', label: 'Location', color: ACC, text: selected.location && selected.location !== 'Unknown location (no pings received)' ? selected.location : 'No GPS signal' },
                    { icon: '🏢', label: 'Nearby', color: PURPLE, text: extractAmenity(selected) },
                    { icon: '⏱', label: 'Impact', color: BLUE, text: selected.alert_text },
                  ].map(c => (
                    <div key={c.label} style={{
                      display: 'flex', alignItems: 'flex-start', gap: 10, padding: '10px 12px', borderRadius: 10,
                      background: `${c.color}08`, border: `1px solid ${c.color}18`,
                    }}>
                      <span style={{ fontSize: 14, marginTop: 1 }}>{c.icon}</span>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: 9, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: c.color, fontFamily: FONT_M, marginBottom: 3 }}>{c.label}</div>
                        <div style={{ fontSize: 12, color: `${C.text}CC`, fontFamily: FONT_B, lineHeight: 1.4 }}>{c.text}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Next Step */}
              <div style={{
                padding: '18px 20px', borderRadius: 14,
                background: `linear-gradient(160deg, rgba(0,255,136,0.06), rgba(0,255,136,0.02))`,
                border: `1px solid rgba(0,255,136,0.2)`,
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                  <div style={{ width: 6, height: 6, borderRadius: '50%', background: GREEN, boxShadow: `0 0 8px ${GREEN}60` }} />
                  <span style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: GREEN, fontFamily: FONT_M }}>Recommended Action</span>
                </div>
                <p style={{ fontSize: 13, color: `${C.text}CC`, lineHeight: 1.6, margin: 0, fontFamily: FONT_B }}>{deriveNextStep(selected)}</p>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

/** Highlight single-quoted terms in performance summary text */
function highlightSummary(text: string): React.ReactNode {
  const parts = text.split("'");
  if (parts.length <= 1) return text;
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <span key={i} style={{ background: `rgba(${ACC_RGB},0.15)`, color: ACC, padding: '1px 6px', borderRadius: 4, fontWeight: 600, fontFamily: FONT_M }}>{part}</span>
        ) : (
          <span key={i}>{part}</span>
        )
      )}
    </>
  );
}

/** Extract a nearby amenity / landmark from the location string */
function extractAmenity(t: Transaction): string {
  const loc = t.location || ''
  if (!loc || loc.includes('Unknown location') || loc.includes('no pings')) {
    return 'Unable to identify — no GPS signal received from vehicle'
  }
  // Try to extract a named place/business from the address
  const parts = loc.split(',').map(s => s.trim())
  // Look for named landmarks (not just coordinates like "7MRQ+CX")
  const landmark = parts.find(p => /[a-zA-Z]{3,}/.test(p) && !/^\d+$/.test(p) && !p.match(/^\w{4}\+/))
  const city = parts.find(p => /[A-Z][a-z]+/.test(p) && (p.includes('Karnataka') || p.includes('Maharashtra') || p.includes('India') || p.length > 4))
  if (landmark && city) return `Near ${landmark}, ${city}`
  if (landmark) return `Near ${landmark}`
  if (parts.length >= 2) return `Near ${parts.slice(0, 2).join(', ')}`
  return loc
}

/** Derive a recommended next step based on incident type and status */
function deriveNextStep(t: Transaction): string {
  const type = t.alert_name
  const isActive = t.status === 'ACTIVE'
  const isAutoResolved = t.is_auto_resolved

  if (isAutoResolved) {
    return 'No action required — agent auto-resolved this incident. Monitor for recurrence on this corridor.'
  }

  if (!isActive) {
    return 'Incident resolved. Review resolution quality and update agent rules if TAT exceeded SLA threshold.'
  }

  // Active incidents — next step depends on type
  switch (type) {
    case 'long_stoppage':
      return 'Initiate voice call to driver to confirm stoppage reason. If no response within 15 minutes, escalate to transporter and notify consignee of potential delay.'
    case 'tracking_interrupted':
      return 'Trigger SIM-based fallback tracking. If device offline > 2 hours, alert operations team to contact driver and verify GPS device health.'
    case 'untracked':
      return 'Contact transporter to verify vehicle status and GPS device connectivity. If untracked > 24h, escalate to operations manager for manual tracking.'
    case 'route_deviation':
      return 'Verify if deviation matches a known alternate route. If unauthorized, alert driver immediately and notify fleet manager for corrective action.'
    case 'detention_destination':
      return 'Contact warehouse/consignee to expedite unloading. If detention > 4 hours, calculate penalty cost and flag for billing adjustment.'
    case 'detention_origin':
      return 'Coordinate with plant dispatch to prioritize loading. Notify planning team to adjust slot allocation for this corridor.'
    case 'sta_breach':
      return 'Recalculate ETA with current vehicle position. Notify consignee of revised delivery time and flag corridor for transit time recalibration.'
    case 'over_speeding':
      return 'Send immediate speed warning to driver. If repeated offense, recommend driver safety counseling and enforce speed governor settings.'
    case 'eta_breach':
      return 'Alert consignee of delayed delivery. Analyze root cause (traffic, route, stoppage) and update ETA prediction model for this corridor.'
    default:
      return `Monitor incident progress. If unresolved within SLA window, escalate to operations team for manual intervention.`
  }
}

function DetailRow({ label, value, mono, highlight }: { label: string; value?: string; mono?: boolean; highlight?: boolean }) {
  return (
    <div>
      <div style={{ fontSize: 9, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em', color: C.muted, fontFamily: FONT_M, marginBottom: 2 }}>{label}</div>
      <div style={{ fontSize: 13, color: highlight ? CYAN : `${C.text}CC`, fontWeight: highlight ? 600 : 400, fontFamily: mono ? FONT_M : FONT_B, wordBreak: 'break-all' }}>{value}</div>
    </div>
  )
}
