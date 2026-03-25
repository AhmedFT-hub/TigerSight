import type { VercelRequest, VercelResponse } from '@vercel/node'

const RINGG_AI_BASE = 'https://prod-api.ringg.ai/ca/api/v0'
const RINGG_AI_API_KEY = process.env.RINGG_AI_API_KEY || 'f387931f-e111-49a9-a870-1d8c8c83d22e'
const RINGG_BEARER_TOKEN = process.env.RINGG_BEARER_TOKEN || 'eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.eyJlbWFpbCI6ImZ0LnByb2R1Y3RAZnJlaWdodHRpZ2VyLmNvbSIsImlkIjoiNDFmMzhmMmUtMDVlYS00NWY3LThjMTAtOWY4ZWM1NjE3ZTNhIiwiY3VycmVudF93b3Jrc3BhY2VfaWQiOiIyOTY4NmNkZi1hZTBkLTQ1YWYtOTZhZS1hNTEwN2EwYWZlZmQiLCJleHAiOjE3NzI3NTI3Mzl9.SFOpQjxHIYegFDvflxhRjmLIuTwoFXz-bzEGzykp8ymctRsxEneQimgdFP3sSs92kVHw8v-sy3A2lk7r9CcOpq-JvG6GQcZC4V85mPvvCpOKreE3UlXmpUkxji1xz2q90xyut28xdP_Kf9uv_3sXwCztgMXjdSFh2jlYLV2vYKCUXuShNHn9d2xTLzJ1FYQXFRXy2tamV-JbSXVMcV7Kvm40uNsuQyTDqChvII5_4CVKfMd6oxzZAPWc8QBw-QlTYPdeqROQxOSxiWcatbZc_18k1AtTYN6ZH6KXdL9-HzlSJNTawzuOjTVVO8JsN0et1OAA-D3jve5p0iFibzhG9Q'

// Template ID for general outbound agents
const OUTBOUND_TEMPLATE_ID = '9f6d2f9b-4f68-4d5b-9e2f-6c3e7a1b8d42'

// Language code → display name mapping
const LANG_NAMES: Record<string, string> = {
  'hi-IN': 'Hindi', 'en-IN': 'English (IN)', 'en-US': 'English (US)',
  'ta-IN': 'Tamil', 'te-IN': 'Telugu', 'bn-IN': 'Bengali',
  'mr-IN': 'Marathi', 'kn-IN': 'Kannada', 'ka-IN': 'Gujarati',
}

// Voice ID → gender mapping
const FEMALE_VOICE_IDS = new Set([
  '99f67ba3-ebc7-4eb2-87a1-fe9a22347a56', '974e92a3-90b0-4124-b66e-b227aa844557',
  '99e6e753-47f2-4e0e-95ad-5085957eb24c', '031758fd-dbd9-47c0-bc62-41dc6d16a142',
  'f182570c-b141-4304-b8d3-a238bd60f843', 'f182570c-b141-4304-b8d3-a238bd60f711',
  'db662d9d-d48e-45b0-9376-499bc7345820', 'f182570c-b141-4304-b8d3-a238bd60f845',
  'bad538b4-618d-49c7-9a17-a200606c7d9e', '95d51f79-c397-46f9-b49a-23763d3eaa2d',
  'f3bdd142-4a88-42ef-ba9f-063562b02681',
])

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')

  if (req.method === 'OPTIONS') {
    return res.status(200).end()
  }

  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  try {
    if (req.method === 'GET') {
      return await handleGet(req, res)
    } else {
      return await handlePost(req, res)
    }
  } catch (err) {
    console.error('[ringg-assistants] Proxy error:', err)
    return res.status(500).json({
      error: 'Failed to proxy request to Ringg AI',
      message: err instanceof Error ? err.message : 'Unknown error',
    })
  }
}

/** GET /api/ringg-assistants → list or get agent details */
async function handleGet(req: VercelRequest, res: VercelResponse) {
  const agentId = req.query.id as string | undefined
  let path: string
  let qs = ''

  if (agentId) {
    path = `/agent/${agentId}`
  } else {
    path = '/agent/all'
    qs = '?limit=100&offset=0'
  }

  const url = `${RINGG_AI_BASE}${path}${path.endsWith('/') ? '' : '/'}${qs}`
  const response = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      'X-API-KEY': RINGG_AI_API_KEY,
    },
    redirect: 'follow',
  })

  const text = await response.text()
  let data
  try { data = JSON.parse(text) } catch { data = { message: text } }
  return res.status(response.status).json(data)
}

