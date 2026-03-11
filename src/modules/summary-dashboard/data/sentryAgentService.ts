/* ── Sentry Agent Service ──
 * Fetches sub-agent (process definition) data from the Control Tower agent API.
 * These are the AI sub-agents that Sentry orchestrates for exception handling.
 */

import { ftTmsFetch } from './ftTmsClient'
import { apiCache, CacheTTL } from './apiCache'

/* ── Types ── */

export interface SentrySubAgent {
  id: number
  fteid: string
  code: string
  name: string
  description: string | null
  version: number
  status: string            // PUBLISHED, DRAFT, etc.
  category: string | null
  priority: string | null
  triggerType: string | null
  isActive: boolean
  escalationLevels: string[]
}

/* ── Fetch ── */

const CACHE_KEY = 'sentry-sub-agents'

export async function fetchSentrySubAgents(): Promise<SentrySubAgent[]> {
  const cached = apiCache.get<SentrySubAgent[]>(CACHE_KEY)
  if (cached) return cached

  try {
    const resp = await ftTmsFetch(
      '/api/control-tower-service/ft-workflow-agents/api/process-definitions'
    )

    if (!resp.ok) {
      console.warn(`[SentryAgent] Failed to fetch sub-agents: ${resp.status}`)
      return []
    }

    const json = await resp.json()

    if (json.status !== 'success' || !Array.isArray(json.value)) {
      console.warn('[SentryAgent] Unexpected response shape')
      return []
    }

    const agents: SentrySubAgent[] = json.value.map((r: Record<string, unknown>) => {
      // Parse metadata from input_json for category/priority/trigger/escalation
      let category: string | null = null
      let priority: string | null = null
      let triggerType: string | null = null
      let escalationLevels: string[] = []

      try {
        const meta = typeof r.input_json === 'string' ? JSON.parse(r.input_json) : r.input_json
        if (meta) {
          category = meta.category ?? null
          priority = meta.priority ?? null
          triggerType = meta.trigger_type ?? null
          escalationLevels = (meta.escalation_policy?.levels ?? []).map(
            (l: Record<string, unknown>) => String(l.display_name ?? l.level_key ?? '')
          )
        }
      } catch { /* ignore parse errors */ }

      // Parse description from workflow_json
      let description: string | null = null
      try {
        const wf = typeof r.workflow_json === 'string' ? JSON.parse(r.workflow_json) : r.workflow_json
        if (wf?.description) description = String(wf.description)
      } catch { /* ignore */ }

      return {
        id: Number(r.id ?? 0),
        fteid: String(r.process_definition_fteid ?? r.fteid ?? ''),
        code: String(r.code ?? ''),
        name: String(r.name ?? r.code ?? 'Unknown'),
        description,
        version: Number(r.published_version ?? r.version ?? 1),
        status: String(r.status ?? 'UNKNOWN'),
        category,
        priority,
        triggerType,
        isActive: Boolean(r.is_active),
        escalationLevels,
      }
    })

    apiCache.set(CACHE_KEY, agents, CacheTTL.JOURNEY_DETAILS)
    return agents
  } catch (err) {
    console.warn('[SentryAgent] Error fetching sub-agents:', err)
    return []
  }
}
