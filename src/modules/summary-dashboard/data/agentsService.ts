import React from 'react'
import { Network, AlertTriangle } from 'lucide-react'

// ── Types ──────────────────────────────────────────────────────────────────

export interface Agent {
  id: string
  name: string
  description: string
  icon: React.ReactNode
  accentColor: string
  capabilities: string[]
  enabled: boolean
  tabId: string
  statusBadge?: string
}

/** Shape returned by Ringg AI GET /agent/all */
export interface RinggAssistant {
  id: string
  agent_display_name: string
  agent_type: string
  created_at: string
  updated_at: string
  template_name: string | null
  template_label: string | null
  template_icon: string | null
  template_source: string | null
  call_count: number
  custom_variables: Record<string, string> | null
  tools: unknown[]
  is_archived: boolean
  secondary_language: string | null
  secondary_voice_id: string | null
  template_type: string | null
  voice_avatar: string | null
  orchestration_mode: string | null
}

/** Local-only assistant stored in localStorage */
export interface VoiceAssistant {
  id: string
  name: string
  triggerType: 'long_stoppage' | 'transit_delay' | 'manual' | 'reporting_delay' | 'route_deviation'
  recipientType: 'driver' | 'warehouse' | 'consignee' | 'transporter'
  language: 'hindi' | 'english' | 'hinglish'
  voice: 'male' | 'female'
  script: string
  ringgAgentId?: string
  createdAt: string
}

/** Unified card display model for both Ringg API and local assistants */
export interface AssistantDisplayItem {
  id: string
  name: string
  icon: string
  voiceAvatar: string | null  // Ringg avatar image URL
  type: string           // e.g. 'outbound', 'inbound'
  label: string          // e.g. 'Stoppage Resolution Agent'
  callCount: number
  createdAt: string
  tags: string[]
  customVariables: string[]
  source: 'ringg' | 'local'
  ringgAgentId?: string  // actual Ringg agent_id for test calls
  isArchived: boolean
}

// ── Hardcoded agent catalogue ─────────────────────────────────────────────

const AGENTS: Agent[] = [
  {
    id: 'voice-calling',
    name: 'Voice Calling Agent',
    description: 'Automated outbound voice calls to drivers, warehouses and stakeholders for exception resolution.',
    icon: '📞',
    accentColor: 'var(--warning)',
    capabilities: ['Outbound Calls', 'Multi-language', 'Auto Triggers', 'Call Transcripts'],
    enabled: true,
    tabId: 'agents-voice',
  },
  {
    id: 'trip-intelligence',
    name: 'Trip Intelligence Agent',
    description: 'AI-powered trip analysis, ETA prediction, and proactive risk alerting.',
    icon: '🧠',
    accentColor: 'var(--warning)',
    capabilities: ['ETA Prediction', 'Risk Scoring', 'Route Analysis'],
    enabled: false,
    tabId: 'agents-trip-intel',
  },
  {
    id: 'network-optimizer',
    name: 'Optima',
    description: 'Analyzes your plant-consignee shipment flows and recommends optimal reallocations to reduce logistics cost and improve OTIF.',
    icon: React.createElement(Network, { size: 22, strokeWidth: 1.5 }),
    accentColor: 'var(--warning)',
    capabilities: ['Flow Analysis', 'Cost Optimization', 'OTIF Improvement', 'Reallocation'],
    enabled: true,
    tabId: 'agents-network-optimizer',
    statusBadge: 'Beta',
  },
  {
    id: 'sentry',
    name: 'Sentry',
    description: 'AI-powered exception agent that automatically detects, triages, and resolves operational alerts using specialized sub-agents.',
    icon: '🛡️',
    accentColor: 'var(--warning)',
    capabilities: ['Alert Detection', 'Auto Triage', 'Driver Calling', 'Escalation'],
    enabled: true,
    tabId: 'agents-sentry',
  },
  {
    id: 'diversion-detection',
    name: 'Diversion Detection',
    description: 'Monitors active journeys in real-time, detects route deviations, classifies suspicious stops, and identifies probable unauthorized unloading events.',
    icon: React.createElement(AlertTriangle, { size: 22, strokeWidth: 1.5 }),
    accentColor: 'var(--warning)',
    capabilities: ['Route Deviation', 'Stop Classification', 'Unloading Detection', 'Bearing Analysis'],
    enabled: true,
    tabId: 'agents-diversion-detection',
    statusBadge: 'Live',
  },
]

