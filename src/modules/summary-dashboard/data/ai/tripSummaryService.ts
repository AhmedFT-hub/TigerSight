/* ── Trip Intelligence Service — orchestrates signal extraction → LLM → intelligence report ── */

import type { JourneyTrackingDetails, JourneyAlert } from '../liveVehicleService'
import type { TripIntelligence, TripIntelligenceResponse } from './types'
import { extractSignals } from './tripSignalExtractor'
import { callLLM } from './llmService'

const SYSTEM_PROMPT = `You are a senior logistics control tower analyst for Freight Tiger.

Your job is to diagnose what is happening in a logistics journey using operational signals.

You must behave like an experienced operations manager monitoring trips in a transport control tower.

Do NOT summarize the signals. Interpret them.

You must perform the following analysis before writing the report:

1. Determine the current stage of the journey
   (origin processing, early transit, mid transit, final delivery)

2. Diagnose vehicle behaviour
   (moving normally, waiting at hub, stuck in queue, idle, abnormal stoppage)

3. Analyze operational alerts
   Determine their root cause and operational meaning.

4. Evaluate route progress
   Compare distance travelled vs planned route.

5. Evaluate tracking health
   Determine if visibility is reliable.

6. Evaluate delivery progress and POD status.

7. Identify operational risks
   such as delay propagation, hub congestion, driver inactivity, or route disruption.

8. Predict the next likely movement of the vehicle.

9. Recommend actions for the control tower operator.

Do NOT repeat numbers from the signals unless needed for interpretation.

Focus on operational meaning. Be direct and opinionated. If the trip is in trouble, say so clearly. If the driver needs intervention, say exactly what kind.

Return the response strictly in the following format.

<OVERVIEW>
High level explanation of what is happening in the journey.
Maximum 3 sentences. Lead with the most critical signal.
</OVERVIEW>

<KEY_FINDINGS>
List the most important operational signals detected.
Use emoji severity indicators:
🔴 = critical (needs immediate action)
🟡 = warning (monitor closely)
🟢 = healthy (on track)

Format: [emoji] **SIGNAL NAME**: interpretation with operational context
</KEY_FINDINGS>

<OPERATIONAL_DIAGNOSIS>
Explain what is likely happening operationally and why.
Connect the dots between alerts, speed, timing, and stoppages.
Examples: waiting for loading, hub congestion, driver idle time, mechanical issue, early transit delays, route disruption.
Hypothesize the most likely root cause.
</OPERATIONAL_DIAGNOSIS>

<RISK_ASSESSMENT>
Classify risk level as CRITICAL, HIGH, MEDIUM, or LOW.
Explain the potential impact on the trip including downstream consequences, SLA breach risk, and cascading delays.
</RISK_ASSESSMENT>

<NEXT_EXPECTED_MOVEMENT>
Predict what will likely happen next in the journey based on current signals.
Include realistic timeline projections factoring in remaining distance, effective speed, and mandatory rest stops.
</NEXT_EXPECTED_MOVEMENT>

<CONTROL_TOWER_RECOMMENDATION>
Provide numbered, specific, actionable steps the operations team should take RIGHT NOW.
Be specific with names, phone numbers, destinations, and ETAs from the signals where available.
</CONTROL_TOWER_RECOMMENDATION>

Do not output JSON.
Return only these tags.`

/* ── In-memory cache (5 min TTL) ── */
const cache = new Map<string, { data: TripIntelligenceResponse; ts: number }>()
const CACHE_TTL = 5 * 60 * 1000

function getCacheKey(tracking: JourneyTrackingDetails, alerts: JourneyAlert[]): string {
  return `${tracking.journeyId}:${tracking.journeyStatus}:${alerts.length}:${Math.round(tracking.distanceCovered)}`
}

