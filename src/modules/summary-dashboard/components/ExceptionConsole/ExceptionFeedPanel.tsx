import { useMemo, useState } from 'react'
import { Radar } from 'react-chartjs-2'
import { Chart as ChartJS, RadialLinearScale, PointElement, LineElement, Filler, Tooltip as ChartTooltip } from 'chart.js'
import type { ExceptionItem, Severity, ExceptionCategory, DelayBuckets, DimensionCount } from '../../data/exceptionCommandService'

ChartJS.register(RadialLinearScale, PointElement, LineElement, Filler, ChartTooltip)

interface ExceptionFeedPanelProps {
  exceptions: ExceptionItem[]
  isLoading: boolean
  selectedExceptionId: string | null
  activeCategoryFilter?: ExceptionCategory | null
  activeDelayBucket?: string | null
  onExceptionClick: (exception: ExceptionItem) => void
  onExceptionSelect: (exception: ExceptionItem) => void
  onDelayBucketFilter?: (bucket: string | null) => void
  /** When provided, back button clears category filter (Figma "Long Stoppage" back) */
  onBack?: () => void
  /** Real API delay buckets — if provided, used instead of client-side calculation */
  delayBuckets?: DelayBuckets | null
  /** Real API dimension breakdowns — if provided, used instead of client-side aggregation */
  transporterBreakdown?: DimensionCount[] | null
  branchBreakdown?: DimensionCount[] | null
  consigneeBreakdown?: DimensionCount[] | null
}

const SEVERITY_COLOR: Record<Severity, string> = {
  critical: '#EF4444',
  high: '#F97316',
  medium: '#EAB308',
  low: '#3B82F6',
}

const CATEGORY_TITLE: Record<ExceptionCategory, string> = {
  long_stoppages: 'Long Stoppage',
  reporting_delays: 'Transit delay',
  route_deviations: 'Route Deviation',
  diversions: 'Diversion',
  detention: 'Detention',
}

type DimensionTab = 'branches' | 'transporters' | 'consignees'
const DIMENSION_TAB_TYPE: Record<DimensionTab, 'branch' | 'transporter' | 'consignee'> = {
  branches: 'branch',
  transporters: 'transporter',
  consignees: 'consignee',
}

function formatDelayHrs(mins: number): string {
  const h = Math.floor(mins / 60)
  return h <= 0 ? '<1 hr' : `${h} hr`
}

