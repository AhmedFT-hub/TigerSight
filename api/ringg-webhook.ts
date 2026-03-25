import type { VercelRequest, VercelResponse } from '@vercel/node'
import Redis from 'ioredis'

const KEY_PREFIX = 'ringg_call:'
const TTL_SECONDS = 30 * 60 // 30 minutes

let redis: Redis | null = null

function getRedis(): Redis {
  if (!redis) {
    redis = new Redis(process.env.REDIS_URL!, {
      maxRetriesPerRequest: 1,
      connectTimeout: 5000,
      lazyConnect: true,
    })
  }
  return redis
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')

  if (req.method === 'OPTIONS') {
    return res.status(200).end()
  }

  const db = getRedis()

  // POST — Ringg sends call result here
  if (req.method === 'POST') {
    const body = req.body
    const callId =
      body?.call_id ||
      body?.data?.call_id ||
      body?.callId ||
      body?.data?.callId

    if (!callId) {
      console.warn('[ringg-webhook] POST without call_id:', JSON.stringify(body).slice(0, 500))
      return res.status(200).json({ status: 'received', warning: 'no call_id found' })
    }

    // Merge with existing data so call_completed + analysis webhooks combine
    const existing = await db.get(`${KEY_PREFIX}${callId}`)
    let merged = body
    if (existing) {
      try {
        const prev = JSON.parse(existing)
        merged = { ...prev, ...body }
      } catch { /* use body as-is */ }
    }

    // Track which webhook events we've received
    const eventType = body?.event_type || body?.type || 'unknown'
    const receivedEvents: string[] = merged._received_events || []
    if (!receivedEvents.includes(eventType)) receivedEvents.push(eventType)
    merged._received_events = receivedEvents

    await db.set(`${KEY_PREFIX}${callId}`, JSON.stringify(merged), 'EX', TTL_SECONDS)
    console.log(`[ringg-webhook] Stored ${eventType} for call_id=${callId} (events: ${receivedEvents.join(', ')})`)

    return res.status(200).json({ status: 'received', call_id: callId })
  }

  // GET — Frontend polls for call result
  if (req.method === 'GET') {
    const callId = req.query.call_id as string

    if (!callId) {
      return res.status(400).json({ error: 'call_id query parameter is required' })
    }

    const raw = await db.get(`${KEY_PREFIX}${callId}`)

    if (!raw) {
      return res.status(200).json({ status: 'pending', call_id: callId })
    }

    const payload = JSON.parse(raw)
    const receivedEvents: string[] = payload._received_events || []
    const hasAnalysis = receivedEvents.includes('client_analysis_completed') ||
                        receivedEvents.includes('platform_analysis_completed') ||
                        payload.analysis_data != null

    return res.status(200).json({
      status: 'completed',
      call_id: callId,
      data: payload,
      has_analysis: hasAnalysis,
    })
  }

  return res.status(405).json({ error: 'Method not allowed' })
}
