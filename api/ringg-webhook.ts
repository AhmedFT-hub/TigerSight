import type { VercelRequest, VercelResponse } from '@vercel/node'

const callResults = new Map<string, { payload: unknown; receivedAt: number }>()

const MAX_AGE_MS = 30 * 60 * 1000 // 30 minutes

function pruneOldEntries() {
  const now = Date.now()
  for (const [key, value] of callResults) {
    if (now - value.receivedAt > MAX_AGE_MS) {
      callResults.delete(key)
    }
  }
}

export default function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')

  if (req.method === 'OPTIONS') {
    return res.status(200).end()
  }

  if (req.method === 'POST') {
    const body = req.body
    const callId =
      body?.call_id ||
      body?.data?.call_id ||
      body?.callId ||
      body?.data?.callId

    if (!callId) {
      console.warn('[ringg-webhook] POST received without call_id:', JSON.stringify(body).slice(0, 500))
      return res.status(200).json({ status: 'received', warning: 'no call_id found' })
    }

    callResults.set(callId, { payload: body, receivedAt: Date.now() })
    console.log(`[ringg-webhook] Stored result for call_id=${callId}`)

    pruneOldEntries()

    return res.status(200).json({ status: 'received', call_id: callId })
  }

  if (req.method === 'GET') {
    const callId = req.query.call_id as string

    if (!callId) {
      return res.status(400).json({ error: 'call_id query parameter is required' })
    }

    const entry = callResults.get(callId)

    if (!entry) {
      return res.status(200).json({ status: 'pending', call_id: callId })
    }

    return res.status(200).json({
      status: 'completed',
      call_id: callId,
      data: entry.payload,
      received_at: new Date(entry.receivedAt).toISOString(),
    })
  }

  return res.status(405).json({ error: 'Method not allowed' })
}
