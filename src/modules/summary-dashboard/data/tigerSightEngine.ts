/**
 * TigerSight AI — rule-based insight engine.
 * Runs deterministic analysis over structured data already fetched from APIs.
 * No API calls — pure functions only.
 */

import type {
  SeveritySummary,
  CategorySummary,
  DelayBuckets,
  DimensionCount,
} from './exceptionCommandService'
import type { LiveVehicle, ExceptionDetail } from './warRoomApiService'
import type { NetworkConsignee, NetworkLane } from './networkData'

// ── Types ──

export type InsightSeverity = 'stable' | 'watch' | 'alert' | 'critical'

export interface RecommendationGroup {
  emoji: string
  category: string
  observation: string
  recommendation: string
}

export interface TigerSightInsight {
  summary: string
  observations: string[]
  recommendations: string[]
  /** Structured recommendation groups for expanded view */
  groups: RecommendationGroup[]
  severity: InsightSeverity
}

// ── Helpers ──

function pct(part: number, total: number): number {
  return total > 0 ? Math.round((part / total) * 100) : 0
}

function topItem(items: DimensionCount[]): DimensionCount | null {
  return items.length > 0 ? items[0] : null
}

// ── Exception Analyzer ──

export interface ExceptionAnalysisInput {
  severitySummary: SeveritySummary | null
  categorySummary: CategorySummary[]
  delayBuckets: DelayBuckets | null
  transporterBreakdown: DimensionCount[]
  branchBreakdown: DimensionCount[]
  routeBreakdown: DimensionCount[]
  totalDelayed: number
  liveLiteJourneyCount: number
}

