import type { ExceptionCategory, CategorySummary, DelayBuckets, DimensionCount } from '../../data/exceptionCommandService'
import type { LiveVehicleLocation } from '../../data/liveVehicleService'
import type { DelayBucketConfig } from './ExceptionCommandConsole'

export type ExceptionDelayMode = 'delayed' | 'going_to_be_delayed' | 'detained' | 'compliance' | 'driving_issues'
export type ExceptionReasonKey =
  | ExceptionCategory
  | 'eway_bill_expired'
  | 'eway_bill_expiring'
  | 'continuous_driving'
  | 'night_driving'
  | 'over_speeding'

export const EXCEPTION_DELAY_MODE_LABELS: Record<ExceptionDelayMode, string> = {
  delayed: 'Delayed',
  going_to_be_delayed: 'Going to be delayed',
  detained: 'Detained',
  compliance: 'Compliance',
  driving_issues: 'Driving Issues',
}

const COMPLIANCE_ALERTS = ['eway_bill'] as const
const DRIVING_ISSUE_ALERTS = ['continuous_driving', 'night_driving', 'over_speeding'] as const

export const ALERT_TO_CATEGORY: Record<string, ExceptionCategory> = {
  long_stoppage: 'long_stoppages',
  route_deviation: 'route_deviations',
  transit_delay: 'reporting_delays',
  eway_bill: 'reporting_delays',
  sta_breach: 'detention',
  diversion: 'diversions',
}

const CATEGORY_LABELS: Record<ExceptionCategory, string> = {
  long_stoppages: 'Long Stoppages',
  reporting_delays: 'Reporting Delay',
  route_deviations: 'Route Deviations',
  diversions: 'Diversions',
  detention: 'Detention',
}

const PIE_CAUSE_PRIORITY: ExceptionCategory[] = [
  'long_stoppages',
  'route_deviations',
  'detention',
  'diversions',
]

function hasAlert(vehicle: LiveVehicleLocation, alertName: string): boolean {
  return !!vehicle.alerts?.some((alert) => alert.alert_name === alertName)
}

export function isDelayedJourney(vehicle: LiveVehicleLocation): boolean {
  return hasAlert(vehicle, 'sta_breach') || (vehicle.slaStatus || '').toUpperCase() === 'DELAYED'
}

export function isGoingToBeDelayedJourney(vehicle: LiveVehicleLocation): boolean {
  return !isDelayedJourney(vehicle) && hasAlert(vehicle, 'transit_delay')
}

export function isDetainedJourney(vehicle: LiveVehicleLocation): boolean {
  const atDestination = (vehicle.journeyStatus || '').toUpperCase() === 'AT_DESTINATION'
  const hasDetentionAlert = hasAlert(vehicle, 'sta_breach') || vehicleMatchesExceptionCategory(vehicle, 'detention')
  return atDestination && hasDetentionAlert
}

export function isComplianceJourney(vehicle: LiveVehicleLocation): boolean {
  return COMPLIANCE_ALERTS.some((alertName) => hasAlert(vehicle, alertName))
}

export function isDrivingIssueJourney(vehicle: LiveVehicleLocation): boolean {
  return DRIVING_ISSUE_ALERTS.some((alertName) => hasAlert(vehicle, alertName))
}

export function getComplianceAlertBucket(alert: { alert_name?: string; alert_type?: string }): 'eway_bill_expired' | 'eway_bill_expiring' | null {
  const text = `${alert.alert_name || ''} ${alert.alert_type || ''}`.toLowerCase()
  if (!text.includes('eway')) return null
  if (text.includes('expired')) return 'eway_bill_expired'
  return 'eway_bill_expiring'
}

export function getDrivingAlertBucket(alert: { alert_name?: string; alert_type?: string }): 'continuous_driving' | 'night_driving' | 'over_speeding' | null {
  const name = `${alert.alert_name || ''}`.toLowerCase()
  if (name === 'continuous_driving') return 'continuous_driving'
  if (name === 'night_driving') return 'night_driving'
  if (name === 'over_speeding') return 'over_speeding'
  return null
}

export function vehicleMatchesReasonKey(vehicle: LiveVehicleLocation, reasonKey: ExceptionReasonKey | null): boolean {
  if (!reasonKey) return true

  if (
    reasonKey === 'long_stoppages' ||
    reasonKey === 'reporting_delays' ||
    reasonKey === 'route_deviations' ||
    reasonKey === 'diversions' ||
    reasonKey === 'detention'
  ) {
    return vehicleMatchesExceptionCategory(vehicle, reasonKey)
  }

  if (reasonKey === 'eway_bill_expired' || reasonKey === 'eway_bill_expiring') {
    return !!vehicle.alerts?.some((alert) => getComplianceAlertBucket(alert) === reasonKey)
  }

  return !!vehicle.alerts?.some((alert) => getDrivingAlertBucket(alert) === reasonKey)
}

export function vehicleMatchesDelayMode(vehicle: LiveVehicleLocation, mode: ExceptionDelayMode): boolean {
  if (mode === 'detained') return isDetainedJourney(vehicle)
  if (mode === 'compliance') return isComplianceJourney(vehicle)
  if (mode === 'driving_issues') return isDrivingIssueJourney(vehicle)
  if (mode === 'delayed') return isDelayedJourney(vehicle) && !isDetainedJourney(vehicle)
  return isGoingToBeDelayedJourney(vehicle)
}

