/* ── Vercel Serverless API: POST /api/fleet-insight ──
 *
 * Proxies fleet insight LLM requests server-side so the API key is never exposed.
 * The frontend sends { systemPrompt, userPrompt } and this endpoint calls LiteLLM.
 * Returns raw LLM content for the frontend to parse.
 *
 * Environment variables (set in Vercel dashboard):
 *   LITELLM_API_URL   — LiteLLM base URL
 *   LITELLM_MODEL     — model name (default: gpt-4o-mini)
 *   LITELLM_API_KEY   — bearer token for LiteLLM
 */

import type { VercelRequest, VercelResponse } from '@vercel/node'

const LITELLM_URL = process.env.LITELLM_API_URL || 'https://litellm.int.freighttiger.com/v1'
const LITELLM_MODEL = process.env.LITELLM_MODEL || 'gpt-4o-mini'
const LITELLM_API_KEY = process.env.LITELLM_API_KEY || 'sk-rC4J0IuSHW7xA5tk5IzWQQ'
const TIMEOUT_MS = 55_000

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')

  if (req.method === 'OPTIONS') {
    return res.status(200).end()
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const { systemPrompt, userPrompt } = req.body || {}

  if (!systemPrompt || !userPrompt) {
    return res.status(400).json({ error: 'Missing systemPrompt or userPrompt' })
  }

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
      return res.status(502).json({
        error: `LLM API error: ${response.status}`,
        detail: errText,
      })
    }

    const data = await response.json()
    const content = data.choices?.[0]?.message?.content

    if (!content) {
      return res.status(502).json({ error: 'Empty response from LLM' })
    }

    return res.status(200).json({
      content,
      generatedAt: new Date().toISOString(),
    })
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error'
    const isTimeout = message.includes('abort')
    return res.status(isTimeout ? 504 : 500).json({
      error: isTimeout ? 'LLM request timed out' : 'Internal server error',
      detail: message,
    })
  }
}