export function getAgents(): Agent[] {
  return AGENTS
}

// ── localStorage helpers ──────────────────────────────────────────────────

const STORAGE_KEY = 'tigersight_voice_assistants'
const SEEDED_KEY = 'tigersight_voice_assistants_seeded'

const SEED_ASSISTANTS: VoiceAssistant[] = [
  {
    id: 'seed-1',
    name: 'Driver Delay Caller',
    triggerType: 'long_stoppage',
    recipientType: 'driver',
    language: 'hindi',
    voice: 'male',
    script: 'Namaste {driver_name}, aapki gaadi {vehicle_number} {location} par {duration} se ruki hui hai. Kya aap apni yatra jald se jald shuru kar sakte hain? Kripya batayein ki kitna samay lagega.',
    createdAt: new Date(Date.now() - 7 * 86400000).toISOString(),
  },
  {
    id: 'seed-2',
    name: 'POD Confirmation Caller',
    triggerType: 'manual',
    recipientType: 'driver',
    language: 'english',
    voice: 'female',
    script: 'Hello {driver_name}, this is an automated call regarding vehicle {vehicle_number}. Please confirm if the proof of delivery has been submitted for your recent trip. Press 1 to confirm or 2 if you need assistance.',
    createdAt: new Date(Date.now() - 3 * 86400000).toISOString(),
  },
  {
    id: 'seed-3',
    name: 'Arrival Confirmation Caller',
    triggerType: 'transit_delay',
    recipientType: 'warehouse',
    language: 'english',
    voice: 'female',
    script: 'Hello, this is TigerSight control tower. Vehicle {vehicle_number} carrying shipment for your facility is experiencing a transit delay. The revised ETA is {eta}. Please confirm if the receiving dock will be available.',
    createdAt: new Date(Date.now() - 1 * 86400000).toISOString(),
  },
]

function ensureSeeded(): void {
  if (localStorage.getItem(SEEDED_KEY)) return
  const existing = localStorage.getItem(STORAGE_KEY)
  if (!existing || JSON.parse(existing).length === 0) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(SEED_ASSISTANTS))
  }
  localStorage.setItem(SEEDED_KEY, '1')
}

export function getAssistants(): VoiceAssistant[] {
  ensureSeeded()
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? JSON.parse(raw) : []
  } catch {
    return []
  }
}

