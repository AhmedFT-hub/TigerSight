import type { ExceptionCategory } from './exceptionCommandService'

const VERCEL_API_BASE = window.location.hostname.includes('vercel.app')
  ? ''
  : 'https://tiger-sight.vercel.app'

const RING_AI_API_URL = import.meta.env.DEV
  ? '/__ringg_ai/ca/api/v0/calling/outbound/individual'
  : `${VERCEL_API_BASE}/api/ringg-call`
const RING_AI_API_KEY = 'f387931f-e111-49a9-a870-1d8c8c83d22e'

const WEBHOOK_POLL_URL = `${VERCEL_API_BASE}/api/ringg-webhook`

const AGENT_IDS: Record<ExceptionCategory, string> = {
  long_stoppages: '4040d949-fb87-4905-b7b2-fb02c52d5e04',
  reporting_delays: '4a062d29-94c2-4a95-9857-590c13779f5c',
  route_deviations: '9439ce83-c04a-4fb8-8f5e-3926d76dd8b6',
  diversions: '9439ce83-c04a-4fb8-8f5e-3926d76dd8b6',
  detention: '4a062d29-94c2-4a95-9857-590c13779f5c',
}

const AGENT_LABELS: Record<ExceptionCategory, string> = {
  long_stoppages: 'Stoppage Resolution Agent',
  reporting_delays: 'Reporting Follow-up Agent',
  route_deviations: 'Route Deviation Agent',
  diversions: 'Diversion Handling Agent',
  detention: 'Detention Resolution Agent',
}

export function getAgentLabel(category: ExceptionCategory): string {
  return AGENT_LABELS[category] || 'AI Agent'
}

export interface TriggerCallRequest {
  name: string
  mobileNumber: string
  category: ExceptionCategory
  vehicleNo: string
  journeyId: string
  transporterName: string
  exceptionType: string
  location: string
  vehicleType?: string
}

export interface TriggerCallResponse {
  success: boolean
  callId?: string
  message?: string
  error?: string
}

export interface CallWebhookPayload {
  call_id: string
  status: 'completed' | 'failed' | 'busy' | 'no_answer' | 'in_progress'
  duration_seconds?: number
  transcript?: string
  summary?: string
  sentiment?: string
  recording_url?: string
  timestamp: string
}

/**
 * Webhook handling:
 * Ringg AI sends a POST webhook with call results after a call completes.
 * Configure your webhook URL in Ringg AI dashboard to point to your backend.
 * The backend should forward the payload to the frontend via WebSocket or polling.
 * Use setCallWebhookPayload() to store incoming results and getLastCallResult() to read them.
 */
const _webhookCallbacks: ((payload: CallWebhookPayload) => void)[] = []
let _lastWebhookPayload: CallWebhookPayload | null = null

export function getLastCallResult(): CallWebhookPayload | null {
  return _lastWebhookPayload
}

export function setCallWebhookPayload(payload: CallWebhookPayload): void {
  _lastWebhookPayload = payload
  _webhookCallbacks.forEach(cb => cb(payload))
}

export function onCallResult(callback: (payload: CallWebhookPayload) => void): () => void {
  _webhookCallbacks.push(callback)
  return () => {
    const idx = _webhookCallbacks.indexOf(callback)
    if (idx >= 0) _webhookCallbacks.splice(idx, 1)
  }
}

export interface CallPollResult {
  status: 'pending' | 'completed'
  call_id: string
  data?: unknown
  received_at?: string
}

export async function pollCallResult(callId: string): Promise<CallPollResult> {
  try {
    const resp = await fetch(`${WEBHOOK_POLL_URL}?call_id=${encodeURIComponent(callId)}`)
    if (!resp.ok) {
      return { status: 'pending', call_id: callId }
    }
    return await resp.json()
  } catch {
    return { status: 'pending', call_id: callId }
  }
}

export async function triggerAiCall(request: TriggerCallRequest): Promise<TriggerCallResponse> {
  const agentId = AGENT_IDS[request.category]
  if (!agentId) {
    return { success: false, error: `No agent configured for category: ${request.category}` }
  }

  let mobileNumber = request.mobileNumber.trim()
  if (!mobileNumber.startsWith('+')) {
    mobileNumber = `+91${mobileNumber}`
  }

  const customArgs: Record<string, string> = {
    vehicle_number: request.vehicleNo,
    transaction_id: request.journeyId,
  }

  if (request.category === 'reporting_delays') {
    customArgs.transporter_name = request.transporterName || 'Unknown'
    customArgs.indent_id = request.journeyId
    customArgs.vehicle_type = request.vehicleType || 'Truck'
  }

  console.log('[RingAI] Category:', request.category, '| Custom args:', customArgs)

  const payload = {
    name: request.name || 'Driver',
    mobile_number: mobileNumber,
    agent_id: agentId,
    from_number: '+912269976754',
    custom_args_values: customArgs,
    smart_formatter: {
      extract_first_name: false,
      transliteration: false,
      transliteration_language: {
        source: 'en',
        target: 'hi',
      },
    },
    call_config: {
      idle_timeout_warning: 5,
      idle_timeout_end: 10,
      max_call_length: 240,
      call_retry_config: {
        retry_count: 3,
        retry_busy: 30,
        retry_not_picked: 30,
        retry_failed: 30,
      },
      call_time: {
        call_start_time: '00:00',
        call_end_time: '23:59',
        timezone: 'Asia/Kolkata',
      },
    },
  }

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    }
    // In dev, the Vite proxy injects the API key server-side.
    // In production, the /api/ringg-call serverless function injects it.
    // Only send the key directly if neither proxy is available.
    if (!import.meta.env.DEV && !RING_AI_API_URL.startsWith('/api/')) {
      headers['X-API-KEY'] = RING_AI_API_KEY
    }

    const response = await fetch(RING_AI_API_URL, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    })

    const data = await response.json()

    if (response.ok && (data.status === 'success' || response.status === 200)) {
      console.log('[RingAI] Call triggered successfully:', data)
      return {
        success: true,
        callId: data.data?.call_id || data.call_id || data.id,
        message: data.message || 'Call initiated successfully',
      }
    }

    console.warn('[RingAI] Call trigger failed:', data)
    return {
      success: false,
      error: data.message || data.error || `API returned ${response.status}`,
    }
  } catch (err) {
    console.error('[RingAI] Network error:', err)
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Network error',
    }
  }
}