export function analyzeExceptions(input: ExceptionAnalysisInput): TigerSightInsight {
  const {
    severitySummary,
    categorySummary,
    delayBuckets,
    transporterBreakdown,
    branchBreakdown,
    routeBreakdown,
    totalDelayed,
    liveLiteJourneyCount,
  } = input

  const observations: string[] = []
  const recommendations: string[] = []
  const groups: RecommendationGroup[] = []
  let severity: InsightSeverity = 'stable'

  const criticalCount = severitySummary?.critical ?? 0
  const highCount = severitySummary?.high ?? 0
  const totalExceptions = categorySummary.reduce((s, c) => s + c.count, 0)

  // Severity determination
  if (criticalCount > 5) severity = 'critical'
  else if (criticalCount > 0 || highCount > 10) severity = 'alert'
  else if (highCount > 0 || totalExceptions > 20) severity = 'watch'

  // Derived metrics
  const topCategory = categorySummary.reduce<CategorySummary | null>((best, c) => (!best || c.count > best.count ? c : best), null)
  const topCatPct = topCategory && totalExceptions > 0 ? pct(topCategory.count, totalExceptions) : 0
  const topTransporter = topItem(transporterBreakdown)
  const topTransPct = topTransporter && totalExceptions > 0 ? pct(topTransporter.count, totalExceptions) : 0
  const topBranch = topItem(branchBreakdown)
  const topBranchPct = topBranch && totalExceptions > 0 ? pct(topBranch.count, totalExceptions) : 0
  const topRoute = topItem(routeBreakdown)
  const delayedFleetPct = liveLiteJourneyCount > 0 ? pct(totalDelayed, liveLiteJourneyCount) : 0

  const totalBucketed = delayBuckets ? delayBuckets['0-6h'] + delayBuckets['6-12h'] + delayBuckets['12h+'] : 0
  const longDelayPct = delayBuckets ? pct(delayBuckets['12h+'], totalBucketed) : 0

  if (longDelayPct > 30 && (severity === 'stable' || severity === 'watch')) severity = 'alert'
  if (delayedFleetPct > 30 && severity !== 'critical') severity = 'alert'

  // ── Group 1: Dispatch & Scheduling ──
  if (totalDelayed > 0 && liveLiteJourneyCount > 0) {
    groups.push({
      emoji: '\u23F1',
      category: 'Dispatch & Scheduling',
      observation: delayedFleetPct > 30
        ? `${delayedFleetPct}% of the active fleet (${totalDelayed} of ${liveLiteJourneyCount} journeys) is currently delayed, indicating excessive dwell time at loading points or systemic dispatch bottlenecks rather than isolated transit issues.`
        : delayedFleetPct > 15
          ? `${delayedFleetPct}% of active journeys (${totalDelayed} of ${liveLiteJourneyCount}) are running behind schedule. While not critical, this level of delay suggests room for improvement in dispatch cadence and loading efficiency.`
          : `${totalDelayed} journeys are currently delayed out of ${liveLiteJourneyCount} active (${delayedFleetPct}%). Delay levels are within acceptable thresholds, though monitoring is recommended to prevent escalation.`,
      recommendation: delayedFleetPct > 20
        ? `Optimize loading and departure processes to reduce idle time at origin. Review scheduling protocols to ensure vehicles depart promptly when ready — even a 15-minute reduction in average dwell time across ${liveLiteJourneyCount} journeys yields significant cumulative improvement.`
        : `Continue monitoring dispatch KPIs. Consider implementing automated departure triggers when loading is complete to maintain current efficiency levels.`,
    })
    observations.push(`${totalDelayed} of ${liveLiteJourneyCount} active journeys delayed (${delayedFleetPct}%).`)
    recommendations.push(`Optimize dispatch processes to reduce fleet-wide delay rate.`)
  }

  // ── Group 2: Route & Deviation Management ──
  if (delayBuckets && totalBucketed > 0) {
    const shortDelay = delayBuckets['0-6h']
    const midDelay = delayBuckets['6-12h']
    const longDelay = delayBuckets['12h+']

    let obs: string
    let rec: string
    if (longDelayPct > 30) {
      obs = `${longDelayPct}% of delayed journeys (${longDelay} trips) have exceeded 12 hours, along with ${midDelay} in the 6-12h bracket. This severity distribution suggests route inefficiencies or systemic congestion rather than one-off incidents.`
      rec = `For trips experiencing extended delays, proactively evaluate alternate routes that bypass known congestion hotspots. Implement geo-fenced alerts at delay-prone corridors to trigger rerouting before delays compound. Review the ${longDelay} journeys in the 12h+ bracket for SLA breach risk.`
    } else if (midDelay > shortDelay) {
      obs = `The delay distribution skews toward longer durations — ${midDelay} journeys in 6-12h vs. ${shortDelay} in 0-6h — indicating that delays are worsening over time rather than self-correcting.`
      rec = `Implement proactive intervention at the 6-hour mark to prevent delays from escalating. Consider alternate route suggestions and real-time driver coordination to course-correct in-transit journeys before they breach SLA thresholds.`
    } else {
      obs = `Delay distribution: ${shortDelay} journeys at 0-6h, ${midDelay} at 6-12h, ${longDelay} at 12h+. Most delays are within the short-duration bracket, suggesting recoverable transit hiccups.`
      rec = `Focus on preventing delay escalation from the 0-6h bracket. Monitor transition rates from short to medium delays and set up automated alerts at the 4-hour mark to enable proactive intervention.`
    }

    groups.push({ emoji: '\uD83D\uDEA6', category: 'Route & Deviation Management', observation: obs, recommendation: rec })
    observations.push(`Delay breakdown: ${shortDelay} at 0-6h, ${midDelay} at 6-12h, ${longDelay} at 12h+.`)
    if (longDelay > 5) recommendations.push(`Review SLA compliance for ${longDelay} journeys exceeding 12h.`)
  }

  // ── Group 3: Performance Benchmarking ──
  if (topCategory && topCategory.count > 0 && totalExceptions > 0) {
    const secondCategory = categorySummary.filter(c => c.category !== topCategory.category).sort((a, b) => b.count - a.count)[0]
    const secondInfo = secondCategory && secondCategory.count > 0
      ? ` followed by ${secondCategory.label} at ${secondCategory.count} occurrences`
      : ''

    let obs: string
    let rec: string
    if (topCatPct > 40) {
      obs = `${topCategory.label} dominates the exception landscape at ${topCatPct}% (${topCategory.count} of ${totalExceptions} alerts)${secondInfo}. This concentration indicates a systemic operational pattern rather than random variation, and points to a single addressable root cause.`
      rec = `Conduct a focused root-cause analysis on ${topCategory.label} exceptions. Map the affected journeys by origin, transporter, and time-of-day to identify the triggering conditions. Implement targeted corrective actions — even a 20% reduction in this category would significantly improve overall fleet health.`
    } else {
      obs = `${topCategory.label} leads with ${topCategory.count} alerts (${topCatPct}% of total)${secondInfo}. The distribution across multiple categories suggests varied operational challenges rather than a single dominant issue.`
      rec = `Adopt a balanced remediation approach: address ${topCategory.label} as the primary category while monitoring emerging patterns in secondary exception types. Set up category-specific dashboards for operations leads to track week-over-week trends.`
    }

    groups.push({ emoji: '\uD83D\uDCCA', category: 'Performance Benchmarking', observation: obs, recommendation: rec })
    observations.push(`${topCategory.label} accounts for ${topCatPct}% of exceptions.`)
    recommendations.push(`Prioritize ${topCategory.label} resolution as the leading exception type.`)
  }

  // ── Group 4: Transporter Accountability (if strong signal) ──
  if (topTransporter && topTransPct > 20) {
    const transCount = topTransporter.count
    groups.push({
      emoji: '\uD83D\uDE9B',
      category: 'Transporter Accountability',
      observation: `${topTransporter.name} accounts for ${topTransPct}% of all exceptions (${transCount} journeys), significantly above the fleet average. This concentration warrants a transporter-level performance review to determine whether the issue stems from capacity constraints, driver behavior, or route selection.`,
      recommendation: `Schedule a performance review with ${topTransporter.name} focused on the ${transCount} affected journeys. Compare their delay patterns against fleet benchmarks and consider volume re-allocation to better-performing carriers if corrective measures don't yield improvement within the review period.`,
    })
    observations.push(`${topTransporter.name} concentration at ${topTransPct}% of exceptions.`)
    recommendations.push(`Investigate ${topTransporter.name} for systemic issues.`)
  }

  // ── Fallback observations ──
  if (observations.length === 0) {
    if (totalExceptions > 0) observations.push(`${totalExceptions} active exceptions across the fleet.`)
    if (totalDelayed > 0) observations.push(`${totalDelayed} journeys currently delayed.`)
    if (criticalCount > 0) observations.push(`${criticalCount} critical-severity exceptions active.`)
  }

  // ── Summary ──
  let summary: string
  if (severity === 'critical') {
    summary = `${delayedFleetPct}% of shipments are delayed with ${criticalCount} critical exceptions | ${topCategory?.label ?? 'Alert'} concentration at ${topCatPct}% demands immediate intervention`
  } else if (severity === 'alert') {
    summary = `${totalDelayed} delayed journeys across ${liveLiteJourneyCount} active | ${topCategory?.label ?? 'Exceptions'} leading at ${topCatPct}% with ${longDelayPct}% in 12h+ bracket`
  } else if (severity === 'watch') {
    summary = `Fleet operations mostly stable — ${totalExceptions} exceptions to monitor | ${totalDelayed} delayed journeys within acceptable thresholds`
  } else {
    summary = `Fleet running efficiently with ${totalExceptions} minor exceptions | Delay rate at ${delayedFleetPct}% — well within targets`
  }

  return { summary, observations: observations.slice(0, 5), recommendations: recommendations.slice(0, 3), groups: groups.slice(0, 4), severity }
}

