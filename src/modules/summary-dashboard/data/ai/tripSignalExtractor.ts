/* ── Trip Signal Extractor ──
 * Compresses raw journey API data into compact signals AND pre-computes
 * derived intelligence metrics so the LLM has richer context to reason over.
 */

import type { JourneyTrackingDetails, JourneyAlert } from '../liveVehicleService'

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
      day: '2-digit', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit', hour12: true,
    })
  } catch {
    return iso
  }
}

function hoursBetween(iso1: string | null | undefined, iso2: string | null | undefined): number | null {
  if (!iso1 || !iso2) return null
  try {
    const d1 = new Date(iso1).getTime()
    const d2 = new Date(iso2).getTime()
    if (isNaN(d1) || isNaN(d2)) return null
    return Math.round(Math.abs(d2 - d1) / (1000 * 60 * 60) * 10) / 10
  } catch {
    return null
  }
}

export function extractSignals(
  tracking: JourneyTrackingDetails,
  alerts: JourneyAlert[],
  podData?: { total_pods: number; pods_submitted: number; pending_submission: number } | null,
): string {
  const origin = tracking.stops.find(s => s.journey_stop_type === 'origin')
  const dest = tracking.stops.find(s => s.journey_stop_type === 'destination')
  const viaStops = tracking.stops.filter(s => s.journey_stop_type === 'via')

  const originName = origin?.branch_address_label || origin?.display_name || origin?.branch_name || 'Unknown'
  const destName = dest?.branch_address_label || dest?.display_name || dest?.branch_name || 'Unknown'

  const distPct = tracking.totalDistance > 0
    ? Math.round((tracking.distanceCovered / tracking.totalDistance) * 100)
    : 0
  const distRemaining = Math.round(tracking.totalDistance - tracking.distanceCovered)

  // Compute time on road
  const departureTime = origin?.gate_out || null
  const timeOnRoadHrs = departureTime ? hoursBetween(departureTime, new Date().toISOString()) : null

  // Compute effective speed (distance / time on road)
  const effectiveSpeedKmh = timeOnRoadHrs && timeOnRoadHrs > 0
    ? Math.round((tracking.distanceCovered / timeOnRoadHrs) * 10) / 10
    : null

  // ETA vs STA deviation
  const etaTime = dest?.ETA ? new Date(dest.ETA).getTime() : null
  const staTime = dest?.sta ? new Date(dest.sta).getTime() : null
  let etaDeviation: string | null = null
  if (etaTime && staTime && !isNaN(etaTime) && !isNaN(staTime)) {
    const diffMins = Math.round((etaTime - staTime) / (1000 * 60))
    if (diffMins > 0) etaDeviation = `ETA is ${fmtDuration(diffMins)} AFTER scheduled arrival (late)`
    else if (diffMins < 0) etaDeviation = `ETA is ${fmtDuration(Math.abs(diffMins))} BEFORE scheduled arrival (early)`
    else etaDeviation = 'ETA matches scheduled arrival (on time)'
  }

  // Stoppage analysis from alerts
  const activeAlerts = alerts.filter(a => a.alert_status === 'IN_PROGRESS')
  const resolvedAlerts = alerts.filter(a => a.alert_status !== 'IN_PROGRESS')
  const stoppageAlerts = activeAlerts.filter(a => a.alert_name === 'long_stoppage')
  const deviationAlerts = activeAlerts.filter(a => a.alert_name === 'route_deviation' || a.alert_name === 'diversion')
  const delayAlerts = activeAlerts.filter(a => a.alert_name === 'transit_delay')
  const totalStoppageMins = stoppageAlerts.reduce((sum, a) => sum + (a.alert_duration || 0), 0)

  // Completed stops vs pending
  const completedStops = tracking.stops.filter(s => s.is_achieved).length
  const pendingStops = tracking.stops.filter(s => !s.is_achieved).length

  // Risk signals count
  const riskSignals: string[] = []
  if (tracking.delayMinutes && tracking.delayMinutes > 120) riskSignals.push('severe_delay')
  if (tracking.delayMinutes && tracking.delayMinutes > 0 && tracking.delayMinutes <= 120) riskSignals.push('moderate_delay')
  if (deviationAlerts.length > 0) riskSignals.push('route_deviation')
  if (stoppageAlerts.length > 0) riskSignals.push('unplanned_stoppage')
  if (tracking.trackingStrength != null && tracking.trackingStrength < 30) riskSignals.push('tracking_blind_spot')
  if (tracking.trackingStrength != null && tracking.trackingStrength < 60 && tracking.trackingStrength >= 30) riskSignals.push('weak_tracking')
  if (effectiveSpeedKmh != null && effectiveSpeedKmh < 15) riskSignals.push('very_low_speed')
  if (tracking.dropsCompleted === 0 && tracking.totalDrops > 0 && distPct > 30) riskSignals.push('no_drops_despite_progress')

  const lines: string[] = []

  // ── IDENTITY ──
  lines.push('=== TRIP IDENTITY ===')
  lines.push(`JID: ${tracking.journeyId}`)
  lines.push(`VEH: ${tracking.vehicleNumber}`)
  lines.push(`DRV: ${tracking.driverName || 'Unknown'}`)
  lines.push(`TRANSPORTER: ${tracking.transporterName || 'Unknown'}`)
  lines.push(`STAT: ${tracking.journeyStatus}`)
  lines.push('')

  // ── ROUTE ──
  lines.push('=== ROUTE ===')
  lines.push(`ORIGIN: ${originName}`)
  if (origin?.gate_out) lines.push(`  Departed: ${fmtDateTime(origin.gate_out)}`)
  lines.push(`DESTINATION: ${destName}`)
  if (dest?.ETA) lines.push(`  ETA: ${fmtDateTime(dest.ETA)}`)
  if (dest?.sta) lines.push(`  STA (Scheduled): ${fmtDateTime(dest.sta)}`)
  if (etaDeviation) lines.push(`  DEVIATION: ${etaDeviation}`)
  if (viaStops.length > 0) lines.push(`VIA STOPS: ${viaStops.length}`)
  lines.push(`TOTAL STOPS: ${tracking.stops.length} (${completedStops} completed, ${pendingStops} pending)`)
  lines.push('')

  // ── DISTANCE & SPEED ──
  lines.push('=== DISTANCE & SPEED ===')
  lines.push(`COVERED: ${Math.round(tracking.distanceCovered)} km / ${Math.round(tracking.totalDistance)} km (${distPct}%)`)
  lines.push(`REMAINING: ${distRemaining} km`)
  if (timeOnRoadHrs) lines.push(`TIME ON ROAD: ${fmtDuration(Math.round(timeOnRoadHrs * 60))}`)
  if (effectiveSpeedKmh != null) lines.push(`EFFECTIVE SPEED: ${effectiveSpeedKmh} km/h (avg including stops)`)
  if (tracking.delayMinutes != null && tracking.delayMinutes > 0) {
    lines.push(`DELAY: ${fmtDuration(tracking.delayMinutes)} (${Math.round(tracking.delayMinutes / 60 * 10) / 10} hours)`)
  }
  lines.push('')

  // ── CURRENT LOCATION ──
  lines.push('=== CURRENT POSITION ===')
  lines.push(`LOCATION: ${tracking.lastKnownLocation || 'Unknown'}`)
  lines.push('')

  // ── STOP-BY-STOP DETAIL ──
  lines.push('=== STOP SEQUENCE ===')
  tracking.stops.forEach((s, i) => {
    const label = s.journey_stop_type.toUpperCase()
    const name = s.branch_address_label || s.display_name || s.branch_name || 'Unknown'
    const status = s.is_achieved ? 'DONE' : s.is_active_stop ? 'ACTIVE' : 'PENDING'
    const parts = [`${i + 1}. [${status}] ${label}: ${name}`]
    if (s.gate_in) parts.push(`    GateIn: ${fmtDateTime(s.gate_in)}`)
    if (s.gate_out) parts.push(`    GateOut: ${fmtDateTime(s.gate_out)}`)
    if (s.gate_in && s.gate_out) {
      const dwellHrs = hoursBetween(s.gate_in, s.gate_out)
      if (dwellHrs != null) parts.push(`    Dwell: ${fmtDuration(Math.round(dwellHrs * 60))}`)
    }
    if (s.ETA && !s.is_achieved) parts.push(`    ETA: ${fmtDateTime(s.ETA)}`)
    if (s.sta && !s.is_achieved) parts.push(`    STA: ${fmtDateTime(s.sta)}`)
    lines.push(parts.join('\n'))
  })
  lines.push('')

  // ── DELIVERY PROGRESS ──
  lines.push('=== DELIVERY PROGRESS ===')
  lines.push(`DROPS COMPLETED: ${tracking.dropsCompleted} / ${tracking.totalDrops}`)
  if (tracking.totalDrops > 0) {
    lines.push(`DROP COMPLETION: ${Math.round((tracking.dropsCompleted / tracking.totalDrops) * 100)}%`)
  }
  lines.push('')

  // ── TRACKING HEALTH ──
  lines.push('=== TRACKING HEALTH ===')
  lines.push(`SOURCE: ${tracking.pingSource || 'Unknown'}`)
  lines.push(`SIGNAL STRENGTH: ${tracking.trackingStrength ?? 'Unknown'}%`)
  if (tracking.trackingStrength != null) {
    if (tracking.trackingStrength >= 80) lines.push(`QUALITY: Excellent`)
    else if (tracking.trackingStrength >= 60) lines.push(`QUALITY: Good`)
    else if (tracking.trackingStrength >= 30) lines.push(`QUALITY: Weak — may miss location updates`)
    else lines.push(`QUALITY: Critical — vehicle may be in tracking blind spot`)
  }
  lines.push('')

  // ── ALERTS ──
  lines.push(`=== ALERTS (${activeAlerts.length} active, ${resolvedAlerts.length} resolved) ===`)
  if (activeAlerts.length === 0 && resolvedAlerts.length === 0) {
    lines.push('  No alerts — clean trip')
  } else {
    for (const a of activeAlerts) {
      const dur = a.alert_duration > 0 ? ` | Duration: ${fmtDuration(a.alert_duration)}` : ''
      const loc = a.alert_start_location ? ` | Location: ${a.alert_start_location}` : ''
      const txt = a.alert_display_text ? ` | Detail: ${a.alert_display_text}` : ''
      const since = a.alert_start_time ? ` | Since: ${fmtDateTime(a.alert_start_time)}` : ''
      lines.push(`  [ACTIVE] ${a.alert_name.replace(/_/g, ' ').toUpperCase()}${dur}${loc}${since}${txt}`)
    }
    for (const a of resolvedAlerts) {
      const dur = a.alert_duration > 0 ? ` | Duration: ${fmtDuration(a.alert_duration)}` : ''
      lines.push(`  [RESOLVED] ${a.alert_name.replace(/_/g, ' ').toUpperCase()}${dur}`)
    }
    if (totalStoppageMins > 0) {
      lines.push(`  TOTAL STOPPAGE TIME: ${fmtDuration(totalStoppageMins)}`)
    }
  }
  lines.push('')

  // ── POD ──
  if (podData) {
    lines.push('=== POD STATUS ===')
    lines.push(`TOTAL: ${podData.total_pods} | SUBMITTED: ${podData.pods_submitted} | PENDING: ${podData.pending_submission}`)
    lines.push('')
  }

  // ── COMPUTED RISK SIGNALS ──
  lines.push('=== RISK SIGNALS ===')
  if (riskSignals.length === 0) {
    lines.push('  No risk signals detected')
  } else {
    for (const rs of riskSignals) {
      lines.push(`  [!] ${rs.replace(/_/g, ' ').toUpperCase()}`)
    }
  }

  return lines.join('\n')
}
