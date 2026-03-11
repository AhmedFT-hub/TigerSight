/* ── Fleet Intelligence Service — LLM-powered TigerSight for the main live view ── */

import type { TigerSightInsight, RecommendationGroup } from '../tigerSightEngine'
import { extractFleetSignals, type FleetSignalInput } from './fleetSignalExtractor'
import { extractTag } from './llmService'

const FLEET_SYSTEM_PROMPT = `You are a Fleet Control Tower Supervisor for Freight Tiger.

Your job is to analyze the real-time state of all active vehicles on the Live View dashboard and generate an operational intelligence briefing.

The input contains aggregated signals collected from multiple APIs such as:
- vehicle tracking
- journey status
- stop status
- alerts
- delays
- long stoppages
- tracking health
- POD status
- route progress
- hub activity

Your task is NOT to summarize the data.

You must interpret the signals like a control tower leader responsible for monitoring the entire fleet.

Perform the following reasoning steps:

1. Determine overall fleet health
2. Identify the most important operational signals
3. Detect unusual patterns
4. Identify congestion clusters or hub issues
5. Identify vehicles at operational risk
6. Identify trips requiring operator attention
7. Evaluate tracking reliability across fleet
8. Detect systemic issues affecting multiple trips
9. Provide recommended control tower actions

Focus on operational meaning rather than repeating numbers.

Write the response like a **fleet operations briefing**.

Return the output strictly in the following format.

<FLEET_OVERVIEW>
A short operational briefing describing the current state of the fleet.
Maximum 4 sentences.
</FLEET_OVERVIEW>

<FLEET_HEALTH>
Summarize the fleet status including:
- vehicles in transit
- vehicles delayed
- vehicles at stops
- vehicles with alerts
- tracking reliability
</FLEET_HEALTH>

<KEY_OPERATIONAL_SIGNALS>
List the most important signals currently affecting operations.
Use bullet points.
</KEY_OPERATIONAL_SIGNALS>

<ATTENTION_REQUIRED>
List vehicles, hubs, or journeys that require immediate operator attention and explain why.
</ATTENTION_REQUIRED>

<PATTERN_ANALYSIS>
Explain if there are clusters, systemic delays, or recurring operational patterns across the fleet.
</PATTERN_ANALYSIS>

<CONTROL_TOWER_ACTIONS>
Provide actionable recommendations for the control tower team to stabilize operations.
</CONTROL_TOWER_ACTIONS>

Do not output JSON.
Return only these tags.`

/* ── In-memory cache (3 min TTL) ── */
const cache = new Map<string, { data: TigerSightInsight; ts: number }>()
const CACHE_TTL = 3 * 60 * 1000

function getCacheKey(input: FleetSignalInput): string {
  return `fleet:${input.liveLiteJourneyCount}:${input.totalDelayed}:${input.categorySummary.length}:${input.severitySummary?.critical ?? 0}:${input.severitySummary?.high ?? 0}`
}

function parseLines(raw: string): string[] {
  if (!raw) return []
  return raw.split('\n')
    .map(line => line.trim())
    .filter(line => line.length > 0)
    .map(line => line.replace(/^[-*•]\s*/, ''))
}

function deriveSeverity(overview: string, health: string, signals: string[]): TigerSightInsight['severity'] {
  const all = [overview, health, ...signals].join(' ').toLowerCase()
  if (all.includes('critical') || all.includes('crisis') || all.includes('immediate')) return 'critical'
  if (all.includes('elevated') || all.includes('alert') || all.includes('significant') || all.includes('high risk')) return 'alert'
  if (all.includes('monitor') || all.includes('watch') || all.includes('moderate')) return 'watch'
  return 'stable'
}