// ── Network Analyzer ──

export interface NetworkAnalysisInput {
  totalFacilities: number
  facilitiesAtRisk: number
  networkHealthScore: number
  milestoneData: Record<string, any> | null | undefined
  consignees: NetworkConsignee[]
  lanes: NetworkLane[]
}

export function analyzeNetwork(input: NetworkAnalysisInput): TigerSightInsight {
  const { totalFacilities, facilitiesAtRisk, networkHealthScore, milestoneData, consignees, lanes } = input

  const observations: string[] = []
  const recommendations: string[] = []
  const groups: RecommendationGroup[] = []
  let severity: InsightSeverity = 'stable'

  if (networkHealthScore < 50) severity = 'critical'
  else if (networkHealthScore < 70) severity = 'alert'
  else if (networkHealthScore < 85) severity = 'watch'

  const atRiskPct = totalFacilities > 0 ? pct(facilitiesAtRisk, totalFacilities) : 0
  const highDelayConsignees = consignees.filter(c => c.delayRisk === 'high')
  const highDelayLanes = lanes.filter(l => l.performance === 'high_delay')
  const moderateLanes = lanes.filter(l => l.performance === 'moderate')
  const healthyLanes = lanes.filter(l => l.performance === 'healthy')

  // ── Milestone alerts ──
  let totalAlerts = 0
  let dominantAlertLabel = ''
  let dominantAlertPct = 0
  if (milestoneData) {
    const alertTotals: Record<string, number> = {}
    for (const [, m] of Object.entries(milestoneData)) {
      const alerts = (m as any)?.alerts
      if (alerts && typeof alerts === 'object') {
        for (const [alertType, alertObj] of Object.entries(alerts)) {
          const count = (alertObj as any)?.count ?? 0
          alertTotals[alertType] = (alertTotals[alertType] || 0) + count
          totalAlerts += count
        }
      }
    }
    if (totalAlerts > 0) {
      const top = Object.entries(alertTotals).sort((a, b) => b[1] - a[1])[0]
      if (top) {
        dominantAlertLabel = top[0].replace(/_/g, ' ')
        dominantAlertPct = pct(top[1], totalAlerts)
      }
    }
  }

  // ── Group 1: Network Infrastructure ──
  if (totalFacilities > 0) {
    groups.push({
      emoji: '\uD83C\uDFED',
      category: 'Network Infrastructure',
      observation: facilitiesAtRisk > 0
        ? `${facilitiesAtRisk} of ${totalFacilities} facilities (${atRiskPct}%) are operating below acceptable health thresholds. Network health score stands at ${networkHealthScore}/100. Degraded facility performance creates bottlenecks that cascade into lane-level delays and consignee SLA breaches.`
        : `All ${totalFacilities} facilities operating within healthy parameters. Network health score at ${networkHealthScore}/100 reflects stable infrastructure with adequate throughput capacity.`,
      recommendation: facilitiesAtRisk > 0
        ? `Prioritize remediation of the ${facilitiesAtRisk} at-risk facilities — focus on throughput bottlenecks and loading/unloading efficiency. Each facility improvement has a multiplier effect across all connected lanes and consignees.`
        : `Maintain current operational standards. Consider capacity planning for seasonal demand spikes to preserve the healthy baseline.`,
    })
    observations.push(`Network health: ${networkHealthScore}/100 with ${facilitiesAtRisk} at-risk facilities.`)
  }

  // ── Group 2: Lane Performance ──
  if (lanes.length > 0) {
    const highDelayNames = highDelayLanes.slice(0, 3).map(l => l.name).join(', ')
    groups.push({
      emoji: '\uD83D\uDEE3\uFE0F',
      category: 'Lane Performance & Routing',
      observation: highDelayLanes.length > 0
        ? `${highDelayLanes.length} of ${lanes.length} lanes showing high delay patterns (${highDelayNames}), with ${moderateLanes.length} moderate and ${healthyLanes.length} healthy. High-delay lanes indicate persistent route-level inefficiencies that compound across multiple shipments daily.`
        : `All ${lanes.length} lanes performing within acceptable parameters — ${healthyLanes.length} healthy, ${moderateLanes.length} moderate. Lane-level performance is stable.`,
      recommendation: highDelayLanes.length > 0
        ? `For high-delay lanes (${highDelayNames}): evaluate alternate routing options, assess whether transporter selection is contributing to delays, and consider time-of-day dispatch adjustments to avoid peak congestion windows.`
        : `Continue monitoring lane performance trends. Set up automated alerts if any lane transitions from moderate to high-delay status.`,
    })
    if (highDelayLanes.length > 0) {
      observations.push(`${highDelayLanes.length} lanes showing high delay.`)
      recommendations.push(`Investigate alternate routing for high-delay lanes.`)
    }
  }

  // ── Group 3: Delivery & Consignee Performance ──
  if (consignees.length > 0) {
    const avgTransit = consignees.length > 0
      ? Math.round(consignees.reduce((s, c) => s + c.avgTransitTimeHours, 0) / consignees.length)
      : 0
    groups.push({
      emoji: '\uD83D\uDCE6',
      category: 'Delivery Performance',
      observation: highDelayConsignees.length > 0
        ? `${highDelayConsignees.length} of ${consignees.length} consignees flagged as high delay risk. Average transit time across the network is ${avgTransit}h. High-risk consignees may be experiencing dock congestion, limited unloading windows, or poor last-mile connectivity.`
        : `All ${consignees.length} consignees within acceptable delay risk thresholds. Average transit time is ${avgTransit}h across the network.`,
      recommendation: highDelayConsignees.length > 0
        ? `Review delivery scheduling for high-risk consignees — coordinate with receiving teams to optimize unloading windows and reduce detention. Consider pre-arrival notifications to minimize wait times at destination.`
        : `Maintain delivery coordination protocols. Proactively communicate with top-volume consignees during seasonal surges to prevent delivery window conflicts.`,
    })
    if (highDelayConsignees.length > 0) {
      observations.push(`${highDelayConsignees.length} consignees at high delay risk.`)
      recommendations.push(`Review delivery scheduling for high-risk consignees.`)
    }
  }

  // Fallback
  if (observations.length === 0) {
    observations.push(`Network health: ${networkHealthScore}/100.`)
    if (totalFacilities > 0) observations.push(`${totalFacilities} facilities active.`)
  }
  if (recommendations.length === 0 && severity !== 'stable') {
    recommendations.push(`Monitor network health and address at-risk facilities.`)
  }

  // Summary
  let summary: string
  if (severity === 'critical') {
    summary = `Network health critical at ${networkHealthScore}/100 — ${facilitiesAtRisk} facilities at risk | ${highDelayLanes.length} high-delay lanes impacting delivery SLAs`
  } else if (severity === 'alert') {
    summary = `Network health at ${networkHealthScore}/100 with ${facilitiesAtRisk} facilities needing attention | ${totalAlerts} active alerts across milestones`
  } else if (severity === 'watch') {
    summary = `Network operational at ${networkHealthScore}/100 — monitoring ${facilitiesAtRisk} facilities and ${highDelayLanes.length} lanes for improvement`
  } else {
    summary = `Network healthy at ${networkHealthScore}/100 | All ${totalFacilities} facilities operational with ${healthyLanes.length} of ${lanes.length} lanes performing well`
  }

  return { summary, observations: observations.slice(0, 5), recommendations: recommendations.slice(0, 3), groups: groups.slice(0, 3), severity }
}