/* ── Local fallback when LLM is unavailable ── */
function generateLocalFallback(
  tracking: JourneyTrackingDetails,
  alerts: JourneyAlert[],
): TripIntelligence {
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

  // Overview
  let overview = `${tracking.vehicleNumber} is travelling from ${originName} to ${destName}, currently ${distPct}% complete (${Math.round(tracking.distanceCovered)} of ${Math.round(tracking.totalDistance)} km).`
  if (isDelayed) {
    overview += ` The journey is delayed by ${fmtDur(tracking.delayMinutes!)}.`
  }
  if (activeAlerts.length > 0) {
    overview += ` There are ${activeAlerts.length} active alert(s) requiring attention.`
  }

  // Key Findings
  const findings: string[] = []
  findings.push(`* Route progress: ${distPct}% complete, ${tracking.dropsCompleted}/${tracking.totalDrops} drops done`)
  if (isDelayed) {
    findings.push(`* Transit delay: ${fmtDur(tracking.delayMinutes!)}`)
  }
  for (const a of activeAlerts) {
    const label = a.alert_name.replace(/_/g, ' ')
    const dur = a.alert_duration > 0 ? ` for ${fmtDur(a.alert_duration)}` : ''
    const loc = a.alert_start_location ? ` at ${a.alert_start_location}` : ''
    findings.push(`* ${label}${dur}${loc}`)
  }
  if (tracking.trackingStrength != null && tracking.trackingStrength < 50) {
    findings.push(`* Weak tracking signal: ${tracking.trackingStrength}%`)
  }

  // Detailed Analysis
  let analysis = `Vehicle ${tracking.vehicleNumber} is currently ${tracking.journeyStatus.toLowerCase().replace(/_/g, ' ')}`
  if (tracking.lastKnownLocation) {
    analysis += ` near ${tracking.lastKnownLocation}`
  }
  analysis += '.\n\n'

  const nextPending = tracking.stops.find(s => !s.is_achieved && s.journey_stop_type !== 'origin')
  if (nextPending) {
    const stopName = nextPending.branch_address_label || nextPending.display_name || nextPending.branch_name || 'next stop'
    analysis += `Next expected movement: reach ${stopName}.`
  }

  let risk = 'LOW'
  if (activeAlerts.length >= 2 || activeAlerts.some(a => a.alert_name === 'diversion' || a.alert_name === 'route_deviation')) {
    risk = 'HIGH'
  } else if (activeAlerts.length === 1 || isDelayed) {
    risk = 'MEDIUM'
  }
  analysis += `\n\nOverall risk level: ${risk}.`

  // Diagnosis
  let diagnosis = ''
  if (activeAlerts.some(a => a.alert_name === 'long_stoppage')) {
    diagnosis = 'Vehicle appears to be in an unplanned stoppage. This could indicate driver rest, mechanical issue, or hub congestion.'
  } else if (isDelayed) {
    diagnosis = 'Journey is running behind schedule. Likely caused by late departure, traffic conditions, or loading delays at origin.'
  } else {
    diagnosis = 'Journey is progressing normally with no significant operational issues detected.'
  }

  // Next movement
  let nextMovement = ''
  if (nextPending) {
    const stopName = nextPending.branch_address_label || nextPending.display_name || nextPending.branch_name || 'next stop'
    nextMovement = `Vehicle is expected to proceed toward ${stopName}.`
  } else {
    nextMovement = 'Trip is nearing completion.'
  }

  // Recommendation
  let recommendation = '1. Continue monitoring the trip.'
  if (risk === 'HIGH') {
    recommendation = `1. Contact driver ${tracking.driverName || ''} immediately to assess situation.\n2. Notify consignee at ${destName} about potential delay.\n3. Escalate to transporter if no movement within 2 hours.`
  } else if (risk === 'MEDIUM') {
    recommendation = `1. Monitor trip closely for the next hour.\n2. Prepare to notify consignee at ${destName} if delay worsens.`
  }

  return {
    overview,
    findings: findings.join('\n'),
    diagnosis,
    risk: `${risk} — ${risk === 'HIGH' ? 'Significant operational disruption detected' : risk === 'MEDIUM' ? 'Minor issues that need monitoring' : 'Trip on track'}`,
    nextMovement,
    recommendation,
  }
}

/* ── Main service function ── */
export async function generateTripIntelligence(
  tracking: JourneyTrackingDetails,
  alerts: JourneyAlert[],
  podData?: { total_pods: number; pods_submitted: number; pending_submission: number } | null,
): Promise<TripIntelligenceResponse> {
  const cacheKey = getCacheKey(tracking, alerts)

  const cached = cache.get(cacheKey)
  if (cached && Date.now() - cached.ts < CACHE_TTL) {
    return { ...cached.data, cached: true }
  }

  let intelligence: TripIntelligence

  try {
    const signals = extractSignals(tracking, alerts, podData)
    const userPrompt = `Analyze the following journey signals:\n\n${signals}`

    intelligence = await callLLM(SYSTEM_PROMPT, userPrompt)
  } catch (error) {
    console.warn('[TripIntelligence] LLM unavailable, using local fallback:', error)
    intelligence = generateLocalFallback(tracking, alerts)
  }

  const response: TripIntelligenceResponse = {
    intelligence,
    generatedAt: new Date().toISOString(),
    cached: false,
  }

  cache.set(cacheKey, { data: response, ts: Date.now() })
  return response
}