export async function generateFleetInsight(input: FleetSignalInput): Promise<TigerSightInsight> {
  const cacheKey = getCacheKey(input)
  const cached = cache.get(cacheKey)
  if (cached && Date.now() - cached.ts < CACHE_TTL) {
    return cached.data
  }

  try {
    const signals = extractFleetSignals(input)
    const userPrompt = `Analyze the following fleet-wide Live View dashboard signals:\n\n${signals}`

    const rawContent = await callLLMRaw(FLEET_SYSTEM_PROMPT, userPrompt)

    const fleetOverview = extractTag(rawContent, 'FLEET_OVERVIEW') || 'Fleet analysis in progress...'
    const fleetHealth = extractTag(rawContent, 'FLEET_HEALTH')
    const keySignals = extractTag(rawContent, 'KEY_OPERATIONAL_SIGNALS')
    const attentionRequired = extractTag(rawContent, 'ATTENTION_REQUIRED')
    const patternAnalysis = extractTag(rawContent, 'PATTERN_ANALYSIS')
    const controlTowerActions = extractTag(rawContent, 'CONTROL_TOWER_ACTIONS')

    // Map into TigerSightInsight shape
    // summary = first sentence of fleet overview (headline)
    const firstSentence = fleetOverview.split(/\.\s/)[0] + (fleetOverview.includes('.') ? '.' : '')
    const summary = firstSentence.length > 20 ? firstSentence : fleetOverview

    // observations = fleet health + key signals merged
    const healthLines = parseLines(fleetHealth)
    const signalLines = parseLines(keySignals)
    const observations = [...healthLines, ...signalLines].slice(0, 6)

    // recommendations = control tower actions
    const recommendations = parseLines(controlTowerActions).slice(0, 5)

    // groups: map the 3 detail sections into recommendation groups
    const groups: RecommendationGroup[] = []

    if (attentionRequired) {
      groups.push({
        emoji: '🚨',
        category: 'Attention Required',
        observation: attentionRequired.split('\n').filter(l => l.trim()).slice(0, 3).join(' '),
        recommendation: 'Investigate and resolve the flagged items immediately.',
      })
    }

    if (patternAnalysis) {
      groups.push({
        emoji: '📊',
        category: 'Pattern Analysis',
        observation: patternAnalysis.split('\n').filter(l => l.trim()).slice(0, 3).join(' '),
        recommendation: 'Address systemic patterns to prevent recurrence.',
      })
    }

    if (controlTowerActions) {
      const actionLines = parseLines(controlTowerActions)
      if (actionLines.length > 0) {
        groups.push({
          emoji: '🎯',
          category: 'Control Tower Actions',
          observation: `${actionLines.length} recommended actions identified for the operations team.`,
          recommendation: actionLines.slice(0, 2).join(' '),
        })
      }
    }

    const severity = deriveSeverity(fleetOverview, fleetHealth, signalLines)

    const insight: TigerSightInsight = {
      summary,
      observations,
      recommendations,
      groups: groups.slice(0, 4),
      severity,
    }

    cache.set(cacheKey, { data: insight, ts: Date.now() })
    return insight
  } catch (error) {
    console.warn('[FleetInsight] LLM unavailable, will use rule-based fallback:', error)
    throw error // Let the caller fall back to analyzeExceptions()
  }
}

/* ── Raw LLM call — direct to LiteLLM (internal, requires VPN) ── */
const LITELLM_URL = 'https://litellm.int.freighttiger.com/v1'
const LITELLM_MODEL = 'gpt-4o-mini'
const LITELLM_API_KEY = 'sk-rC4J0IuSHW7xA5tk5IzWQQ'
const TIMEOUT_MS = 60_000

async function callLLMRaw(systemPrompt: string, userPrompt: string): Promise<string> {
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS)

  try {
    const response = await fetch(`${LITELLM_URL}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${LITELLM_API_KEY}`,
      },
      body: JSON.stringify({
        model: LITELLM_MODEL,
        temperature: 0.2,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        max_tokens: 3000,
      }),
      signal: controller.signal,
    })

    clearTimeout(timeoutId)

    if (!response.ok) {
      const errText = await response.text().catch(() => '')
      throw new Error(`LLM API error: ${response.status} ${errText}`)
    }

    const data = await response.json()
    const content = data.choices?.[0]?.message?.content
    if (!content) throw new Error('Empty response from LLM')
    return content
  } catch (error) {
    clearTimeout(timeoutId)
    throw error instanceof Error ? error : new Error(String(error))
  }
}
