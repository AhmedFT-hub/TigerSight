/* ── LLM Service — calls LiteLLM chat completions API ── */

import type { TripAISummary } from './types'

const LITELLM_URL = import.meta.env.VITE_LITELLM_API_URL || 'https://litellm.int.freighttiger.com/v1'
const LITELLM_MODEL = import.meta.env.VITE_LITELLM_MODEL || 'gpt-4o-mini'
const LITELLM_API_KEY = import.meta.env.VITE_LITELLM_API_KEY || 'sk-rC4J0IuSHW7xA5tk5IzWQQ'
const TIMEOUT_MS = 10_000
const MAX_RETRIES = 1

interface LLMMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

interface LLMResponse {
  choices: Array<{
    message: {
      content: string
    }
  }>
}

export async function callLLM(
  systemPrompt: string,
  userPrompt: string,
): Promise<TripAISummary> {
  const messages: LLMMessage[] = [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userPrompt },
  ]

  let lastError: Error | null = null

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS)

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      }
      if (LITELLM_API_KEY) {
        headers['Authorization'] = `Bearer ${LITELLM_API_KEY}`
      }

      const response = await fetch(`${LITELLM_URL}/chat/completions`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: LITELLM_MODEL,
          temperature: 0.2,
          messages,
          max_tokens: 500,
        }),
        signal: controller.signal,
      })

      clearTimeout(timeoutId)

      if (!response.ok) {
        throw new Error(`LLM API error: ${response.status} ${response.statusText}`)
      }

      const data: LLMResponse = await response.json()
      const content = data.choices?.[0]?.message?.content

      if (!content) {
        throw new Error('Empty response from LLM')
      }

      return parseLLMResponse(content)
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error))
      if (attempt < MAX_RETRIES) {
        await new Promise(r => setTimeout(r, 1000))
      }
    }
  }

  throw lastError || new Error('LLM call failed')
}

function parseLLMResponse(content: string): TripAISummary {
  const jsonMatch = content.match(/\{[\s\S]*\}/)
  if (!jsonMatch) {
    throw new Error('No JSON found in LLM response')
  }

  const parsed = JSON.parse(jsonMatch[0])

  return {
    tripSummary: String(parsed.tripSummary || ''),
    currentStatus: String(parsed.currentStatus || ''),
    keyIssues: Array.isArray(parsed.keyIssues) ? parsed.keyIssues.map(String) : [],
    nextMovement: String(parsed.nextMovement || ''),
    riskLevel: ['LOW', 'MEDIUM', 'HIGH'].includes(parsed.riskLevel)
      ? parsed.riskLevel
      : 'MEDIUM',
  }
}
