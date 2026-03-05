/* ── Trip Summary Service — orchestrates parse → prompt → LLM → summary ── */

import type { JourneyTrackingDetails, JourneyAlert } from '../liveVehicleService'
import type { TripAISummary, TripSummaryResponse } from './types'
import { parseTripData } from './tripSummaryParser'
import { generateSystemPrompt, generateUserPrompt } from './tripSummaryPrompt'
import { callLLM } from './llmService'

/* ── In-memory cache (5 min TTL) ── */
const cache = new Map<string, { data: TripSummaryResponse; ts: number }>()
const CACHE_TTL = 5 * 60 * 1000

function getCacheKey(tracking: JourneyTrackingDetails, alerts: JourneyAlert[]): string {
  return `${tracking.journeyId}:${tracking.journeyStatus}:${alerts.length}:${Math.round(tracking.distanceCovered)}`
}

/* ── Local fallback summary (no LLM needed) ── */
function generateLocalFallback(
  tracking: JourneyTrackingDetails,
  alerts: JourneyAlert[],
): TripAISummary {
  const origin = tracking.stops.find(s => s.journey_stop_type === 'origin')
  const dest = tracking.stops.find(s => s.journey_stop_type === 'destination')
  const activeAlerts = alerts.filter(a => a.alert_status === 'IN_PROGRESS')
  const isDelayed = tracking.delayMinutes != null && tracking.delayMinutes > 0
  const distPct = tracking.totalDistance > 0
    ? Math.round((tracking.distanceCovered / tracking.totalDistance) * 100)
    : 0

  const originName = origin?.branch_address_label || origin?.display_name || origin?.branch_name || 'origin'
  const destName = dest?.branch_address_label || dest?.display_name || dest?.branch_name || 'destination'

  const fmtDur = (mins: number) => {
    const h = Math.floor(mins / 60)
    const m = Math.round(mins % 60)
    if (h === 0) return `${m} min`
    return m > 0 ? `${h}h ${m}m` : `${h}h`
  }

  // Trip summary
  let summary = `${tracking.vehicleNumber} is on a trip from ${originName} to ${destName}, currently ${distPct}% complete (${Math.round(tracking.distanceCovered)} of ${Math.round(tracking.totalDistance)} km).`
  if (isDelayed) {
    summary += ` The journey is delayed by ${fmtDur(tracking.delayMinutes!)}.`
  } else if (tracking.journeyStatus === 'IN_TRANSIT') {
    summary += ' Running on schedule.'
  }

  // Current status
  let status = `Vehicle is ${tracking.journeyStatus.toLowerCase().replace(/_/g, ' ')}`
  if (tracking.lastKnownLocation) {
    status += ` near ${tracking.lastKnownLocation}`
  }
  status += '.'

  // Key issues
  const issues: string[] = []
  for (const a of activeAlerts) {
    const label = a.alert_name.replace(/_/g, ' ')
    const dur = a.alert_duration > 0 ? ` for ${fmtDur(a.alert_duration)}` : ''
    const loc = a.alert_start_location ? ` at ${a.alert_start_location}` : ''
    issues.push(`${label}${dur}${loc}`)
  }
  if (isDelayed && !activeAlerts.some(a => a.alert_name === 'transit_delay')) {
    issues.push(`Transit delayed by ${fmtDur(tracking.delayMinutes!)}`)
  }

  // Next movement
  let next = ''
  const activeLeg = tracking.stops.find(s => s.is_active_stop)
  const nextPending = tracking.stops.find(s => !s.is_achieved && s.journey_stop_type !== 'origin')
  if (nextPending) {
    const stopName = nextPending.branch_address_label || nextPending.display_name || nextPending.branch_name || 'next stop'
    next = `Expected to reach ${stopName}`
    if (nextPending.ETA) {
      try {
        const d = new Date(nextPending.ETA)
        next += ` by ${d.toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true })}`
      } catch { /* skip */ }
    }
    next += '.'
  } else if (activeLeg) {
    next = 'Currently at active stop.'
  } else {
    next = 'Trip nearing completion.'
  }

  // Risk level
  let risk: 'LOW' | 'MEDIUM' | 'HIGH' = 'LOW'
  if (activeAlerts.length >= 2 || activeAlerts.some(a => a.alert_name === 'diversion' || a.alert_name === 'route_deviation')) {
    risk = 'HIGH'
  } else if (activeAlerts.length === 1 || isDelayed) {
    risk = 'MEDIUM'
  }

  return { tripSummary: summary, currentStatus: status, keyIssues: issues, nextMovement: next, riskLevel: risk }
}

/* ── Main service function ── */
export async function generateTripSummary(
  tracking: JourneyTrackingDetails,
  alerts: JourneyAlert[],
  podData?: { total_pods: number; pods_submitted: number; pending_submission: number } | null,
): Promise<TripSummaryResponse> {
  const cacheKey = getCacheKey(tracking, alerts)

  // Check cache
  const cached = cache.get(cacheKey)
  if (cached && Date.now() - cached.ts < CACHE_TTL) {
    return { ...cached.data, cached: true }
  }

  let summary: TripAISummary

  try {
    // Parse → prompt → LLM
    const parsed = parseTripData(tracking, alerts, podData)
    const systemPrompt = generateSystemPrompt()
    const userPrompt = generateUserPrompt(parsed)

    summary = await callLLM(systemPrompt, userPrompt)
  } catch (error) {
    console.warn('[TripSummary] LLM unavailable, using local fallback:', error)
    summary = generateLocalFallback(tracking, alerts)
  }

  const response: TripSummaryResponse = {
    summary,
    generatedAt: new Date().toISOString(),
    cached: false,
  }

  cache.set(cacheKey, { data: response, ts: Date.now() })
  return response
}