/** POST /api/ringg-assistants → create agent via /v1/agent (Bearer auth + form_fields) */
async function handlePost(req: VercelRequest, res: VercelResponse) {
  const body = req.body || {}

  // Build the call purpose from the detailed fields our UI sends
  const callPurpose = [
    body.introduction_and_objective,
    body.task ? `\n\nTask:\n${body.task}` : '',
    body.response_guidelines ? `\n\nGuidelines:\n${body.response_guidelines}` : '',
    body.intro_message ? `\n\nIntro Message:\n${body.intro_message}` : '',
    body.faq ? `\n\nFAQ:\n${body.faq}` : '',
  ].filter(Boolean).join('')

  const gender = FEMALE_VOICE_IDS.has(body.voice_id) ? 'female' : 'male'
  const primaryLang = body.primary_language || 'hi-IN'

  // Transform to the Ringg /v1/agent format
  const ringgPayload = {
    voice_id: body.voice_id,
    language: primaryLang,
    secondary_language: body.secondary_language || '',
    template_id: OUTBOUND_TEMPLATE_ID,
    gender,
    agent_type: body.agent_type || 'outbound',
    form_fields: [
      { key: 'agent_name', value: body.agent_name || 'Unnamed Agent' },
      { key: 'company_name', value: '<p>Freight Tiger</p>' },
      { key: 'Call_Purpose', value: `<p>${escapeHtml(callPurpose)}</p>` },
      { key: 'Additional_Info', value: body.sample_conversations ? `<p>${escapeHtml(body.sample_conversations)}</p>` : '' },
    ],
    custom_variables: Array.isArray(body.custom_variables) ? body.custom_variables : ['callee_name', 'mobile_number'],
    secondary_voice_id: '',
    kb_ids: [],
    primary_language_name: LANG_NAMES[primaryLang] || primaryLang,
    secondary_language_name: body.secondary_language ? (LANG_NAMES[body.secondary_language] || '') : '',
  }

  const url = `${RINGG_AI_BASE}/v1/agent`
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${RINGG_BEARER_TOKEN}`,
    },
    body: JSON.stringify(ringgPayload),
  })

  const text = await response.text()
  let data
  try { data = JSON.parse(text) } catch { data = { message: text } }

  if (!response.ok) {
    console.error('[ringg-assistants] Create failed:', response.status, text)
  }

  // Normalize response for our frontend: { success, data: { id } }
  if (response.ok) {
    const agentId = data?.data?.id || data?.id || data?.agent_id

    // Auto-configure webhooks for the new agent
    if (agentId) {
      await configureWebhooks(agentId).catch((err) => {
        console.error('[ringg-assistants] Webhook config failed (non-fatal):', err)
      })
    }

    return res.status(200).json({ success: true, data: { id: agentId } })
  }

  return res.status(response.status).json(data)
}

const WEBHOOK_CALLBACK_URL = 'https://tiger-sight.vercel.app/api/ringg-webhook'

/** Subscribe new agent to call_completed + client_analysis_completed webhooks */
async function configureWebhooks(agentId: string): Promise<void> {
  const payload = {
    operation: 'edit_event_subscriptions',
    agent_id: agentId,
    event_subscriptions: [
      {
        event_type: ['call_completed', 'client_analysis_completed'],
        callback_url: WEBHOOK_CALLBACK_URL,
        headers: {},
        method_type: 'POST',
      },
    ],
  }

  const resp = await fetch(`${RINGG_AI_BASE}/agent/v1`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      'X-API-KEY': RINGG_AI_API_KEY,
    },
    body: JSON.stringify(payload),
  })

  if (!resp.ok) {
    const text = await resp.text().catch(() => '')
    console.error(`[ringg-assistants] Webhook PATCH ${resp.status}:`, text)
  } else {
    console.log(`[ringg-assistants] Webhooks configured for agent ${agentId}`)
  }
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\n/g, '<br/>')
}
