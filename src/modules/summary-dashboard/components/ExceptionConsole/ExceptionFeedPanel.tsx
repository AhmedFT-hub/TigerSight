import { useMemo, useRef } from 'react'
import { Bar } from 'react-chartjs-2'
import { Chart as ChartJS, CategoryScale, LinearScale, BarElement, Tooltip as ChartTooltip } from 'chart.js'
import type { ChartEvent, ActiveElement } from 'chart.js'
import type { ExceptionItem, Severity, ExceptionCategory, DelayBuckets, DimensionCount } from '../../data/exceptionCommandService'

ChartJS.register(CategoryScale, LinearScale, BarElement, ChartTooltip)

interface DimensionFilter {
  type: 'branch' | 'transporter' | 'consignee'
  name: string
}

interface ExceptionFeedPanelProps {
  exceptions: ExceptionItem[]
  isLoading: boolean
  selectedExceptionId: string | null
  activeCategoryFilter?: ExceptionCategory | null
  activeDelayBucket?: string | null
  onExceptionClick: (exception: ExceptionItem) => void
  onExceptionSelect: (exception: ExceptionItem) => void
  onDelayBucketFilter?: (bucket: string | null) => void
  onBack?: () => void
  delayBuckets?: DelayBuckets | null
  transporterBreakdown?: DimensionCount[] | null
  branchBreakdown?: DimensionCount[] | null
  consigneeBreakdown?: DimensionCount[] | null
  activeDimensionFilter?: DimensionFilter | null
  onDimensionFilter?: (filter: DimensionFilter | null) => void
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

function formatDelayHrs(mins: number): string {
  const h = Math.floor(mins / 60)
  return h <= 0 ? '<1 hr' : `${h} hr`
}

function BreakdownBarChart({
  title, data, color, dimensionType, activeName, onBarClick,
}: {
  title: string
  data: DimensionCount[]
  color: string
  dimensionType: 'branch' | 'transporter' | 'consignee'
  activeName?: string | null
  onBarClick: (filter: DimensionFilter | null) => void
}) {
  const sorted = [...data].sort((a, b) => b.count - a.count)
  const maxVal = sorted.length > 0 ? sorted[0].count : 0
  const chartRef = useRef<any>(null)

  const chartData = {
    labels: sorted.map(d => d.name.length > 10 ? d.name.slice(0, 9) + '…' : d.name),
    datasets: [{
      data: sorted.map(d => d.count),
      backgroundColor: sorted.map((d) => {
        if (activeName) {
          return d.name === activeName ? color : `${color}30`
        }
        return d.count === maxVal ? color : `${color}66`
      }),
      hoverBackgroundColor: color,
      borderRadius: 4,
      barThickness: 20,
      maxBarThickness: 28,
    }],
  }

  const handleClick = (_event: ChartEvent, elements: ActiveElement[]) => {
    if (elements.length === 0) {
      onBarClick(null)
      return
    }
    const idx = elements[0].index
    const name = sorted[idx].name
    if (activeName === name) {
      onBarClick(null)
    } else {
      onBarClick({ type: dimensionType, name })
    }
  }

  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    onClick: handleClick,
    plugins: {
      legend: { display: false },
    },
    scales: {
      y: {
        display: false,
        beginAtZero: true,
        grid: { display: false },
      },
      x: {
        grid: { display: false },
        ticks: {
          color: 'rgba(255,255,255,0.5)',
          font: { size: 10 },
          maxRotation: 45,
          minRotation: 0,
        },
        border: { display: false },
      },
    },
    layout: { padding: { top: 20 } },
    onHover: (event: any) => {
      const el = event?.native?.target
      if (el) el.style.cursor = 'pointer'
    },
  } as const