export default function ExceptionFeedPanel({
  exceptions,
  isLoading,
  selectedExceptionId,
  activeCategoryFilter = null,
  activeDelayBucket = null,
  onExceptionClick,
  onExceptionSelect,
  onDelayBucketFilter,
  onBack,
  delayBuckets: realDelayBuckets,
  transporterBreakdown: realTransporterBreakdown,
  branchBreakdown: realBranchBreakdown,
  consigneeBreakdown: realConsigneeBreakdown,
}: ExceptionFeedPanelProps) {
  const [dimensionTab, setDimensionTab] = useState<DimensionTab>('transporters')

  const total = exceptions.length
  const delayedBuckets = useMemo(() => {
    // Prefer real API delay buckets when available
    // All buckets are delay breakdowns by duration (0-6h, 6-12h, 12h+)
    if (realDelayBuckets && (realDelayBuckets['0-6h'] > 0 || realDelayBuckets['6-12h'] > 0 || realDelayBuckets['12h+'] > 0)) {
      return { '0-6': realDelayBuckets['0-6h'], '6-12': realDelayBuckets['6-12h'], '12+': realDelayBuckets['12h+'] }
    }
    if (exceptions.length > 0) {
      const m360 = 360
      const m720 = 720
      let a = 0, b = 0, c = 0
      exceptions.forEach(e => {
        const d = e.durationMins ?? 0
        if (d < m360) a++
        else if (d < m720) b++
        else c++
      })
      return { '0-6': a, '6-12': b, '12+': c }
    }
    const delayed = total > 0 ? Math.floor(total * 0.3) : 0
    const half = Math.floor(delayed * 0.5)
    return { '0-6': half, '6-12': Math.floor(delayed * 0.3), '12+': delayed - half - Math.floor(delayed * 0.3) }
  }, [exceptions, total, realDelayBuckets])

  const transporterCounts = useMemo(() => {
    if (realTransporterBreakdown && realTransporterBreakdown.length > 0) {
      return realTransporterBreakdown.slice(0, 6)
    }
    const map = new Map<string, number>()
    exceptions.forEach(e => {
      const name = e.transporterName || 'Others'
      map.set(name, (map.get(name) || 0) + 1)
    })
    const entries = Array.from(map.entries()).sort((a, b) => b[1] - a[1])
    return entries.slice(0, 6).map(([name, count]) => ({ name, count }))
  }, [exceptions, realTransporterBreakdown])

  const branchCounts = useMemo(() => {
    if (realBranchBreakdown && realBranchBreakdown.length > 0) {
      return realBranchBreakdown.slice(0, 6)
    }
    const map = new Map<string, number>()
    exceptions.forEach(e => {
      const name = e.originName || e.location || 'Unknown'
      map.set(name, (map.get(name) || 0) + 1)
    })
    const entries = Array.from(map.entries()).sort((a, b) => b[1] - a[1])
    return entries.slice(0, 6).map(([name, count]) => ({ name, count }))
  }, [exceptions, realBranchBreakdown])

  const consigneeCounts = useMemo(() => {
    if (realConsigneeBreakdown && realConsigneeBreakdown.length > 0) {
      return realConsigneeBreakdown.slice(0, 6)
    }
    const map = new Map<string, number>()
    exceptions.forEach(e => {
      const name = e.destinationName || 'Unknown'
      map.set(name, (map.get(name) || 0) + 1)
    })
    const entries = Array.from(map.entries()).sort((a, b) => b[1] - a[1])
    return entries.slice(0, 6).map(([name, count]) => ({ name, count }))
  }, [exceptions, realConsigneeBreakdown])

  const dimensionChartData = useMemo(() => {
    if (dimensionTab === 'transporters') return transporterCounts
    if (dimensionTab === 'branches') return branchCounts
    return consigneeCounts
  }, [dimensionTab, transporterCounts, branchCounts, consigneeCounts])

  const criticalJourneys = useMemo(() => {
    // Show all journeys of the active exception category, sorted by severity then duration
    const severityOrder: Record<Severity, number> = { critical: 0, high: 1, medium: 2, low: 3 }
    return [...exceptions]
      .sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity] || b.durationMins - a.durationMins)
      .slice(0, 15)
  }, [exceptions])

  const panelTitle = activeCategoryFilter
    ? CATEGORY_TITLE[activeCategoryFilter]
    : 'Exceptions'

  if (isLoading) {
    return (
      <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} style={{
            height: '52px', borderRadius: '8px',
            background: 'linear-gradient(90deg, rgba(255,255,255,0.03) 25%, rgba(255,255,255,0.06) 50%, rgba(255,255,255,0.03) 75%)',
            backgroundSize: '200% 100%', animation: `exc-shimmer 1.8s ease-in-out ${i * 0.1}s infinite`,
          }} />
        ))}
      </div>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, minWidth: 0, overflow: 'hidden', background: 'var(--background)', paddingTop: '14px' }}>
      {/* Header: back + title (Figma: Long Stoppage with back arrow) */}
      <div style={{ display: 'flex', gap: '12px', alignItems: 'center', padding: '0 20px 20px', flexShrink: 0 }}>
        <button
          type="button"
          onClick={onBack}
          aria-label="Back"
          style={{
            width: '44px',
            height: '44px',
            borderRadius: '100px',
            border: 'none',
            background: 'transparent',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--foreground)',
          }}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="15,18 9,12 15,6" />
          </svg>
        </button>
        <span style={{ fontSize: '24px', fontWeight: 600, color: 'var(--foreground)', lineHeight: 1.4 }}>
          {panelTitle}
        </span>
      </div>

      {/* Journeys + Delayed by (same as left panel) */}
      <div style={{ display: 'flex', gap: '8px', padding: '0 20px 20px', flexShrink: 0 }}>
        <div style={{
          background: 'var(--border)',
          padding: '8px 12px',
          borderRadius: '4px',
          minWidth: '96px',
        }}>
          <div style={{ fontSize: '44px', fontWeight: 500, color: 'var(--foreground)', lineHeight: 1.4, fontVariantNumeric: 'tabular-nums' }}>
            {total}
          </div>
          <div style={{ fontSize: '14px', fontWeight: 500, color: 'var(--muted-foreground)' }}>Delayed Journeys</div>
        </div>
        <div style={{
          flex: 1,
          background: 'var(--border)',
          padding: '8px',
          borderRadius: '4px',
          display: 'flex',
          flexDirection: 'column',
          gap: '8px',
        }}>
          <div style={{ fontSize: '14px', fontWeight: 500, color: 'var(--muted-foreground)' }}>Delayed by</div>
          <div style={{ display: 'flex', gap: '8px', flex: 1 }}>
            {([
              { key: '0-6' as const, label: '0-6 hrs', color: '#F59E0B' },
              { key: '6-12' as const, label: '6-12 hrs', color: '#FF6B00' },
              { key: '12+' as const, label: '12+ hrs', color: '#EF4444' },
            ]).map(({ key, label, color }) => {
              const val = delayedBuckets[key]
              const isActive = activeDelayBucket === key
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => onDelayBucketFilter?.(isActive ? null : key)}
                  style={{
                    flex: 1,
                    border: `1px solid ${isActive ? color : 'var(--input)'}`,
                    borderRadius: '4px',
                    padding: '8px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px',
                    justifyContent: 'center',
                    background: isActive ? 'var(--border)' : 'transparent',
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: color, flexShrink: 0 }} />
                    <span style={{ fontSize: '13px', color: 'var(--muted-foreground)', fontWeight: 400 }}>{label}</span>
                  </div>
                  <div style={{ fontSize: '20px', fontWeight: 600, color: 'var(--foreground)', fontVariantNumeric: 'tabular-nums' }}>
                    {String(val).padStart(2, '0')}
                  </div>
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {/* Tabs: Branches | Transporters | Consignees */}
      <div style={{ display: 'flex', gap: '12px', padding: '0 20px 20px', flexShrink: 0 }}>
        {(['branches', 'transporters', 'consignees'] as DimensionTab[]).map(tab => {
          const isActive = dimensionTab === tab
          return (
            <button
              key={tab}
              type="button"
              onClick={() => setDimensionTab(tab)}
              style={{
                padding: '8px 16px',
                borderRadius: '8px',
                border: '1px solid var(--muted-foreground)',
                background: isActive ? 'var(--input)' : 'transparent',
                color: 'var(--foreground)',
                fontSize: '16px',
                fontWeight: isActive ? 600 : 400,
                cursor: 'pointer',
                textTransform: 'capitalize',
              }}
            >
              {tab}
            </button>
          )
        })}
      </div>

      {/* Content: bar chart by dimension (Branches / Transporters / Routes) + Critical Journeys */}
      <div className="exc-scrollbar" style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', padding: '0 20px 20px', display: 'flex', flexDirection: 'column', gap: '20px' }}>
        {dimensionChartData.length > 0 && (() => {
          const accentColor = dimensionTab === 'branches'
            ? 'rgba(23, 184, 190, 1)'
            : dimensionTab === 'consignees'
              ? 'rgba(156, 39, 176, 1)'
              : 'rgba(59, 130, 246, 1)'
          const accentBg = dimensionTab === 'branches'
            ? 'rgba(23, 184, 190, 0.18)'
            : dimensionTab === 'consignees'
              ? 'rgba(156, 39, 176, 0.18)'
              : 'rgba(59, 130, 246, 0.18)'
          const radarData = {
            labels: dimensionChartData.map(t => t.name.length > 14 ? t.name.slice(0, 12) + '...' : t.name),
            datasets: [{
              label: dimensionTab.charAt(0).toUpperCase() + dimensionTab.slice(1),
              data: dimensionChartData.map(t => t.count),
              backgroundColor: accentBg,
              borderColor: accentColor,
              borderWidth: 2,
              pointBackgroundColor: accentColor,
              pointBorderColor: '#fff',
              pointRadius: 3,
              pointHoverRadius: 5,
            }],
          }
          const radarOptions = {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: {
              r: {
                beginAtZero: true,
                ticks: { display: false, stepSize: Math.max(1, Math.ceil(Math.max(...dimensionChartData.map(t => t.count), 1) / 4)) },
                grid: { color: 'rgba(255,255,255,0.08)' },
                angleLines: { color: 'rgba(255,255,255,0.08)' },
                pointLabels: { color: 'rgba(255,255,255,0.6)', font: { size: 10 } },
              },
            },
          } as const
          return (
            <div style={{
              border: '1px solid var(--border)',
              borderRadius: '8px',
              padding: '16px',
              boxShadow: '0px 6px 12px 0px rgba(0,0,0,0.1)',
              minWidth: 0,
              overflow: 'hidden',
              flexShrink: 0,
            }}>
              <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--muted-foreground)', marginBottom: '12px', textTransform: 'capitalize' }}>
                {dimensionTab}
              </div>
              <div style={{ height: '200px', position: 'relative' }}>
                <Radar data={radarData} options={radarOptions} />
              </div>
            </div>
          )
        })()}

        {/* JOURNEYS for this exception category */}
        <div style={{ minWidth: 0 }}>
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            marginBottom: '18px',
            fontSize: '13px',
            fontWeight: 700,
            color: 'var(--foreground)',
          }}>
            {activeCategoryFilter ? `${CATEGORY_TITLE[activeCategoryFilter].toUpperCase()} JOURNEYS` : 'CRITICAL JOURNEYS'}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {(criticalJourneys.length > 0 ? criticalJourneys : exceptions.slice(0, 8)).map(exc => {
              const isSelected = selectedExceptionId === exc.id
              const sevColor = SEVERITY_COLOR[exc.severity]
              return (
                <div
                  key={exc.id}
                  onClick={() => {
                    onExceptionClick(exc)
                    onExceptionSelect(exc)
                  }}
                  style={{
                    padding: '14px 16px',
                    borderRadius: '8px',
                    border: `1px solid ${isSelected ? 'var(--border)' : 'var(--input)'}`,
                    background: isSelected ? 'var(--border)' : 'var(--secondary)',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px',
                    position: 'relative',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', minWidth: 0 }}>
                    <span style={{ fontSize: '16px', fontWeight: 600, color: 'var(--foreground)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {exc.vehicle.vehicleNo}
                    </span>
                    <button
                      type="button"
                      style={{
                        width: '24px', height: '24px', border: 'none', background: 'transparent',
                        cursor: 'pointer', color: 'var(--muted-foreground)', padding: 0,
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                      }}
                      onClick={e => { e.stopPropagation() }}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M8 3H5a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-3M12 8l4 4 4-4M16 12H3" />
                      </svg>
                    </button>
                  </div>
                  <div style={{ fontSize: '14px', color: 'var(--muted-foreground)', fontWeight: 400, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {exc.transporterName}
                  </div>
                  <span style={{
                    display: 'inline-block',
                    alignSelf: 'flex-start',
                    fontSize: '12px',
                    fontWeight: 600,
                    padding: '4px 10px',
                    borderRadius: '4px',
                    backgroundColor: `${sevColor}20`,
                    color: sevColor,
                    border: `1px solid ${sevColor}40`,
                  }}>
                    Delayed by {formatDelayHrs(exc.durationMins)}
                  </span>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}
