/* ── LLM Service — calls LiteLLM via Vercel serverless proxy ──
 * Routes requests through /api/trip-summary so the API key stays server-side
 * and the internal LiteLLM endpoint is reachable from Vercel's network.
 */

import type { TripIntelligence } from './types'

const TIMEOUT_MS = 60_000

export function extractTag(text: string, tag: string): string {
  const regex = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`)
  const match = text.match(regex)
  return match ? match[1].trim() : ''
}

export async function callLLM(
  systemPrompt: string,
  userPrompt: string,
): Promise<TripIntelligence> {
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS)

  try {
    const response = await fetch('/api/trip-summary', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ systemPrompt, userPrompt }),
      signal: controller.signal,
    })

    clearTimeout(timeoutId)

    if (!response.ok) {
      const errData = await response.json().catch(() => ({}))
      throw new Error(errData.error || `API error: ${response.status}`)
    }

    const data = await response.json()
    const intel = data.intelligence

    if (!intel || (!intel.overview && !intel.findings && !intel.diagnosis)) {
      throw new Error('Could not parse LLM response')
    }

    return {
      overview: intel.overview || '',
      findings: intel.findings || '',
      diagnosis: intel.diagnosis || '',
      risk: intel.risk || '',
      nextMovement: intel.nextMovement || '',
      recommendation: intel.recommendation || '',
    }
  } catch (error) {
    clearTimeout(timeoutId)
    throw error instanceof Error ? error : new Error(String(error))
  }
}