export function saveAssistant(assistant: Omit<VoiceAssistant, 'id' | 'createdAt'>): VoiceAssistant {
  const list = getAssistants()
  const newAssistant: VoiceAssistant = {
    ...assistant,
    id: `asst-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: new Date().toISOString(),
  }
  list.push(newAssistant)
  localStorage.setItem(STORAGE_KEY, JSON.stringify(list))
  return newAssistant
}

export function deleteAssistant(id: string): void {
  const list = getAssistants().filter((a) => a.id !== id)
  localStorage.setItem(STORAGE_KEY, JSON.stringify(list))
}

// ── Ringg API helpers ─────────────────────────────────────────────────────

// Vercel serverless base — use relative path on Vercel, absolute URL on freighttiger.com
const VERCEL_API_BASE = window.location.hostname.includes('vercel.app')
  ? ''
  : 'https://tiger-sight.vercel.app'
const RINGG_CALL_URL = '/api/ringg-call'
const WEBHOOK_POLL_URL = '/api/ringg-webhook'

/** Fetch assistants via Vercel serverless proxy (avoids CORS) */
export async function fetchRinggAssistants(): Promise<RinggAssistant[]> {
  try {
    const resp = await fetch(`${VERCEL_API_BASE}/api/ringg-assistants`)
    if (!resp.ok) return []
    const json = await resp.json()
    // API shape: { status: "success", data: { agents: [...] } }
    const agents: RinggAssistant[] = json?.data?.agents ?? json?.agents ?? []
    return agents.filter((a) => !a.is_archived)
  } catch (err) {
    console.error('[agentsService] fetchRinggAssistants error:', err)
    return []
  }
}

/** Convert a Ringg API assistant into a unified display item */
export function ringgToDisplayItem(r: RinggAssistant): AssistantDisplayItem {
  const vars = r.custom_variables ? Object.keys(r.custom_variables) : []
  return {
    id: r.id,
    name: r.agent_display_name || r.template_label || 'Unnamed Assistant',
    icon: '📞',
    voiceAvatar: r.voice_avatar || null,
    type: r.agent_type || r.template_type || 'outbound',
    label: r.template_label || r.template_name || '',
    callCount: r.call_count || 0,
    createdAt: r.created_at,
    tags: [
      r.agent_type || r.template_type,
      r.template_source,
      r.secondary_language ? langLabel(r.secondary_language) : null,
    ].filter(Boolean) as string[],
    customVariables: vars,
    source: 'ringg',
    ringgAgentId: r.id,
    isArchived: r.is_archived,
  }
}

/** Convert a local VoiceAssistant into a unified display item */
export function localToDisplayItem(a: VoiceAssistant): AssistantDisplayItem {
  const TRIGGER_LABELS: Record<string, string> = {
    long_stoppage: 'Long Stoppage',
    transit_delay: 'Transit Delay',
    reporting_delay: 'Reporting Delay',
    route_deviation: 'Route Deviation',
    manual: 'Manual',
  }
  return {
    id: a.id,
    name: a.name,
    icon: '📞',
    voiceAvatar: null,
    type: 'outbound',
    label: TRIGGER_LABELS[a.triggerType] || a.triggerType,
    callCount: 0,
    createdAt: a.createdAt,
    tags: [
      TRIGGER_LABELS[a.triggerType] || a.triggerType,
      a.recipientType,
      a.language,
    ],
    customVariables: [],
    source: 'local',
    ringgAgentId: a.ringgAgentId,
    isArchived: false,
  }
}

function langLabel(code: string): string {
  if (code.startsWith('hi')) return 'Hindi'
  if (code.startsWith('en')) return 'English'
  return code
}

// ── Fetch single agent details ────────────────────────────────────────────

export interface AgentDetails {
  id: string
  agent_display_name: string
  agent_type: string
  language: string
  secondary_language: string | null
  voice: {
    id: string
    name: string
    voice_preview?: string
  } | null
  agent_config: {
    custom_variables?: Record<string, string>
    agent_prompt?: string
    intro_message?: string
  } | null
  form_fields: Array<{ key: string; value: string }>
  knowledge_base_id: string | null
  knowledge_base_name: string | null
  template_name: string | null
  template_label: string | null
  template_icon: string | null
  created_at: string
  updated_at: string
  tools: unknown[]
  whitelisted_domains: string[]
}

export async function fetchAgentDetails(agentId: string): Promise<AgentDetails | null> {
  try {
    const resp = await fetch(`${VERCEL_API_BASE}/api/ringg-assistants?id=${encodeURIComponent(agentId)}`)
    if (!resp.ok) return null
    const json = await resp.json()
    return json?.agents ?? json?.data?.agents ?? null
  } catch (err) {
    console.error('[agentsService] fetchAgentDetails error:', err)
    return null
  }
}

// ── Create agent on Ringg AI ───────────────────────────────────────────────

export interface CreateRinggAgentRequest {
  agent_name: string
  introduction_and_objective: string
  response_guidelines: string
  task: string
  primary_language: string
  voice_id: string
  intro_message: string
  agent_type?: 'outbound' | 'inbound' | 'outbound_inbound'
  secondary_language?: string
  faq?: string
  sample_conversations?: string
  custom_variables?: string[]
}

export interface CreateRinggAgentResult {
  success: boolean
  agentId?: string
  error?: string
}

export async function createRinggAgent(req: CreateRinggAgentRequest): Promise<CreateRinggAgentResult> {
  try {
    const resp = await fetch(`${VERCEL_API_BASE}/api/ringg-assistants`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req),
    })
    const json = await resp.json()
    if (resp.ok && json.success !== false) {
      return { success: true, agentId: json.data?.id }
    }
    return { success: false, error: json.error?.message || json.message || `API ${resp.status}` }
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Network error' }
  }
}

/** Voices available for the create agent form (curated for Indian languages) */
export interface VoiceOption {
  id: string
  name: string
  gender: 'male' | 'female'
  languages: string[]
}

export const RINGG_VOICES: VoiceOption[] = [
  { id: 'e182570c-b141-4304-b8d3-a238bd60f715', name: 'Amit', gender: 'male', languages: ['en-IN', 'hi-IN', 'ta-IN'] },
  { id: 'f182570c-b141-4304-b8d3-a238bd60f723', name: 'Rahul', gender: 'male', languages: ['en-IN', 'hi-IN', 'ta-IN'] },
  { id: 'f182570c-b141-4304-b8d3-a238bd60f717', name: 'Raj', gender: 'male', languages: ['en-IN', 'hi-IN', 'ta-IN'] },
  { id: 'b50e94c5-11f8-4347-aba6-635f1021e2ad', name: 'Anuj', gender: 'male', languages: ['en-IN', 'hi-IN'] },
  { id: 'b50e94c5-11f8-4347-aba6-635f1021e8ad', name: 'Rajesh', gender: 'male', languages: ['en-IN', 'hi-IN'] },
  { id: 'b50e94c5-11f8-4347-aba6-635f1021e1ad', name: 'Viraj', gender: 'male', languages: ['en-IN', 'hi-IN'] },
  { id: '6303e5fb-a0a7-48f9-bb1a-dd42c216dc5d', name: 'Sagar', gender: 'male', languages: ['en-IN', 'hi-IN', 'mr-IN', 'te-IN', 'kn-IN', 'ta-IN'] },
  { id: '02ad256b-092b-4048-bea0-5af46a452b97', name: 'Siddharth', gender: 'male', languages: ['en-IN', 'hi-IN', 'mr-IN', 'te-IN', 'kn-IN', 'ta-IN', 'gu-IN', 'bn-IN'] },
  { id: '3a6dd8b7-c678-4b4a-9f88-e9aecd35e3e8', name: 'Jai', gender: 'male', languages: ['hi-IN', 'ta-IN', 'en-IN'] },
  { id: '99f67ba3-ebc7-4eb2-87a1-fe9a22347a56', name: 'Tanya', gender: 'female', languages: ['en-IN', 'hi-IN'] },
  { id: '974e92a3-90b0-4124-b66e-b227aa844557', name: 'Naina', gender: 'female', languages: ['en-IN', 'hi-IN'] },
  { id: '99e6e753-47f2-4e0e-95ad-5085957eb24c', name: 'Monika', gender: 'female', languages: ['en-IN', 'hi-IN'] },
  { id: '031758fd-dbd9-47c0-bc62-41dc6d16a142', name: 'Shreya', gender: 'female', languages: ['en-IN', 'hi-IN', 'ta-IN'] },
  { id: 'f182570c-b141-4304-b8d3-a238bd60f843', name: 'Nila', gender: 'female', languages: ['en-IN', 'hi-IN', 'ta-IN'] },
  { id: 'f182570c-b141-4304-b8d3-a238bd60f711', name: 'Meena', gender: 'female', languages: ['en-IN', 'hi-IN', 'ta-IN', 'mr-IN'] },
  { id: 'db662d9d-d48e-45b0-9376-499bc7345820', name: 'Anuja', gender: 'female', languages: ['en-IN', 'hi-IN', 'ta-IN'] },
  { id: 'f182570c-b141-4304-b8d3-a238bd60f845', name: 'Bhavya', gender: 'female', languages: ['en-IN', 'hi-IN', 'ta-IN'] },
  { id: 'bad538b4-618d-49c7-9a17-a200606c7d9e', name: 'Kashish', gender: 'female', languages: ['hi-IN', 'en-IN', 'ta-IN'] },
  { id: '95d51f79-c397-46f9-b49a-23763d3eaa2d', name: 'Riya', gender: 'female', languages: ['hi-IN', 'ta-IN', 'bn-IN', 'te-IN', 'en-IN', 'kn-IN', 'mr-IN', 'gu-IN', 'ml-IN'] },
  { id: 'f3bdd142-4a88-42ef-ba9f-063562b02681', name: 'Shreya (Sonic)', gender: 'female', languages: ['hi-IN', 'ta-IN', 'bn-IN', 'te-IN', 'en-IN', 'kn-IN', 'mr-IN', 'gu-IN', 'ml-IN'] },
]

export const RINGG_LANGUAGES = [
  { value: 'en-IN', label: 'English (India)' },
  { value: 'hi-IN', label: 'Hindi' },
  { value: 'en-US', label: 'English (US)' },
  { value: 'ta-IN', label: 'Tamil' },
  { value: 'te-IN', label: 'Telugu' },
  { value: 'bn-IN', label: 'Bengali' },
  { value: 'mr-IN', label: 'Marathi' },
  { value: 'kn-IN', label: 'Kannada' },
  { value: 'ka-IN', label: 'Gujarati' },
]

// ── Workspace numbers ─────────────────────────────────────────────────────

export interface WorkspaceNumber {
  id: string
  number: string
  created_at: string
  call_count: number
  agent: { id: string; agent_display_name: string } | null
  is_inbound_enabled: boolean
}

export async function fetchWorkspaceNumbers(): Promise<WorkspaceNumber[]> {
  try {
    const resp = await fetch(`${VERCEL_API_BASE}/api/ringg-workspace`)
    if (!resp.ok) return []
    const json = await resp.json()
    return json?.workspace_numbers ?? []
  } catch (err) {
    console.error('[agentsService] fetchWorkspaceNumbers error:', err)
    return []
  }
}

// ── Playground: LLM-based agent config generation ─────────────────────────

export interface AgentMatch {
  agentId: string
  agentName: string
  reason: string
  callCount: number
}

export interface PlaygroundGenerateResult {
  success: boolean
  config?: {
    agent_name: string
    introduction_and_objective: string
    response_guidelines: string
    task: string
    intro_message: string
    primary_language: string
    voice_id: string
    custom_variables: string[]
  }
  matches?: AgentMatch[]
  error?: string
}

export async function generateAgentConfig(
  userPrompt: string,
  existingAgents?: Array<{ id: string; name: string; label: string; type: string; custom_variables: string[]; call_count?: number }>,
): Promise<PlaygroundGenerateResult> {
  try {
    const resp = await fetch(`${VERCEL_API_BASE}/api/playground-generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userPrompt, existingAgents: existingAgents || [] }),
    })
    const json = await resp.json()
    if (resp.ok && json.config) {
      return {
        success: true,
        config: json.config,
        matches: Array.isArray(json.matches) ? json.matches : undefined,
      }
    }
    return { success: false, error: json.error || `API ${resp.status}` }
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Network error' }
  }
}