export function vehicleMatchesExceptionCategory(vehicle: LiveVehicleLocation, category: ExceptionCategory | null): boolean {
  if (!category) return true
  return !!vehicle.alerts?.some((alert) => ALERT_TO_CATEGORY[alert.alert_name] === category)
}

export function filterVehiclesForDelayMode(vehicles: LiveVehicleLocation[], mode: ExceptionDelayMode): LiveVehicleLocation[] {
  return vehicles.filter((vehicle) => vehicleMatchesDelayMode(vehicle, mode))
}

export function filterVehiclesForDelayModeAndCategory(
  vehicles: LiveVehicleLocation[],
  mode: ExceptionDelayMode,
  category: ExceptionCategory | null,
): LiveVehicleLocation[] {
  return vehicles.filter((vehicle) => vehicleMatchesDelayMode(vehicle, mode) && vehicleMatchesExceptionCategory(vehicle, category))
}

export function buildDelayBucketsForVehicles(
  vehicles: LiveVehicleLocation[],
  config: DelayBucketConfig[],
): DelayBuckets | null {
  const counts: DelayBuckets = { '0-6h': 0, '6-12h': 0, '12h+': 0 }
  let hasCount = false

  const thresholds = config.map((bucket) => {
    const plusMatch = bucket.apiValue.match(/^(\d+)h?\+$/)
    if (plusMatch) {
      return { apiValue: bucket.apiValue, min: parseInt(plusMatch[1], 10) * 60, max: Infinity }
    }
    const rangeMatch = bucket.apiValue.match(/^(\d+)-(\d+)/)
    if (rangeMatch) {
      return { apiValue: bucket.apiValue, min: parseInt(rangeMatch[1], 10) * 60, max: parseInt(rangeMatch[2], 10) * 60 }
    }
    return { apiValue: bucket.apiValue, min: 0, max: Infinity }
  })

  for (const vehicle of vehicles) {
    const delayMinutes = vehicle.delayMinutes
    if (delayMinutes == null || delayMinutes <= 0) continue
    const bucket = thresholds.find((threshold) => delayMinutes >= threshold.min && delayMinutes < threshold.max)
    if (!bucket) continue
    if (bucket.apiValue === '0-6h' || bucket.apiValue === '6-12h' || bucket.apiValue === '12h+') {
      counts[bucket.apiValue] += 1
      hasCount = true
    }
  }

  return hasCount ? counts : null
}

export function buildCategorySummaryForVehicles(
  vehicles: LiveVehicleLocation[],
  _mode: ExceptionDelayMode,
): CategorySummary[] {
  const counts: Record<ExceptionCategory, number> = {
    long_stoppages: 0,
    reporting_delays: 0,
    route_deviations: 0,
    diversions: 0,
    detention: 0,
  }

  for (const vehicle of vehicles) {
    const categories = new Set<ExceptionCategory>()
    for (const alert of vehicle.alerts || []) {
      const category = ALERT_TO_CATEGORY[alert.alert_name]
      if (!category) continue
      categories.add(category)
    }

    // Transit delay is a state/risk signal, not a root-cause slice for the pie.
    categories.delete('reporting_delays')

    const primaryCause = PIE_CAUSE_PRIORITY.find((category) => categories.has(category))
    if (primaryCause) {
      counts[primaryCause] += 1
    }
  }

  return (Object.keys(counts) as ExceptionCategory[])
    .filter((category) => category !== 'reporting_delays')
    .map((category) => ({
    category,
    label: CATEGORY_LABELS[category],
    count: counts[category],
  }))
}

function getVehicleDelayBucket(vehicle: LiveVehicleLocation): keyof DelayBuckets | null {
  const delayMinutes = vehicle.delayMinutes
  if (delayMinutes == null || delayMinutes <= 0) return null
  if (delayMinutes < 360) return '0-6h'
  if (delayMinutes < 720) return '6-12h'
  return '12h+'
}

export function buildDimensionCountsForVehicles(
  vehicles: LiveVehicleLocation[],
  dimension: 'branch' | 'transporter' | 'consignee' | 'route',
): DimensionCount[] {
  const counts = new Map<string, DimensionCount>()

  for (const vehicle of vehicles) {
    let key = ''
    if (dimension === 'branch') key = vehicle.origin || ''
    else if (dimension === 'transporter') key = vehicle.transporterName || ''
    else if (dimension === 'consignee') key = vehicle.destination || ''
    else if (vehicle.origin || vehicle.destination) key = `${vehicle.origin || '?'} → ${vehicle.destination || '?'}`

    if (!key) continue
    const existing = counts.get(key) || {
      name: key,
      count: 0,
      buckets: { '0-6h': 0, '6-12h': 0, '12h+': 0 },
    }
    existing.count += 1
    const bucket = getVehicleDelayBucket(vehicle)
    if (bucket) {
      existing.buckets = {
        '0-6h': existing.buckets?.['0-6h'] ?? 0,
        '6-12h': existing.buckets?.['6-12h'] ?? 0,
        '12h+': existing.buckets?.['12h+'] ?? 0,
      }
      existing.buckets[bucket] = (existing.buckets[bucket] ?? 0) + 1
    }
    counts.set(key, existing)
  }

  return Array.from(counts.entries())
    .map(([, value]) => value)
    .sort((a, b) => b.count - a.count)
}