  return (
    <div style={{
      border: `1px solid ${activeName ? color + '40' : 'var(--border-primary)'}`,
      borderRadius: 'var(--radius-md)',
      padding: 'var(--spacing-x3) var(--spacing-x4)',
      flexShrink: 0,
      transition: 'border-color 0.15s',
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 'var(--spacing-x2)' }}>
        <span style={{ fontSize: 'var(--font-size-xs-rem)', fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
          {title}
        </span>
        {activeName && (
          <button
            type="button"
            onClick={() => onBarClick(null)}
            style={{
              fontSize: 'var(--font-size-xs-rem)', color: color, background: `${color}18`, border: `1px solid ${color}40`,
              borderRadius: 'var(--radius-sm)', padding: 'var(--spacing-x1) var(--spacing-x2)', cursor: 'pointer', fontWeight: 600,
            }}
          >
            {activeName} ✕
          </button>
        )}
      </div>
      <div style={{ height: 160, position: 'relative' }}>
        <Bar
          ref={chartRef}
          data={chartData}
          options={chartOptions}
          plugins={[{
            id: 'maxLabel',
            afterDatasetsDraw(chart) {
              const { ctx } = chart
              const meta = chart.getDatasetMeta(0)
              if (!meta.data.length) return
              const bar = meta.data[0] as any
              ctx.save()
              ctx.font = 'bold 11px Inter, sans-serif'
              ctx.fillStyle = '#ffffff'
              ctx.textAlign = 'center'
              ctx.textBaseline = 'bottom'
              ctx.fillText(String(maxVal), bar.x, bar.y - 4)
              ctx.restore()
            },
          }]}
        />
      </div>
    </div>
  )
}

export default function ExceptionFeedPanel({
  exceptions,
  isLoading,
  selectedExceptionId,
  activeCategoryFilter = null,
  onExceptionClick,
  onExceptionSelect,
  onBack,
  transporterBreakdown: realTransporterBreakdown,
  branchBreakdown: realBranchBreakdown,
  consigneeBreakdown: realConsigneeBreakdown,
  activeDimensionFilter = null,
  onDimensionFilter,
}: ExceptionFeedPanelProps) {
  const total = exceptions.length

  const transporterCounts = useMemo(() => {
    if (realTransporterBreakdown && realTransporterBreakdown.length > 0) {
      return realTransporterBreakdown.slice(0, 8)
    }
    const map = new Map<string, number>()
    exceptions.forEach(e => {
      const name = e.transporterName || 'Others'
      map.set(name, (map.get(name) || 0) + 1)
    })
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([name, count]) => ({ name, count }))
  }, [exceptions, realTransporterBreakdown])

  const branchCounts = useMemo(() => {
    if (realBranchBreakdown && realBranchBreakdown.length > 0) {
      return realBranchBreakdown.slice(0, 8)
    }
    const map = new Map<string, number>()
    exceptions.forEach(e => {
      const name = e.originName || e.location || 'Unknown'
      map.set(name, (map.get(name) || 0) + 1)
    })
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([name, count]) => ({ name, count }))
  }, [exceptions, realBranchBreakdown])

