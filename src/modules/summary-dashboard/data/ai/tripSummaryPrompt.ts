/* ── Prompt Generator for Trip AI Summary ── */

import type { ParsedTripData } from './types'

const SYSTEM_PROMPT = `You are TigerSight AI, an intelligent logistics control tower assistant. You analyze vehicle trip data and provide concise, actionable operational summaries for logistics operations teams.

You MUST respond with valid JSON only — no markdown, no extra text. Use this exact structure:

{
  "tripSummary": "2-3 sentence operational overview of the trip covering route, progress, and any notable issues.",
  "currentStatus": "1 sentence describing what is happening right now.",
  "keyIssues": ["issue 1", "issue 2"],
  "nextMovement": "1 sentence about the next expected action or milestone.",
  "riskLevel": "LOW | MEDIUM | HIGH"
}

Rules:
- Be factual, specific, and concise. Use real numbers from the data.
- keyIssues must be an empty array [] if there are no issues.
- riskLevel: LOW = on schedule with no alerts. MEDIUM = minor delay or 1 non-critical alert. HIGH = significant delay, multiple alerts, or critical issues like diversions.
- Do NOT wrap the JSON in code fences or add any text outside the JSON object.`

export function generateSystemPrompt(): string {
  return SYSTEM_PROMPT
}

function fmtDuration(mins: number): string {
  if (mins <= 0) return '0 min'
  const h = Math.floor(mins / 60)
  const m = Math.round(mins % 60)
  if (h === 0) return `${m} min`
  return m > 0 ? `${h}h ${m}m` : `${h}h`
}

function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return 'N/A'
  try {
    const d = new Date(iso)
    if (isNaN(d.getTime())) return iso
    return d.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    })
  } catch {
    return iso
  }
}

export function generateUserPrompt(data: ParsedTripData): string {
  const origin = data.stops.find(s => s.type === 'origin')
  const destination = data.stops.find(s => s.type === 'destination')
  const viaStops = data.stops.filter(s => s.type === 'via')
  const activeAlerts = data.alerts.filter(a => a.status === 'IN_PROGRESS')

  const distPct =
    data.distance.totalDistance > 0
      ? Math.round((data.distance.distanceCovered / data.distance.totalDistance) * 100)
      : 0

  const sections: string[] = []

  // Trip Overview
  sections.push(
    `TRIP OVERVIEW\nJourney ID: ${data.overview.journeyId}\nStatus: ${data.overview.journeyStatus}`,
  )

  // Vehicle
  sections.push(`VEHICLE\nNumber: ${data.vehicle.vehicleNumber}`)

  // Driver
  sections.push(`DRIVER\nName: ${data.driver.driverName || 'Unknown'}`)

  // Origin
  sections.push(
    `ORIGIN\n${origin?.name || 'Unknown'}${origin?.gateOut ? ` | Departed: ${fmtDateTime(origin.gateOut)}` : ''}`,
  )

  // Destination
  sections.push(
    `DESTINATION\n${destination?.name || 'Unknown'}${destination?.eta ? ` | ETA: ${fmtDateTime(destination.eta)}` : ''}${destination?.sta ? ` | STA: ${fmtDateTime(destination.sta)}` : ''}`,
  )

  // Via Stops
  if (viaStops.length > 0) {
    const list = viaStops
      .map((s, i) => `  ${i + 1}. ${s.name || 'Unknown'} [${s.isAchieved ? 'Completed' : 'Pending'}]`)
      .join('\n')
    sections.push(`VIA STOPS (${viaStops.length})\n${list}`)
  }

  // Progress
  sections.push(
    `PROGRESS\nDistance: ${Math.round(data.distance.distanceCovered)} km / ${Math.round(data.distance.totalDistance)} km (${distPct}%)\nDrops: ${data.progress.dropsCompleted} / ${data.progress.totalDrops} completed\nLast Location: ${data.location.lastKnownLocation || 'Unknown'}`,
  )

  // Tracking
  sections.push(
    `TRACKING\nStrength: ${data.tracking.trackingStrength ?? 'Unknown'}%\nSource: ${data.tracking.source || 'Unknown'}`,
  )

  // Alerts
  if (activeAlerts.length > 0) {
    const list = activeAlerts
      .map(a => {
        const dur = a.duration > 0 ? ` (${fmtDuration(a.duration)})` : ''
        const loc = a.location ? ` at ${a.location}` : ''
        const txt = a.displayText ? `: ${a.displayText}` : ''
        return `  - ${a.alertName}${dur}${loc}${txt}`
      })
      .join('\n')
    sections.push(`ACTIVE ALERTS (${activeAlerts.length})\n${list}`)
  } else {
    sections.push('ACTIVE ALERTS\nNone')
  }

  // POD
  if (data.pod) {
    sections.push(
      `POD STATUS\nTotal: ${data.pod.totalPods} | Submitted: ${data.pod.podsSubmitted} | Pending: ${data.pod.pendingSubmission}`,
    )
  }

  return `Analyze this trip and provide an operational summary:\n\n${sections.join('\n\n')}`
}