// ── Overview / War Room Analyzer ──

export interface OverviewAnalysisInput {
  vehicles: LiveVehicle[]
  exceptions: ExceptionDetail[]
}

export function analyzeOverview(input: OverviewAnalysisInput): TigerSightInsight {
  const { vehicles, exceptions } = input

  const observations: string[] = []
  const recommendations: string[] = []
  const groups: RecommendationGroup[] = []
  let severity: InsightSeverity = 'stable'

  const total = vehicles.length
  if (total === 0) {
    return {
      summary: 'No live vehicle data available.',
      observations: ['Awaiting vehicle telemetry data.'],
      recommendations: ['Ensure GPS tracking is active across the fleet.'],
      groups: [],
      severity: 'watch',
    }
  }

  const delayed = vehicles.filter(v => v.status === 'delayed').length
  const stopped = vehicles.filter(v => v.status === 'stopped').length
  const atRisk = vehicles.filter(v => v.status === 'at_risk').length
  const onTime = vehicles.filter(v => v.status === 'on_time').length
  const troubled = delayed + stopped + atRisk
  const troubledPct = pct(troubled, total)
  const onTimePct = pct(onTime, total)

  if (troubledPct > 25) severity = 'critical'
  else if (troubledPct > 15) severity = 'alert'
  else if (troubledPct > 5) severity = 'watch'

  // Exception analysis
  const topException = exceptions.reduce<ExceptionDetail | null>((best, e) => (!best || e.count > best.count ? e : best), null)
  const secondException = exceptions.filter(e => e.type !== topException?.type).sort((a, b) => b.count - a.count)[0]
  const topSlice = exceptions.flatMap(e => e.slices.transporter).sort((a, b) => b.journeyCount - a.journeyCount)[0]

  // ── Group 1: Fleet Health & Utilization ──
  groups.push({
    emoji: '\uD83D\uDE9A',
    category: 'Fleet Health & Utilization',
    observation: troubledPct > 15
      ? `Only ${onTimePct}% of the fleet (${onTime} of ${total} vehicles) is running on time, with ${delayed} delayed, ${stopped} stopped, and ${atRisk} flagged at-risk. The ${troubledPct}% troubled rate significantly exceeds the 10% operational threshold, indicating fleet-wide scheduling pressure rather than isolated exceptions.`
      : `${onTimePct}% of the fleet (${onTime} of ${total}) is running on schedule. ${delayed} vehicles are delayed and ${stopped} are stopped, keeping the troubled rate at ${troubledPct}% — within acceptable operational bounds.`,
    recommendation: troubledPct > 15
      ? `Initiate a fleet-wide status review — coordinate with dispatchers to reassess ETAs for the ${troubled} troubled vehicles. For the ${stopped} stopped vehicles, trigger immediate driver check-ins to determine if stoppages are planned or require intervention. Consider deferring new dispatches until the troubled rate drops below 15%.`
      : `Maintain current monitoring cadence. Fleet utilization is healthy — focus on preventing the ${delayed} delayed journeys from escalating to longer delay brackets through proactive route guidance.`,
  })
  observations.push(`Fleet: ${onTime} on-time, ${delayed} delayed, ${stopped} stopped, ${atRisk} at-risk.`)

  // ── Group 2: Exception Pattern Analysis ──
  if (topException && topException.count > 0) {
    const totalExcVehicles = exceptions.reduce((s, e) => s + e.count, 0)
    const topPct = pct(topException.count, totalExcVehicles)
    const secondInfo = secondException && secondException.count > 0
      ? `, followed by ${secondException.label} at ${secondException.count} vehicles`
      : ''

    groups.push({
      emoji: '\u26A0\uFE0F',
      category: 'Exception Pattern Analysis',
      observation: `${topException.label} is the dominant exception type affecting ${topException.count} vehicles (${topPct}% of all exceptions)${secondInfo}. ${topPct > 40 ? 'This concentration points to a systemic operational issue — likely related to route conditions, scheduling gaps, or transporter-specific patterns — rather than random occurrences.' : 'The distribution across multiple exception types suggests varied root causes requiring a multi-pronged response.'}`,
      recommendation: `Deploy targeted resolution for ${topException.label}: review the ${topException.count} affected journeys for common route segments, time-of-day patterns, and transporter overlap. ${topPct > 40 ? `A 25% reduction in ${topException.label} alone would bring the fleet troubled rate down by ~${Math.round(topException.count * 0.25 / total * 100)}%.` : 'Address each exception type through its specific root cause — avoid a one-size-fits-all approach.'}`,
    })
    observations.push(`${topException.label}: ${topException.count} affected vehicles (${topPct}%).`)
    recommendations.push(`Focus resolution on ${topException.label} as the leading exception type.`)
  }

  // ── Group 3: Stoppage & Intervention ──
  if (stopped > 5) {
    groups.push({
      emoji: '\uD83D\uDED1',
      category: 'Stoppage & Intervention',
      observation: `${stopped} vehicles are currently stationary, representing ${pct(stopped, total)}% of the fleet. Extended stoppages beyond 30 minutes typically indicate either vehicle breakdowns, driver rest violations, or loading/unloading congestion — each requiring different intervention protocols.`,
      recommendation: `Trigger automated driver check-ins for all ${stopped} stopped vehicles. Classify stoppages by duration: vehicles stopped < 1h may be in planned rest, while those exceeding 2h should be escalated to operations leads for immediate action. Cross-reference with geofence data to distinguish dock delays from roadside stoppages.`,
    })
  }

  // ── Group 4: Transporter Concentration ──
  if (topSlice && topSlice.journeyCount > 5) {
    groups.push({
      emoji: '\uD83D\uDCCA',
      category: 'Transporter Performance',
      observation: `${topSlice.dimension} has the highest exception concentration with ${topSlice.journeyCount} affected journeys across all exception types. This transporter-level clustering suggests operational or capacity issues specific to this carrier.`,
      recommendation: `Review ${topSlice.dimension}'s performance metrics against fleet benchmarks. If patterns persist, consider temporary volume redistribution to higher-performing carriers while conducting a joint root-cause analysis with the transporter's operations team.`,
    })
    observations.push(`Top transporter impact: ${topSlice.dimension} with ${topSlice.journeyCount} affected journeys.`)
  }

  // Fallback
  if (recommendations.length === 0) {
    recommendations.push(severity === 'stable'
      ? 'Continue monitoring — fleet operations within normal parameters.'
      : 'Review exception clusters and coordinate with field teams.')
  }

  // Summary
  let summary: string
  if (severity === 'critical') {
    summary = `${troubledPct}% of fleet reporting issues (${troubled} of ${total} vehicles) | ${topException?.label ?? 'Exceptions'} leading with ${topException?.count ?? 0} affected vehicles`
  } else if (severity === 'alert') {
    summary = `${troubled} vehicles need attention across ${total} active | ${topException?.label ?? 'Alerts'} at ${topException?.count ?? 0} vehicles — elevated but manageable`
  } else if (severity === 'watch') {
    summary = `Fleet mostly on track — ${onTime} of ${total} on-time | ${troubled} vehicles to monitor across ${exceptions.length} exception types`
  } else {
    summary = `Fleet running smoothly — ${onTimePct}% on-time rate across ${total} vehicles | Exception levels minimal`
  }

  return { summary, observations: observations.slice(0, 5), recommendations: recommendations.slice(0, 3), groups: groups.slice(0, 4), severity }
}
