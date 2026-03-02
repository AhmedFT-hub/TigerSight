import { useMemo, useState } from 'react'
import type { ExceptionItem, Severity, ExceptionCategory, DelayBuckets, DimensionCount } from '../../data/exceptionCommandService'

interface ExceptionFeedPanelProps {
  exceptions: ExceptionItem[]
  isLoading: boolean
  selectedExceptionId: string | null
  activeCategoryFilter?: ExceptionCategory | null
  activeDelayBucket?: '0-6' | '6-12' | '12+' | null
  activeDimensionFilter?: { type: 'branch' | 'transporter' | 'route'; value: string } | null
  onExceptionClick: (exception: ExceptionItem) => void
  onExceptionSelect: (exception: ExceptionItem) => void
  onDelayBucketFilter?: (bucket: '0-6' | '6-12' | '12+' | null) => void
  onDimensionFilter?: (filter: { type: 'branch' | 'transporter' | 'route'; value: string } | null) => void
  /** When provided, back button clears category filter (Figma "Long Stoppage" back) */
  onBack?: () => void
  /** Real API delay buckets — if provided, used instead of client-side calculation */
  delayBuckets?: DelayBuckets | null
  /** Real API dimension breakdowns — if provided, used instead of client-side aggregation */
  transporterBreakdown?: DimensionCount[] | null
  branchBreakdown?: DimensionCount[] | null
  routeBreakdown?: DimensionCount[] | null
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

type DimensionTab = 'branches' | 'transporters' | 'routes'
const DIMENSION_TAB_TYPE: Record<DimensionTab, 'branch' | 'transporter' | 'route'> = {
  branches: 'branch',
  transporters: 'transporter',
  routes: 'route',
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
  activeDimensionFilter = null,
  onExceptionClick,
  onExceptionSelect,
  onDelayBucketFilter,
  onDimensionFilter,
  onBack,
  delayBuckets: realDelayBuckets,
  transporterBreakdown: realTransporterBreakdown,
  branchBreakdown: realBranchBreakdown,
  routeBreakdown: realRouteBreakdown,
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

  const routeCounts = useMemo(() => {
    if (realRouteBreakdown && realRouteBreakdown.length > 0) {
      return realRouteBreakdown.slice(0, 6)
    }
    const map = new Map<string, number>()
    exceptions.forEach(e => {
      const key = `${e.originName || 'Unknown'} → ${e.destinationName || 'Unknown'}`
      map.set(key, (map.get(key) || 0) + 1)
    })
    const entries = Array.from(map.entries()).sort((a, b) => b[1] - a[1])
    return entries.slice(0, 6).map(([name, count]) => ({ name, count }))
  }, [exceptions, realRouteBreakdown])

  const dimensionChartData = useMemo(() => {
    if (dimensionTab === 'transporters') return transporterCounts
    if (dimensionTab === 'branches') return branchCounts
    return routeCounts
  }, [dimensionTab, transporterCounts, branchCounts, routeCounts])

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
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, minWidth: 0, overflow: 'hidden', background: '#000000', paddingTop: '14px' }}>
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
            color: '#f0f0f0',
          }}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="15,18 9,12 15,6" />
          </svg>
        </button>
        <span style={{ fontSize: '24px', fontWeight: 600, color: '#f0f0f0', lineHeight: 1.4 }}>
          {panelTitle}
        </span>
      </div>

      {/* Journeys + Delayed by (same as left panel) */}
      <div style={{ display: 'flex', gap: '8px', padding: '0 20px 20px', flexShrink: 0 }}>
        <div style={{
          background: '#1a1a1a',
          padding: '8px 12px',
          borderRadius: '4px',
          minWidth: '96px',
        }}>
          <div style={{ fontSize: '44px', fontWeight: 500, color: '#f0f0f0', lineHeight: 1.4, fontVariantNumeric: 'tabular-nums' }}>
            {total}
          </div>
          <div style={{ fontSize: '14px', fontWeight: 500, color: '#a0a0a0' }}>Delayed Journeys</div>
        </div>
        <div style={{
          flex: 1,
          background: '#1a1a1a',
          padding: '8px',
          borderRadius: '4px',
          display: 'flex',
          flexDirection: 'column',
          gap: '8px',
        }}>
          <div style={{ fontSize: '14px', fontWeight: 500, color: '#a0a0a0' }}>Delayed by</div>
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
                    border: `1px solid ${isActive ? color : '#202020'}`,
                    borderRadius: '4px',
                    padding: '8px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px',
                    justifyContent: 'center',
                    background: isActive ? '#1a1a1a' : 'transparent',
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: color, flexShrink: 0 }} />
                    <span style={{ fontSize: '13px', color: '#d0d0d0', fontWeight: 400 }}>{label}</span>
                  </div>
                  <div style={{ fontSize: '20px', fontWeight: 600, color: '#f0f0f0', fontVariantNumeric: 'tabular-nums' }}>
                    {String(val).padStart(2, '0')}
                  </div>
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {/* Tabs: Branches | Transporters | Routes */}
      <div style={{ display: 'flex', gap: '12px', padding: '0 20px 20px', flexShrink: 0 }}>
        {(['branches', 'transporters', 'routes'] as DimensionTab[]).map(tab => {
          const isActive = dimensionTab === tab
          return (
            <button
              key={tab}
              type="button"
              onClick={() => setDimensionTab(tab)}
              style={{
                padding: '8px 16px',
                borderRadius: '8px',
                border: `1px solid #a0a0a0`,
                background: isActive ? '#202020' : 'transparent',
                color: '#f0f0f0',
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
        {dimensionChartData.length > 0 && (
          <div style={{
            border: '1px solid #404040',
            borderRadius: '8px',
            padding: '16px',
            boxShadow: '0px 6px 12px 0px rgba(0,0,0,0.1)',
            minWidth: 0,
            overflow: 'hidden',
            flexShrink: 0,
          }}>
            <div style={{ fontSize: '12px', fontWeight: 600, color: '#a0a0a0', marginBottom: '12px', textTransform: 'capitalize' }}>
              {dimensionTab}
            </div>
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: '8px', height: '120px', minWidth: 0 }}>
              {dimensionChartData.map((t) => {
                const max = Math.max(...dimensionChartData.map(x => x.count), 1)
                const h = (t.count / max) * 88
                const dimType = DIMENSION_TAB_TYPE[dimensionTab]
                const isActive = activeDimensionFilter?.type === dimType && activeDimensionFilter?.value === t.name
                return (
                  <button
                    key={t.name}
                    type="button"
                    onClick={() => onDimensionFilter?.(isActive ? null : { type: dimType, value: t.name })}
                    style={{
                      flex: 1,
                      minWidth: 0,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: '6px',
                      padding: 0,
                      border: 'none',
                      background: 'transparent',
                      cursor: 'pointer',
                      borderRadius: '4px',
                      outline: isActive ? '2px solid #f0f0f0' : 'none',
                      outlineOffset: 2,
                    }}
                  >
                    <div style={{
                      width: '100%',
                      maxWidth: '40px',
                      height: `${Math.max(h, 4)}px`,
                      minHeight: '4px',
                      background: dimensionTab === 'branches'
                        ? 'linear-gradient(180deg, #17B8BE 0%, #0e8a8f 100%)'
                        : dimensionTab === 'routes'
                          ? 'linear-gradient(180deg, #9C27B0 0%, #6a1b9a 100%)'
                          : 'linear-gradient(180deg, #3B82F6 0%, #1d4ed8 100%)',
                      borderRadius: '4px 4px 0 0',
                      flexShrink: 0,
                    }} />
                    <span style={{
                      fontSize: '10px',
                      color: '#a0a0a0',
                      textAlign: 'center',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      width: '100%',
                      maxWidth: dimensionTab === 'routes' ? '72px' : '56px',
                    }}>
                      {t.name}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        )}

        {/* JOURNEYS for this exception category */}
        <div style={{ minWidth: 0 }}>
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            marginBottom: '18px',
            fontSize: '13px',
            fontWeight: 700,
            color: '#f0f0f0',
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
                    border: `1px solid ${isSelected ? '#404040' : '#202020'}`,
                    background: isSelected ? '#1a1a1a' : '#0d0d0d',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px',
                    position: 'relative',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', minWidth: 0 }}>
                    <span style={{ fontSize: '16px', fontWeight: 600, color: '#f0f0f0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {exc.vehicle.vehicleNo}
                    </span>
                    <button
                      type="button"
                      style={{
                        width: '24px', height: '24px', border: 'none', background: 'transparent',
                        cursor: 'pointer', color: '#a0a0a0', padding: 0,
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                      }}
                      onClick={e => { e.stopPropagation() }}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M8 3H5a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-3M12 8l4 4 4-4M16 12H3" />
                      </svg>
                    </button>
                  </div>
                  <div style={{ fontSize: '14px', color: '#d0d0d0', fontWeight: 400, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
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
