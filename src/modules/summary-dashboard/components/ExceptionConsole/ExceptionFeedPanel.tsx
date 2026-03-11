import { useMemo } from 'react'
import { Bar } from 'react-chartjs-2'
import { Chart as ChartJS, CategoryScale, LinearScale, BarElement, Tooltip as ChartTooltip } from 'chart.js'
import type { ExceptionItem, Severity, ExceptionCategory, DelayBuckets, DimensionCount } from '../../data/exceptionCommandService'

ChartJS.register(CategoryScale, LinearScale, BarElement, ChartTooltip)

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

function BreakdownBarChart({ title, data, color }: { title: string; data: DimensionCount[]; color: string }) {
  const sorted = [...data].sort((a, b) => b.count - a.count)
  const maxVal = sorted.length > 0 ? sorted[0].count : 0

  const chartData = {
    labels: sorted.map(d => d.name.length > 18 ? d.name.slice(0, 16) + '…' : d.name),
    datasets: [{
      data: sorted.map(d => d.count),
      backgroundColor: sorted.map((d) => d.count === maxVal ? color : `${color}66`),
      borderRadius: 4,
      barThickness: 22,
    }],
  }

  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    indexAxis: 'y' as const,
    plugins: {
      legend: { display: false },
      datalabels: { display: false },
    },
    scales: {
      x: {
        display: false,
        beginAtZero: true,
        grid: { display: false },
      },
      y: {
        grid: { display: false },
        ticks: {
          color: 'rgba(255,255,255,0.5)',
          font: { size: 11 },
        },
        border: { display: false },
      },
    },
    layout: { padding: { right: 40 } },
  } as const

  return (
    <div style={{
      border: '1px solid var(--border)',
      borderRadius: '8px',
      padding: '14px 16px',
      flexShrink: 0,
    }}>
      <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--muted-foreground)', marginBottom: '10px', textTransform: 'uppercase' as const, letterSpacing: '0.04em' }}>
        {title}
      </div>
      <div style={{ height: Math.max(sorted.length * 34, 80), position: 'relative' }}>
        <Bar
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
              ctx.fillStyle = 'var(--foreground)'
              ctx.font = 'bold 12px Inter, sans-serif'
              ctx.fillStyle = '#ffffff'
              ctx.textAlign = 'left'
              ctx.textBaseline = 'middle'
              ctx.fillText(String(maxVal), bar.x + 6, bar.y)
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
      {/* Header */}
      <div style={{ display: 'flex', gap: '12px', alignItems: 'center', padding: '0 20px 20px', flexShrink: 0 }}>
        <button
          type="button"
          onClick={onBack}
          aria-label="Back"
          style={{
            width: '44px', height: '44px', borderRadius: '100px', border: 'none',
            background: 'transparent', cursor: 'pointer', display: 'flex',
            alignItems: 'center', justifyContent: 'center', color: 'var(--foreground)',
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

      {/* Delayed journeys count */}
      <div style={{ padding: '0 20px 20px', flexShrink: 0 }}>
        <div style={{
          background: 'var(--border)',
          padding: '12px 16px',
          borderRadius: '8px',
          display: 'flex',
          alignItems: 'baseline',
          gap: '10px',
        }}>
          <span style={{ fontSize: '40px', fontWeight: 600, color: 'var(--foreground)', lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>
            {total}
          </span>
          <span style={{ fontSize: '14px', fontWeight: 500, color: 'var(--muted-foreground)' }}>
            Delayed Journeys
          </span>
        </div>
      </div>

      {/* Stacked bar charts: Branch → Transporter → Consignee */}
      <div className="exc-scrollbar" style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', padding: '0 20px 20px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
        {branchCounts.length > 0 && (
          <BreakdownBarChart title="Branch" data={branchCounts} color="#FE8E11" />
        )}
        {transporterCounts.length > 0 && (
          <BreakdownBarChart title="Transporter" data={transporterCounts} color="#FE8E11" />
        )}
        {consigneeCounts.length > 0 && (
          <BreakdownBarChart title="Consignee" data={consigneeCounts} color="#FE8E11" />
        )}

        {/* Journey list */}
        <div style={{ minWidth: 0 }}>
          <div style={{
            display: 'flex', alignItems: 'center', gap: '8px',
            marginBottom: '18px', fontSize: '13px', fontWeight: 700, color: 'var(--foreground)',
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
                    padding: '14px 16px', borderRadius: '8px',
                    border: `1px solid ${isSelected ? 'var(--border)' : 'var(--input)'}`,
                    background: isSelected ? 'var(--border)' : 'var(--secondary)',
                    cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: '8px', position: 'relative',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', minWidth: 0 }}>
                    <span style={{ fontSize: '16px', fontWeight: 600, color: 'var(--foreground)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {exc.vehicle.vehicleNo}
                    </span>
                  </div>
                  <div style={{ fontSize: '14px', color: 'var(--muted-foreground)', fontWeight: 400, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {exc.transporterName}
                  </div>
                  <span style={{
                    display: 'inline-block', alignSelf: 'flex-start',
                    fontSize: '12px', fontWeight: 600, padding: '4px 10px', borderRadius: '4px',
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
