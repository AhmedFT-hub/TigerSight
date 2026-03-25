/* ── LLM Service — calls LiteLLM directly from the browser ──
 * The LiteLLM endpoint is internal (litellm.int.freighttiger.com) and only
 * reachable when the user is on the company VPN. Calls go direct from the
 * browser since Vercel's serverless functions can't reach internal hosts.
 */

import type { TripIntelligence } from './types'

const LITELLM_URL = 'https://litellm.int.freighttiger.com/v1'
const LITELLM_MODEL = 'gpt-4o-mini'
const LITELLM_API_KEY = 'sk-rC4J0IuSHW7xA5tk5IzWQQ'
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

    if (!content) {
      throw new Error('Empty response from LLM')
    }

    const overview = extractTag(content, 'OVERVIEW')
    const findings = extractTag(content, 'KEY_FINDINGS')
    const diagnosis = extractTag(content, 'OPERATIONAL_DIAGNOSIS')
    const risk = extractTag(content, 'RISK_ASSESSMENT')
    const nextMovement = extractTag(content, 'NEXT_EXPECTED_MOVEMENT')
    const recommendation = extractTag(content, 'CONTROL_TOWER_RECOMMENDATION')

    if (!overview && !findings && !diagnosis) {
      throw new Error('Could not parse LLM response tags')
    }

    return {
      overview,
      findings,
      diagnosis,
      risk,
      nextMovement,
      recommendation,
    }
  } catch (error) {
    clearTimeout(timeoutId)
    throw error instanceof Error ? error : new Error(String(error))
  }
}