// ── Call helpers ───────────────────────────────────────────────────────────

export interface TestCallPayload {
  name: string
  mobile_number: string
  agent_id: string
  from_number: string
  custom_args_values?: Record<string, string>
  call_config?: {
    idle_timeout_warning?: number
    idle_timeout_end?: number
    max_call_length?: number
    call_retry_config?: {
      retry_count?: number
      retry_busy?: number
      retry_not_picked?: number
      retry_failed?: number
    }
    call_time?: {
      call_start_time?: string
      call_end_time?: string
      timezone?: string
    }
  }
}

export interface TestCallResult {
  success: boolean
  callId?: string
  callStatus?: string
  error?: string
}

export async function testCall(payload: TestCallPayload): Promise<TestCallResult> {
  try {
    const resp = await fetch(`${VERCEL_API_BASE}/api/ringg-call`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    const data = await resp.json()
    if (resp.ok && data.status === 'success') {
      return {
        success: true,
        callId: data.data?.call_id,
        callStatus: data.data?.call_status,
      }
    }
    return { success: false, error: data.error?.message || data.message || `API ${resp.status}` }
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Network error' }
  }
}

export interface PollResult {
  status: 'pending' | 'partial' | 'completed'
  call_id: string
  data?: { transcript?: string; summary?: string; duration_seconds?: number; status?: string }
}

export async function pollCallResult(callId: string): Promise<PollResult> {
  try {
    const resp = await fetch(`${VERCEL_API_BASE}${WEBHOOK_POLL_URL}?call_id=${encodeURIComponent(callId)}`)
    if (!resp.ok) return { status: 'pending', call_id: callId }
    return await resp.json()
  } catch {
    return { status: 'pending', call_id: callId }
  }
}