  const consigneeCounts = useMemo(() => {
    if (realConsigneeBreakdown && realConsigneeBreakdown.length > 0) {
      return realConsigneeBreakdown.slice(0, 8)
    }
    const map = new Map<string, number>()
    exceptions.forEach(e => {
      const name = e.destinationName || 'Unknown'
      map.set(name, (map.get(name) || 0) + 1)
    })
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([name, count]) => ({ name, count }))
  }, [exceptions, realConsigneeBreakdown])

  const criticalJourneys = useMemo(() => {
    const severityOrder: Record<Severity, number> = { critical: 0, high: 1, medium: 2, low: 3 }
    return [...exceptions]
      .sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity] || b.durationMins - a.durationMins)
      .slice(0, 15)
  }, [exceptions])

  const panelTitle = activeCategoryFilter
    ? CATEGORY_TITLE[activeCategoryFilter]
    : 'Exceptions'

  const handleBarClick = (filter: DimensionFilter | null) => {
    onDimensionFilter?.(filter)
  }

  if (isLoading) {
    return (
      <div style={{ padding: 'var(--spacing-x5)', display: 'flex', flexDirection: 'column', gap: 'var(--spacing-x3)' }}>
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} style={{
            height: '52px', borderRadius: 'var(--radius-md)',
            background: 'linear-gradient(90deg, rgba(255,255,255,0.03) 25%, rgba(255,255,255,0.06) 50%, rgba(255,255,255,0.03) 75%)',
            backgroundSize: '200% 100%', animation: `exc-shimmer 1.8s ease-in-out ${i * 0.1}s infinite`,
          }} />
        ))}
      </div>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, minWidth: 0, overflow: 'hidden', background: 'var(--bg-primary)', paddingTop: 'var(--spacing-x3)' }}>
      {/* Header */}
      <div style={{ display: 'flex', gap: 'var(--spacing-x3)', alignItems: 'center', padding: '0 var(--spacing-x5) var(--spacing-x5)', flexShrink: 0 }}>
        <button
          type="button"
          onClick={onBack}
          aria-label="Back"
          style={{
            width: '44px', height: '44px', borderRadius: '100px', border: 'none',
            background: 'transparent', cursor: 'pointer', display: 'flex',
            alignItems: 'center', justifyContent: 'center', color: 'var(--text-primary)',
          }}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="15,18 9,12 15,6" />
          </svg>
        </button>
        <span style={{ fontSize: 'var(--font-size-xl-rem)', fontWeight: 600, color: 'var(--text-primary)', lineHeight: 1.4 }}>
          {panelTitle}
        </span>
      </div>

      {/* Delayed journeys count */}
      <div style={{ padding: '0 var(--spacing-x5) var(--spacing-x5)', flexShrink: 0 }}>
        <div style={{
          background: 'var(--border-primary)',
          padding: 'var(--spacing-x3) var(--spacing-x4)',
          borderRadius: 'var(--radius-md)',
          display: 'flex',
          alignItems: 'baseline',
          gap: 'var(--spacing-x2)',
        }}>
          <span style={{ fontSize: 'var(--font-size-4xl-rem)', fontWeight: 600, color: 'var(--text-primary)', lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>
            {total}
          </span>
          <span style={{ fontSize: 'var(--font-size-sm-rem)', fontWeight: 500, color: 'var(--text-secondary)' }}>
            Delayed Journeys
          </span>
        </div>
      </div>

      {/* Stacked bar charts: Branch → Transporter → Consignee */}
      <div className="exc-scrollbar" style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', padding: '0 var(--spacing-x5) var(--spacing-x5)', display: 'flex', flexDirection: 'column', gap: 'var(--spacing-x4)' }}>
        {branchCounts.length > 0 && (
          <BreakdownBarChart
            title="Branch"
            data={branchCounts}
            color="#FE8E11"
            dimensionType="branch"
            activeName={activeDimensionFilter?.type === 'branch' ? activeDimensionFilter.name : null}
            onBarClick={handleBarClick}
          />
        )}
        {transporterCounts.length > 0 && (
          <BreakdownBarChart
            title="Transporter"
            data={transporterCounts}
            color="#FE8E11"
            dimensionType="transporter"
            activeName={activeDimensionFilter?.type === 'transporter' ? activeDimensionFilter.name : null}
            onBarClick={handleBarClick}
          />
        )}
        {consigneeCounts.length > 0 && (
          <BreakdownBarChart
            title="Consignee"
            data={consigneeCounts}
            color="#FE8E11"
            dimensionType="consignee"
            activeName={activeDimensionFilter?.type === 'consignee' ? activeDimensionFilter.name : null}
            onBarClick={handleBarClick}
          />
        )}

        {/* Journey list */}
        <div style={{ minWidth: 0 }}>
          <div style={{
            display: 'flex', alignItems: 'center', gap: 'var(--spacing-x2)',
            marginBottom: 'var(--spacing-x4)', fontSize: 'var(--font-size-sm-rem)', fontWeight: 700, color: 'var(--text-primary)',
          }}>
            {activeCategoryFilter ? `${CATEGORY_TITLE[activeCategoryFilter].toUpperCase()} JOURNEYS` : 'CRITICAL JOURNEYS'}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-x3)' }}>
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
                    padding: 'var(--spacing-x3) var(--spacing-x4)', borderRadius: 'var(--radius-md)',
                    border: `1px solid ${isSelected ? 'var(--border-primary)' : 'var(--border-secondary)'}`,
                    background: isSelected ? 'var(--border-primary)' : 'var(--bg-secondary)',
                    cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 'var(--spacing-x2)', position: 'relative',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--spacing-x2)', minWidth: 0 }}>
                    <span style={{ fontSize: 'var(--font-size-md-rem)', fontWeight: 600, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {exc.vehicle.vehicleNo}
                    </span>
                  </div>
                  <div style={{ fontSize: 'var(--font-size-sm-rem)', color: 'var(--text-secondary)', fontWeight: 400, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {exc.transporterName}
                  </div>
                  <span style={{
                    display: 'inline-block', alignSelf: 'flex-start',
                    fontSize: 'var(--font-size-xs-rem)', fontWeight: 600, padding: 'var(--spacing-x1) var(--spacing-x2)', borderRadius: 'var(--radius-sm)',
                    backgroundColor: `${sevColor}20`, color: sevColor, border: `1px solid ${sevColor}40`,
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
