import type { VercelRequest, VercelResponse } from '@vercel/node'

const RINGG_AI_API_URL = 'https://prod-api.ringg.ai/ca/api/v0/calling/outbound/individual'
const RINGG_AI_API_KEY = process.env.RINGG_AI_API_KEY || 'f387931f-e111-49a9-a870-1d8c8c83d22e'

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

  try {
    const response = await fetch(RINGG_AI_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-KEY': RINGG_AI_API_KEY,
      },
      body: JSON.stringify(req.body),
    })

    const data = await response.json()

    return res.status(response.status).json(data)
  } catch (err) {
    console.error('[ringg-call] Proxy error:', err)
    return res.status(500).json({
      error: 'Failed to proxy request to Ringg AI',
      message: err instanceof Error ? err.message : 'Unknown error',
    })
  }
}
