/* ── Fleet Signal Extractor ──
 * Compresses fleet-level exception data into compact signals for LLM analysis.
 * Works with aggregated metrics (severity, categories, delay buckets, breakdowns)
 * rather than individual trip data.
 */

import type {
  SeveritySummary,
  CategorySummary,
  DelayBuckets,
  DimensionCount,
} from '../exceptionCommandService'

export interface FleetSignalInput {
  severitySummary: SeveritySummary | null
  categorySummary: CategorySummary[]
  delayBuckets: DelayBuckets | null
  transporterBreakdown: DimensionCount[]
  branchBreakdown: DimensionCount[]
  routeBreakdown: DimensionCount[]
  totalDelayed: number
  liveLiteJourneyCount: number
}

function pct(part: number, total: number): number {
  return total > 0 ? Math.round((part / total) * 100) : 0
}

export function extractFleetSignals(input: FleetSignalInput): string {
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

  const lines: string[] = []

  const criticalCount = severitySummary?.critical ?? 0
  const highCount = severitySummary?.high ?? 0
  const mediumCount = severitySummary?.medium ?? 0
  const lowCount = severitySummary?.low ?? 0
  const totalExceptions = categorySummary.reduce((s, c) => s + c.count, 0)
  const delayedFleetPct = liveLiteJourneyCount > 0 ? pct(totalDelayed, liveLiteJourneyCount) : 0

  // ── FLEET OVERVIEW ──
  lines.push('=== FLEET OVERVIEW ===')
  lines.push(`ACTIVE JOURNEYS: ${liveLiteJourneyCount}`)
  lines.push(`TOTAL DELAYED: ${totalDelayed} (${delayedFleetPct}% of fleet)`)
  lines.push(`TOTAL EXCEPTIONS: ${totalExceptions}`)
  lines.push('')

  // ── SEVERITY DISTRIBUTION ──
  lines.push('=== SEVERITY DISTRIBUTION ===')
  lines.push(`CRITICAL: ${criticalCount}`)
  lines.push(`HIGH: ${highCount}`)
  lines.push(`MEDIUM: ${mediumCount}`)
  lines.push(`LOW: ${lowCount}`)
  if (totalExceptions > 0) {
    lines.push(`CRITICAL RATIO: ${pct(criticalCount, totalExceptions)}%`)
    lines.push(`HIGH+CRITICAL RATIO: ${pct(criticalCount + highCount, totalExceptions)}%`)
  }
  lines.push('')

  // ── EXCEPTION CATEGORIES ──
  lines.push('=== EXCEPTION CATEGORIES ===')
  if (categorySummary.length === 0) {
    lines.push('  No exception categories reported')
  } else {
    const sorted = [...categorySummary].sort((a, b) => b.count - a.count)
    for (const cat of sorted) {
      const catPct = pct(cat.count, totalExceptions)
      lines.push(`  ${cat.label}: ${cat.count} (${catPct}%)`)
    }
  }
  lines.push('')

  // ── DELAY DISTRIBUTION ──
  lines.push('=== DELAY DISTRIBUTION ===')
  if (delayBuckets) {
    const short = delayBuckets['0-6h']
    const mid = delayBuckets['6-12h']
    const long = delayBuckets['12h+']
    const totalBucketed = short + mid + long
    lines.push(`0-6 HOURS: ${short} (${pct(short, totalBucketed)}%)`)
    lines.push(`6-12 HOURS: ${mid} (${pct(mid, totalBucketed)}%)`)
    lines.push(`12+ HOURS: ${long} (${pct(long, totalBucketed)}%)`)
    lines.push(`TOTAL IN DELAY BUCKETS: ${totalBucketed}`)
    if (long > 0) {
      lines.push(`SEVERE DELAY RATIO: ${pct(long, totalBucketed)}% of delayed trips exceed 12h`)
    }
    if (mid > short && totalBucketed > 5) {
      lines.push(`WARNING: More trips in 6-12h bracket than 0-6h — delays are escalating`)
    }
  } else {
    lines.push('  No delay bucket data available')
  }
  lines.push('')

  // ── TRANSPORTER BREAKDOWN ──
  lines.push('=== TRANSPORTER BREAKDOWN (top exceptions by transporter) ===')
  if (transporterBreakdown.length === 0) {
    lines.push('  No transporter data')
  } else {
    const top5 = transporterBreakdown.slice(0, 5)
    for (const t of top5) {
      lines.push(`  ${t.name}: ${t.count} exceptions (${pct(t.count, totalExceptions)}%)`)
    }
    if (transporterBreakdown.length > 5) {
      lines.push(`  ... and ${transporterBreakdown.length - 5} more transporters`)
    }
  }
  lines.push('')

  // ── BRANCH BREAKDOWN ──
  lines.push('=== BRANCH/FACILITY BREAKDOWN (top exceptions by branch) ===')
  if (branchBreakdown.length === 0) {
    lines.push('  No branch data')
  } else {
    const top5 = branchBreakdown.slice(0, 5)
    for (const b of top5) {
      lines.push(`  ${b.name}: ${b.count} exceptions (${pct(b.count, totalExceptions)}%)`)
    }
    if (branchBreakdown.length > 5) {
      lines.push(`  ... and ${branchBreakdown.length - 5} more branches`)
    }
  }
  lines.push('')

  // ── ROUTE BREAKDOWN ──
  lines.push('=== ROUTE/LANE BREAKDOWN (top exceptions by route) ===')
  if (routeBreakdown.length === 0) {
    lines.push('  No route data')
  } else {
    const top5 = routeBreakdown.slice(0, 5)
    for (const r of top5) {
      lines.push(`  ${r.name}: ${r.count} exceptions (${pct(r.count, totalExceptions)}%)`)
    }
    if (routeBreakdown.length > 5) {
      lines.push(`  ... and ${routeBreakdown.length - 5} more routes`)
    }
  }
  lines.push('')

  // ── COMPUTED RISK SIGNALS ──
  lines.push('=== COMPUTED RISK SIGNALS ===')
  const risks: string[] = []
  if (delayedFleetPct > 30) risks.push('FLEET_WIDE_DELAY_CRISIS — over 30% of fleet delayed')
  else if (delayedFleetPct > 15) risks.push('ELEVATED_FLEET_DELAY — over 15% of fleet delayed')
  if (criticalCount > 5) risks.push('HIGH_CRITICAL_COUNT — multiple critical exceptions active')
  if (delayBuckets) {
    const longPct = pct(delayBuckets['12h+'], delayBuckets['0-6h'] + delayBuckets['6-12h'] + delayBuckets['12h+'])
    if (longPct > 30) risks.push(`SEVERE_DELAY_CONCENTRATION — ${longPct}% of delays exceed 12 hours`)
  }
  const topTransporter = transporterBreakdown[0]
  if (topTransporter && totalExceptions > 0 && pct(topTransporter.count, totalExceptions) > 30) {
    risks.push(`TRANSPORTER_CONCENTRATION — ${topTransporter.name} has ${pct(topTransporter.count, totalExceptions)}% of exceptions`)
  }
  const topCategory = categorySummary.reduce<CategorySummary | null>((best, c) => (!best || c.count > best.count ? c : best), null)
  if (topCategory && totalExceptions > 0 && pct(topCategory.count, totalExceptions) > 50) {
    risks.push(`EXCEPTION_TYPE_DOMINANCE — ${topCategory.label} at ${pct(topCategory.count, totalExceptions)}%`)
  }

  if (risks.length === 0) {
    lines.push('  No elevated risk signals detected')
  } else {
    for (const r of risks) {
      lines.push(`  [!] ${r}`)
    }
  }

  return lines.join('\n')
}
